# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY nest-cli.json tsconfig.json tsconfig.build.json typeorm.config.ts ./
COPY src ./src
RUN npm run build

# Development runs the HU-GC-09 Python simulator from this image.
FROM build AS development
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv \
 && rm -rf /var/lib/apt/lists/*
COPY scripts/requirements-hu-gc-09.txt ./scripts/
RUN python3 -m venv /opt/venv \
 && /opt/venv/bin/pip install --no-cache-dir -r scripts/requirements-hu-gc-09.txt
ENV PYTHON_EXECUTABLE=/opt/venv/bin/python

# Imagen de un solo uso para migraciones: necesita src/, typeorm.config.ts y ts-node.
FROM build AS migrator
CMD ["npm", "run", "migration:run"]

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# HU-GC-09: simulador Python lanzado por posiciones-espaciales.
COPY scripts/requirements-hu-gc-09.txt ./scripts/
RUN python3 -m venv /opt/venv \
 && /opt/venv/bin/pip install --no-cache-dir -r scripts/requirements-hu-gc-09.txt
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY scripts ./scripts
ENV PYTHON_EXECUTABLE=/opt/venv/bin/python
USER node
EXPOSE 3030
CMD ["node", "dist/main.js"]
