# The game server as it runs on the Docker host: login, update and game servers in one container. dist is built on
# the deploying Mac and shipped, so swc never runs on the host (its CPU has no AVX2); the image installs only the
# runtime dependencies. One of those is native: canvas, which @runejs/filestore loads. Its install fetches a
# prebuilt binary where one exists and otherwise compiles against cairo and pango (generic x86-64, no AVX2 needed),
# hence the full node image and the libraries. Saves, quest canon and quest staging are volumes (see compose.yaml).
FROM node:24
WORKDIR /usr/src/app

RUN apt-get update \
    && apt-get install -y --no-install-recommends libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY dist ./dist
COPY data ./data
COPY cache ./cache
COPY deploy/host/start.sh ./start.sh

EXPOSE 43594 43590
CMD ["./start.sh"]
