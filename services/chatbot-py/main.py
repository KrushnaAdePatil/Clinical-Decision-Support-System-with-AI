"""
PulmoSight Assist — FastAPI microservice.

Contract with the Next.js BFF (POST /api/chat proxy):
    POST /chat    { "message": str, "context": Optional[dict] }
    GET  /healthz -> liveness for the BFF circuit breaker

The service is deliberately isolated from the diagnostic core: NLP updates
ship without touching the Java Spring Boot main backend.
"""

from __future__ import annotations

import os
from typing import Any, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from intent_engine import reply as engine_reply

app = FastAPI(
    title="PulmoSight Assist",
    version="2.4.1",
    description="Clinical copilot microservice for the PulmoSight CDSS.",
)

allowed = os.getenv("CORS_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    message: str = Field(..., max_length=1200)
    context: Optional[dict[str, Any]] = None


class ChatResponse(BaseModel):
    reply: str
    intent: str
    sources: list[str]
    escalated: bool
    suggestions: list[str]


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True, "service": "pulmosight-assist", "engine": "python-fastapi", "version": "2.4.1"}


@app.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest) -> dict:
    if not req.message.strip():
        return {
            "reply": "Empty clinical query received - please restate.",
            "intent": "empty",
            "sources": [],
            "escalated": False,
            "suggestions": [],
        }
    return engine_reply(req.message, req.context)
