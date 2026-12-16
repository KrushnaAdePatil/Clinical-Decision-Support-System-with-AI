"""
AI-Powered Clinical Decision Support System for Chest Disease Assessment
using Chest X-Ray, Symptom Correlation, and Evidence-Based Test Recommendation

One-Click Application Launcher: Starts the server on http://localhost:8000
and automatically opens the clinical workstation in your default web browser.
Zero Docker required. Zero external database setup needed.
"""

import sys
import time
import webbrowser
import threading
from pathlib import Path

# Add root directory to path
ROOT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT_DIR))

import uvicorn

def open_browser():
    """Wait 1.5 seconds for the server to bind, then open the browser."""
    time.sleep(1.5)
    print("\n[CDSS] Launching clinical workstation in browser at http://localhost:8000 ...")
    webbrowser.open("http://localhost:8000")

def main():
    print("=" * 75)
    print("  AI-POWERED CLINICAL DECISION SUPPORT SYSTEM FOR CHEST DISEASE ASSESSMENT")
    print("  Using Chest X-Ray, Symptom Correlation, and Evidence-Based Test Recommendation")
    print("=" * 75)
    print(" • Pillar 1: Chest X-Ray Deep Learning (ResNet-18 Trained on Dataset/XRays)")
    print(" • Pillar 2: Symptom Correlation & LeMoF Cross-Modal Attention Engine")
    print(" • Pillar 3: Evidence-Based Diagnostic Workup (IDSA/ATS/BTS Guidelines)")
    print(" • Pillar 4: Explainable AI (Grad-CAM, LIME, SHAP Multi-Lens Verification)")
    print(" • Storage : SQLite Audit Trail (database/cdss.db)")
    print(" • Mode    : Localhost Browser Execution (Zero-Docker)")
    print("=" * 75)
    print(" Starting server on http://localhost:8000 ...\n")

    # Launch browser in a background thread
    threading.Thread(target=open_browser, daemon=True).start()

    # Run FastAPI server via Uvicorn
    uvicorn.run("backend.app:app", host="127.0.0.1", port=8000, reload=False, log_level="info")

if __name__ == "__main__":
    main()
