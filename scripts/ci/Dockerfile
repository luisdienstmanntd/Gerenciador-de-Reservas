FROM node:24.23.0-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
WORKDIR /app
COPY package.json package-lock.json ./
RUN test "$(node -v)" = "v24.23.0" && test "$(npm -v)" = "11.21.3"     && npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ENV CI=true
USER node
