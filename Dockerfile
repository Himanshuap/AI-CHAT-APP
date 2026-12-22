# Stage 1: build the React app. Only its dist folder goes into the final image.
FROM node:22-alpine AS client

WORKDIR /client

COPY client/package*.json ./
RUN npm ci

COPY client ./
RUN npm run build

# Stage 2: the backend
FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY src ./src
COPY --from=client /client/dist ./client/dist

EXPOSE 5000

CMD ["node", "src/server.js"]