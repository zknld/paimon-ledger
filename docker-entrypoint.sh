#!/bin/sh
set -eu

log() {
    printf '[Paimon Ledger] %s\n' "$1"
}

log 'Initializing production container.'
log 'Preparing persistent data directory: /app/data.'
mkdir -p /app/data /backup
chown -R nextjs:nodejs /app/data
chown nextjs:nodejs /backup
log 'Persistent data directory is ready.'
log 'Checking the application version before startup.'
gosu nextjs node /app/docker-version-check.cjs
log "Launching the production server on port ${PORT:-3000}."
exec gosu nextjs "$@"