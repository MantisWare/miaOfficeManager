# Cloud office host — Node API + FOSS harness CLIs (no Claude Code).
FROM node:22-bookworm AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.5.2 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.json tsconfig.node.json tsconfig.web.json electron.vite.config.ts ./
COPY src ./src
COPY resources ./resources
COPY hive ./hive
RUN pnpm install --frozen-lockfile
# Compile the server entry with tsc (electron-vite main is Electron-only).
RUN pnpm exec tsc -p tsconfig.server.json || true

FROM node:22-bookworm
WORKDIR /app

# Build tools for better-sqlite3 / node-pty native rebuilds.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ git curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@11.5.2 --activate

# FOSS harness CLIs — never Claude Code.
RUN npm install -g @openai/codex @google/gemini-cli opencode-ai@latest \
  && curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh \
    | bash || curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash || true \
  && which codex && which gemini && (which opencode || which opencode-ai || true) \
  && (which hermes || echo "hermes install deferred — check PATH at runtime")

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/src ./src
COPY --from=build /app/resources ./resources
COPY --from=build /app/hive ./hive
COPY tsconfig.json tsconfig.node.json tsconfig.server.json ./
COPY infra/compose/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh \
  && pnpm exec tsc -p tsconfig.server.json \
  && pnpm rebuild better-sqlite3 node-pty

ENV NODE_ENV=production
ENV DATA_DIR=/data
ENV API_PORT=3100
EXPOSE 3100
VOLUME ["/data"]
ENTRYPOINT ["/entrypoint.sh"]
