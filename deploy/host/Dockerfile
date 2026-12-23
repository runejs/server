# The game server as it runs on the Docker host: login, update and game servers in one container. dist is built on
# the deploying Mac and shipped, so swc never runs on the host (its CPU has no AVX2). Only the runtime dependencies
# are installed, in a build stage: one of them is native, canvas (which @runejs/filestore loads), and it fetches a
# prebuilt binary where one exists or compiles against cairo and pango (generic x86-64, no AVX2 needed). The
# runtime stage carries only the libraries canvas links, and runs as the unprivileged node user (uid 1000).
# Saves, quest canon and quest staging are volumes (see compose.yaml). The cache the update server serves is shipped in
# .cache/build, and checked, or built from the config in the image, when the container starts (start.sh).
FROM node:24.24 AS dependencies
WORKDIR /usr/src/app
RUN apt-get update \
    && apt-get install -y --no-install-recommends libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:24.24-slim
WORKDIR /usr/src/app
RUN apt-get update \
    && apt-get install -y --no-install-recommends libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=dependencies /usr/src/app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY dist ./dist
COPY data ./data
COPY cache ./cache
# Mods: their manifests, configs and imported cache data (their hooks are compiled into dist). Git mods
# (docs/MODS.md#remote-mods) are fetched by the deploy, where the credentials are, and copied in at their locked commits: the image never
# runs git, and the server only checks each checkout's HEAD against its lock.
COPY mods ./mods
COPY mods.lock.json ./
COPY .cache/mods ./.cache/mods
COPY deploy/host/start.sh ./start.sh
# The volumes mounted here are seeded from the image on first use, so they start out owned by node too.
RUN mkdir -p data/saves data/quests/dynamic .dq-staging .cache && chown -R node:node data .dq-staging .cache
# The client cache the deploy built with the host's settings. start.sh uses it when all it was made from is the same here
# (src/engine/cache/build-stamp.ts), and builds it as before when it is not, or is missing or broken.
COPY --chown=node:node .cache/build ./.cache/build
# Item ids are assigned where the registry is committed, never here: a write here would be lost on the next deploy
# while saves already hold the ids it handed out.
ENV RUNEJS_REGISTRY_READONLY=1
# A world that has not ticked for a minute ends its process, start.sh the container, and Docker starts it again.
ENV RUNEJS_RESTART_WHEN_STOPPED=1
USER node

EXPOSE 43594 43590
CMD ["./start.sh"]
