FROM node:24-bookworm-slim
RUN apt-get update +  && apt-get install -y --no-install-recommends ca-certificates openssl +  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node prisma ./prisma
RUN npm ci --include=dev --no-audit --no-fund
COPY --chown=node:node next.config.ts next-env.d.ts tsconfig.json postcss.config.mjs tailwind.config.ts ./
COPY --chown=node:node public ./public
COPY --chown=node:node src ./src
# No real database credentials are available at build time.
RUN DATABASE_URL=postgresql://unused:unused@127.0.0.1:1/build_only NEXT_TELEMETRY_DISABLED=1 npm run build
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 REAL_CLIENT_PILOT=0 DEMO_ONLY_DEPLOYMENT=0
EXPOSE 3000
CMD ["npm", "run", "start", "--", "--hostname", "0.0.0.0"]
