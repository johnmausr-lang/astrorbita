FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
ADD --chown=node:node runtime.tar.gz ./
RUN mkdir /data && chown node:node /data
COPY --chown=node:node show.js server.js records.js questions.txt eras.txt extra.txt packs.txt ./
COPY --chown=node:node web/ ./web/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB=/data/scores.db
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server.js"]
