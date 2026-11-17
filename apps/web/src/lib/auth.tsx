import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

/** `recovery` is true after a password-reset link signed the user in (PASSWORD_RECOVERY event). */
type AuthState = { session: Session | null; loading: boolean; recovery: boolean };
const AuthContext = createContext<AuthState & { endRecovery: () => void }>({
  session: null,
  loading: true,
  recovery: false,
  endRecovery: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    loading: !!supabase,
    recovery: false,
  });

  useEffect(() => {
    if (!supabase) return;
    supabase.auth
      .getSession()
      .then(({ data }) => setState((s) => ({ ...s, session: data.session, loading: false })));
    const { data } = supabase.auth.onAuthStateChange((event, session) =>
      setState((s) => ({
        session,
        loading: false,
        recovery:
          event === "PASSWORD_RECOVERY" ? true : event === "SIGNED_OUT" ? false : s.recovery,
      })),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  const endRecovery = () => setState((s) => ({ ...s, recovery: false }));
  return <AuthContext.Provider value={{ ...state, endRecovery }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Map Supabase Auth errors to messages a person can act on. */
export function authErrorMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return "Wrong email or password";
  if (/email not confirmed/i.test(message)) return "Confirm your email first — check your inbox";
  if (/signups? not allowed|signups? (are )?disabled/i.test(message))
    return "Sign-ups are closed for this app";
  return message;
}
