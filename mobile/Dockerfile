FROM node:22-alpine AS builder
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.32.0 --activate
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY shared ./shared
COPY mobile ./mobile
COPY server/saas-basics-module-real-estate/src/main/resources/real-estate-navigation.json ./server/saas-basics-module-real-estate/src/main/resources/real-estate-navigation.json
RUN pnpm install --frozen-lockfile --filter @saas-basics/mobile...
RUN pnpm --dir mobile run build:h5

FROM nginx:1.27-alpine
COPY mobile/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/mobile/dist/h5 /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
