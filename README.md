# FitMindFlows — Gym Platform

Dynamic gym website + member portal + admin/staff panel with RBAC.
Full requirements and API contract: [SPEC.md](SPEC.md).

| Layer | Tech |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 (async), Alembic, PostgreSQL 16, Redis 7 |
| Frontend | Next.js 15 (App Router, ISR), TypeScript, Tailwind |
| Surfaces | Public site `/`, member portal `/account`, admin + staff panel `/admin` |

## Quick start
```bash
cp .env.example .env                 # fill in the [YOU] keys (all optional in dev)
cp .env.example frontend/.env.local  # frontend reads NEXT_PUBLIC_* from here
docker compose up -d                 # Postgres + Redis

cd backend
python -m venv .venv && .venv\Scripts\activate    # source .venv/bin/activate on mac/linux
pip install -r requirements.txt
alembic upgrade head
python -m app.seed                   # roles, super-admin, sample content
uvicorn app.main:app --reload        # http://localhost:8000/docs

cd ../frontend
npm install
npm run dev                          # http://localhost:3000  (admin: /admin)
```

## Full stack in Docker
```bash
docker compose --profile full up -d --build     # postgres + redis + api (:8000) + web (:3000)
docker compose exec api python -m app.seed      # once
```
Host ports are configurable (defaults unchanged): `POSTGRES_PORT=5432 REDIS_PORT=6379 API_PORT=8000 WEB_PORT=3000`.
To run a second, isolated stack next to a dev one, use a project name and other ports (the URLs are baked into the web image, so set them too):
```bash
export POSTGRES_PORT=5466 REDIS_PORT=6466 API_PORT=8466 WEB_PORT=3466   SITE_URL=http://localhost:3466 NEXT_PUBLIC_SITE_URL=http://localhost:3466 NEXT_PUBLIC_API_URL=http://localhost:8466/api/v1   CORS_ORIGINS=http://localhost:3466 API_URL=http://localhost:8466
docker compose -p fmfe2e --profile full up -d --build
docker compose -p fmfe2e exec api python -m app.seed
docker compose -p fmfe2e --profile full down -v          # tear down (only this project's containers and volumes)
```
The web image builds **without** the API being reachable (server fetches are tolerant; pages fill in through ISR at runtime and
DB-managed redirects are served by `src/middleware.ts`), so build order does not matter.
The default `docker compose up -d` still starts only Postgres and Redis. Set `JWT_SECRET`, `NEXT_PUBLIC_*` and the other
values in the root `.env` (see `.env.example`); `NEXT_PUBLIC_*` are baked into the web image at build time.

## Keys you need to supply (see `.env.example`)
Razorpay (payments), SMTP (email), Google OAuth + Maps, GA4/GTM, Search Console token,
SMS provider (MSG91/Twilio) for OTP, and S3/R2 if you don't want local uploads.
Everything degrades gracefully in development when a key is blank.

## Resetting the database (dev)
```bash
cd backend && python -m app.cli reset-db --yes [--no-demo]    # drops every table in DATABASE_URL, re-runs migrations + seed, prints the logins
```
Refuses without `--yes`, and refuses when `APP_ENV=production` unless `--i-am-sure` is added too. Uploaded files are not touched.

## Backend notes
See [backend/README.md](backend/README.md) for run instructions, RBAC/caching/payment design notes and the dev-mode behaviours
(mock Razorpay, console SMS, dev-only `dev_otp`/`dev_reset_token`). Default seeded admin: `admin@fitmindflows.com` / `ChangeMe@12345`.
