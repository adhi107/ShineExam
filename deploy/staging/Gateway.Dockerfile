FROM node:22-alpine AS frontend
WORKDIR /source
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ENV GENERATE_SOURCEMAP=false REACT_APP_API_BASE_URL=
RUN npm run build
FROM caddy:2-alpine
COPY --from=frontend /source/build /srv
COPY deploy/staging/Caddyfile /etc/caddy/Caddyfile
