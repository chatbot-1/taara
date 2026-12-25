FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production WEB_DIR=/app/web DATABASE_PATH=/data/taara.db
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
RUN npm ci --omit=dev -w @taara/server -w @taara/core && npm cache clean --force
COPY packages/core packages/core
COPY apps/server apps/server
COPY --from=build /app/apps/mobile/dist web
RUN mkdir /data && chown node /data
USER node
WORKDIR /app/apps/server
VOLUME /data
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch('http://localhost:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Node runs directly, so it hears the stop signal and closes the database properly.
CMD ["node", "--import", "tsx", "src/index.ts"]
