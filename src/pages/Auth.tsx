import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { backendApi } from "@/integrations/api/client";
import { useAuth } from "@/hooks/useAuth";
import { OAuthButtons } from "@/components/AuthGateModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Clock, Radio } from "lucide-react";

export default function Auth() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const oauthToken = searchParams.get("oauth_token");
    const oauthError = searchParams.get("oauth_error");
    const invite = searchParams.get("invite");
    const redirect = searchParams.get("redirect") || "/";

    if (oauthError) {
      toast.error(oauthError);
    }
    if (oauthToken) {
      backendApi.auth.setToken(oauthToken);
      toast.success("Signed in! Your 7-day free trial is active.");
      nav(redirect, { replace: true });
      return;
    }
    if (invite) {
      backendApi.auth.acceptInvite(invite)
        .then(() => {
          toast.success("Access approved! Welcome.");
          nav(redirect, { replace: true });
        })
        .catch((err: any) => toast.error(err?.message || "Invalid approval link"));
    }
  }, [searchParams, nav]);

  useEffect(() => {
    const redirect = searchParams.get("redirect") || "/";
    if (user && !searchParams.get("invite")) nav(redirect, { replace: true });
  }, [user, nav, searchParams]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const { error } = await backendApi.auth.signUp({
          email, password,
          options: {
            emailRedirectTo: window.location.origin + "/",
            data: { display_name: name || email.split("@")[0] },
          },
        });
        if (error) throw error;
        toast.success("Account created. You're in!");
      } else {
        const { error } = await backendApi.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Welcome back!");
      }
    } catch (err: any) {
      toast.error(err.message || "Auth failed");
    } finally { setBusy(false); }
  };

  return (
    <div className="container flex min-h-[calc(100vh-4rem)] max-w-md items-center py-10">
      <div className="glass w-full rounded-lg p-6 shadow-lg sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="grid h-11 w-11 place-items-center rounded-lg bg-primary">
            <Radio className="h-6 w-6 text-primary-foreground" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">{mode === "signin" ? "Welcome back" : "Join AI Course Creator"}</h1>
            <p className="text-xs text-muted-foreground">Track progress & unlock your 7-day free trial</p>
          </div>
        </div>
        <div className="mb-4 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-primary flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0" />
          <span>New accounts include a <strong>7-day free trial</strong> while pending admin approval.</span>
        </div>
        <OAuthButtons redirectTo={searchParams.get("redirect") || "/"} />
        <div className="relative my-4">
          <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
          <div className="relative flex justify-center text-[10px] uppercase"><span className="bg-background px-2 text-muted-foreground">or with email</span></div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          {mode === "signup" && (
            <div>
              <Label htmlFor="name">Display name</Label>
              <Input id="name" value={name} onChange={e => setName(e.target.value)} placeholder="Ada Lovelace" />
            </div>
          )}
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="pw">Password</Label>
            <Input id="pw" type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} />
          </div>
          <Button type="submit" variant="hero" size="lg" className="w-full" disabled={busy}>
            {busy ? "Please wait..." : (mode === "signin" ? "Sign in" : "Create account")}
          </Button>
        </form>
        <button onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="mt-4 text-sm text-muted-foreground hover:text-primary w-full text-center">
          {mode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}
