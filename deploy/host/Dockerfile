# The game server as it runs on the Docker host: login, update and game servers in one container. dist is built on
# the deploying Mac and shipped (the host's CPU has no AVX2, and nothing here needs a native module), so the image
# only installs the runtime dependencies. Saves, quest canon and quest staging are volumes (see compose.yaml).
FROM node:24-slim
WORKDIR /usr/src/app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY dist ./dist
COPY data ./data
COPY cache ./cache
COPY deploy/host/start.sh ./start.sh

EXPOSE 43594 43590
CMD ["./start.sh"]
