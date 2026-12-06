FROM node:24-bookworm-slim AS dependencies

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev

FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production

COPY --from=dependencies /app/node_modules ./node_modules
COPY app.js ./app.js
COPY src ./src
COPY public ./public

EXPOSE 3000

CMD ["npm", "start"]
