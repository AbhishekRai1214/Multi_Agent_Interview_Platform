FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then \
      NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca npm ci; \
    else npm ci; fi
COPY index.html vite.config.js ./
COPY src ./src
COPY server ./server
RUN npm run build
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
