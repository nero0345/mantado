# syntax=docker/dockerfile:1
# Mantado (family-tasks): one container with API + web client.

# ---------- build the web client ----------
# The web client is the same for every platform: build it natively, not under emulation (D-151).
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/api-spec/package.json packages/api-spec/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @family-tasks/web

# ---------- runtime ----------
FROM node:26-alpine AS runtime
# Release version or commit, passed in by .github/workflows/image.yml (D-133).
ARG MANTADO_VERSION=dev
ENV NODE_ENV=production \
    MANTADO_VERSION=$MANTADO_VERSION \
    DATA_DIR=/data \
    WEB_DIR=/app/apps/web/dist \
    PORT=3000 \
    HOST=0.0.0.0
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/api-spec/package.json packages/api-spec/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
# Only the server's production dependencies (no build tools, no web libraries).
RUN npm ci --omit=dev --no-audit --no-fund --workspace=@family-tasks/server --include-workspace-root=false \
    && npm cache clean --force
# The server runs its TypeScript sources directly (Node type stripping), no build step.
COPY packages/shared/src packages/shared/src
# Read by the shared code at runtime: translations (D-115), the manta (D-117), the colour schemes (D-118),
# the help (D-139) and the shopping departments (D-157). docker.test.ts in packages/shared checks that nothing is missing here.
COPY packages/shared/i18n packages/shared/i18n
COPY packages/shared/manta packages/shared/manta
COPY packages/shared/themes packages/shared/themes
COPY packages/shared/help packages/shared/help
COPY packages/shared/shopping packages/shared/shopping
COPY packages/api-spec/openapi.yaml packages/api-spec/
COPY apps/server/src apps/server/src
COPY LICENSE ./
# Account rescue from the shell: docker exec mantado mantado-admin reset-password <name> (D-133).
COPY --chmod=755 apps/server/bin/mantado-admin /usr/local/bin/mantado-admin
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "apps/server/src/main.ts"]
