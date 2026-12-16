# PulmoSight Assist — Python Copilot Microservice

FastAPI service powering the clinical chatbot. Mirrors the TypeScript edge
engine (`src/lib/chatbot.ts`) intent-for-intent so the Next.js BFF can fail
over without behavioural drift.

## Run locally

```bash
cd services/chatbot-py
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

## Container

```bash
docker build -t pulmosight-assist .
docker run -p 8000:8000 pulmosight-assist
```

## Contract

```
POST /chat
{
  "message": "Why was the lead diagnosis chosen?",
  "context": {
    "caseRef": "CX-1401",
    "topLabel": "Pneumonia",
    "topFused": 0.599,
    "visionTop": 0.346,
    "alignment": 0.90,
    "regions": ["Right lower zone", "Right mid zone"],
    "attention": [{ "symptomLabel": "Fever", "label": "Pneumonia", "weight": 0.78 }]
  }
}
→ 200 { reply, intent, sources[], escalated, suggestions[] }

GET /healthz → { ok: true, engine: "python-fastapi" }
```

## Wiring into the main app

Set `PYTHON_CHATBOT_URL=http://localhost:8000` in the Next.js environment.
When unset (or the service times out after 3s), `/api/chat` hot-swaps to the
mirrored TypeScript edge engine — the copilot badge in the UI indicates which
engine answered.
