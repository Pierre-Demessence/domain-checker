# Dockerize domain-checker

Make the app runnable via Docker Desktop so `pnpm dev` is no longer required.

## Tasks

- [x] Enable Next.js `output: 'standalone'` for minimal runtime image
- [x] Add multi-stage `Dockerfile` (deps → builder → runner) on `node:22-alpine` with pnpm via corepack, non-root user
- [x] Add `.dockerignore`
- [x] Add `docker-compose.yml` exposing port 3001 with optional `.env.local`
- [x] Update `README.md` with Docker run instructions
- [x] Peer review
