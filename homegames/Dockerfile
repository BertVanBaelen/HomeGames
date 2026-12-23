# The build context is the root of the repository.
# Everything we install is plain JavaScript, so it is built once for both architectures.
FROM --platform=$BUILDPLATFORM node:26.15.0-alpine3.25 AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.ts tsconfig.json ./
COPY src src
RUN npm run build && npm prune --omit=dev

FROM node:26.15.0-alpine3.25
ARG VERSION=dev
LABEL io.hass.type="addon" \
      io.hass.version="${VERSION}" \
      org.opencontainers.image.title="HomeGames" \
      org.opencontainers.image.source="https://github.com/BertVanBaelen/HomeGames" \
      org.opencontainers.image.version="${VERSION}"
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production TZ=Europe/Brussels
WORKDIR /app
COPY --from=build /src/package.json ./
COPY --from=build /src/node_modules node_modules
COPY --from=build /src/dist dist
COPY --from=build /src/src/shared src/shared
COPY --from=build /src/src/server src/server
EXPOSE 8080
CMD ["node", "src/server/main.ts"]
