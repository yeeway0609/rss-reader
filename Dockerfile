FROM node:24-alpine AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY web/package.json web/
COPY server/package.json server/
RUN pnpm install --frozen-lockfile
COPY web web
RUN pnpm --filter web build

FROM node:24-alpine
ENV NODE_ENV=production COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# tzdata：alpine 沒有時區資料，少了它 TZ=Asia/Taipei 會默默退回 UTC，備份排程會晚 8 小時
RUN apk add --no-cache tzdata && corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --prod --filter server
COPY server/src server/src
COPY scripts scripts
COPY --from=build /app/web/dist web/dist
EXPOSE 3456
CMD ["node", "server/src/index.js"]
