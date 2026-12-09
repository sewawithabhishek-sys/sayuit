# Saryu IT backend

Backend-only branch: `backend`. The React frontend remains on `main`.

## Local development

Node.js 24 or later. Run `npm install`, `npm test`, and `npm run dev`. Copy `.env.example` to `.env` if needed. Keep real credentials out of Git and cloud-synced local directories. Production secrets are stored outside the repository at `~/.config/saryuit/backend.env` (mode 0600).

## AWS deployment

Clone branch `backend` into `/home/ubuntu/apps/saryuit-backend`, install dependencies, run tests and start `pm2 start ecosystem.config.cjs`, then `pm2 save`. Nginx proxies server.saryuit.com to 127.0.0.1:5000; use HTTPS for the frontend.

For Atlas, rotate any exposed password first, then run on AWS:

```bash
cd /home/ubuntu/apps/saryuit-backend
read -rsp "MongoDB password: " DB_PASS; echo
printf '%s' "$DB_PASS" | node scripts/configure-db.js
unset DB_PASS
pm2 restart saryuit-backend
pm2 save
```

The script checks authentication and inserts, reads and removes an isolated test record in the `saryuit` database. A dedicated database-specific user is recommended before production customer data is accepted. Do not store MongoDB credentials in Vercel frontend variables.

Endpoints: GET /health (liveness); GET /ready (Atlas readiness, 503 until connected). Both also have /api aliases. No user data submission or background browser-history upload is implemented in this foundation. The frontend variable is `VITE_API_BASE_URL=https://server.saryuit.com`; frontend integration requires a subsequent code change to use it.

AWS public IPv4 is currently dynamic; if changed, update DNS and Atlas IP Access List. Verify billing and credits regularly.
