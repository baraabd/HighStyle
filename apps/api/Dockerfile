FROM node:24.21.0-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.32.1 --activate
COPY . .
# Missing lockfile is a release blocker, not a reason to install floating versions.
RUN test -f pnpm-lock.yaml && pnpm --filter @maison/api... install --frozen-lockfile
RUN DATABASE_URL=postgresql://unused@127.0.0.1:5432/unused pnpm --filter @maison/database exec prisma generate
RUN pnpm --filter @maison/contracts build && pnpm --filter @maison/database build && pnpm --filter @maison/api build
FROM node:24.21.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4100
COPY --from=build --chown=node:node /workspace /workspace
USER node
EXPOSE 4100
CMD ["node", "apps/api/dist/main.js"]
