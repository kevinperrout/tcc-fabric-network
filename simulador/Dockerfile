FROM node:20-alpine AS build

WORKDIR /app

COPY simulador/package*.json ./simulador/
RUN cd simulador && npm install

COPY simulador/ ./simulador/
RUN cd simulador && npm run build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV API_URL=http://api:3000

COPY simulador/package*.json ./simulador/
RUN cd simulador && npm install --omit=dev

COPY --from=build /app/simulador/dist ./simulador/dist

CMD ["node", "simulador/dist/executar.js"]
