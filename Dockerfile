# syntax=docker/dockerfile:1

# Bun is used to install deps because bun.lock is the project's source of truth
# (npm install hits an esbuild peer-dependency conflict with vite 8).
FROM oven/bun:1-alpine AS builder
WORKDIR /app

# Build-time frontend variables (baked into dist/)
ARG VITE_TURNSTILE_SITE_KEY=""
ARG VITE_GOOGLE_MAPS_API_KEY=""

ENV NODE_ENV=production \
    VITE_TURNSTILE_SITE_KEY=${VITE_TURNSTILE_SITE_KEY} \
    VITE_GOOGLE_MAPS_API_KEY=${VITE_GOOGLE_MAPS_API_KEY}

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build \
    && bunx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=server.bundle.js \
    && bun install --production --frozen-lockfile

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.bundle.js ./server.js

RUN mkdir -p /app/data && chown -R node:node /app/data

EXPOSE 3000
USER node

CMD ["node", "server.js"]
