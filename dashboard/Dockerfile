# Stage 1: build the Vue app into static files.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: serve with nginx; /api is proxied to the n8n webhooks. openssl hashes the login password at start.
FROM nginx:1.29-alpine
RUN apk add --no-cache openssl && touch /etc/nginx/ews-auth.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/40-ews-auth.sh /docker-entrypoint.d/40-ews-auth.sh
RUN chmod +x /docker-entrypoint.d/40-ews-auth.sh
COPY --from=build /app/dist /usr/share/nginx/html
