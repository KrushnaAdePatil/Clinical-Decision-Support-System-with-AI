// Frontend settings.
//
// API_BASE: where the Python backend runs. "" means "same server that serves these pages"
// (the normal case: `python run.py`). If you serve the frontend separately, e.g. with
// `python -m http.server 5500` inside frontend/, set it to "http://localhost:8001".
//
// MOCK: true = never call the backend; use the example responses in frontend/mock/.
// Turn it on without editing code by adding ?mock=1 to the URL (it is remembered),
// and off again with ?mock=0.

export const API_BASE = "";

const params = new URLSearchParams(location.search);
if (params.has("mock")) localStorage.setItem("cdss-mock", params.get("mock") === "1" ? "1" : "0");
export const MOCK = localStorage.getItem("cdss-mock") === "1";
