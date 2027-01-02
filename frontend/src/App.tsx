import { Suspense, useEffect } from "react";
import { BrowserRouter as Router, Navigate, Outlet, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import PrivateRoute from "./components/PrivateRoute";
import { FeedbackProvider } from "./design/Feedback";
import { Loading } from "./design/ui";
import { lazyPage } from "./lib/lazyPage";
import ActivitiesPage from "./pages/ActivitiesPage";
import CalendarPage from "./pages/CalendarPage";
import EventPage from "./pages/EventPage";
import GarminConnect from "./pages/GarminConnect";
import HomePage from "./pages/HomePage";
import GatePage from "./pages/GatePage";
import NotFoundPage from "./pages/NotFoundPage";
import NotificationsPage from "./pages/NotificationsPage";
import OAuthRedirect from "./pages/OAuthRedirect";
import PathsPage from "./pages/PathsPage";
import ProfilePage from "./pages/ProfilePage";
import RunPage from "./pages/RunPage";
import TeamPage from "./pages/TeamPage";
import TeamsPage from "./pages/TeamsPage";

// Caricata solo quando serve: chi usa l'app da telefono non ne paga il peso
const AnalysisPage = lazyPage(() => import("./pages/AnalysisPage"));
// Nessun link nell'app: si apre solo scrivendo l'indirizzo
const AdminPage = lazyPage(() => import("./pages/AdminPage"));

/** Ogni pagina nuova parte dall'alto; tornando indietro si ritrova il punto di prima. */
function ScrollToTop() {
  const { pathname } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    if (type !== "POP") window.scrollTo(0, 0);
  }, [pathname, type]);
  return null;
}

export default function App() {
  return (
    <Router>
      <FeedbackProvider>
        <ScrollToTop />
        <Routes>
          {/* Una sola scena per ingresso, accesso e registrazione: passando dall'una all'altra cambia solo la luce */}
          <Route element={<GatePage />}>
            <Route path="/" element={null} />
            <Route path="/login" element={null} />
            <Route path="/register" element={null} />
          </Route>
          <Route element={<PrivateRoute><Outlet /></PrivateRoute>}>
            <Route path="/home" element={<HomePage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/teams" element={<TeamsPage />} />
            <Route path="/teams/:id" element={<TeamPage />} />
            <Route path="/teams/:id/events/:eventId" element={<EventPage />} />
            <Route path="/paths" element={<PathsPage />} />
            <Route path="/activities" element={<ActivitiesPage />} />
            <Route path="/activities/:id" element={<RunPage />} />
            <Route path="/analysis/:id?" element={<Suspense fallback={<div className="p-5"><Loading rows={4} /></div>}><AnalysisPage /></Suspense>} />
            <Route path="/garmin-connect" element={<GarminConnect />} />
            <Route path="/strava-redirect" element={<OAuthRedirect name="Strava" path="/strava" />} />
            <Route path="/ultrahuman-redirect" element={<OAuthRedirect name="Ultrahuman" path="/ultrahuman" />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/admin" element={<Suspense fallback={<div className="p-5"><Loading rows={4} /></div>}><AdminPage /></Suspense>} />
          </Route>
          {/* Indirizzi della versione precedente */}
          <Route path="/createTeam" element={<Navigate to="/teams?nuova=1" replace />} />
          <Route path="/invites" element={<Navigate to="/home" replace />} />
          <Route path="/edit-profile" element={<Navigate to="/profile" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </FeedbackProvider>
    </Router>
  );
}
