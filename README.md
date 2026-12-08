# Right Click AI — Intelligent Website Planning, Requirement Traceability & Client Onboarding Platform

Built by **Team Right Click** (**Anirudha Hindupur** & **Shravya Hebbar**) for the **We Code Coders Hackathon**.

Right Click AI bridges the gap between informal client inquiries and development-ready website project briefs by organizing extracted requirements into **four structured domains** (*Functional Deliverables*, *Non-Functional & Technical Constraints*, *Design & Content Preferences*, and *Business Context & Timeline*) and separating verified client facts from ambiguity, missing decisions, and potential conflicts.

## Core Capabilities (MVP)

1. **Screen 1 — Client Request Intake**: Captures optional business context & website archetype (`Business/Portfolio`, `Restaurant/Hospitality`, `Service/Booking`, `Product Catalogue/E-Commerce`) and preserves the client's original request immutably in PostgreSQL.
2. **Provider-Independent AI Extraction & 4-Way Classification**: Extracts candidate requirements across all 4 domains (`Confirmed`, `Missing`, `Ambiguous`, `Potential conflict`) with versioned prompts (`v1.1.0`) and prompt-injection isolation.
3. **Deterministic Assumption Guard & Workspace (Screen 2)**:
   - Verifies every `Confirmed` and `Ambiguous` quote verbatim against the preserved source text.
   - Quarantines unsupported/hallucinated claims from `Confirmed` status with separate warnings.
   - Supports domain filtering, live source-phrase highlighting, **one-click human override controls**, and **manual requirement addition** (`POST /api/v1/projects/{id}/requirements`).
4. **Screen 3 — Prioritized Clarification Workspace & Revalidation**: Impact-ranked editable questions (`HIGH`/`MEDIUM`/`LOW`), one-click copy, append-only client answer revision history, and automatic revalidation attaching verified `client_answer` evidence to linked requirements.
5. **Screen 4 — Editable Project Brief & PDF / Markdown Export**: Versioned briefs separating **Confirmed Scope** vs. **To Be Confirmed**, interactive deliverables checklist, explicit Right Click human approval (`draft` → `in_review` → `approved`), copy-brief action, and downloadable **PDF (ReportLab)** & **Markdown** exports.

## Team Responsibilities (Section 14.2)

- **Anirudha Hindupur**: Frontend Development, UI/UX & User Interaction Workflow
- **Shravya Hebbar**: Backend Development, AI Integration & System Architecture
- **Both (Shared)**: Integration, Testing, Documentation & Presentation

## Repository Layout

- `supabase/schema.sql` — 7-table PostgreSQL schema (`clients`, `projects`, `requirements`, `evidence`, `questions`, `answers`, `brief_versions`) with Row Level Security (RLS) and `original_request` immutability trigger.
- `backend/` — Modular monolith REST API (`Python + FastAPI + SQLAlchemy + Pydantic + ReportLab`), configured for native Vercel FastAPI deployment (`app/main.py`, `.python-version`, `requirements.txt`).
- `frontend/` — Web interface (`React + TypeScript + Tailwind CSS + Supabase Auth`), configured with `frontend/vercel.json` for Vercel SPA deployment.

## Local Development & Tests

```powershell
# Backend tests (14 test functions covering Milestones 1-6)
cd backend
.\.venv\Scripts\pytest.exe -v

# Backend dev server
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8001

# Frontend dev server
cd frontend
npm run dev
```
