"""Entrypoint Vercel: espone il backend FastAPI sotto /api.

vercel.json riscrive /api/* su questa funzione; il path originale (/api/...)
arriva intatto, quindi montiamo l'app esistente sotto il prefisso /api.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import FastAPI  # noqa: E402
from app.main import app as backend  # noqa: E402

app = FastAPI()
app.mount("/api", backend)
