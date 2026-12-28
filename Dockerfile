FROM node:24-bookworm-slim
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/opt/browsers PLAYWRIGHT_CHANNEL=chromium
WORKDIR /app/server
COPY server/package*.json ./
COPY server/compat ./compat
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
RUN ./node_modules/.bin/playwright-core install --with-deps chromium && rm -rf /var/lib/apt/lists/*
COPY shared /app/shared
COPY server/src ./src
USER node
EXPOSE 10000
CMD ["node", "src/production.js"]
