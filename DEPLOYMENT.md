# Secure deployment

## Configure the password

Copy `.env.example` to `.env` and set a unique password with at least 16 characters. Generate a strong value instead of reusing another account password. `.env` is ignored by Git and Compose passes `APP_PASSWORD` to the container.

On PowerShell, generate 32 random bytes as a Base64 password with:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Start or update the app with:

```sh
docker compose -f docker-compose.yaml up -d
```

The app listens on `127.0.0.1:${HOST_PORT:-3000}` on the Docker host. Keep it behind an HTTPS reverse proxy; do not change the bind address to `0.0.0.0` on a WAN host.

For local development, authentication is bypassed only when `APP_PASSWORD` is unset. Set it in `.env.local` to exercise the login locally; any non-empty value is accepted in development. Production fails closed if the password is missing or shorter than 16 characters.

## Reverse proxy requirements

The app uses `X-Real-IP` as the login rate-limit key. The proxy must overwrite this header with the connecting client's address, not pass through a client-supplied value. For Nginx:

```nginx
location / {
	proxy_pass http://127.0.0.1:3000;
	proxy_http_version 1.1;
	proxy_set_header Host $host;
	proxy_set_header X-Real-IP $remote_addr;
	proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
	proxy_set_header X-Forwarded-Proto $scheme;
}
```

Only trust `X-Real-IP` when requests can reach the app through this proxy. Compose binds the app to loopback to prevent direct WAN access. In production, the session cookie is host-only, `HttpOnly`, `SameSite=Lax`, and `Secure`.

## Sessions and rate limiting

The first login attempt creates `data/.auth-session.key` with restrictive file permissions. Keep it and the SQLite database in the persistent `./data` mount; removing it invalidates existing sessions. Sessions last 12 hours and changing `APP_PASSWORD` invalidates them. Logging out clears the browser's session cookie.

Login failures are limited to five attempts per client IP per 15-minute window. Counters are stored in SQLite and survive container restarts. The password itself is not written to disk.

On Linux hosts, create the bind-mount directory with permissions for the container's `nextjs` user (UID 1001) before first start:

```sh
mkdir -p data
sudo chown 1001:1001 data
```
