# Phase 4 Plan: Research Study Manager (Screening & Extraction)

## Objective
Provide full CRUD for systematic RAG research studies, multi-stage screening (`identified` -> `title_abstract` -> `full_text` -> `included` / `excluded`), structured data extraction forms, per-user isolation, and formula-safe CSV export.

## Deliverables
1. `app/schemas/studies.py` & `app/api/v1/studies.py` (CRUD + stage filtering + `/export.csv`).
2. `tests/test_studies_unit.py` & `tests/test_studies_api.py` (Acceptance Test 5 & 6 coverage).
3. `apps/web/src/app/studies/page.tsx` (screening pipeline tabs, create/edit/delete, structured data extraction editor, CSV export).
4. Verification (`ruff`, `pytest`, `npm run lint`, `typecheck`, `build`) + git commit.
