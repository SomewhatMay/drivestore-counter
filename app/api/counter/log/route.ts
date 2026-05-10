import { auth } from "@/lib/auth";
import { createDriveStore, DriveError } from "drivestore";
import { NextResponse } from "next/server";

const LOG_PATH = "counter/activity.log";

function getStore(accessToken: string) {
  return createDriveStore({ accessToken, rootName: "drivestore-demo" });
}

// GET /api/counter/log
// Uses exists() + read() to return the activity log lines newest-first.
export async function GET() {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const store = getStore(session.accessToken);

  try {
    const fileExists = await store.exists(LOG_PATH);
    if (!fileExists) {
      return NextResponse.json({ lines: [] }, { status: 404 });
    }

    const raw = await store.read(LOG_PATH);
    // Split on newlines, drop blanks, reverse so newest appears first
    const lines = raw.split("\n").filter(Boolean).reverse();
    return NextResponse.json({ lines });
  } catch (err) {
    if (err instanceof DriveError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
