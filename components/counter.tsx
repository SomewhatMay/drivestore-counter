"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Cloud,
  CloudOff,
  FileText,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Terminal,
} from "lucide-react";

// How long after the last button press before auto-saving
const AUTO_SAVE_DELAY = 3_000;

// ─── Types ────────────────────────────────────────────────────────────────────

type StatusType = "idle" | "loading" | "saving" | "saved" | "error";
type Status = { type: StatusType; message: string };

// Which drivestore method is visually highlighted in the API panel right now
type ActiveMethod = "exists" | "read" | "write" | "append" | "delete" | null;

// One entry in the session-scoped call history panel
type CallEntry = {
  id: number;
  timestamp: Date;
  method: string;
  params: string;
  result: string;
  isError: boolean;
};

// ─── Component ────────────────────────────────────────────────────────────────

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

  // Session call history — records every drivestore method called since page load
  const [callHistory, setCallHistory] = useState<CallEntry[]>([]);
  const callIdRef = useRef(0);

  // Activity log lines read back from the Drive file
  const [activityLog, setActivityLog] = useState<string[]>([]);
  const [logLoading, setLogLoading] = useState(false);

  // Stable refs so callbacks can read current values without being re-created
  const countRef = useRef(count);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  countRef.current = count;

  // ── Helper: push a call into the session history ───────────────────────────
  const addCall = useCallback(
    (method: string, params: string, result: string, isError = false) => {
      setCallHistory((prev) => [
        {
          id: ++callIdRef.current,
          timestamp: new Date(),
          method,
          params,
          result,
          isError,
        },
        ...prev,
      ]);
    },
    []
  );

  // ── Load the activity log from Drive ──────────────────────────────────────
  const loadActivityLog = useCallback(async () => {
    setLogLoading(true);
    try {
      const res = await fetch("/api/counter/log");
      if (res.status === 404) {
        setActivityLog([]);
        return;
      }
      if (!res.ok) throw new Error("Failed to load log");
      const data = (await res.json()) as { lines: string[] };
      setActivityLog(data.lines);
    } catch {
      setActivityLog([]);
    } finally {
      setLogLoading(false);
    }
  }, []);

  // ── Save counter to Drive via write() ─────────────────────────────────────
  const saveCounter = useCallback(
    async (value: number) => {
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
        addCall(
          "write()",
          `"counter/state.json", { count: ${value} }`,
          `{ success: true, lastUpdated: "${data.lastUpdated}" }`
        );
      } catch {
        setStatus({
          type: "error",
          message: "Save failed — will retry on next action",
        });
        addCall(
          "write()",
          `"counter/state.json", { count: ${value} }`,
          "Error: Save failed",
          true
        );
      } finally {
        setActiveMethod(null);
      }
    },
    [addCall]
  );

  // ── Schedule a debounced auto-save ────────────────────────────────────────
  const scheduleAutoSave = useCallback(
    (value: number) => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = setTimeout(
        () => saveCounter(value),
        AUTO_SAVE_DELAY
      );
    },
    [saveCounter]
  );

  // ── Load counter on mount — calls exists() then read() ────────────────────
  useEffect(() => {
    async function load() {
      try {
        setActiveMethod("exists");
        const res = await fetch("/api/counter");
        if (!res.ok) throw new Error("Load failed");
        const data = (await res.json()) as {
          count: number;
          exists: boolean;
          lastUpdated?: string;
        };

        addCall("exists()", '"counter/state.json"', `${data.exists}`);

        setActiveMethod("read");
        // Brief pause so the panel visually shows "read()" lighting up
        await new Promise((r) => setTimeout(r, 400));

        if (data.exists) {
          addCall(
            "read()",
            '"counter/state.json"',
            `{ count: ${data.count}, lastUpdated: "${data.lastUpdated}" }`
          );
        }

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
        addCall("exists()", '"counter/state.json"', "Error: Load failed", true);
      } finally {
        setActiveMethod(null);
        setInitialLoading(false);
        // Load the activity log in parallel with the UI becoming visible
        loadActivityLog();
      }
    }
    load();
  }, [addCall, loadActivityLog]);

  // ── Append a timestamped entry to the activity log via append() ───────────
  const logAction = useCallback(
    async (action: string, value: number) => {
      setActiveMethod("append");
      const ts = new Date().toISOString();
      const entryDisplay = `${ts} | ${action.padEnd(10)} | count=${value}`;
      try {
        const res = await fetch("/api/counter", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, count: value }),
        });
        if (!res.ok) throw new Error("Log failed");
        // Optimistically prepend the new line so the UI updates instantly
        setActivityLog((prev) => [entryDisplay, ...prev]);
        addCall(
          "append()",
          `"counter/activity.log", "${ts} | ${action} | count=${value}\\n"`,
          "{ success: true }"
        );
      } catch {
        addCall(
          "append()",
          `"counter/activity.log", "${action}…"`,
          "Error: Log failed",
          true
        );
      } finally {
        setActiveMethod(null);
      }
    },
    [addCall]
  );

  // ── Increment ──────────────────────────────────────────────────────────────
  const handleIncrement = useCallback(() => {
    const next = countRef.current + 1;
    setCount(next);
    setIsDirty(true);
    setStatus({ type: "idle", message: "Unsaved changes" });
    scheduleAutoSave(next);
    logAction("INCREMENT", next);
  }, [scheduleAutoSave, logAction]);

  // ── Decrement ──────────────────────────────────────────────────────────────
  const handleDecrement = useCallback(() => {
    const next = countRef.current - 1;
    setCount(next);
    setIsDirty(true);
    setStatus({ type: "idle", message: "Unsaved changes" });
    scheduleAutoSave(next);
    logAction("DECREMENT", next);
  }, [scheduleAutoSave, logAction]);

  // ── Manual save ───────────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    await saveCounter(countRef.current);
  }, [saveCounter]);

  // ── Reset — deletes both Drive files via exists() + delete() ──────────────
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

      // Record the exists() + delete() pairs the server performed
      addCall("exists()", '"counter/state.json"', "true");
      addCall("delete()", '"counter/state.json"', "{ success: true }");
      addCall("exists()", '"counter/activity.log"', "true");
      addCall("delete()", '"counter/activity.log"', "{ success: true }");

      setCount(0);
      setIsDirty(false);
      setLastSaved(null);
      setActivityLog([]);
      setStatus({
        type: "idle",
        message: "Counter reset — all Drive data deleted",
      });

      // append() after delete() will recreate the log file from scratch
      await logAction("RESET", 0);
    } catch {
      setStatus({ type: "error", message: "Reset failed" });
      addCall("delete()", '"counter/state.json"', "Error: Reset failed", true);
    } finally {
      setActiveMethod(null);
      setResetting(false);
    }
  }, [addCall, logAction]);

  // Cleanup: cancel any pending auto-save when the component unmounts
  useEffect(() => {
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, []);

  // ── Derived values ─────────────────────────────────────────────────────────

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

  // The five drivestore methods shown in the API panel
  const apiMethods: { key: ActiveMethod; method: string; trigger: string }[] = [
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

  // ── Skeleton loading UI ────────────────────────────────────────────────────
  // Shown while the initial exists() + read() calls are in flight.
  // Mirrors the real layout so the page doesn't jump when data arrives.

  if (initialLoading) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-background to-muted/40 p-6">
        <div className="w-full max-w-sm space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Skeleton className="h-8 w-8 rounded-full" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-36" />
              </div>
            </div>
            <Skeleton className="h-8 w-16 rounded-md" />
          </div>

          {/* Counter card */}
          <Card>
            <CardContent className="pt-6 space-y-5">
              <div className="text-center py-4 flex justify-center">
                <Skeleton className="h-24 w-40 rounded-lg" />
              </div>
              <div className="flex gap-3">
                <Skeleton className="h-14 flex-1 rounded-md" />
                <Skeleton className="h-14 flex-1 rounded-md" />
              </div>
              <Separator />
              <Skeleton className="h-3.5 w-52" />
              <div className="flex gap-2">
                <Skeleton className="h-9 flex-1 rounded-md" />
                <Skeleton className="h-9 w-9 rounded-md" />
              </div>
            </CardContent>
          </Card>

          {/* API panel */}
          <Card className="bg-muted/50 border-dashed">
            <CardContent className="pt-4 pb-4 space-y-2.5">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <Skeleton className="h-6 w-[84px] rounded" />
                  <Skeleton
                    className="h-3.5 rounded"
                    style={{ width: `${60 + (i % 3) * 15}%` }}
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Call history */}
          <Card>
            <CardContent className="pt-4 pb-4 space-y-2">
              <div className="flex items-center justify-between mb-1">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-10" />
              </div>
              {[...Array(2)].map((_, i) => (
                <div key={i} className="rounded-md border p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Activity log */}
          <Card>
            <CardContent className="pt-4 pb-4 space-y-1.5">
              <div className="flex items-center justify-between mb-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-6 w-6 rounded-md" />
              </div>
              {[...Array(3)].map((_, i) => (
                <Skeleton
                  key={i}
                  className="h-4 rounded"
                  style={{ width: `${75 + (i % 3) * 8}%` }}
                />
              ))}
            </CardContent>
          </Card>
        </div>
      </main>
    );
  }

  // ── Main UI ────────────────────────────────────────────────────────────────

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-background to-muted/40 p-6">
      <div className="w-full max-w-sm space-y-4">
        {/* ── User header ──────────────────────────────────────────────────── */}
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

        {/* ── Counter card ─────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-0 pt-6 text-center">
            <CardTitle className="text-xs font-medium text-muted-foreground tracking-widest uppercase">
              Counter
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-5">
            {/* Big number display */}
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

            {/* Drive sync status */}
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

            {lastSaved && (
              <p className="text-xs text-muted-foreground -mt-3">
                Last saved at {lastSaved.toLocaleTimeString()}
              </p>
            )}

            {/* Save / Reset row */}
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

        {/* ── drivestore API panel ──────────────────────────────────────────── */}
        {/* Each badge lights up (inverts) while that method is running server-side */}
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

        {/* ── Session call history ──────────────────────────────────────────── */}
        {/* Every drivestore call made since page load, newest first */}
        <Card>
          <CardHeader className="pb-2 pt-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-mono text-muted-foreground flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5" />
                Session call log
              </CardTitle>
              <span className="text-[10px] text-muted-foreground">
                {callHistory.length} call{callHistory.length !== 1 ? "s" : ""}
              </span>
            </div>
          </CardHeader>
          <CardContent className="pb-4">
            {callHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">
                No calls yet — press + or − to start
              </p>
            ) : (
              <ScrollArea className="h-48">
                <div className="space-y-1.5 pr-3">
                  {callHistory.map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-md border p-2.5 text-[11px] font-mono space-y-1 ${
                        entry.isError
                          ? "border-destructive/30 bg-destructive/5"
                          : "border-border bg-muted/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <code
                          className={`text-[11px] font-semibold ${
                            entry.isError ? "text-destructive" : "text-primary"
                          }`}
                        >
                          store.{entry.method}
                        </code>
                        <span className="text-muted-foreground text-[10px] shrink-0">
                          {entry.timestamp.toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="text-muted-foreground truncate">
                        <span className="text-foreground/50">params </span>
                        {entry.params}
                      </div>
                      <div
                        className={`truncate ${
                          entry.isError
                            ? "text-destructive"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        <span className="text-foreground/50">return </span>
                        {entry.result}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>

        {/* ── Activity log ─────────────────────────────────────────────────── */}
        {/* The raw contents of counter/activity.log from Drive */}
        <Card>
          <CardHeader className="pb-2 pt-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-mono text-muted-foreground flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                Activity log
              </CardTitle>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={loadActivityLog}
                disabled={logLoading}
                aria-label="Refresh activity log"
              >
                <RefreshCw
                  className={`h-3 w-3 ${logLoading ? "animate-spin" : ""}`}
                />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pb-4">
            {logLoading ? (
              <div className="space-y-1.5">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-4 w-full rounded" />
                ))}
              </div>
            ) : activityLog.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">
                No activity yet — press + or − to start logging
              </p>
            ) : (
              <ScrollArea className="h-36">
                <div className="space-y-px pr-3 font-mono text-[11px]">
                  {activityLog.map((line, i) => (
                    <div
                      key={i}
                      className="text-muted-foreground py-1 border-b border-border/40 last:border-0 truncate"
                    >
                      {line}
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
            <p className="text-[10px] text-muted-foreground mt-3">
              Stored in your Drive via{" "}
              <code className="font-mono">append()</code> — one line per action
            </p>
          </CardContent>
        </Card>

        {/* ── Footer ───────────────────────────────────────────────────────── */}
        <p className="text-center text-xs text-muted-foreground pb-6">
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
