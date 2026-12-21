FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY frontend ./frontend
COPY backend ./backend
COPY shared ./shared
COPY lib/category-emoji.json lib/budget-share-cents.mjs lib/budget-share-cents.d.mts ./lib/
COPY vite.config.mts tsconfig.json ./
RUN npm run build

FROM node:24-alpine
RUN apk add --no-cache poppler-utils tesseract-ocr tesseract-ocr-data-eng
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/public/dashboard-assets ./public/dashboard-assets
RUN mkdir -p data
EXPOSE 8080
CMD ["node", "server.js"]
