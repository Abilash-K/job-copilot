import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Spinner } from "@/components/ui/spinner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { Login } from "@/pages/Login";
import { ResetPassword } from "@/pages/ResetPassword";
import { SetupNotice } from "@/pages/SetupNotice";
import { Runs } from "@/pages/Runs";
import { SearchSettings } from "@/pages/SearchSettings";
import { Watchlist } from "@/pages/Watchlist";
import { Inbox } from "@/pages/Inbox";
import { AddJob } from "@/pages/AddJob";
import { JobDetail } from "@/pages/JobDetail";
import { Shortlist } from "@/pages/Shortlist";
import { Tracker } from "@/pages/Tracker";
import { Settings } from "@/pages/Settings";

export function App() {
  const { session, loading, recovery } = useAuth();
  const { pathname } = useLocation();
  if (!supabase) return <SetupNotice />;
  if (loading)
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner className="size-6" />
      </div>
    );
  // A password-reset link may land on "/" (Supabase falls back to the Site URL).
  if (recovery && pathname !== "/reset-password") return <Navigate to="/reset-password" replace />;
  return (
    <Routes>
      {/* Reachable with or without a session: the recovery link signs the user in. */}
      <Route path="reset-password" element={<ResetPassword />} />
      {session ? (
        <Route element={<AppShell />}>
          <Route index element={<Inbox />} />
          <Route path="add" element={<AddJob />} />
          <Route path="jobs/:id" element={<JobDetail />} />
          <Route path="shortlist" element={<Shortlist />} />
          <Route path="tracker" element={<Tracker />} />
          <Route path="runs" element={<Runs />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/search" element={<SearchSettings />} />
          <Route path="settings/watchlist" element={<Watchlist />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      ) : (
        <Route path="*" element={<Login />} />
      )}
    </Routes>
  );
}
