import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { AuthProvider } from "./context/AuthContext";
import { UserProvider } from "./context/UserContext";
import "leaflet/dist/leaflet.css";
import Crash from "./components/Crash";
import { followUpdates } from "./lib/updates";

followUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
    <AuthProvider>
      <UserProvider>
        <App />
      </UserProvider>
    </AuthProvider>
    </Crash>
  </StrictMode>,
)
