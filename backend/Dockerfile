FROM temporalio/temporal:1.10.1 AS temporal

FROM node:24.13.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace backend --include=dev
COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/src backend/src
RUN npm run build --workspace backend && node backend/dist/src/bundle-workflows.js

FROM node:24.13.0-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=10000
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace backend --omit=dev
COPY --from=build /app/backend/dist backend/dist
COPY --from=temporal /usr/local/bin/temporal /usr/local/bin/temporal
COPY backend/start-container.sh backend/start-container.sh
USER node
EXPOSE 10000
CMD ["bash", "backend/start-container.sh"]
