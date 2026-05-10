"use client";

import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

// Every drivestore method and where it's used in this demo
const API_METHODS = [
  {
    method: "exists()",
    description: "Check whether a counter file is already saved",
  },
  {
    method: "read()",
    description: "Load your saved counter value on sign-in",
  },
  {
    method: "write()",
    description: "Persist the counter state to Drive",
  },
  {
    method: "append()",
    description: "Log every button press without overwriting",
  },
  {
    method: "delete()",
    description: "Wipe all Drive data on reset",
  },
];

export function LoginScreen() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-background to-muted/40 p-6">
      <div className="w-full max-w-md space-y-6">
        {/* Logo + tagline */}
        <div className="text-center space-y-3">
          <div className="flex items-center justify-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-bold text-xl select-none">
              D
            </div>
            <span className="text-2xl font-bold tracking-tight">
              drivestore
            </span>
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed max-w-xs mx-auto">
            A live demo showing how{" "}
            <code className="font-mono text-xs bg-muted border border-border px-1.5 py-0.5 rounded">
              drivestore
            </code>{" "}
            syncs app data to your Google Drive's private app folder — no custom
            backend required.
          </p>
        </div>

        {/* API surface breakdown */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">What this demo covers</CardTitle>
            <CardDescription className="text-xs">
              Every method from the drivestore API, used in a real flow
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {API_METHODS.map(({ method, description }) => (
              <div key={method} className="flex items-center gap-3 text-sm">
                <code className="font-mono text-xs bg-muted border border-border px-1.5 py-0.5 rounded text-primary shrink-0 w-[88px] text-center">
                  {method}
                </code>
                <span className="text-muted-foreground text-xs leading-relaxed">
                  {description}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Sign-in button */}
        <Button
          className="w-full gap-2.5"
          size="lg"
          onClick={() => signIn("google")}
        >
          {/* Google's official brand SVG */}
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              fill="#EA4335"
            />
          </svg>
          Sign in with Google
        </Button>

        <p className="text-center text-xs text-muted-foreground leading-relaxed">
          Your data lives privately in your Google Drive's hidden app folder —
          invisible to other apps, inaccessible to other users.
        </p>
      </div>
    </main>
  );
}
