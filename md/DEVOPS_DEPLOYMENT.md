# DevOps & Deployment Guide — Opsdesk v3.0

This guide covers container topology, environment variables, health checks, database persistence, pooling/TTL settings, and production hardening.

---

## 1. Docker Compose Service Topology (`compose.yaml`)

| Service | Image / Build | Internal Port | Host Port | Persistent Volume | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`postgres`** | `postgres:16-alpine` | `5432` | `5439` | `postgres_data` | Primary relational DB (`opsdesk`, `max_connections=200`) |
| **`redis`** | `redis:7-alpine` | `6379` | `6379` | `redis_data` | JWT JTI revocation, webhook dedup & ARQ queue |
| **`backend`** | `./backend/Dockerfile` | `8000` | `8000` | `vault_data -> /app/vault_storage` | FastAPI ASGI server (`UVICORN_WORKERS=2`) + Swagger UI (`/docs`) |
| **`worker`** | `./backend/Dockerfile` | — | — | `vault_data -> /app/vault_storage` | `python -m arq app.worker.WorkerSettings` |
| **`frontend`** | `./frontend/Dockerfile` | `5173` | `5173` | — | Vite build served via `nginx:1.27-alpine` (`nginx.conf` proxies `/api/v1/*` to `backend:8000`) |

---

## 2. Deployment & Operations Commands

```bash
# Build and launch core stack (postgres, redis, backend, worker, frontend)
docker compose up -d --build

# Rebuild only backend & frontend after code edits (leaves DB data intact)
docker compose up -d --build backend frontend

# Check container health and logs
docker compose ps
docker compose logs -f backend worker

# Verify live endpoints
curl http://localhost:5173/api/v1/health
```

Expected health response:
```json
{
  "status": "healthy",
  "service": "Opsdesk Dynamic Project Platform",
  "version": "3.0.0",
  "postgres": true,
  "redis": true,
  "ai_enabled": false,
  "db_pool_recycle_seconds": 1800
}
```

---

## 3. Environment Configuration (`backend/app/core/config.py`)

| Variable | Default (Dev) | Production Recommendation |
| :--- | :--- | :--- |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `opsdesk` / `opsdesk_dev_pass` / `opsdesk` | Strong credentials via secret manager / `.env` |
| `DATABASE_URL` | `postgresql+asyncpg://...@postgres:5432/opsdesk` | Managed PostgreSQL 16+ TLS connection |
| `DB_POOL_SIZE` / `DB_MAX_OVERFLOW` | `20` / `20` (`40` per worker) | Keep total workers × `(pool_size + max_overflow)` below `postgres` `max_connections` (`200`) |
| `DB_POOL_RECYCLE_SECONDS` / `DB_POOL_TIMEOUT_SECONDS` | `1800` (30m) / `15` | Connection TTL + fast-fail wait under bursts |
| `DB_STATEMENT_TIMEOUT_MS` | `30000` (30s) | Prevents runaway SQL queries from holding connections |
| `UVICORN_WORKERS` | `2` | Match container vCPU count (`2–4`) |
| `REDIS_URL` | `redis://redis:6379/0` | Password-protected Redis 7 instance |
| `SECRET_KEY` | `opsdesk-dev-secret-key-...` | **Must rotate**: 32+ byte cryptographic random string |
| `COOKIE_SECURE` | `False` | Set `True` behind HTTPS termination |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | `15–60` minutes |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | `7–14` days |
| `WEBHOOK_SECRET` | `whsec_opsdesk_enterprise_secret_...` | **Must rotate** for inbound email webhooks |
| `MAX_UPLOAD_SIZE_BYTES` | `52428800` (`50 MB`) | Adjust per nginx `client_max_body_size` |
| `EMAIL_PROVIDER` | `mock` | `smtp`, `gmail`, `office365`, `sendgrid`, or `console` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USERNAME` / `SMTP_PASSWORD` | `smtp.gmail.com` / `587` | Production relay credentials |
| `EMAIL_FROM_NAME` / `EMAIL_FROM_ADDRESS` | `Opsdesk Support` / `notifications@opsdesk.internal` | Verified sender domain |
| `FRONTEND_BASE_URL` | `http://localhost:5173` | Public HTTPS domain |
| `CORS_ORIGINS` | `localhost:5173`, `127.0.0.1:5173`, `:3000` | Restrict to production domain(s) |

---

## 4. Backup, Restore & Concurrency Notes

### PostgreSQL Backup & Restore
```bash
# Backup live database
docker compose exec -T postgres pg_dump -U opsdesk opsdesk > opsdesk_backup_$(date +%F).sql

# Restore database
Get-Content opsdesk_backup.sql | docker compose exec -T postgres psql -U opsdesk -d opsdesk
```

### Vault Storage & Production Scaling
- **`vault_data` volume** stores uploaded evidence binaries under `/app/vault_storage`. Include this Docker volume alongside `pg_dump` in scheduled backups.
- **Database Migrations / Bootstrap**: Tables are ensured via `Base.metadata.create_all` on app startup (`main.py`), and seeded permissions/roles/statuses run idempotently via `seed_defaults()`.
- **Concurrency**: The FastAPI ASGI server handles non-blocking I/O via `asyncpg` and `redis.asyncio`, while heavy scheduled transitions (e.g., `auto_close_hours`) execute in the separate `worker` container (`arq`). Behind Nginx, horizontally scaling `backend` replicas works cleanly because session state is stateless JWT + shared Redis revocation.
