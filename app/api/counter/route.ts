import { auth } from "@/lib/auth";
import { createDriveStore, DriveError } from "drivestore";
import { NextResponse } from "next/server";

// Where we store things in the user's Google Drive app folder
const COUNTER_PATH = "counter/state.json";
const LOG_PATH = "counter/activity.log";

// Helper: create a store instance using the user's access token
function getStore(accessToken: string) {
  return createDriveStore({
    accessToken,
    rootName: "drivestore-demo", // namespaces our files under this root folder
  });
}

// ─── GET /api/counter ────────────────────────────────────────────────────────
// Showcases: exists() + read()
// Checks if the counter file exists, then reads it if so.
export async function GET() {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const store = getStore(session.accessToken);

  try {
    // exists() — non-throwing check before we attempt a read
    const fileExists = await store.exists(COUNTER_PATH);

    if (!fileExists) {
      // No file yet — first time using the app
      return NextResponse.json({ count: 0, exists: false });
    }

    // read() — fetch the file contents as a string, then parse
    const raw = await store.read(COUNTER_PATH);
    const data = JSON.parse(raw) as { count: number; lastUpdated: string };
    return NextResponse.json({ ...data, exists: true });
  } catch (err) {
    if (err instanceof DriveError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

// ─── POST /api/counter ───────────────────────────────────────────────────────
// Showcases: write()
// Fully overwrites the counter file with the new value.
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const store = getStore(session.accessToken);
  const body = (await req.json()) as { count: number };

  try {
    const data = {
      count: body.count,
      lastUpdated: new Date().toISOString(),
    };

    // write() — creates or overwrites the file; intermediate folders are auto-created
    await store.write(COUNTER_PATH, JSON.stringify(data, null, 2));

    return NextResponse.json({ success: true, lastUpdated: data.lastUpdated });
  } catch (err) {
    if (err instanceof DriveError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

// ─── PATCH /api/counter ──────────────────────────────────────────────────────
// Showcases: append()
// Adds a timestamped line to the activity log without overwriting previous entries.
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const store = getStore(session.accessToken);
  const body = (await req.json()) as { action: string; count: number };

  try {
    const entry = `${new Date().toISOString()} | ${body.action.padEnd(
      10
    )} | count=${body.count}\n`;

    // append() — creates the file if it doesn't exist; appends otherwise
    await store.append(LOG_PATH, entry);

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof DriveError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

// ─── DELETE /api/counter ─────────────────────────────────────────────────────
// Showcases: exists() + delete()
// Checks existence before deleting, for both the counter and the log.
export async function DELETE() {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const store = getStore(session.accessToken);

  try {
    // exists() before delete() to avoid a 404 DriveError on a clean slate
    const counterExists = await store.exists(COUNTER_PATH);
    if (counterExists) await store.delete(COUNTER_PATH);

    const logExists = await store.exists(LOG_PATH);
    if (logExists) await store.delete(LOG_PATH);

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof DriveError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
