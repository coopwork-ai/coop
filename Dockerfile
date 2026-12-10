# Coop, self-hosted. Build:  docker build -t coop .
FROM node:22-bookworm-slim
LABEL io.modelcontextprotocol.server.name="io.github.coopwork-ai/coop" \
      org.opencontainers.image.source="https://github.com/coopwork-ai/coop" \
      org.opencontainers.image.description="Coop: shared workspace where several people work on one project, each with their own AI over MCP" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

# What your team's AIs can use inside a project: bash, git, Node 22, npm, Python 3.
RUN apt-get update && apt-get install -y --no-install-recommends \
      git python3 python3-pip ca-certificates curl unzip procps \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Headless Chromium for the screenshot tool (about 300 MB). Build with --build-arg SCREENSHOTS=0 to skip it.
ARG SCREENSHOTS=1
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN if [ "$SCREENSHOTS" = "1" ]; then npx playwright-core install --with-deps chromium-headless-shell && rm -rf /var/lib/apt/lists/*; fi

COPY . .
RUN mkdir -p /data && chown -R node:node /data
USER node

ENV NODE_ENV=production NODE_NO_WARNINGS=1 COOP_DATA=/data PORT=8080 PREVIEW_PORT=8081
VOLUME /data
EXPOSE 8080 8081
CMD ["node", "main.mjs"]
