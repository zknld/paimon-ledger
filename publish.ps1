param(
    [string]$EnvFile = "SPARKLE.ENV",
    [string]$PrivateEnvFile = "private\SPARKLE.PRIVATE.ENV",
    [string]$ForgejoUrl = "https://git.sparklebox.net",
    [string]$Registry = "git.sparklebox.net",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot
$envPath = Join-Path $projectRoot $EnvFile
$privateEnvPath = Join-Path $projectRoot $PrivateEnvFile

function Read-EnvFile {
    param([string]$path)

    $values = @{}
    if (-not (Test-Path $path)) {
        return $values
    }

    Get-Content $path | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#")) {
            $parts = $line -split "=", 2
            if ($parts.Count -eq 2) {
                $values[$parts[0].Trim()] = $parts[1].Trim().Trim('"')
            }
        }
    }

    return $values
}

function Get-ChannelTag {
    param([string]$Version)

    if ($Version -like "*A") {
        return "alpha"
    }
    if ($Version -like "*B") {
        return "beta"
    }
    return "stable"
}

function Test-RemoteDockerImage {
    param([string]$ImageReference)

    docker manifest inspect $ImageReference >$null 2>&1
    return $LASTEXITCODE -eq 0
}

function Invoke-ForgejoApi {
    param(
        [ValidateSet("Get", "Post", "Put", "Patch", "Delete")]
        [string]$Method,
        [string]$Uri,
        [hashtable]$Headers,
        [object]$Body = $null
    )

    $params = @{
        Method      = $Method
        Uri         = $Uri
        Headers     = $Headers
        ErrorAction = "Stop"
    }

    if ($null -ne $Body) {
        $json = $Body | ConvertTo-Json -Depth 10
        $params["ContentType"] = "application/json; charset=utf-8"
        $params["Body"] = [System.Text.Encoding]::UTF8.GetBytes($json)
    }

    try {
        return Invoke-RestMethod @params
    }
    catch {
        $response = $_.Exception.Response
        if ($response) {
            $details = ""
            $statusCode = $null

            $statusCodeProperty = $response.PSObject.Properties["StatusCode"]
            if ($null -ne $statusCodeProperty -and $null -ne $statusCodeProperty.Value) {
                $statusCode = [int]$statusCodeProperty.Value
            }

            $contentProperty = $response.PSObject.Properties["Content"]
            if ($null -ne $contentProperty -and $null -ne $contentProperty.Value) {
                $content = $contentProperty.Value
                if ($content.PSObject.Methods["ReadAsStringAsync"]) {
                    try {
                        $details = $content.ReadAsStringAsync().GetAwaiter().GetResult()
                    }
                    catch {
                        $details = ""
                    }
                } elseif ($content -is [string]) {
                    $details = $content
                }
            }

            if ([string]::IsNullOrWhiteSpace($details)) {
                $getResponseStreamMethod = $response.GetType().GetMethod("GetResponseStream")
                if ($null -ne $getResponseStreamMethod) {
                    $stream = $response.GetResponseStream()
                    if ($null -ne $stream) {
                        $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::UTF8)
                        try {
                            $details = $reader.ReadToEnd()
                        }
                        finally {
                            $reader.Dispose()
                        }
                    }
                }
            }

            $statusText = if ($null -ne $statusCode) { "($statusCode)" } else { "(unknown status)" }
            $apiException = [System.Exception]::new(
                "Forgejo API request failed $statusText at $Uri`: $details"
            )
            if ($null -ne $statusCode) {
                $apiException.Data["StatusCode"] = [int]$statusCode
            }
            throw $apiException
        }
        throw
    }
}

$publicSettings = Read-EnvFile $envPath
$privateSettings = Read-EnvFile $privateEnvPath
$version = $publicSettings["VERSION"]
$repository = $publicSettings["REPO"]
$forgejoToken = $privateSettings["FORGEJO_TOKEN"]

if ([string]::IsNullOrWhiteSpace($version) -or [string]::IsNullOrWhiteSpace($repository)) {
    throw "VERSION and REPO are required in $EnvFile"
}

$repoParts = $repository.Trim('/') -split '/'
if ($repoParts.Count -ne 2 -or [string]::IsNullOrWhiteSpace($repoParts[0]) -or [string]::IsNullOrWhiteSpace($repoParts[1])) {
    throw "REPO in $EnvFile must use the format 'owner/repo' (got '$repository')"
}

$repoOwner = $repoParts[0]
$repoName = $repoParts[1]
$normalizedRepository = "$repoOwner/$repoName"
$imageRepository = $normalizedRepository.ToLowerInvariant()

if ($version -notmatch '^\d+\.\d+\.\d+(?:[AB]|-dev)?$') {
    throw "VERSION must use MAJOR.MINOR.PATCH, optionally suffixed with A, B, or -dev"
}

$isDevVersion = $version -match '-dev$'
if (-not $isDevVersion -and [string]::IsNullOrWhiteSpace($forgejoToken)) {
    throw "FORGEJO_TOKEN is required in $PrivateEnvFile"
}

$registryHost = ($Registry.Trim() -replace '^https?://', '').TrimEnd('/')
$baseImage = "$registryHost/$imageRepository"
$channelTag = if (-not $isDevVersion) { Get-ChannelTag $version }
$releaseNotesPath = Join-Path $projectRoot ".changelog\$version.md"

if (-not (Test-Path (Join-Path $projectRoot "Dockerfile"))) {
    throw "Dockerfile not found in $projectRoot"
}

if (-not $isDevVersion) {
    $currentBranch = (git -C $projectRoot branch --show-current).Trim()
    if ($currentBranch -ne "main") {
        throw "Publishing releases must run from the main branch. Current branch: $currentBranch"
    }
}

$apiBase = "$($ForgejoUrl.TrimEnd('/'))/api/v1"
$headers = @{
    "Authorization" = "token $forgejoToken"
    "Accept"        = "application/json"
}
$encodedOwner = [uri]::EscapeDataString($repoOwner)
$encodedRepo = [uri]::EscapeDataString($repoName)

if (-not $isDevVersion) {
    if (-not $Force) {
        & git -C $projectRoot rev-parse -q --verify "refs/tags/$version" *> $null
        if ($LASTEXITCODE -eq 0) {
            throw "Git tag already exists locally: $version. Use -Force to replace it."
        }

        & git -C $projectRoot ls-remote --exit-code --tags origin "refs/tags/$version" *> $null
        if ($LASTEXITCODE -eq 0) {
            throw "Git tag already exists remotely: $version. Use -Force to replace it."
        }
    }

    Write-Host "Staging project changes..."
    & git -C $projectRoot add -A
    if ($LASTEXITCODE -ne 0) {
        throw "Staging project changes failed"
    }

    $status = git -C $projectRoot status --porcelain
    if (-not [string]::IsNullOrWhiteSpace($status)) {
        Write-Host "Creating release commit..."
        & git -C $projectRoot commit -m "release: $normalizedRepository $version"
        if ($LASTEXITCODE -ne 0) {
            throw "Creating release commit failed"
        }
    } else {
        Write-Host "No local changes to commit."
    }
}

Write-Host "Checking Docker Buildx..."
docker buildx version *> $null
if ($LASTEXITCODE -ne 0) {
    throw "Docker Buildx is not available. Install the Docker Buildx CLI plugin first."
}

Write-Host "Logging into container registry $registryHost..."
docker login $registryHost
if ($LASTEXITCODE -ne 0) {
    throw "Docker login failed for $registryHost"
}

if (-not $Force) {
    $versionImageReference = "${baseImage}:$version"
    if (Test-RemoteDockerImage $versionImageReference) {
        throw "Docker image tag already exists: $versionImageReference. Use -Force to replace it."
    }
}

$buildArgs = @(
    "--provenance=false",
    "--sbom=false",
    "--build-arg", "APP_VERSION=$version",
    "--tag", "${baseImage}:$version"
)
if (-not $isDevVersion) {
    $buildArgs += @("--tag", "${baseImage}:$channelTag")
}
$buildArgs += @(
    "--push",
    $projectRoot
)

Write-Host "Building and pushing Docker image tags..."
docker buildx build @buildArgs
if ($LASTEXITCODE -ne 0) {
    throw "Docker Buildx build/push failed with exit code $LASTEXITCODE"
}

if ($isDevVersion) {
    Write-Host "Development image published: ${baseImage}:$version"
    return
}

Write-Host "Pushing main..."
& git -C $projectRoot push origin "HEAD:main"
if ($LASTEXITCODE -ne 0) {
    throw "Pushing main failed"
}

Write-Host "Tagging and pushing $version..."
& git -C $projectRoot tag -f -a $version -m "Release $version"
if ($LASTEXITCODE -ne 0) {
    throw "Creating tag failed"
}
if ($Force) {
    & git -C $projectRoot push --force origin "refs/tags/$version"
} else {
    & git -C $projectRoot push origin "refs/tags/$version"
}
if ($LASTEXITCODE -ne 0) {
    throw "Pushing tag failed"
}

$releaseNotesText = ""
if (Test-Path $releaseNotesPath) {
    $releaseNotesText = [System.IO.File]::ReadAllText($releaseNotesPath, [System.Text.Encoding]::UTF8)
} else {
    Write-Host "No release notes found at $releaseNotesPath; creating release without a description." -ForegroundColor Yellow
}

$encodedTag = [uri]::EscapeDataString($version)
$releaseUrl = "$apiBase/repos/$encodedOwner/$encodedRepo/releases"
$tagReleaseUrl = "$releaseUrl/tags/$encodedTag"
$releaseObj = $null
try {
    $releaseObj = Invoke-ForgejoApi -Method Get -Uri $tagReleaseUrl -Headers $headers
    Write-Host "Forgejo release $version already exists. Tag: $($releaseObj.tag_name)"
}
catch {
    if ($_.Exception.Data["StatusCode"] -ne 404) {
        throw
    }

    Write-Host "Creating Forgejo release..."
    $createBody = @{
        tag_name   = "$version"
        name       = "$normalizedRepository $version"
        body       = $releaseNotesText
        draft      = $false
        prerelease = ($channelTag -ne "stable")
    }

    $releaseObj = Invoke-ForgejoApi -Method Post -Uri $releaseUrl -Headers $headers -Body $createBody
}

$releasePageUrl = if ($releaseObj -and $releaseObj.html_url) {
    $releaseObj.html_url
} else {
    "$($ForgejoUrl.TrimEnd('/'))/$normalizedRepository/releases/tag/$encodedTag"
}

Write-Host "Published $version successfully."
Write-Host "Project: $($ForgejoUrl.TrimEnd('/'))/$normalizedRepository"
Write-Host "Release URL: $releasePageUrl"
Write-Host "Container: ${baseImage}:$version"
Write-Host "Channel: ${baseImage}:$channelTag"