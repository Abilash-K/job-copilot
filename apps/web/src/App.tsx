import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { Login } from "@/pages/Login";
import { SetupNotice } from "@/pages/SetupNotice";
import { Runs } from "@/pages/Placeholders";
import { Inbox } from "@/pages/Inbox";
import { AddJob } from "@/pages/AddJob";
import { JobDetail } from "@/pages/JobDetail";
import { Shortlist } from "@/pages/Shortlist";
import { Tracker } from "@/pages/Tracker";
import { Settings } from "@/pages/Settings";

export function App() {
  const { session, loading } = useAuth();
  if (!supabase) return <SetupNotice />;
  if (loading)
    return <div className="grid min-h-full place-items-center text-sm text-ink-3">Loading…</div>;
  if (!session) return <Login />;
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Inbox />} />
          <Route path="add" element={<AddJob />} />
          <Route path="jobs/:id" element={<JobDetail />} />
          <Route path="shortlist" element={<Shortlist />} />
          <Route path="tracker" element={<Tracker />} />
          <Route path="runs" element={<Runs />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
