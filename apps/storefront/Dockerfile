FROM node:24.21.0-bookworm-slim AS build
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.32.1 --activate
COPY . .
RUN test -f pnpm-lock.yaml && pnpm --filter @maison/storefront... install --frozen-lockfile
RUN pnpm --filter @maison/contracts build && pnpm --filter @maison/storefront build
FROM nginx:1.28-alpine
COPY infra/nginx/spa.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/storefront/dist /usr/share/nginx/html
EXPOSE 8080
