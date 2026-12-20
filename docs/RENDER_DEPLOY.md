# Deploying HRMS Capstone to Render (Free) + Custom Domain

This guide deploys both the **frontend** and **backend** to Render's free tier using [render.yaml](../render.yaml), paired with a free PostgreSQL database and your own custom domain.

## Architecture

| Component | Service | URL (with your domain) |
| --- | --- | --- |
| **Frontend** | Render Static Site (Free) | `https://hrms-capstone.site` (and `www.hrms-capstone.site`) |
| **Backend + WS** | Render Web Service / Docker (Free) | `https://api.hrms-capstone.site` (WebSocket auto-uses `wss://api.hrms-capstone.site/ws`) |
| **Database** | **Neon** or **Supabase** (Free Postgres) | Supplied via `DATABASE_URL` |

> **Why Neon/Supabase for the DB?** Render's free PostgreSQL database expires after 30 days. Neon and Supabase free tiers don't expire, so your capstone stays live after presentation day.

---

## Step 1: Create a Free PostgreSQL Database

1. Go to [neon.tech](https://neon.tech) (or [supabase.com](https://supabase.com)) and create a free project in the region closest to you (e.g., **Singapore**).
2. Copy the PostgreSQL connection string (`DATABASE_URL`).
   - Make sure it ends with `?sslmode=require` (Neon includes this automatically).

---

## Step 2: Push `render.yaml` & Create the Blueprint on Render

1. Commit and push `render.yaml` to your GitHub repository:
   ```bash
   git add render.yaml docs/RENDER_DEPLOY.md
   git commit -m "chore: add Render Blueprint config"
   git push
   ```
2. Sign in to [dashboard.render.com](https://dashboard.render.com).
3. Click **New +** → **Blueprint**.
4. Select your `HRMS_CAPSTONE` repository and click **Connect**.
5. Render will detect [render.yaml](../render.yaml) and pre-fill your domain env vars (`CORS_ORIGIN` and `VITE_API_BASE_URL`). You only need to paste:
   - **`hrms-capstone-backend`** → `DATABASE_URL`: your Neon/Supabase Postgres URL
6. Click **Apply**.
   - On first startup, `backend/Dockerfile` automatically runs `npx prisma migrate deploy && node dist/prisma/seed.js && node dist/server.js`.
   - Health check uses `GET /api/v1/health`.

---

## Step 3: Connect `hrms-capstone.site`

> Use the exact target hostnames/IP shown by Render in **Settings → Custom Domains** if they differ slightly.

### A. Backend (`api.hrms-capstone.site`)
1. Open **`hrms-capstone-backend`** → **Settings** → **Custom Domains** → **Add Custom Domain**.
2. Enter: `api.hrms-capstone.site`
3. In your domain registrar's DNS settings (e.g., Namecheap, GoDaddy, Cloudflare), add:
   | Type | Name / Host | Value |
   | --- | --- | --- |
   | `CNAME` | `api` | `hrms-capstone-backend.onrender.com` *(copy exact value from Render)* |

### B. Frontend (`hrms-capstone.site` & `www.hrms-capstone.site`)
1. Open **`hrms-capstone-frontend`** → **Settings** → **Custom Domains** → **Add Custom Domain**.
2. Add both: `hrms-capstone.site` and `www.hrms-capstone.site`.
3. In your domain registrar's DNS settings, add the exact records Render gives you (typically):
   | Type | Name / Host | Value |
   | --- | --- | --- |
   | `A` *(or `ALIAS` / `ANAME`)* | `@` | `216.24.57.1` *(copy exact IP/target from Render)* |
   | `CNAME` | `www` | `hrms-capstone-frontend.onrender.com` *(copy exact value from Render)* |

> **If your domain uses Cloudflare DNS:** set the proxy status to **DNS only (grey cloud)** while Render verifies and issues the SSL certificate.

4. Once verified, Render issues free HTTPS certificates automatically.

---

## Step 4: Verify Everything

1. **Backend health check:**
   ```bash
   curl https://api.hrms-capstone.site/api/v1/health
   ```
   Expected:
   ```json
   {"success":true,"data":{"status":"ok"}}
   ```
2. **Frontend:** Open `https://hrms-capstone.site` in your browser, log in, and check DevTools → Network to confirm:
   - API calls go to `https://api.hrms-capstone.site/api/v1/...`
   - WebSocket connects to `wss://api.hrms-capstone.site/ws`

---

## Presentation-Day Checklist

- **Wake up the backend:** Render Free sleeps after ~15 min of inactivity (30–60s cold start). Visit `https://api.hrms-capstone.site/api/v1/health` **5 minutes before presenting**.
- **File uploads:** `multer` saves to local `backend/uploads/`, which is wiped whenever the free container restarts or redeploys. Upload any demo attachments right before your presentation.
- **CORS mismatch check:** If you also want to test using Render's default `https://hrms-capstone-frontend.onrender.com` URL, add it to `CORS_ORIGIN` separated by a comma.
- **Offline fallback:** Keep `docker compose up -d --build` ready on your laptop in case venue Wi-Fi drops.
