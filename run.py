"""Start the web app:  python run.py   (then open http://localhost:8001)

Set CDSS_PORT to use another port, or CDSS_NO_BROWSER=1 to skip opening a browser.
"""

import os
import threading
import time
import webbrowser

import uvicorn


def main():
    port = int(os.environ.get("CDSS_PORT", "8001"))
    print(f"Chest X-ray + symptom decision support: http://localhost:{port}")
    if not os.environ.get("CDSS_NO_BROWSER"):
        threading.Thread(target=lambda: (time.sleep(2.5), webbrowser.open(f"http://localhost:{port}")),
                         daemon=True).start()
    uvicorn.run("backend.app:app", host="127.0.0.1", port=port, log_level="info")


if __name__ == "__main__":
    main()
