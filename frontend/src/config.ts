// Produzione: su Vercel l'API è sullo stesso dominio sotto /api (default).
// VITE_API_BASE_URL resta per sovrascriverlo (es. vecchio deploy Render).
const API_BASE_URL = import.meta.env.PROD
  ? (import.meta.env.VITE_API_BASE_URL ?? "/api")
  : "http://localhost:8000";
export default API_BASE_URL;
