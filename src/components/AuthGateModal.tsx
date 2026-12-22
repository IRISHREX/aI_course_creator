import { useState } from "react";
import { backendApi } from "@/integrations/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Clock, Loader2, Lock } from "lucide-react";

interface AuthGateModalProps {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  locked?: boolean;
  redirectTo?: string;
}

export function OAuthButtons({ redirectTo }: { redirectTo?: string }) {
  const target = redirectTo || `${window.location.pathname}${window.location.search}`;
  const startOAuth = (provider: "google" | "facebook" | "github") => {
    window.location.href = backendApi.auth.oauthUrl(provider, target);
  };

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
        <div className="relative flex justify-center text-[11px] text-muted-foreground">
          <span className="bg-background px-2">or login using</span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-10 justify-center"
          onClick={() => startOAuth("google")}
          title="Login using Google"
          aria-label="Login using Google"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-10 justify-center"
          onClick={() => startOAuth("facebook")}
          title="Login using Facebook"
          aria-label="Login using Facebook"
        >
          <svg className="h-4 w-4 text-[#1877F2]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.99 3.66 9.13 8.44 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.77l-.44 2.89h-2.33v6.99C18.34 21.13 22 16.99 22 12z" />
          </svg>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-10 justify-center"
          onClick={() => startOAuth("github")}
          title="Login using GitHub"
          aria-label="Login using GitHub"
        >
          <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
          </svg>
        </Button>
      </div>
    </div>
  );
}

export function AuthGateModal({ open, onOpenChange, locked = true, redirectTo }: AuthGateModalProps) {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await backendApi.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Signed in — continuing your reading!");
      } else {
        const { error } = await backendApi.auth.signUp({
          email,
          password,
          options: { data: { display_name: name || email.split("@")[0] } },
        });
        if (error) throw error;
        toast.success("Profile created! Your 7-day free trial has started.");
      }
      onOpenChange?.(false);
    } catch (err: any) {
      toast.error(err?.message || "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={locked ? undefined : onOpenChange}>
      <DialogContent
        className="max-w-sm"
        onInteractOutside={locked ? (e) => e.preventDefault() : undefined}
        onEscapeKeyDown={locked ? (e) => e.preventDefault() : undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Lock className="h-4 w-4 text-primary" />
            {locked ? "Sign in to continue reading" : "Sign in or Sign up"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {locked
              ? "Your free preview ended. Sign in or create a free profile for a 7-day trial."
              : "Create your profile to track reading progress and unlock your 7-day trial."}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-[11px] text-primary flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>Includes a <strong>7-day free trial</strong> while pending admin approval.</span>
        </div>

        <form onSubmit={submit} className="space-y-2.5">
          {mode === "signup" && (
            <div>
              <Label htmlFor="gate-name" className="text-xs">Full name</Label>
              <Input id="gate-name" className="h-9" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required />
            </div>
          )}
          <div>
            <Label htmlFor="gate-email" className="text-xs">Email</Label>
            <Input id="gate-email" className="h-9" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
          </div>
          <div>
            <Label htmlFor="gate-password" className="text-xs">Password</Label>
            <Input id="gate-password" className="h-9" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required />
          </div>
          <Button type="submit" variant="hero" className="w-full h-9" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {mode === "signup" ? "Create profile & start 7-day trial" : "Sign in"}
          </Button>
        </form>

        <OAuthButtons redirectTo={redirectTo} />

        <div className="text-center text-xs text-muted-foreground">
          {mode === "signup" ? (
            <>Already have an account? <button type="button" className="text-primary hover:underline" onClick={() => setMode("signin")}>Sign in</button></>
          ) : (
            <>Don't have an account? <button type="button" className="text-primary hover:underline" onClick={() => setMode("signup")}>Sign up</button></>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
