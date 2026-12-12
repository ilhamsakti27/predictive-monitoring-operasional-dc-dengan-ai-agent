# EWS agent service: Node.js + Anthropic SDK + read-only PostgreSQL access. The n8n/ folder of the repository is
# mounted at /ews/n8n (read-only) at run time, so the agent uses the same knowledge files and Code-node logic as n8n.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production EWS_N8N_DIR=/ews/n8n
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
USER node
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8000/health > /dev/null || exit 1
CMD ["node", "src/server.js"]
