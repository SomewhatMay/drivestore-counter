"use client";

import { useSession } from "next-auth/react";
import { LoginScreen } from "@/components/login-screen";
import { Counter } from "@/components/counter";
import { Loader2 } from "lucide-react";

export default function Home() {
  const { data: session, status } = useSession();

  // Auth.js is still resolving the session from the cookie
  if (status === "loading") {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading...</span>
        </div>
      </main>
    );
  }

  // Not signed in → show the login/marketing screen
  if (!session) {
    return <LoginScreen />;
  }

  // Signed in → show the counter
  return <Counter />;
}
