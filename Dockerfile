# The app's image, the same in local and cloud modes: the variables choose the mode when it runs.
# Build and run it with Docker Compose, as in "Running with Docker" in the README.

# Debian and not Alpine: sharp's prebuilt binaries for glibc are the ones tested the most.
ARG NODE_IMAGE=node:22-bookworm-slim

# Every dependency, development ones included: the build and the migrations need them.
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Applies the migrations and exits. Docker Compose runs it before the app.
# Only the Prisma CLI, at the versions in package.json: every dependency would take 1.3 GB.
FROM ${NODE_IMAGE} AS migrate
WORKDIR /app
COPY package.json /tmp/app-package.json
RUN node -e "const { dependencies, devDependencies } = require('/tmp/app-package.json'); \
      const all = { ...dependencies, ...devDependencies }; \
      const pick = { prisma: all.prisma, dotenv: all.dotenv }; \
      require('fs').writeFileSync('package.json', JSON.stringify({ private: true, dependencies: pick }));" \
 && npm install --no-audit --no-fund \
 && npm cache clean --force
COPY prisma.config.ts ./
COPY prisma ./prisma
CMD ["npx", "prisma", "migrate", "deploy"]

FROM deps AS builder
COPY . .
RUN npx prisma generate
# src/lib/env.ts checks the variables as soon as a module loads, and the build loads them all.
# No value is kept in the output, since every page that reads one is rendered on each request,
# so these placeholders only let the build run. The real values come when the container starts.
RUN DEPLOY_MODE=local \
    PUBLIC_URL=http://localhost:3000 \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    S3_REGION=build \
    S3_BUCKET=build \
    S3_ACCESS_KEY_ID=build \
    S3_SECRET_ACCESS_KEY=build \
    ADMIN_SETUP_CODE=build-placeholder-never-used-at-run-time \
    npm run build
# The standalone server only serves these folders when they sit next to it.
RUN mkdir -p public \
 && cp -r public .next/standalone/ \
 && cp -r .next/static .next/standalone/.next/

# Only what `next build` traced: no development dependencies and no source code.
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    APP_PROCESSES=auto
COPY --from=builder --chown=node:node /app/.next/standalone ./
# Starts APP_PROCESSES copies of server.js on the same port: one process uses one core.
COPY --chown=node:node docker/cluster.cjs ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://localhost:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "cluster.cjs"]
