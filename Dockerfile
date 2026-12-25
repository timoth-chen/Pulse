FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY frontend ./frontend
COPY backend ./backend
COPY shared ./shared
COPY public/index.html ./public/index.html
COPY vite.config.mts tsconfig.json ./
RUN npm run build

FROM node:24-alpine
RUN apk add --no-cache poppler-utils tesseract-ocr tesseract-ocr-data-eng
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY backend/src ./backend/src
COPY shared ./shared
COPY frontend/public ./frontend/public
COPY public/index.html public/manifest.webmanifest public/sw.js ./public/
COPY scripts/check-import-tools.js scripts/payroll-extract.swift ./scripts/
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/public/dashboard-assets ./public/dashboard-assets
RUN mkdir -p data
ARG PULSE_BUILD_REVISION
ENV PULSE_BUILD_REVISION=${PULSE_BUILD_REVISION}
LABEL org.opencontainers.image.revision=${PULSE_BUILD_REVISION}
EXPOSE 8080
CMD ["node", "server.js"]
