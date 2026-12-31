import { lazy, Suspense } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
} from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import ActivitiesPage from "./pages/ActivitiesPage";
import PathsPage from "./pages/PathsPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import HomePage from "./pages/HomePage.tsx";
import GarminConnect from "./pages/GarminConnect.tsx";
import PrivateRoute from "./components/PrivateRoute";
import TeamsPage from "./pages/TeamsPage.tsx";
import CreateTeamPage from "./pages/CreateTeamPage.tsx";
import TeamSelected from "./pages/TeamSelected.tsx";
import InvitesPage from "./pages/InvitesPage.tsx";
import ProfilePage from "./pages/ProfilePage.tsx";
import EditProfile from "./pages/EditProfile.tsx";
import NotificationsPage from "./pages/NotificationsPage.tsx";
import CalendarPage from "./pages/CalendarPage.tsx";

// Caricate solo quando servono: il resto dell'app, usato da telefono, non ne paga il peso
const AnalysisPage = lazy(() => import("./pages/AnalysisPage.tsx"));
const ActivityAnalysisPage = lazy(() => import("./pages/ActivityAnalysisPage.tsx"));

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/garmin-connect" element={<PrivateRoute><GarminConnect /></PrivateRoute>} />
        <Route path="/home" element={ <PrivateRoute>
            <HomePage />
          </PrivateRoute> }
        />
        {/* Attività nascosta dalla nav, mantenuta nel codice per futura reintegrazione Garmin */}
        <Route path="/activities" element={ <PrivateRoute>
            <ActivitiesPage />
          </PrivateRoute> }
        />
        <Route path="/paths" element={ <PrivateRoute>
            <PathsPage />
          </PrivateRoute> }
        />
        <Route path="/teams" element={ <PrivateRoute> 
            <TeamsPage /> 
          </PrivateRoute> }
        />
        <Route path="/createTeam" element={ <PrivateRoute> 
            <CreateTeamPage /> 
          </PrivateRoute> }
        />
        <Route path="/invites" element={ <PrivateRoute> 
            <InvitesPage /> 
          </PrivateRoute> }
        />
        <Route path="/profile" element={ <PrivateRoute> 
            <ProfilePage /> 
          </PrivateRoute> }
        />
        <Route path="/edit-profile" element={ <PrivateRoute>
            <EditProfile />
          </PrivateRoute> }
        />
        <Route path="/notifications" element={ <PrivateRoute>
            <NotificationsPage />
          </PrivateRoute> }
        />
        <Route path="/calendar" element={ <PrivateRoute>
            <CalendarPage />
          </PrivateRoute> }
        />
        <Route path="/analysis" element={ <PrivateRoute>
            <Suspense fallback={null}><AnalysisPage /></Suspense>
          </PrivateRoute> }
        />
        <Route path="/analysis/:id" element={ <PrivateRoute>
            <Suspense fallback={null}><ActivityAnalysisPage /></Suspense>
          </PrivateRoute> }
        />
        <Route path="/teams/:id" element={<TeamSelected />} />
      </Routes>
    </Router>
  );
}

export default App;
