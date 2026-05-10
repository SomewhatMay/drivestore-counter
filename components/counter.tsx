"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Cloud,
  CloudOff,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Save,
} from "lucide-react";

// How long to wait after the last button press before auto-saving (ms)
const AUTO_SAVE_DELAY = 3_000;

type StatusType = "idle" | "loading" | "saving" | "saved" | "error";
type Status = { type: StatusType; message: string };

// Which drivestore method is "active" at any given moment, for the API panel
type ActiveMethod = "exists" | "read" | "write" | "append" | "delete" | null;

export function Counter() {
  const { data: session } = useSession();

  const [count, setCount] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isDirty, setIsDirty] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [status, setStatus] = useState<Status>({
    type: "loading",
    message: "Connecting to Google Drive…",
  });
  const [activeMethod, setActiveMethod] = useState<ActiveMethod>(null);
  const [resetting, setResetting] = useState(false);

  // Refs keep auto-save callbacks up-to-date without needing them in dep arrays
  const countRef = useRef(count);
  const isDirtyRef = useRef(isDirty);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  countRef.current = count;
  isDirtyRef.current = isDirty;

  // ── Save counter to Drive via write() ──────────────────────────────────────
  const saveCounter = useCallback(async (value: number) => {
    setStatus({ type: "saving", message: "Saving to Google Drive…" });
    setActiveMethod("write");
    try {
      const res = await fetch("/api/counter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: value }),
      });
      if (!res.ok) throw new Error("Save failed");
      const data = (await res.json()) as { lastUpdated: string };
      setLastSaved(new Date(data.lastUpdated));
      setIsDirty(false);
      setStatus({ type: "saved", message: "Saved to Google Drive" });
    } catch {
      setStatus({
        type: "error",
        message: "Save failed — will retry on next action",
      });
    } finally {
      setActiveMethod(null);
    }
  }, []);

  // ── Schedule an auto-save (debounced) ─────────────────────────────────────
  const scheduleAutoSave = useCallback(
    (value: number) => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = setTimeout(() => {
        saveCounter(value);
      }, AUTO_SAVE_DELAY);
    },
    [saveCounter]
  );

  // ── Load counter on mount via exists() + read() ────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        // exists() fires on the server, then read() if the file is there
        setActiveMethod("exists");
        const res = await fetch("/api/counter");
        if (!res.ok) throw new Error("Load failed");
        const data = (await res.json()) as {
          count: number;
          exists: boolean;
          lastUpdated?: string;
        };

        setActiveMethod("read");
        // Small delay so the user can see "read()" light up in the panel
        await new Promise((r) => setTimeout(r, 400));

        setCount(data.count);
        if (data.lastUpdated) setLastSaved(new Date(data.lastUpdated));
        setStatus({
          type: "saved",
          message: data.exists
            ? `Loaded — last saved ${new Date(
                data.lastUpdated!
              ).toLocaleTimeString()}`
            : "No saved counter found — starting at 0",
        });
      } catch {
        setStatus({
          type: "error",
          message: "Could not load counter from Drive",
        });
      } finally {
        setActiveMethod(null);
        setInitialLoading(false);
      }
    }
    load();
  }, []);

  // ── Append a log entry via append() ───────────────────────────────────────
  const logAction = useCallback(async (action: string, value: number) => {
    setActiveMethod("append");
    try {
      await fetch("/api/counter", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, count: value }),
      });
    } catch {
      // Logging is non-critical; silently ignore failures
    } finally {
      setActiveMethod(null);
    }
  }, []);

  // ── Increment ──────────────────────────────────────────────────────────────
  const handleIncrement = useCallback(() => {
    const next = countRef.current + 1;
    setCount(next);
    setIsDirty(true);
    setStatus({ type: "idle", message: "Unsaved changes" });
    scheduleAutoSave(next);
    logAction("INCREMENT", next); // fire-and-forget
  }, [scheduleAutoSave, logAction]);

  // ── Decrement ──────────────────────────────────────────────────────────────
  const handleDecrement = useCallback(() => {
    const next = countRef.current - 1;
    setCount(next);
    setIsDirty(true);
    setStatus({ type: "idle", message: "Unsaved changes" });
    scheduleAutoSave(next);
    logAction("DECREMENT", next); // fire-and-forget
  }, [scheduleAutoSave, logAction]);

  // ── Manual save ───────────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    await saveCounter(countRef.current);
  }, [saveCounter]);

  // ── Reset — deletes both Drive files via delete() ─────────────────────────
  const handleReset = useCallback(async () => {
    const confirmed = window.confirm(
      "This will reset the counter to 0 and permanently delete all saved data from your Google Drive. Continue?"
    );
    if (!confirmed) return;

    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    setResetting(true);
    setActiveMethod("delete");
    setStatus({ type: "saving", message: "Deleting files from Google Drive…" });

    try {
      const res = await fetch("/api/counter", { method: "DELETE" });
      if (!res.ok) throw new Error("Reset failed");

      setCount(0);
      setIsDirty(false);
      setLastSaved(null);
      setStatus({
        type: "idle",
        message: "Counter reset — all Drive data deleted",
      });

      // After deleting, log the reset (append() will recreate the log file)
      await logAction("RESET", 0);
    } catch {
      setStatus({ type: "error", message: "Reset failed" });
    } finally {
      setActiveMethod(null);
      setResetting(false);
    }
  }, [logAction]);

  // Clean up the auto-save timer when the component unmounts
  useEffect(() => {
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, []);

  // ── Derived UI values ──────────────────────────────────────────────────────
  const user = session?.user;

  const statusColor =
    status.type === "error"
      ? "text-destructive"
      : status.type === "saved"
      ? "text-emerald-600 dark:text-emerald-400"
      : "text-muted-foreground";

  const StatusIcon =
    status.type === "loading" || status.type === "saving"
      ? Loader2
      : status.type === "saved"
      ? Cloud
      : CloudOff;

  // The five drivestore methods and when they're active
  const apiMethods: {
    key: ActiveMethod;
    method: string;
    trigger: string;
  }[] = [
    {
      key: "exists",
      method: "exists()",
      trigger: "On load — check if the counter file is saved",
    },
    {
      key: "read",
      method: "read()",
      trigger: "On load — fetch the saved counter value",
    },
    {
      key: "write",
      method: "write()",
      trigger: "On save — persist counter state to Drive",
    },
    {
      key: "append",
      method: "append()",
      trigger: "On +/− — append a line to the activity log",
    },
    {
      key: "delete",
      method: "delete()",
      trigger: "On reset — remove all files from Drive",
    },
  ];

  // ── Initial loading splash ─────────────────────────────────────────────────
  if (initialLoading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading your counter from Google Drive…</span>
        </div>
      </main>
    );
  }

  // ── Main UI ────────────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-background to-muted/40 p-6">
      <div className="w-full max-w-sm space-y-4">
        {/* ── User header ── */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar className="h-8 w-8">
              <AvatarImage src={user?.image ?? ""} alt={user?.name ?? "User"} />
              <AvatarFallback className="text-xs">
                {user?.name?.[0]?.toUpperCase() ?? "U"}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="text-sm font-medium leading-none truncate">
                {user?.name}
              </p>
              <p className="text-xs text-muted-foreground truncate mt-0.5">
                {user?.email}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => signOut()}
          >
            Sign out
          </Button>
        </div>

        {/* ── Counter card ── */}
        <Card>
          <CardHeader className="pb-0 pt-6 text-center">
            <CardTitle className="text-xs font-medium text-muted-foreground tracking-widest uppercase">
              Counter
            </CardTitle>
          </CardHeader>

          <CardContent className="pt-4 space-y-5">
            {/* Big number */}
            <div className="text-center py-4">
              <span className="text-8xl font-bold tabular-nums tracking-tight leading-none">
                {count}
              </span>
            </div>

            {/* +/− buttons */}
            <div className="flex gap-3">
              <Button
                variant="outline"
                size="lg"
                className="flex-1 h-14"
                onClick={handleDecrement}
                disabled={resetting}
                aria-label="Decrement"
              >
                <Minus className="h-5 w-5" />
              </Button>
              <Button
                size="lg"
                className="flex-1 h-14"
                onClick={handleIncrement}
                disabled={resetting}
                aria-label="Increment"
              >
                <Plus className="h-5 w-5" />
              </Button>
            </div>

            <Separator />

            {/* Status line */}
            <div className={`flex items-center gap-1.5 text-xs ${statusColor}`}>
              <StatusIcon
                className={`h-3.5 w-3.5 shrink-0 ${
                  status.type === "loading" || status.type === "saving"
                    ? "animate-spin"
                    : ""
                }`}
              />
              <span>{status.message}</span>
            </div>

            {/* Last saved timestamp */}
            {lastSaved && (
              <p className="text-xs text-muted-foreground -mt-3">
                Last saved at {lastSaved.toLocaleTimeString()}
              </p>
            )}

            {/* Action row */}
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={handleSave}
                disabled={!isDirty || status.type === "saving" || resetting}
              >
                {status.type === "saving" ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                )}
                {status.type === "saving" ? "Saving…" : "Save now"}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={handleReset}
                disabled={resetting}
                aria-label="Reset counter"
              >
                {resetting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* ── drivestore API panel ── */}
        <Card className="bg-muted/50 border-dashed">
          <CardHeader className="pb-2 pt-4">
            <CardTitle className="text-xs font-mono text-muted-foreground">
              drivestore API
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 space-y-2">
            {apiMethods.map(({ key, method, trigger }) => {
              const isActive = activeMethod === key;
              return (
                <div key={key} className="flex items-start gap-2.5 text-xs">
                  <code
                    className={`font-mono text-[11px] px-1.5 py-0.5 rounded border shrink-0 w-[84px] text-center transition-all duration-200 ${
                      isActive
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-primary border-border"
                    }`}
                  >
                    {method}
                  </code>
                  <span className="text-muted-foreground leading-[1.4rem] text-[11px]">
                    {trigger}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* ── Footer ── */}
        <p className="text-center text-xs text-muted-foreground">
          Auto-saves {AUTO_SAVE_DELAY / 1000}s after your last action ·{" "}
          <a
            href="https://github.com/SomewhatMay/drivestore"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground transition-colors"
          >
            View source on GitHub
          </a>
        </p>
      </div>
    </main>
  );
}
