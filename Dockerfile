FROM node:22-bookworm-slim AS dependencies

WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml nx.json tsconfig.base.json ./
COPY apps/presence-lighting-service/package.json apps/presence-lighting-service/package.json
COPY libs/redx-ha/package.json libs/redx-ha/package.json
COPY libs/redx-presence-lighting/package.json libs/redx-presence-lighting/package.json
RUN pnpm install --frozen-lockfile

FROM dependencies AS runtime

WORKDIR /workspace
COPY . .
ENV NODE_ENV=production
EXPOSE 8787
CMD ["pnpm", "exec", "tsx", "apps/presence-lighting-service/src/main.ts"]
