import os

# Vercel imposta VERCEL=1 automaticamente; RENDER=true resta per il vecchio deploy.
ON_VERCEL = os.getenv("VERCEL") == "1"
ON_RENDER = os.getenv("RENDER") == "true"
IS_PRODUCTION = ON_VERCEL or ON_RENDER

# URL pubblico del frontend (redirect OAuth, CORS). Su Vercel: dominio del progetto.
FRONTEND_URL = os.getenv(
    "FRONTEND_URL",
    "https://runasone.onrender.com" if IS_PRODUCTION else "http://localhost:5173",
)

# Unico utente che può aprire /admin (vedi admin.py)
ADMIN_EMAIL = "alberto.peruzzu@gmail.com"
