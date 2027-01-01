# Publishing DayPulse × FirstPrinciples Studio Independently

This guide publishes **DayPulse × FirstPrinciples Studio** so your Android phone and MacBook work anywhere over 5G/Wi-Fi without your MacBook server running, and distributes the signed Android APK cleanly via **GitHub Releases**.

## Recommended Architecture
- **Frontend (Web + Installable PWA):** **Vercel** (`frontend/` — Next.js 14 App Router + `/api/[...path]` runtime proxy)
- **Backend (FastAPI + SQLite + Arena + Exam Course Builder + Gemini TTS):** **Render** (Docker via `backend/Dockerfile` + persistent `/var/data` disk via `render.yaml`)
- **Android Distribution:** **GitHub Releases** (Signed `DayPulse-Studio-release.apk` built via `./build-release-apk.sh`)

---

## Step 1 — Push Repo to GitHub
```bash
cd "/Users/suryaatrish/Desktop/M.Tech Projects/first-principles-studio"
git init
git add .
git commit -m "DayPulse x FirstPrinciples Studio release"
# Create a GitHub repo (private or public), then:
git remote add origin https://github.com/<your-username>/daypulse-studio.git
git push -u origin main
```

---

## Step 2 — Deploy Backend on Render (Persistent SQLite + Exam Course Builder)
1. Go to [render.com](https://render.com) → **New → Blueprint** and select your GitHub repo.
2. Render automatically reads `render.yaml` (`backend/Dockerfile` + 2 GB persistent disk mounted at `/var/data`).
3. Set `GEMINI_API_KEY` in Render's Environment tab (or add it later inside the app's `/settings` page).
4. Once deployed, copy your backend URL (e.g. `https://daypulse-studio-api.onrender.com`).
   - Verify `https://daypulse-studio-api.onrender.com/api/health` returns `{"status":"ok", ...}`.

---

## Step 3 — Deploy Frontend PWA on Vercel
1. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repo.
2. Set **Root Directory** to `frontend`.
3. Add Environment Variable:
   - `BACKEND_URL` = `https://daypulse-studio-api.onrender.com`
4. Deploy! You now have an independent HTTPS PWA (e.g. `https://daypulse-studio.vercel.app`) installable on Mac, Windows, iOS, and Android.

---

## Step 4 — Build & Publish Signed Android Release APK on GitHub Releases
1. Run one command on your MacBook pointing the APK to your live Vercel URL:
   ```bash
   chmod +x build-release-apk.sh
   CLOUD_URL="https://daypulse-studio.vercel.app" ./build-release-apk.sh
   ```
   *(Your signing keystore is automatically created and saved privately outside git at `~/.daypulse-keystore/daypulse-release.jks`.)*
2. Go to your GitHub repo → **Releases → Draft a new release** → tag `v1.0.0` → attach `DayPulse-Studio-release.apk` → **Publish release**.
3. Anyone (or your phone) can now download and install the APK directly via the permanent GitHub Release URL with zero upload blocks!
