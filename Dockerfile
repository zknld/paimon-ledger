# syntax=docker/dockerfile:1

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_HOME=/corepack \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN corepack enable

FROM base AS deps
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean \
 && apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* ./
RUN --mount=type=cache,id=corepack,target=/corepack \
    --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --package-import-method=copy

FROM base AS builder
COPY --link --from=deps /app/node_modules ./node_modules
COPY . .
RUN --mount=type=cache,id=next-cache,target=/app/.next/cache \
    pnpm exec tsc --noEmit \
 && pnpm build

FROM ${NODE_IMAGE} AS runner
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000

WORKDIR /app

RUN --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    apt-get update \
 && apt-get install -y --no-install-recommends gosu \
 && groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs

COPY --link --from=builder --chown=1001:1001 /app/public ./public
COPY --link --from=builder --chown=1001:1001 /app/.next/standalone ./
COPY --link --from=builder --chown=1001:1001 /app/.next/static ./.next/static

RUN sqlite_package="$(find /app/node_modules/.pnpm -mindepth 1 -maxdepth 1 -type d -name 'better-sqlite3@*' -print -quit)" \
  && test -n "$sqlite_package" \
  && ln -sfn "$sqlite_package/node_modules/better-sqlite3" /app/node_modules/better-sqlite3 \
  && node -e "require('better-sqlite3')" \
  && rm -rf /app/data \
  && install -d -o nextjs -g nodejs /app/data

COPY --link --chown=1001:1001 docker-version-check.cjs ./docker-version-check.cjs
COPY --link --chown=1001:1001 SPARKLE.ENV ./SPARKLE.ENV
COPY --link --chown=1001:1001 .changelog ./.changelog
COPY --link --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

VOLUME ["/app/data"]

USER root
EXPOSE 3000

ARG APP_VERSION=2.0.4
ARG GITHUB_REPOSITORY=zknld/paimon-ledger
ENV APP_VERSION=${APP_VERSION}
LABEL org.opencontainers.image.version=${APP_VERSION}
LABEL org.opencontainers.image.source="https://github.com/${GITHUB_REPOSITORY}"

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health', { signal: AbortSignal.timeout(4000) }).then(async (r) => process.exit(r.ok && (await r.json()).status === 'ok' ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]