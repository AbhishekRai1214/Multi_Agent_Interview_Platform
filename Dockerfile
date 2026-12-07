FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json index.html vite.config.js ./
COPY src ./src
COPY server ./server
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; \
    npm ci --cache /tmp/npm-cache && npm run build && rm -rf /tmp/npm-cache
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
