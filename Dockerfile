# syntax=docker/dockerfile:1
# PulmoSight CDSS — web viewer + BFF (Next.js production image)

FROM node:22-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Reproducible dependency install (includes devDependencies: required for the
# production build and for drizzle-kit schema provisioning at container start)
COPY package.json package-lock.json ./
RUN npm ci

# Application source (images, engine, services metadata live in-repo)
COPY . .
RUN npm run build

COPY docker/web-entrypoint.sh /usr/local/bin/web-entrypoint.sh
RUN chmod +x /usr/local/bin/web-entrypoint.sh

EXPOSE 3000
CMD ["web-entrypoint.sh"]
