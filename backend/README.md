# FitMindFlows API (backend)

FastAPI + SQLAlchemy 2 (async/asyncpg) + Alembic + Redis. Prefix `/api/v1`, OpenAPI at `/docs`, health at `/health`.

## Run locally
```bash
docker compose up -d postgres redis          # from repo root (or point DATABASE_URL / REDIS_URL at your own)
cp .env.example .env                         # repo root; backend reads ../.env
cd backend
python -m venv .venv && .venv\Scripts\activate      # source .venv/bin/activate on mac/linux
pip install -r requirements.txt
alembic upgrade head
python -m app.seed                           # idempotent; add --force to overwrite seeded rows
uvicorn app.main:app --reload --port 8000
python -m pytest -q                          # uses DB `fitmindflows_test` + redis db 15 (created/dropped automatically)
python -m app.cli run-jobs                      # sessions (14d) + scheduled blog posts + expire subscriptions; idempotent, cron-safe
python -m app.cli generate-sessions --days 14   # class sessions from templates (also POST /admin/class-sessions/generate)
python -m app.cli reset-db --yes [--no-demo] [--i-am-sure]   # DROP all tables, alembic upgrade head, seed, print logins (prod needs --i-am-sure)
pip install -r requirements-dev.txt             # aiosmtpd + cryptography, needed by the integration tests
```
Seeded super admin comes from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. In non-production the seed also creates demo staff
(`sales@`, `frontdesk@`, `editor@`, `trainer@`, `accountant@`, `member@fitmindflows.com`, password `Demo@12345`).

## Docker
`docker build -t fmf-api backend` — the container runs `alembic upgrade head` then uvicorn on :8000. Seed once with `python -m app.seed`.

## Design notes
- **RBAC**: `roles.permissions` JSONB; `require_permission("res:action")`; `res:manage` implies all actions; `["*"]` = everything. 403 body is `{detail, required}`. Branch-bound staff (`users.branch_id`, non admin roles) are auto-scoped on any table with `branch_id`.
- **Generic CRUD**: `app/api/v1/admin/crud.py` (factory) + `resources.py` (one declarative `CrudConfig` per resource: search/filters/sort/m2m/hooks). CSV at `/admin/export/{resource}.csv`.
- **Cache**: every public GET is cached in Redis (60-300 s, `X-Cache: HIT|MISS`), fully purged on any admin write. Fails open if Redis is down.
- **Rate limits** (Redis): login, signup, OTP request/verify, leads, newsletter, coupon validate, forgot/reset.
- **Auth**: access JWT (30 min) + refresh JWT (30 d, rotating, set as httpOnly cookie `fmf_refresh` at path `/api/v1/auth` and also in the body). Used/logged-out tokens go to a Redis denylist. Dev-only helper fields `dev_otp` / `dev_reset_token` are returned when `APP_ENV != production` (and SMS provider is `console`).
- **Payments**: Razorpay orders via REST. If `RAZORPAY_KEY_ID/SECRET` are blank the API runs in a logged **DEV MOCK** mode: `/me/checkout` returns `mock: true` and `order_dev_*` ids; `/me/checkout/verify` marks the payment paid without a charge. Webhook: `POST /api/v1/webhooks/razorpay` (HMAC-verified with `RAZORPAY_WEBHOOK_SECRET`).
- **Revalidate**: after content writes the API fire-and-forgets `POST {NEXT_PUBLIC_SITE_URL or SITE_URL}/api/revalidate` with JSON `{secret, tags[], paths[]}` and header `x-revalidate-secret` (= `REVALIDATE_SECRET`).
- **Uploads**: local disk (`UPLOAD_DIR`, served at `/uploads/*`) or S3/R2 when `STORAGE_BACKEND=s3`.
- **CMS block shape** (pages.blocks): `[{ "type": "hero|stats|feature_grid|programs|plans|trainers|testimonials|faq|cta|gallery|branches|richtext|video|app_download", "id": "...", "data": { ... } }]`.
- **Sitemap**: `/public/sitemap` -> `{items:[{path,loc,lastmod,changefreq,priority}]}`; **redirects**: `/public/redirects` -> `{items:[{from_path,to_path,code,source,destination,permanent}]}`.

## Jobs, verification, uploads, security (added)
- **Jobs**: a lifespan asyncio loop (`JOBS_ENABLED`, every `JOBS_INTERVAL_SECONDS`) runs `app/services/jobs.py`: generate class sessions for the next 14 days (once per IST day), flip `scheduled` blog posts to `published` when due, expire subscriptions past `end_date`. A Redis lock (`lock:jobs:tick`) makes one worker per interval run it. Same code: `python -m app.cli run-jobs` for external cron (set `JOBS_ENABLED=false` then).
- **Email verification**: signup mails a 48h link (`{SITE}/verify-email?token=`; console-logged without SMTP). `POST /auth/verify-email {token}`, `POST /auth/resend-verification` (auth). Login is never blocked. Dev echoes `dev_verify_token`.
- **Google login**: `POST /auth/google {id_token}` verified with `google-auth` (signature, exp, iss, aud = `GOOGLE_CLIENT_ID`, `email_verified`).
- **Resume upload**: `POST /public/uploads/resume` (multipart `file`, pdf/doc/docx, 5MB, 5/hour/IP, mime + extension + magic bytes) -> `{url}`; send it as `meta.resume_url` on `POST /public/leads`.
- **Admin lists**: `class-sessions` accepts `from`/`to` (ISO date or datetime; bare `to` date includes that IST day), `branch_id`, `trainer_id`, `program_id`, `status`. Every generic list embeds `branch_name`, `trainer_name`, `program_title`, `plan_name`, `category_name`, `author_name`, `user_name`, ... wherever the row has that FK. Trainer-role users see only their own sessions/templates/plans and clients (booked on their sessions or assigned their plans).
- **Hardening**: production refuses default/short `JWT_SECRET` and wildcard CORS; rate limit IP comes from the socket (uvicorn `--proxy-headers` + `FORWARDED_ALLOW_IPS`), not raw `X-Forwarded-For`; forgot-password also capped per address; reset/verify tokens are consumed atomically (Redis SET NX); sort only on real non-hidden columns; hidden columns (`password_hash`, `google_sub`) not writable via generic CRUD; uploads served with `nosniff`, SVG sandbox CSP and unsafe-SVG rejection.

## Referral programme (added)
- Every user has an 8-char `users.referral_code` (unambiguous alphabet, unique; generated at signup / lazily / backfilled by migration 0002). Link: `{SITE_URL}/signup?ref=CODE`.
- `POST /auth/signup` accepts optional `referral_code` (case-insensitive). Unknown/invalid codes are ignored silently; a self-referral cannot happen (the code belongs to an existing user, and the service refuses code owner == new user anyway). One referral per referee (`referrals.referee_id` unique).
- `GET /public/referral/{code}` -> `{valid, referrer_first_name, referee_discount_percent}` (30/min/IP, `Cache-Control: no-store`, bypasses the public Redis cache so the limiter always applies; invalid -> `valid:false`, never 404).
- `GET /me/referral` -> `{code, link, referred_count, rewarded_count, reward_days_earned, reward_days_per_referral, referee_discount_percent, pending_bonus_days, referrals:[{name:"Riya S.", joined_at, status}]}`.
- Reward: when the referee's **first** payment becomes `paid` (Razorpay verify, webhook, dev-mock verify, or admin offline sale) the referrer's active/frozen subscription with the latest end_date gets `+referral_reward_days` (setting, default 7; snapshotted into `referrals.reward_days` at signup) and an in-app notification (`kind=referral`). No active subscription: the days are stored in `users.pending_bonus_days` and added when they next activate a membership. Idempotent and race-safe: `mark_paid` locks the payment row (`FOR UPDATE`) and the pending->rewarded flip is one conditional `UPDATE`.
- Referee welcome discount: setting `referral_welcome_discount_percent` (default 10). `/me/checkout` applies it automatically to every checkout until the referee's first payment is paid (after any coupon), returned as `referral_discount` (amount, INR) and `referral_discount_percent`; `total = subtotal - discount - referral_discount`. Offline sales are priced by the front desk and don't auto-apply it.
- Admin: `GET /admin/referrals` (`q`, `status=pending|rewarded`, `referrer_id`, paging) and `GET /admin/referrals/stats`, permission `referrals:read` (`referrals` is in the catalog; admin=`manage`, branch_manager/sales=`read`; migration 0002 patches existing roles, super_admin has `*`).

## Integration proofs without live keys
`tests/fakes/` holds local stand-ins; tests `test_zzz_integration_*.py` run the real code paths against them. Overridable base URLs (all documented in `.env.example`): `RAZORPAY_API_BASE`, `MSG91_API_BASE`, `TWILIO_API_BASE`, plus `SMTP_STARTTLS`/`SMTP_SSL` for a local mail sink and `REVALIDATE_URL` (docker). Google is proven with a real RS256 JWT + x509 cert served by a fake, by pointing google-auth's cert URL at it inside the test.
Behaviour hardened while doing this: forged/failed verify can no longer flip a `paid` payment to `failed`; verify cross-checks the payment (order, amount) against the gateway after the HMAC check; webhook event ids are de-duplicated atomically with the state change (`payments.meta.webhook_events`); refunds record the gateway refund id; `/auth/otp/request` answers 503 (and stores no code) when the SMS provider fails or is selected but unconfigured; MSG91 "200 + type:error" is treated as failure.
