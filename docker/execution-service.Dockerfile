FROM node:22-alpine

WORKDIR /app

# The service is private and needs the Docker CLI to talk to the host engine.
# Submitted programs still run as non-root users inside their own containers.
RUN apk add --no-cache docker-cli

COPY package.json package-lock.json ./
COPY apps/execution-service/package.json apps/execution-service/package.json
COPY packages/shared/package.json packages/shared/package.json

RUN npm ci --omit=dev --ignore-scripts

COPY apps/execution-service apps/execution-service
COPY packages/shared packages/shared

ENV NODE_ENV=production
EXPOSE 4001

CMD ["node", "apps/execution-service/src/server.js"]
