
FROM node:22-bookworm-slim

# Install LibreOffice for PPTX-to-PDF conversion
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

ENV NODE_ENV=production
ENV LIBREOFFICE_PATH=/usr/bin/soffice

EXPOSE 5000

CMD ["npm", "start"]
