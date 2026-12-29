# Uma imagem para tudo: app (padrão), worker, migrações e comandos de administração.
FROM node:24-alpine AS montagem
WORKDIR /montagem
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build && pnpm ferramentas:montar

FROM node:24-alpine
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=montagem /montagem/.next/standalone ./
COPY --from=montagem /montagem/.next/static ./.next/static
COPY --from=montagem /montagem/dist/ferramentas ./ferramentas
COPY --from=montagem /montagem/drizzle ./drizzle
USER node
EXPOSE 3000
CMD ["node", "server.js"]
