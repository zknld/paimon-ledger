param(
    [string]$EnvFile = "SPARKLE.ENV",
    [string]$PrivateEnvFile = "private\SPARKLE.PRIVATE.ENV",
    [string]$ForgejoUrl = "https://git.sparklebox.net",
    [string]$GitHubApiUrl = "https://api.github.com",
    [string]$GitHubRemote = "github",
    [string]$Registry = "git.sparklebox.net",
    [string]$GitHubRegistry = "ghcr.io",
    [switch]$SkipGitHub,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

# Garantiza TLS 1.2 en Windows PowerShell 5.1 sin degradar versiones superiores
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$projectRoot = $PSScriptRoot
$envPath = Join-Path $projectRoot $EnvFile
$privateEnvPath = Join-Path $projectRoot $PrivateEnvFile

function Read-EnvFile {
    param([string]$path)

    $values = @{}
    if (-not (Test-Path $path)) {
        return $values
    }

    Get-Content $path -Encoding UTF8 | ForEach-Object {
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

function Normalize-GitRepoUrl {
    param([string]$Url)

    $clean = $Url.Trim().TrimEnd('/')
    $clean = $clean -replace '\.git$', ''
    if ($clean -match '^git@github\.com:(.+)$') {
        return "github.com/$($Matches[1].ToLowerInvariant())"
    }
    if ($clean -match '^ssh://git@github\.com(?::\d+)?/(.+)$') {
        return "github.com/$($Matches[1].ToLowerInvariant())"
    }
    if ($clean -match '^https?://(?:[^@/]+@)?github\.com/(.+)$') {
        return "github.com/$($Matches[1].ToLowerInvariant())"
    }
    return $clean.ToLowerInvariant()
}

function Test-RemoteGitTag {
    param(
        [string]$RepoPath,
        [string]$RemoteTarget,
        [string]$TagName,
        [string]$Label
    )

    & git -C $RepoPath ls-remote --exit-code --tags $RemoteTarget "refs/tags/$TagName" *> $null
    if ($LASTEXITCODE -eq 0) {
        return $true
    }
    if ($LASTEXITCODE -eq 2) {
        return $false
    }
    throw "No se pudo consultar tags en $Label ($RemoteTarget). Exit code: $LASTEXITCODE. Revisa SSH/acceso."
}

function Invoke-GitApi {
    param(
        [string]$ServiceName,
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
                "$ServiceName API request failed $statusText at $Uri`: $details"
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
$githubRepositoryRaw = $publicSettings["GITHUB_REPO"]
$forgejoToken = $privateSettings["FORGEJO_TOKEN"]
$githubToken = $privateSettings["GITHUB_TOKEN"]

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

if ([string]::IsNullOrWhiteSpace($githubRepositoryRaw)) {
    $githubRepositoryRaw = $normalizedRepository
}
$ghRepoParts = $githubRepositoryRaw.Trim('/') -split '/'
if ($ghRepoParts.Count -ne 2 -or [string]::IsNullOrWhiteSpace($ghRepoParts[0]) -or [string]::IsNullOrWhiteSpace($ghRepoParts[1])) {
    throw "GITHUB_REPO in $EnvFile must use the format 'owner/repo' (got '$githubRepositoryRaw')"
}

$githubOwner = $ghRepoParts[0]
$githubRepoName = $ghRepoParts[1]
$githubRepository = "$githubOwner/$githubRepoName"
$githubImageRepository = $githubRepository.ToLowerInvariant()

if ($version -notmatch '^\d+\.\d+\.\d+(?:[AB]|-dev)?$') {
    throw "VERSION must use MAJOR.MINOR.PATCH, optionally suffixed with A, B, or -dev"
}

$isDevVersion = $version -match '-dev$'
$publishGitHubRegistry = -not $SkipGitHub -and (
    -not $isDevVersion -or -not [string]::IsNullOrWhiteSpace($githubToken)
)
if ($isDevVersion -and -not $SkipGitHub -and -not $publishGitHubRegistry) {
    Write-Warning "Omitiendo GitHub Container Registry para la versión de desarrollo: GITHUB_TOKEN no está configurado."
}

if (-not $isDevVersion) {
    if ([string]::IsNullOrWhiteSpace($forgejoToken)) {
        throw "FORGEJO_TOKEN is required in $PrivateEnvFile"
    }
    if (-not $SkipGitHub -and [string]::IsNullOrWhiteSpace($githubToken)) {
        throw "GITHUB_TOKEN is required in $PrivateEnvFile (o usa -SkipGitHub para omitir GitHub)"
    }
}

$registryHost = ($Registry.Trim() -replace '^https?://', '').TrimEnd('/')
if ([string]::IsNullOrWhiteSpace($GitHubRegistry)) {
    throw "GitHubRegistry must be a non-empty registry host"
}
$githubRegistryHost = ($GitHubRegistry.Trim() -replace '^https?://', '').TrimEnd('/')
if ([string]::IsNullOrWhiteSpace($githubRegistryHost)) {
    throw "GitHubRegistry must be a non-empty registry host"
}
$baseImage = "$registryHost/$imageRepository"
$githubBaseImage = "$githubRegistryHost/$githubImageRepository"
$channelTag = if (-not $isDevVersion) { Get-ChannelTag $version }
$releaseNotesPath = Join-Path $projectRoot ".changelog\$version.md"

if (-not (Test-Path (Join-Path $projectRoot "Dockerfile"))) {
    throw "Dockerfile not found in $projectRoot"
}

$forgejoFetchUrl = ""
$githubPushTarget = ""
$originAlreadyPushesGitHub = $false
$forgejoPushTarget = "origin"

if (-not $isDevVersion) {
    $currentBranch = (git -C $projectRoot branch --show-current).Trim()
    if ($currentBranch -ne "main") {
        throw "Publishing releases must run from the main branch. Current branch: $currentBranch"
    }

    # Proteccion anti-fugas de SPARKLE.PRIVATE.ENV
    if ($privateEnvPath.StartsWith($projectRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        $privateRelative = $privateEnvPath.Substring($projectRoot.Length).TrimStart('\', '/') -replace '\\', '/'
        & git -C $projectRoot ls-files --error-unmatch -- "$privateRelative" *> $null
        if ($LASTEXITCODE -eq 0) {
            throw "SECURITY ABORT: '$privateRelative' esta trackeado en Git. Quitalo del indice antes de continuar."
        }
        if (Test-Path $privateEnvPath) {
            & git -C $projectRoot check-ignore -q -- "$privateRelative" *> $null
            if ($LASTEXITCODE -ne 0) {
                throw "SECURITY ABORT: '$privateRelative' no esta ignorado por .gitignore. Añadelo antes de ejecutar 'git add -A'."
            }
        }
    }

    # Deteccion de remotos para evitar doble push a GitHub
    $existingRemotes = @(git -C $projectRoot remote | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    if ($existingRemotes -notcontains "origin") {
        throw "No existe el remoto 'origin' en este repositorio."
    }

    $forgejoFetchUrl = (git -C $projectRoot remote get-url origin).Trim()
    $originPushUrls = @(git -C $projectRoot remote get-url --all --push origin | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    $normalizedOriginPushUrls = @($originPushUrls | ForEach-Object { Normalize-GitRepoUrl $_ })

    $hasGitHubRemote = $existingRemotes -contains $GitHubRemote
    if ($hasGitHubRemote) {
        $githubPushTarget = $GitHubRemote
        $githubUrlForCheck = (git -C $projectRoot remote get-url --push $GitHubRemote | Select-Object -First 1).Trim()
    } else {
        $githubPushTarget = "git@github.com:$githubRepository.git"
        $githubUrlForCheck = $githubPushTarget
    }

    $normalizedGitHubTarget = Normalize-GitRepoUrl $githubUrlForCheck
    $originAlreadyPushesGitHub = $normalizedOriginPushUrls -contains $normalizedGitHubTarget

    if ($SkipGitHub -and $originAlreadyPushesGitHub) {
        Write-Warning "El remoto 'origin' incluye GitHub como URL de push; se usara la URL de fetch de Forgejo para no empujar a GitHub."
        $forgejoPushTarget = $forgejoFetchUrl
    }

    # Validacion temprana de tags antes de compilar Docker o commitear
    if (-not $Force) {
        & git -C $projectRoot rev-parse -q --verify "refs/tags/$version" *> $null
        if ($LASTEXITCODE -eq 0) {
            throw "Git tag already exists locally: $version. Use -Force to replace it."
        }

        if (Test-RemoteGitTag -RepoPath $projectRoot -RemoteTarget $forgejoFetchUrl -TagName $version -Label "Forgejo") {
            throw "Git tag already exists on Forgejo: $version. Use -Force to replace it."
        }

        if (-not $SkipGitHub) {
            if (Test-RemoteGitTag -RepoPath $projectRoot -RemoteTarget $githubPushTarget -TagName $version -Label "GitHub") {
                throw "Git tag already exists on GitHub: $version. Use -Force to replace it."
            }
        }
    }

    Write-Host "Staging project changes..."
    & git -C $projectRoot add -A
    if ($LASTEXITCODE -ne 0) {
        throw "Staging project changes failed"
    }

    $privateFileName = [System.IO.Path]::GetFileName($privateEnvPath)
    $stagedFiles = @(git -C $projectRoot diff --cached --name-only)
    $leakedFiles = @($stagedFiles | Where-Object { [System.IO.Path]::GetFileName($_) -ieq $privateFileName })
    if ($leakedFiles.Count -gt 0) {
        & git -C $projectRoot reset *> $null
        throw "SECURITY ABORT: Se detecto '$($leakedFiles -join ', ')' en el stage. Revisa tu .gitignore."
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

# =========================================================
#  DOCKER (FORGEJO REGISTRY + GITHUB CONTAINER REGISTRY)
# =========================================================
Write-Host "Checking Docker Buildx..."
docker buildx version *> $null
if ($LASTEXITCODE -ne 0) {
    throw "Docker Buildx is not available. Install the Docker Buildx CLI plugin first."
}

Write-Host "Logging into Forgejo container registry $registryHost..."
docker login $registryHost
if ($LASTEXITCODE -ne 0) {
    throw "Docker login failed for $registryHost"
}

if ($publishGitHubRegistry) {
    Write-Host "Logging into GitHub Container Registry $githubRegistryHost..."
    $githubToken | docker login $githubRegistryHost --username $githubOwner --password-stdin
    if ($LASTEXITCODE -ne 0) {
        throw "Docker login failed for GitHub Container Registry $githubRegistryHost"
    }
}

if (-not $Force) {
    $versionImageReference = "${baseImage}:$version"
    if (Test-RemoteDockerImage $versionImageReference) {
        throw "Docker image tag already exists: $versionImageReference. Use -Force to replace it."
    }
    if ($publishGitHubRegistry) {
        $githubVersionImageReference = "${githubBaseImage}:$version"
        if (Test-RemoteDockerImage $githubVersionImageReference) {
            throw "Docker image tag already exists: $githubVersionImageReference. Use -Force to replace it."
        }
    }
}

$buildArgs = @(
    "--provenance=false",
    "--sbom=false",
    "--build-arg", "APP_VERSION=$version",
    "--build-arg", "GITHUB_REPOSITORY=$githubRepository"
)
$imageTags = @("${baseImage}:$version")
if (-not $isDevVersion) {
    $imageTags += "${baseImage}:$channelTag"
}
if ($publishGitHubRegistry) {
    $imageTags += "${githubBaseImage}:$version"
    if (-not $isDevVersion) {
        $imageTags += "${githubBaseImage}:$channelTag"
    }
}
foreach ($imageTag in $imageTags) {
    $buildArgs += @("--tag", $imageTag)
}
$buildArgs += @(
    "--push",
    $projectRoot
)

if ($publishGitHubRegistry) {
    Write-Host "Building and pushing Docker image tags to Forgejo ($registryHost) and GitHub Container Registry ($githubRegistryHost)..."
} else {
    Write-Host "Building and pushing Docker image tags to Forgejo registry ($registryHost)..."
}
docker buildx build @buildArgs
if ($LASTEXITCODE -ne 0) {
    throw "Docker Buildx build/push failed with exit code $LASTEXITCODE"
}

if ($isDevVersion) {
    Write-Host "Development image published to Forgejo: ${baseImage}:$version"
    if ($publishGitHubRegistry) {
        Write-Host "Development image published to GitHub Container Registry: ${githubBaseImage}:$version"
    }
    return
}

# =========================================================
#  GIT PUSH (FORGEJO + GITHUB)
# =========================================================
if ($originAlreadyPushesGitHub -and -not $SkipGitHub) {
    Write-Host "Pushing main to Forgejo and GitHub via 'origin'..."
} else {
    Write-Host "Pushing main to Forgejo..."
}
& git -C $projectRoot push $forgejoPushTarget "HEAD:main"
if ($LASTEXITCODE -ne 0) {
    throw "Pushing main to $forgejoPushTarget failed"
}

if (-not $SkipGitHub -and -not $originAlreadyPushesGitHub) {
    Write-Host "Pushing main to GitHub ($githubPushTarget)..."
    & git -C $projectRoot push $githubPushTarget "HEAD:main"
    if ($LASTEXITCODE -ne 0) {
        throw "Pushing main to GitHub failed"
    }
}

Write-Host "Creating annotated tag $version..."
& git -C $projectRoot tag -f -a $version -m "Release $version"
if ($LASTEXITCODE -ne 0) {
    throw "Creating tag failed"
}

$tagPushArgs = @("-C", $projectRoot, "push")
if ($Force) {
    $tagPushArgs += "--force"
}

if ($originAlreadyPushesGitHub -and -not $SkipGitHub) {
    Write-Host "Pushing tag $version to Forgejo and GitHub via 'origin'..."
} else {
    Write-Host "Pushing tag $version to Forgejo..."
}
& git @tagPushArgs $forgejoPushTarget "refs/tags/$version"
if ($LASTEXITCODE -ne 0) {
    throw "Pushing tag to $forgejoPushTarget failed"
}

if (-not $SkipGitHub -and -not $originAlreadyPushesGitHub) {
    Write-Host "Pushing tag $version to GitHub ($githubPushTarget)..."
    & git @tagPushArgs $githubPushTarget "refs/tags/$version"
    if ($LASTEXITCODE -ne 0) {
        throw "Pushing tag to GitHub failed"
    }
}

# =========================================================
#  RELEASE NOTES
# =========================================================
$releaseNotesText = ""
if (Test-Path $releaseNotesPath) {
    $releaseNotesText = [System.IO.File]::ReadAllText($releaseNotesPath, [System.Text.Encoding]::UTF8)
} else {
    Write-Host "No release notes found at $releaseNotesPath; creating releases without a description." -ForegroundColor Yellow
}

$encodedTag = [uri]::EscapeDataString($version)

# =========================================================
#  FORGEJO RELEASE
# =========================================================
$forgejoApiBase = "$($ForgejoUrl.TrimEnd('/'))/api/v1"
$forgejoHeaders = @{
    "Authorization" = "token $forgejoToken"
    "Accept"        = "application/json"
}
$encodedOwner = [uri]::EscapeDataString($repoOwner)
$encodedRepo = [uri]::EscapeDataString($repoName)
$forgejoReleaseUrl = "$forgejoApiBase/repos/$encodedOwner/$encodedRepo/releases"
$forgejoTagReleaseUrl = "$forgejoReleaseUrl/tags/$encodedTag"
$forgejoReleaseBody = @{
    tag_name   = "$version"
    name       = "$normalizedRepository $version"
    body       = $releaseNotesText
    draft      = $false
    prerelease = ($channelTag -ne "stable")
}

$forgejoReleaseObj = $null
try {
    $forgejoReleaseObj = Invoke-GitApi -ServiceName "Forgejo" -Method Get -Uri $forgejoTagReleaseUrl -Headers $forgejoHeaders
    if ($Force -and $forgejoReleaseObj.id) {
        Write-Host "Updating existing Forgejo release $version..."
        $forgejoUpdateBody = @{
            name       = $forgejoReleaseBody.name
            body       = $forgejoReleaseBody.body
            draft      = $forgejoReleaseBody.draft
            prerelease = $forgejoReleaseBody.prerelease
        }
        $forgejoReleaseObj = Invoke-GitApi -ServiceName "Forgejo" -Method Patch -Uri "$forgejoReleaseUrl/$($forgejoReleaseObj.id)" -Headers $forgejoHeaders -Body $forgejoUpdateBody
    } else {
        Write-Host "Forgejo release $version already exists. Tag: $($forgejoReleaseObj.tag_name)"
    }
}
catch {
    if ($_.Exception.Data["StatusCode"] -ne 404) {
        throw
    }

    Write-Host "Creating Forgejo release..."
    $forgejoReleaseObj = Invoke-GitApi -ServiceName "Forgejo" -Method Post -Uri $forgejoReleaseUrl -Headers $forgejoHeaders -Body $forgejoReleaseBody
}

$forgejoReleasePageUrl = if ($forgejoReleaseObj -and $forgejoReleaseObj.html_url) {
    $forgejoReleaseObj.html_url
} else {
    "$($ForgejoUrl.TrimEnd('/'))/$normalizedRepository/releases/tag/$encodedTag"
}

# =========================================================
#  GITHUB RELEASE (SIN DOCKER)
# =========================================================
$githubReleasePageUrl = $null
if (-not $SkipGitHub) {
    $githubApiBase = $GitHubApiUrl.TrimEnd('/')
    $githubHeaders = @{
        "Authorization"        = "Bearer $githubToken"
        "Accept"               = "application/vnd.github+json"
        "X-GitHub-Api-Version" = "2026-03-10"
        "User-Agent"           = "SparkleReleaseScript/1.0"
    }
    $encodedGhOwner = [uri]::EscapeDataString($githubOwner)
    $encodedGhRepo = [uri]::EscapeDataString($githubRepoName)
    $githubReleaseUrl = "$githubApiBase/repos/$encodedGhOwner/$encodedGhRepo/releases"
    $githubTagReleaseUrl = "$githubReleaseUrl/tags/$encodedTag"
    $githubMakeLatest = if ($channelTag -eq "stable") { "true" } else { "false" }
    $githubReleaseBody = @{
        tag_name    = "$version"
        name        = "$githubRepository $version"
        body        = $releaseNotesText
        draft       = $false
        prerelease  = ($channelTag -ne "stable")
        make_latest = $githubMakeLatest
    }

    $githubReleaseObj = $null
    try {
        $githubReleaseObj = Invoke-GitApi -ServiceName "GitHub" -Method Get -Uri $githubTagReleaseUrl -Headers $githubHeaders
        if ($Force -and $githubReleaseObj.id) {
            Write-Host "Updating existing GitHub release $version..."
            $githubUpdateBody = @{
                name        = $githubReleaseBody.name
                body        = $githubReleaseBody.body
                draft       = $githubReleaseBody.draft
                prerelease  = $githubReleaseBody.prerelease
                make_latest = $githubReleaseBody.make_latest
            }
            $githubReleaseObj = Invoke-GitApi -ServiceName "GitHub" -Method Patch -Uri "$githubReleaseUrl/$($githubReleaseObj.id)" -Headers $githubHeaders -Body $githubUpdateBody
        } else {
            Write-Host "GitHub release $version already exists. Tag: $($githubReleaseObj.tag_name)"
        }
    }
    catch {
        if ($_.Exception.Data["StatusCode"] -ne 404) {
            throw
        }

        Write-Host "Creating GitHub release..."
        $githubReleaseObj = Invoke-GitApi -ServiceName "GitHub" -Method Post -Uri $githubReleaseUrl -Headers $githubHeaders -Body $githubReleaseBody
    }

    $githubReleasePageUrl = if ($githubReleaseObj -and $githubReleaseObj.html_url) {
        $githubReleaseObj.html_url
    } else {
        "https://github.com/$githubRepository/releases/tag/$encodedTag"
    }
}

Write-Host ""
Write-Host "Published $version successfully."
Write-Host "Forgejo project: $($ForgejoUrl.TrimEnd('/'))/$normalizedRepository"
Write-Host "Forgejo release: $forgejoReleasePageUrl"
Write-Host "Forgejo container: ${baseImage}:$version"
Write-Host "Forgejo channel: ${baseImage}:$channelTag"
if ($publishGitHubRegistry) {
    Write-Host "GitHub container: ${githubBaseImage}:$version"
    Write-Host "GitHub channel: ${githubBaseImage}:$channelTag"
}
if (-not $SkipGitHub) {
    Write-Host "GitHub project: https://github.com/$githubRepository"
    Write-Host "GitHub release: $githubReleasePageUrl"
}