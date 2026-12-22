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
    <div className="grid gap-2">
      <Button type="button" variant="outline" className="w-full justify-center gap-2" onClick={() => startOAuth("google")}>
        <span className="font-bold text-red-500">G</span> Continue with Google
      </Button>
      <Button type="button" variant="outline" className="w-full justify-center gap-2" onClick={() => startOAuth("facebook")}>
        <span className="font-bold text-blue-600">f</span> Continue with Facebook
      </Button>
      <Button type="button" variant="outline" className="w-full justify-center gap-2" onClick={() => startOAuth("github")}>
        <span className="font-mono font-bold">GH</span> Continue with GitHub
      </Button>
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
        className="max-w-md"
        onInteractOutside={locked ? (e) => e.preventDefault() : undefined}
        onEscapeKeyDown={locked ? (e) => e.preventDefault() : undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-primary" />
            {locked ? "Sign in to continue reading" : "Sign in or Sign up"}
          </DialogTitle>
          <DialogDescription>
            {locked
              ? "Your 2-minute free preview ended. Sign in with OAuth or create a free profile to get a 7-day free trial."
              : "Create your profile to track reading progress and unlock your 7-day free trial."}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-primary flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0" />
          <span>Includes a <strong>7-day free trial</strong> while pending admin approval.</span>
        </div>

        <OAuthButtons redirectTo={redirectTo} />

        <div className="relative my-1">
          <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
          <div className="relative flex justify-center text-[10px] uppercase"><span className="bg-background px-2 text-muted-foreground">or with email</span></div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "signup" && (
            <div>
              <Label htmlFor="gate-name" className="text-xs">Full name</Label>
              <Input id="gate-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required />
            </div>
          )}
          <div>
            <Label htmlFor="gate-email" className="text-xs">Email</Label>
            <Input id="gate-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
          </div>
          <div>
            <Label htmlFor="gate-password" className="text-xs">Password</Label>
            <Input id="gate-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required />
          </div>
          <Button type="submit" variant="hero" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {mode === "signup" ? "Create profile & start 7-day trial" : "Sign in"}
          </Button>
        </form>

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
