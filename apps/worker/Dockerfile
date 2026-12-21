# Build context: the repository root.
FROM node:24.15.0-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/worker/package.json apps/worker/
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY packages/db/package.json packages/db/

FROM manifests AS production
RUN pnpm install --frozen-lockfile --prod --filter "@shifts/worker..."

FROM manifests AS build
RUN pnpm install --frozen-lockfile --filter shifts --filter "@shifts/worker..."
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/worker apps/worker
RUN node node_modules/typescript/bin/tsc -b apps/worker

FROM production
ENV NODE_ENV=production
COPY --from=build /app/apps/worker/dist apps/worker/dist
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/packages/domain/dist packages/domain/dist
COPY --from=build /app/packages/db/dist packages/db/dist
# The migrator reads the SQL files next to the sources of the package.
COPY --from=build /app/packages/db/src/sql/migrations packages/db/src/sql/migrations
USER node
CMD ["node", "apps/worker/dist/index.js"]
