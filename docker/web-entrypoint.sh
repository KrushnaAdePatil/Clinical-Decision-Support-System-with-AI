#!/bin/sh
# Provision the PostgreSQL schema against DATABASE_URL, then start Next.js.
# DATABASE_URL is injected by docker compose (db service hostname).
set -e

echo "[pulmosight] provisioning database schema for: ${DATABASE_URL}"

# drizzle.config.json targets 127.0.0.1 (local dev); generate an ephemeral
# config bound to the runtime DATABASE_URL for the in-container push.
cat > ./drizzle.docker.config.json <<EOF
{
  "dialect": "postgresql",
  "schema": "./src/db/schema.ts",
  "dbCredentials": { "url": "${DATABASE_URL}" }
}
EOF

npx drizzle-kit push --force --config ./drizzle.docker.config.json
rm -f ./drizzle.docker.config.json

echo "[pulmosight] schema ready — knowledge base self-seeds on first request"
echo "[pulmosight] starting production server on http://0.0.0.0:3000"
exec npm run start
