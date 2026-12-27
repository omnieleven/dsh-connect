FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node dist/assets.json dist/assets.json
COPY --chown=node:node dist/server.cjs server.cjs
USER node
ENV PORT=3000 BIND=0.0.0.0
EXPOSE 3000
CMD ["node","server.cjs"]
