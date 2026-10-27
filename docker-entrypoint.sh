#!/bin/sh
set -eu

log() {
    printf '[Paimon Ledger] %s\n' "$1"
}

log 'Initializing production container.'
log 'Preparing persistent data directory: /app/data.'
mkdir -p /app/data
chown -R nextjs:nodejs /app/data
log 'Persistent data directory is ready.'
log "Launching the production server on port ${PORT:-3000}."
exec gosu nextjs "$@"