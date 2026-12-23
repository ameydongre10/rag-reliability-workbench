# Phase 5 Plan: UI Polish, Security Hardening & Deployment

## Objective
Complete mobile/accessibility polish on the Swiss Modernist UI, harden production security defaults, provide sample data + idempotent seed script, and deliver complete deployment configs (`render.yaml`, `vercel.json`, `.env.example`, `README.md`).

## Deliverables
1. **Security Hardening**
   - Reject default `dev-only-` JWT secret in `ENVIRONMENT=production`.
   - Security headers middleware on FastAPI (`nosniff`, `DENY`, `Referrer-Policy`) and `vercel.json`.
   - Memory footprint check test confirming FastAPI + dependencies stay well below Render's 512 MB RAM ceiling.
2. **UI & Accessibility Polish**
   - Responsive mobile navigation bar in `AppShell.tsx` (40px+ touch targets, visible `focus-visible` rings, `prefers-reduced-motion`).
3. **Seed Data & Deployment**
   - `apps/api/sample_data/rag_reliability_notes.md` & `apps/api/app/db/seed.py`.
   - `render.yaml`, `apps/web/vercel.json`, updated `.env.example`, and click-by-click `README.md`.
4. **Final Verification**
   - `ruff check`, `pytest`, `npm run lint`, `npm run typecheck`, `npm run build`, and git commit.
