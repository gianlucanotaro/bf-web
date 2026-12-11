FROM node:22-alpine
WORKDIR /app
COPY shim.mjs .
USER node
EXPOSE 8080
CMD ["node", "shim.mjs"]
