# Deploying HRMS Capstone to Cloudflare Free Services

This guide covers deploying **HRMS Capstone** using Cloudflare's free tier services.

## Architecture Overview

| Component | Stack | Cloudflare Free Service | Notes |
| --- | --- | --- | --- |
| **Frontend** | React 18 + Vite + Ant Design | **Cloudflare Pages** (Free) | Static SPA in `frontend/dist` with `_redirects` & `_headers` |
| **Backend** | Node.js + Express + Prisma + `ws` + `multer` | **Cloudflare Tunnel** (Free) + Docker / Free VPS | Express + Prisma + local `uploads/` + WebSockets require a Node/Docker host rather than Cloudflare Workers Free |
| **Database** | PostgreSQL 15 | Local Docker Postgres or Neon/Supabase Free | Configured via `DATABASE_URL` |

> **Why not Cloudflare Workers Free for the backend?**  
> The backend uses Express, Prisma (PostgreSQL TCP), `ws` WebSockets, and `multer` local disk uploads (`backend/uploads/`), which exceed Cloudflare Workers Free limits (10 ms CPU, 1 MB compressed bundle, no local filesystem). Using **Cloudflare Pages** for the frontend + **Cloudflare Tunnel** (Zero Trust Free) in front of the Dockerized backend gives you global HTTPS/WSS edge routing for **$0/month** with zero code changes.

---

## 1. Deploy Frontend to Cloudflare Pages (Free)

### Option A: GitHub Integration (Recommended)
1. Push this repository to GitHub.
2. Open the **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select the `HRMS_CAPSTONE` repository and branch.
4. Configure build settings:
   - **Framework preset**: `Vite` (or `None`)
   - **Root directory**: `frontend`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
5. Add **Environment Variables** (Production & Preview):
   - `VITE_API_BASE_URL` = `https://<your-backend-domain>/api/v1`
   - `VITE_APP_TITLE` = `HRMS Enterprise Portal`
   - `NODE_VERSION` = `20`
6. Click **Save and Deploy**.

`frontend/public/_redirects` (`/* /index.html 200`) and `frontend/public/_headers` are automatically copied into `frontend/dist/` during `vite build` for SPA routing and security headers.

### Option B: Direct CLI Deploy with Wrangler
```bash
cd frontend
npm ci
VITE_API_BASE_URL=https://<your-backend-domain>/api/v1 npm run build
npx wrangler pages deploy dist --project-name=hrms-capstone-frontend
```

---

## 2. Expose Backend with Cloudflare Tunnel (Free)

1. In **Cloudflare Zero Trust** (free plan) → **Networks** → **Tunnels** → **Create a tunnel** → **Cloudflared**.
2. Copy the tunnel token (`CLOUDFLARE_TUNNEL_TOKEN`).
3. Add a **Public Hostname** route in the tunnel pointing to:
   - **Service**: `HTTP` → `backend:3000` (when running via Docker Compose)
   - WebSockets (`/ws`) are supported automatically by Cloudflare Tunnel.
4. Start the stack with the Cloudflare Tunnel overlay:
   ```bash
   export CLOUDFLARE_TUNNEL_TOKEN="<your-tunnel-token>"
   export JWT_SECRET="<strong-random-secret>"
   export CORS_ORIGIN="https://<your-pages-project>.pages.dev"

   docker compose -f docker-compose.yml -f docker-compose.cloudflare.yml up -d --build
   ```
5. Verify health check:
   ```bash
   curl https://<your-backend-domain>/api/v1/health
   ```

---

## 3. Alternative: Fully Cloud-Hosted Free Backend + DB

If you do not want to self-host the backend container:
1. **Database**: Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) and copy `DATABASE_URL`.
2. **Backend**: Deploy `backend/Dockerfile` to a free container/Node host (e.g., Render Free Web Service, Koyeb Free, or Fly.io) with:
   - `NODE_ENV=production`
   - `DATABASE_URL=<your-postgres-url>`
   - `JWT_SECRET=<strong-random-secret>`
   - `CORS_ORIGIN=https://<your-pages-project>.pages.dev`
3. **Frontend**: Set `VITE_API_BASE_URL=https://<your-backend-url>/api/v1` in Cloudflare Pages.
