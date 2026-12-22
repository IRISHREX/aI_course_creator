import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { backendApi } from "@/integrations/api/client";

interface AuthUser {
  id: string;
  email?: string;
  user_metadata?: Record<string, any>;
  app_metadata?: Record<string, any>;
}

interface AuthSession {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
  token_type: "bearer";
  user: AuthUser;
}

export type AccessStatus = "trial" | "approved" | "blocked";

interface AuthCtx {
  user: AuthUser | null;
  session: AuthSession | null;
  loading: boolean;
  accessStatus: AccessStatus;
  trialEndsAt: string | null;
  trialDaysLeft: number;
  hasAccess: boolean;
  authProvider: string;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  user: null,
  session: null,
  loading: true,
  accessStatus: "trial",
  trialEndsAt: null,
  trialDaysLeft: 7,
  hasAccess: true,
  authProvider: "email",
  refresh: async () => {},
  signOut: async () => {},
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data } = await backendApi.auth.getSession();
    setSession(data.session);
    setLoading(false);
  }, []);

  useEffect(() => {
    const { data: sub } = backendApi.auth.onAuthStateChange((_e, s) => setSession(s));
    void refresh();
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const user = session?.user ?? null;
  const appMeta = user?.app_metadata || {};
  const accessStatus: AccessStatus = appMeta.access_status || "trial";
  const trialEndsAt: string | null = appMeta.trial_ends_at || null;
  const trialDaysLeft = trialEndsAt
    ? Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : 7;
  const hasAccess = user ? appMeta.has_access !== false : true;
  const authProvider = user?.user_metadata?.auth_provider || "email";

  return (
    <Ctx.Provider value={{
      user,
      session,
      loading,
      accessStatus,
      trialEndsAt,
      trialDaysLeft,
      hasAccess,
      authProvider,
      refresh,
      signOut: async () => { await backendApi.auth.signOut(); },
    }}>
      {children}
    </Ctx.Provider>
  );
};

export const useAuth = () => useContext(Ctx);
