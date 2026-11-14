FROM node:22-alpine AS build

WORKDIR /app

# Instala dependencias e compila o TypeScript
COPY api/package*.json ./api/
RUN cd api && npm install

COPY api/ ./api/
RUN cd api && npm run build

# Imagem de producao enxuta
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY api/package*.json ./api/
RUN cd api && npm install --omit=dev

COPY --from=build /app/api/dist ./api/dist
COPY portal/ ./portal/

EXPOSE 3000

CMD ["node", "api/dist/servidor.js"]
