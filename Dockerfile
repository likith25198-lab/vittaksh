# Multi-stage production build for Vittaksh 2026 Virtual Stock Exchange
# Works on Railway, Fly.io, Render (Docker), or any container host.

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/
RUN npm install --prefix server && npm install --prefix client

COPY server ./server
COPY client ./client
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY package.json ./
COPY server/package*.json ./server/
RUN npm install --omit=dev --prefix server

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 4000
CMD ["npm", "start"]
