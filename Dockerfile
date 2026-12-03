FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY backend/package.json backend/package-lock.json ./backend/
COPY website/package.json website/package-lock.json ./website/
RUN npm ci --prefix backend --no-audit --no-fund \
  && npm ci --prefix website --no-audit --no-fund

FROM deps AS builder
COPY backend ./backend
COPY website ./website
ARG NEXT_PUBLIC_API_URL=same-origin
ARG NEXT_PUBLIC_SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
ARG NEXT_PUBLIC_ECO_TOKEN_ADDRESS=0x457ce8C8A9687d29bbb64A81590E817553A86Cab
ARG NEXT_PUBLIC_ECO_STAKING_ADDRESS=0xC7458bD357363e995Fcba142c705CD166b78e006
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SEPOLIA_RPC_URL=$NEXT_PUBLIC_SEPOLIA_RPC_URL
ENV NEXT_PUBLIC_ECO_TOKEN_ADDRESS=$NEXT_PUBLIC_ECO_TOKEN_ADDRESS
ENV NEXT_PUBLIC_ECO_STAKING_ADDRESS=$NEXT_PUBLIC_ECO_STAKING_ADDRESS
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV GENERATE_SOURCEMAP=false
ENV NODE_OPTIONS=--max-old-space-size=460
RUN npm run build --prefix website

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=10000
COPY --from=builder /app/backend ./backend
COPY --from=builder /app/website ./website
COPY deploy/start.mjs ./deploy/start.mjs
EXPOSE 10000
CMD ["node", "deploy/start.mjs"]