FROM node:22-bookworm-slim
WORKDIR /app

COPY backend/package.json backend/package-lock.json ./backend/
RUN npm ci --prefix backend
COPY backend ./backend

COPY website/package.json website/package-lock.json ./website/
RUN npm ci --prefix website
COPY website ./website

ARG NEXT_PUBLIC_API_URL=same-origin
ARG NEXT_PUBLIC_SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
ARG NEXT_PUBLIC_ECO_TOKEN_ADDRESS=0x457ce8C8A9687d29bbb64A81590E817553A86Cab
ARG NEXT_PUBLIC_ECO_STAKING_ADDRESS=0xC7458bD357363e995Fcba142c705CD166b78e006
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SEPOLIA_RPC_URL=$NEXT_PUBLIC_SEPOLIA_RPC_URL
ENV NEXT_PUBLIC_ECO_TOKEN_ADDRESS=$NEXT_PUBLIC_ECO_TOKEN_ADDRESS
ENV NEXT_PUBLIC_ECO_STAKING_ADDRESS=$NEXT_PUBLIC_ECO_STAKING_ADDRESS
RUN npm run build --prefix website

COPY deploy/start.mjs ./deploy/start.mjs
ENV NODE_ENV=production
ENV PORT=10000
EXPOSE 10000
CMD ["node", "deploy/start.mjs"]
