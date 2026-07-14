# Production image for the API, built to host the LaTeX (tectonic) compile
# service the MoM/report pipeline needs (D13). Render currently deploys this
# service via its native Node buildpack (see render.yaml, env: node) — that
# buildpack has no LaTeX engine, so texCompileService.ts falls back to a local
# pdflatex/tectonic binary that Render's Node environment does NOT provide.
#
# To actually run the compile pipeline in production, the Render service must
# be switched to `env: docker` pointing at this Dockerfile. That is a
# deploy-mechanism change to a live production service and is left as a manual
# step (Render dashboard -> service settings, or updating render.yaml) rather
# than something this build silently flips — verify a Docker deploy on a
# staging/preview service first.

FROM node:20-bookworm-slim AS base

# tectonic: a self-contained LaTeX engine (fetches packages on first use, then
# caches them) — avoids installing a multi-GB texlive distribution.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
    && curl --proto '=https' --tlsv1.2 -sSf https://drop-sh.fullyjustified.net | sh \
    && mv ./tectonic /usr/local/bin/tectonic \
    && apt-get purge -y curl gnupg \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 10000

CMD ["npm", "start"]
