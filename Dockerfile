FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html styles.css ./
COPY data ./data
COPY src ./src
COPY tests ./tests

RUN npm test

EXPOSE 3000

CMD ["npx", "serve", "-l", "tcp://0.0.0.0:3000", "."]
