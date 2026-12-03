# Screenshots

- `before/` — UI before the Phase C redesign (dark, desktop).
- `after/` — UI after the redesign: every main page at 1440×900 in light and dark, plus a 390 px pass for the landing, login, dashboard and orders pages.

Regenerate against the dev stack (`compose.yaml` + `compose.dev.yaml`, demo data seeded):

```bash
cd tests/e2e
OUT_DIR=../../docs/screenshots/after BASE_URL=http://localhost:5173 node scripts/capture-screens.mjs
```

The hero image on the landing page (`frontend/public/landing/dashboard-*.png`) comes from `scripts/capture-landing-shot.mjs`; it mocks the dashboard response with synthetic numbers so the picture is not an empty state.
