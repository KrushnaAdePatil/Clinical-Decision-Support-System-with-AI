# Frontend

Plain HTML + CSS + JavaScript modules. **No build step, no npm, no framework.**
The backend (Python) only provides the JSON API in [`docs/API.md`](../docs/API.md); everything you see is in this folder.

## Run it — two options

**A. Without the backend (for frontend work).** Needs nothing but Python (or any static server):
```bash
cd frontend
python -m http.server 5500
```
Open http://localhost:5500/index.html?mock=1. Every API call returns the saved examples in `mock/`
(a real pneumonia case). Mock mode is remembered; `?mock=0` switches it off.
In mock mode answers are recorded and the question flow moves on, but the scores stay those of the saved example.

**B. With the real backend.** From the project root: `python run.py`, then open http://localhost:8001.
If you also keep your own server on 5500, set `API_BASE = "http://localhost:8001"` in `js/config.js`.

## Files

```
frontend/
  index.html         the case workflow: 1 Intake → 2 First read → 3 Questions → 4 Report
  worklist.html      saved cases, most urgent first
  evaluation.html    test-set results
  method.html        how it works
  login.html         log in, first-time admin set-up, password change (js/pages/login.js)
  admin.html         accounts and audit log, admins only (js/pages/admin.js)
  monitoring.html    AI monitoring: live accuracy against reviewers' labels, radiologists and admins (js/pages/monitoring.js)
  css/style.css      all styling; colours are CSS variables at the top (:root)
  js/config.js       API_BASE and mock switch
  js/api.js          every backend call (one function per endpoint)
  js/util.js         esc(), pct(), signed(), label(), caseIdFromRef()
  js/layout.js       header, navigation, disclaimer, logged-in user and Log out (all pages)
  js/pages/
    workflow.js      state, stepper, URL (?case=CX-1006&step=4), answer updates; owns the 4 screens
    worklist.js      worklist page
    evaluation.js    evaluation page
  js/screens/        one file per workflow step
    intake.js        step 1: X-ray + patient
    first-read.js    step 2: X-ray model alone + Grad-CAM
    questions.js     step 3: one question at a time (Y / N / ? keys) or full checklist
    report.js        step 4: summary, urgency, ranking, tests, explanations, review, print
  js/components/     pieces used by the screens
    stepper.js  xray-input.js  symptom-form.js  ranking.js  tests.js
    answer-effects.js  explain-panel.js (Grad-CAM | LIME | SHAP)  shap.js  review.js
    chat-widget.js     "Ask the guide" chatbot button on every page (mounted by layout.js)
  mock/              saved API responses (regenerate: python scripts/export_mock_data.py)
```

## How the pieces fit

- A **screen** exports `mount(element, ctx)`. `ctx` (from `workflow.js`) gives:
  `ctx.state.result` (the Assessment result in `docs/API.md`), `ctx.go(step)`, `ctx.answer({id: true|false|null})`
  (returns a promise), `ctx.refresh()`, `ctx.newCase()`, `ctx.symptoms`, `ctx.setKeyHandler(fn)`.
- A **component** exports `render(result) -> HTML string` and optionally `wire(element, result)` for clicks.
- You can redesign a screen or component completely as long as it reads the same fields.
- Splitting work: one person per screen or component file is safe; `css/style.css` is shared, so add new
  styles in that screen's section.

## Rules (please keep these)

- Always pass server or user text through `esc()` before putting it in HTML.
- Keep the disclaimer (simulated symptoms, not a diagnostic device) visible on every page.
- Keep the honest wording: "most likely finding", percentages are independent per disease, Grad-CAM/LIME caution text,
  "suggested tests are for a clinician to consider".
- Do not load anything from a CDN (the app must work offline in the viva). Put fonts/libraries in `frontend/vendor/`.
- Don't change `api.js` function names or the JSON fields without telling the backend person.
