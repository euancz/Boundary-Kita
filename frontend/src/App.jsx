
import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { api } from "./api";

import Login from "./pages/Login";
import DriverPortal from "./pages/DriverPortal";
import LoginLayout from "./components/LoginLayout";
import LoadingSkeleton from "./components/LoadingSkeleton";
import Dashboard from "./pages/Dashboard";
import DriverProfiles from "./pages/DriverProfiles";
import AddDriver from "./pages/AddDriver";
import MyProfile from "./pages/MyProfile";
import JeepneyUnits from "./pages/JeepneyUnits";
import JeepneyRoutes from "./pages/JeepneyRoutes";
import DailyCloseout from "./pages/DailyCloseout";
import BoundaryRecords from "./pages/BoundaryRecords";
import LiveTracking from "./pages/LiveTracking";
import BorrowRequests from "./pages/BorrowRequests";
import "./styles/modern.css";

function App() {
  const [session, setSession] = useState(null);
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const expire = () => {
      setSession({ username: null });
    };
    window.addEventListener("session-expired", expire);
    api("session/", { signal: controller.signal }).then(setSession).catch((error) => {
      if (!controller.signal.aborted) setFailure(error.message);
    });
    return () => {
      controller.abort();
      window.removeEventListener("session-expired", expire);
    };
  }, [attempt]);

  if (!session) {
    return (
      <LoginLayout>
        <h1>Sign in</h1>
        {failure ? <p className="operation-error" role="alert">{failure}</p>
          : <LoadingSkeleton layout="details" label="Checking session" />}
        {failure && (
          <button className="btn btn-navy" onClick={() => {
            setFailure("");
            setAttempt((current) => current + 1);
          }}>Try again</button>
        )}
      </LoginLayout>
    );
  }

  async function signOut() {
    setSession(await api("session/logout/", { method: "POST" }));
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/register" element={session.username ? <Navigate to="/" replace /> : <DriverPortal onRegister={setSession} />} />
        <Route element={session.username && session.role === "driver" ? <Outlet context={{ ...session, signOut }} /> : <Navigate to="/" replace />}>
          <Route path="/driver" element={<DriverPortal />} />
          <Route path="/driver/profile" element={<MyProfile driver />} />
          <Route path="/driver/boundaries" element={<DriverPortal view="balance" />} />
          <Route path="/driver/jeepneys" element={<DriverPortal view="borrow" />} />
          <Route path="/driver/map" element={<LiveTracking driverView />} />
        </Route>
        <Route path="/" element={session.username
          ? <Navigate to={session.role === "driver" ? "/driver" : "/dashboard"} replace />
          : <Login onLogin={setSession} />}
        />
        <Route element={session.username && session.role === "operator"
          ? <Outlet context={{ username: session.username, signOut }} />
          : <Navigate to="/" replace />}
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profile" element={<MyProfile />} />
          <Route path="/drivers" element={<DriverProfiles />} />
          <Route path="/drivers/add" element={<AddDriver key="add" />} />
          <Route path="/drivers/:id/edit" element={<AddDriver key="edit" />} />
          <Route path="/jeepneys" element={<JeepneyUnits />} />
          <Route path="/jeepney-routes" element={<JeepneyRoutes />} />
          <Route path="/closeout" element={<DailyCloseout />} />
          <Route path="/boundaries" element={<BoundaryRecords />} />
          <Route path="/tracking" element={<LiveTracking />} />
          <Route path="/requests" element={<BorrowRequests />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
