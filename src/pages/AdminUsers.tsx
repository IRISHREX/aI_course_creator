import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { backendApi } from "@/integrations/api/client";
import { useIsAdmin } from "@/hooks/useAdmin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Shield, ShieldCheck, User as UserIcon, Trash2, Loader2, CheckCircle2, Ban, Link2, BookOpen, Clock } from "lucide-react";
import { toast } from "sonner";

interface ReadingItem {
  topicId: string;
  topicTitle: string;
  courseTitle: string;
  unit: number;
  orderIndex: number;
  passed: boolean;
  bestQuizScore: number;
  updatedAt: string;
}

interface UserRow {
  id: string;
  email: string;
  displayName: string | null;
  authProvider: string;
  accessStatus: "trial" | "approved" | "blocked";
  trialEndsAt: string | null;
  inviteToken?: string;
  createdAt: string;
  roles: string[];
  readingActivity: ReadingItem[];
}

export default function AdminUsers() {
  const { isAdmin, isSuperAdmin, loading: aLoad } = useIsAdmin();
  const nav = useNavigate();
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [guestLimit, setGuestLimit] = useState<number>(120);
  const [savingLimit, setSavingLimit] = useState(false);
  const [trialDays, setTrialDays] = useState<number>(7);
  const [customTrialInput, setCustomTrialInput] = useState<string>("");
  const [trialPreset, setTrialPreset] = useState<string>("7");
  const [savingTrial, setSavingTrial] = useState(false);

  const GUEST_LIMIT_OPTIONS = [
    { value: "0", label: "Instantly (0s)" },
    { value: "15", label: "After 15 seconds" },
    { value: "30", label: "After 30 seconds" },
    { value: "120", label: "After 2 minutes" },
    { value: "300", label: "After 5 minutes" },
    { value: "3600", label: "After 1 hour" },
    { value: "18000", label: "After 5 hours" },
  ];

  const TRIAL_DAY_OPTIONS = [
    { value: "7", label: "7 days" },
    { value: "10", label: "10 days" },
    { value: "12", label: "12 days" },
    { value: "15", label: "15 days" },
    { value: "30", label: "1 month (30 days)" },
    { value: "365", label: "1 year (365 days)" },
    { value: "custom", label: "Custom days" },
  ];

  useEffect(() => { if (!aLoad && !isAdmin) nav("/"); }, [isAdmin, aLoad, nav]);

  const load = async () => {
    setLoading(true);
    try {
      const [data, limitRes, trialRes] = await Promise.all([
        backendApi.adminUsers.list(),
        backendApi.auth.getGuestLimit().catch(() => ({ guestReadLimitSeconds: 120 })),
        backendApi.adminUsers.getTrialDays().catch(() => ({ defaultTrialDays: 7 })),
      ]);
      if (typeof limitRes?.guestReadLimitSeconds === "number") {
        setGuestLimit(limitRes.guestReadLimitSeconds);
      }
      if (typeof trialRes?.defaultTrialDays === "number") {
        const d = trialRes.defaultTrialDays;
        setTrialDays(d);
        if (["7", "10", "12", "15", "30", "365"].includes(String(d))) {
          setTrialPreset(String(d));
        } else {
          setTrialPreset("custom");
          setCustomTrialInput(String(d));
        }
      }
      setRows((data?.users || []).map((u: any) => ({
        id: u.id,
        email: u.email,
        displayName: u.displayName || null,
        authProvider: u.authProvider || "email",
        accessStatus: u.accessStatus || "trial",
        trialEndsAt: u.trialEndsAt || null,
        inviteToken: u.inviteToken || "",
        createdAt: u.createdAt,
        roles: Array.isArray(u.roles) ? u.roles.map((r: any) => r.role) : ["user"],
        readingActivity: Array.isArray(u.readingActivity) ? u.readingActivity : [],
      })));
    } catch (e: any) {
      toast.error(e?.message || "Failed to load users");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin]);

  if (aLoad) return <div className="container py-20 text-muted-foreground">Loading…</div>;
  if (!isAdmin) return null;

  const setRole = async (userId: string, role: "admin" | "super_admin", grant: boolean) => {
    setBusyId(userId);
    try {
      if (grant) {
        const { error } = await backendApi.from("user_roles").insert({ user_id: userId, role });
        if (error && !error.message.includes("duplicate")) throw error;
      } else {
        const { error } = await backendApi.from("user_roles").delete().eq("user_id", userId).eq("role", role);
        if (error) throw error;
      }
      toast.success(`${grant ? "Granted" : "Revoked"} ${role}`);
      void load();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusyId(null); }
  };

  const setAccess = async (userId: string, status: "trial" | "approved" | "blocked", extendDays?: number) => {
    setBusyId(userId);
    try {
      await backendApi.adminUsers.setAccess(userId, status, extendDays);
      toast.success(status === "approved" ? "User approved to read" : status === "blocked" ? "User blocked" : "7-day trial updated");
      void load();
    } catch (e: any) {
      toast.error(e?.message || "Could not update access");
    } finally {
      setBusyId(null);
    }
  };

  const copyInviteLink = async (user: UserRow) => {
    if (!user.inviteToken) {
      toast.error("No invite link token available for this user");
      return;
    }
    const url = `${window.location.origin}/auth?invite=${encodeURIComponent(user.inviteToken)}`;
    await navigator.clipboard.writeText(url);
    toast.success(`Copied approval link for ${user.email}`);
  };

  const updateGuestLimit = async (value: string) => {
    const seconds = Number(value);
    setGuestLimit(seconds);
    setSavingLimit(true);
    try {
      await backendApi.adminUsers.setGuestLimit(seconds);
      toast.success("Guest login prompt timer updated");
    } catch (e: any) {
      toast.error(e?.message || "Failed to update timer");
    } finally {
      setSavingLimit(false);
    }
  };

  const updateTrialDays = async (days: number) => {
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      toast.error("Enter a valid number of days (1–3650)");
      return;
    }
    setSavingTrial(true);
    try {
      await backendApi.adminUsers.setTrialDays(days);
      setTrialDays(days);
      toast.success(`Auto-disable / trial duration set to ${days} day${days === 1 ? "" : "s"}`);
    } catch (e: any) {
      toast.error(e?.message || "Failed to update trial duration");
    } finally {
      setSavingTrial(false);
    }
  };

  const handleTrialPresetChange = (value: string) => {
    setTrialPreset(value);
    if (value !== "custom") {
      void updateTrialDays(Number(value));
    }
  };

  const visible = rows.filter(r =>
    !filter ||
    r.displayName?.toLowerCase().includes(filter.toLowerCase()) ||
    r.email?.toLowerCase().includes(filter.toLowerCase()) ||
    r.id.includes(filter)
  );

  return (
    <div className="container max-w-5xl py-10">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold flex items-center gap-2">
            <Shield className="h-6 w-6 text-primary" /> Users, Access & Reading Activity
          </h1>
          <p className="text-muted-foreground text-sm">{rows.length} users · approve readers, send invite links, and see who is reading what</p>
        </div>
        <Input placeholder="Search by name, email, or id…" value={filter} onChange={e => setFilter(e.target.value)} className="max-w-xs" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 mb-5">
        <div className="glass rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-medium text-sm flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" /> Guest Reading Login Prompt
            </div>
            <p className="text-xs text-muted-foreground">
              When unauthenticated visitors are prompted to log in.
            </p>
          </div>
          <Select value={String(guestLimit)} onValueChange={updateGuestLimit} disabled={savingLimit}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Select time limit" />
            </SelectTrigger>
            <SelectContent>
              {GUEST_LIMIT_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="glass rounded-xl p-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-medium text-sm flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" /> Auto-Disable / Trial Duration
              </div>
              <p className="text-xs text-muted-foreground">
                Trial accounts auto-disable after {trialDays} day{trialDays === 1 ? "" : "s"} unless approved.
              </p>
            </div>
            <Select value={trialPreset} onValueChange={handleTrialPresetChange} disabled={savingTrial}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Select duration" />
              </SelectTrigger>
              <SelectContent>
                {TRIAL_DAY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {trialPreset === "custom" && (
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={3650}
                value={customTrialInput}
                onChange={(e) => setCustomTrialInput(e.target.value)}
                placeholder="Enter days (e.g. 21)"
                className="h-8 text-xs"
              />
              <Button size="sm" variant="hero" disabled={savingTrial} onClick={() => updateTrialDays(Number(customTrialInput))}>
                Apply
              </Button>
            </div>
          )}
        </div>
      </div>

      {loading ? <div className="text-muted-foreground">Loading…</div> : (
        <div className="space-y-3">
          {visible.map(r => {
            const isSA = r.roles.includes("super_admin");
            const isA = r.roles.includes("admin");
            const daysLeft = r.trialEndsAt
              ? Math.max(0, Math.ceil((new Date(r.trialEndsAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
              : 0;
            return (
              <div key={r.id} className="glass rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-full bg-primary/10 grid place-items-center shrink-0">
                      {isSA ? <ShieldCheck className="h-5 w-5 text-primary" /> : isA ? <Shield className="h-5 w-5 text-primary" /> : <UserIcon className="h-5 w-5 text-muted-foreground" />}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium truncate flex items-center gap-2 flex-wrap">
                        <span>{r.displayName || "—"}</span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-mono uppercase text-muted-foreground">
                          {r.authProvider}
                        </span>
                        {r.accessStatus === "approved" ? (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                            Approved
                          </span>
                        ) : r.accessStatus === "blocked" ? (
                          <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-600 dark:text-red-400">
                            Blocked
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> 7d Trial ({daysLeft}d left)
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-muted-foreground truncate">{r.email}</div>
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {isSA && <span className="text-primary mr-2">super admin</span>}
                        {isA && <span className="mr-2">admin</span>}
                        <span>joined {new Date(r.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-1.5 flex-wrap">
                    {r.accessStatus !== "approved" && (
                      <Button variant="hero" size="sm" disabled={busyId === r.id} onClick={() => setAccess(r.id, "approved")}>
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Allow to read
                      </Button>
                    )}
                    {r.accessStatus !== "blocked" && (
                      <Button variant="outline" size="sm" disabled={busyId === r.id} onClick={() => setAccess(r.id, "blocked")}>
                        <Ban className="h-3.5 w-3.5 mr-1" /> Block
                      </Button>
                    )}
                    <Button variant="outline" size="sm" disabled={busyId === r.id} onClick={() => copyInviteLink(r)} title="Copy approval link to send to user">
                      <Link2 className="h-3.5 w-3.5 mr-1" /> Copy link
                    </Button>
                    {isSuperAdmin && (
                      <>
                        <Button variant="outline" size="sm" disabled={busyId === r.id} onClick={() => setRole(r.id, "admin", !isA)}>
                          {busyId === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : isA ? "Revoke admin" : "Make admin"}
                        </Button>
                        <Button variant="destructive" size="sm" disabled={busyId === r.id} onClick={async () => {
                          if (!confirm("Delete this user?")) return;
                          await backendApi.from("profiles").delete().eq("id", r.id);
                          toast.success("Deleted");
                          void load();
                        }}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {r.readingActivity.length > 0 && (
                  <div className="rounded-lg border border-border/50 bg-background/40 p-2.5 text-xs">
                    <div className="font-medium text-muted-foreground mb-1.5 flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 text-primary" /> Currently reading / recently viewed:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.readingActivity.slice(0, 6).map((item) => (
                        <span key={item.topicId} className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px]">
                          <span className="font-medium">{item.courseTitle}</span>
                          <span className="text-muted-foreground">· {item.unit}.{item.orderIndex} {item.topicTitle}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
