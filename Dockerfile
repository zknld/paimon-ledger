FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN corepack enable

FROM base AS deps
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --package-import-method=copy

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN --mount=type=cache,target=/app/.next/cache pnpm exec tsc --noEmit
RUN --mount=type=cache,target=/app/.next/cache pnpm build

FROM base AS runner
ARG APP_VERSION=1.9.0
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV APP_VERSION=${APP_VERSION}
LABEL org.opencontainers.image.version=${APP_VERSION}

WORKDIR /app
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs \
  && apt-get update \
  && apt-get install -y --no-install-recommends gosu \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
RUN sqlite_package="$(find /app/node_modules/.pnpm -mindepth 1 -maxdepth 1 -type d -name 'better-sqlite3@*' -print -quit)" \
  && test -n "$sqlite_package" \
  && ln -s "$sqlite_package/node_modules/better-sqlite3" /app/node_modules/better-sqlite3 \
  && node -e "require('better-sqlite3')"
COPY --from=builder --chown=nextjs:nodejs /app/docker-version-check.cjs ./docker-version-check.cjs
COPY --chown=nextjs:nodejs SPARKLE.ENV ./SPARKLE.ENV
COPY --chown=nextjs:nodejs .changelog ./.changelog
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/

RUN rm -rf /app/data && install -d -o nextjs -g nodejs /app/data
VOLUME ["/app/data"]

USER root
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(async (response) => process.exit(response.ok && (await response.json()).status === 'ok' ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]