"""Single-origin web and API entry point for the hosted image."""
import json
import os

from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from .main import app


@app.get("/runtime-config.js", include_in_schema=False)
async def public_config():
    config = {
        "url": os.getenv("SUPABASE_URL", ""),
        "key": os.getenv("SUPABASE_PUBLISHABLE_KEY", ""),
    }
    return Response("window.sellPilotConfig=" + json.dumps(config), media_type="text/javascript",
                    headers={"Cache-Control": "no-store"})


app.mount("/", StaticFiles(directory="public", html=True), name="frontend")
