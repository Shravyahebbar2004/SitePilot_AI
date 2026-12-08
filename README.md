# SitePilot AI — Intelligent Website Planning & Client Onboarding

Built by **Team Right Click** (Anirudha Hindupur & Shravya Hebbar) for the **We Code Coders Hackathon**.

SitePilot AI turns informal client website requests into clear, auditable, development-ready project briefs by separating what the client explicitly stated from what remains ambiguous, missing, or potentially conflicting.

## Core Capabilities (MVP)

1. **Screen 1 — Client Request Intake**: Captures optional business context and preserves the client's original request immutably in PostgreSQL.
2. **Gemini AI Extraction & 4-Way Classification**: Extracts structured requirement candidates (`Confirmed`, `Ambiguous`, `Missing`, `Potential conflict`) with versioned prompts and prompt-injection isolation.
3. **Deterministic Assumption Guard & Context-Aware Gaps (Screen 2)**:
   - Verifies every `Confirmed` and `Ambiguous` quote against the preserved source text.
   - Blocks unsupported/hallucinated claims from appearing as `Confirmed` (downgrades to `flagged_review` with separate warnings).
   - Surfaces context-specific missing decisions across `business_portfolio`, `restaurant`, `salon_service`, and `catalogue_ecommerce`.
   - Highlights verified source phrases live inside the original request and supports inline human review.
4. **Screen 3 — Clarification Workspace & Revalidation**: Priority-ranked editable questions (`HIGH`/`MEDIUM`/`LOW`), one-click copy for WhatsApp/Email, append-only client answer revision history, and idempotent revalidation attaching `client_answer` evidence directly to linked requirements.
5. **Screen 4 — Editable Project Brief & ReportLab PDF Export**: Versioned briefs separating **Confirmed Scope** vs. **To Be Confirmed**, interactive deliverables checklist, explicit Right Click human approval (`draft` → `in_review` → `approved`), copy-brief action, and branded ReportLab PDF download.

## Repository Layout

- `supabase/schema.sql` — 7-table PostgreSQL schema (`clients`, `projects`, `requirements`, `evidence`, `questions`, `answers`, `brief_versions`) with Row Level Security (RLS) and `original_request` immutability trigger.
- `backend/` — Modular monolith REST API (`Python + FastAPI + SQLAlchemy + Pydantic + ReportLab`), with `backend/api/index.py` & `backend/vercel.json` for Vercel Python deployment.
- `frontend/` — Web interface (`React + TypeScript + Tailwind CSS + Supabase Auth`), with `frontend/vercel.json` for Vercel SPA deployment.

---

## Deploying Both Backend & Frontend on Vercel

Deploy **two Vercel projects** from this same GitHub repository (setting different Root Directories):

### 1. Prepare Supabase
1. Run `supabase/schema.sql` in **Supabase Dashboard → SQL Editor**.
2. Under **Authentication → Providers → Email**, ensure Email login is enabled.
3. Grab your **Project URL**, **Publishable / anon key**, and **Session pooler** `DATABASE_URL`.

### 2. Deploy Backend Project on Vercel
1. In Vercel, click **Add New → Project** and import `Shravyahebbar2004/SitePilot_AI`.
2. Name it e.g. `sitepilot-ai-api`.
3. Set **Root Directory** to `backend`.
4. Add Environment Variables:
   - `APP_ENV=production`
   - `DATABASE_URL=<your Supabase Session/Transaction pooler postgresql:// URI with ?sslmode=require>`
   - `SUPABASE_URL=https://<ref>.supabase.co`
   - `SUPABASE_ANON_KEY=<your Supabase anon/publishable key>`
   - `GEMINI_API_KEY=<your Google AI Studio Gemini API key>`
   - `GEMINI_MODEL=gemini-3-flash-preview`
   - `CORS_ORIGINS=http://localhost:5173` *(update with your frontend Vercel URL right after Step 3)*
5. Click **Deploy** and copy the deployed backend URL (e.g., `https://sitepilot-ai-api.vercel.app`).

### 3. Deploy Frontend Project on Vercel
1. In Vercel, click **Add New → Project** and import `Shravyahebbar2004/SitePilot_AI` again.
2. Name it e.g. `sitepilot-ai`.
3. Set **Root Directory** to `frontend` (Framework Preset: **Vite**).
4. Add Environment Variables:
   - `VITE_API_BASE_URL=https://sitepilot-ai-api.vercel.app` *(no trailing slash)*
   - `VITE_SUPABASE_URL=https://<ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<your Supabase anon/publishable key>`
5. Click **Deploy** and copy your live frontend URL (e.g., `https://sitepilot-ai.vercel.app`).

### 4. Connect CORS & Supabase Redirect URL
1. In your **Backend** Vercel project → **Settings → Environment Variables**, update `CORS_ORIGINS` to your live frontend URL (e.g., `https://sitepilot-ai.vercel.app,http://localhost:5173`) and **Redeploy**.
2. In **Supabase Dashboard → Authentication → URL Configuration**, set **Site URL** to your live frontend Vercel URL.

---

## Local Development & Tests

```powershell
# Backend tests (14 tests covering Milestones 1-6)
cd backend
.\.venv\Scripts\pytest.exe -v

# Backend dev server
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8001

# Frontend dev server
cd frontend
npm run dev
```
