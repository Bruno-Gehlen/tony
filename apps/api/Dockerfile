# Build a partir da raiz do repositório: docker build -f apps/api/Dockerfile .
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @tony/api... install --frozen-lockfile
RUN pnpm --filter @tony/api build

FROM node:22-slim
RUN corepack enable
WORKDIR /repo
ENV NODE_ENV=production
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/api/package.json apps/api/package.json
RUN pnpm --filter @tony/api install --frozen-lockfile --prod
# Chromium headless (só o "shell") e as bibliotecas do sistema para o relatório PDF.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN pnpm --filter @tony/api exec playwright-core install --with-deps --only-shell chromium
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/api/drizzle apps/api/drizzle
WORKDIR /repo/apps/api
EXPOSE 3000
CMD ["node", "dist/server.js"]
