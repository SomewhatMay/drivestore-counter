# drivestore-demo

![Next.js](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)
![Auth.js](https://img.shields.io/badge/Auth.js-v5-7c3aed?style=flat-square)
[![drivestore](https://img.shields.io/npm/v/drivestore.svg?style=flat-square&label=drivestore)](https://www.npmjs.com/package/drivestore)
![license](https://img.shields.io/badge/license-MIT-green?style=flat-square)

> A live demo for [`drivestore`](https://github.com/SomewhatMay/drivestore) — a counter app that
> syncs to your Google Drive's private app folder. No custom backend. No database.

```ts
const store = createDriveStore({ accessToken });

await store.write("counter/state.json", JSON.stringify({ count: 42 }));
const raw = await store.read("counter/state.json");
```

---

## What this covers

Every method in the `drivestore` API is exercised in a real, observable flow. The UI
highlights each method as it fires and keeps a live call log showing every invocation's
parameters and return value.

| Method     | Trigger                                                         |
| ---------- | --------------------------------------------------------------- |
| `exists()` | On page load — checks if a counter file has been saved before   |
| `read()`   | On page load — fetches the saved counter value                  |
| `write()`  | On save (auto after 3 s, or manual) — persists counter state    |
| `append()` | On every +/− press — adds a timestamped line to an activity log |
| `delete()` | On reset — deletes both the counter file and the activity log   |

---

## Prerequisites

- Node.js 18+
- A Google account
- Access to [Google Cloud Console](https://console.cloud.google.com)

---

## 1 — Google Cloud setup

### Create a project

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Click the project dropdown → **New Project**
3. Name it anything (e.g. `drivestore-demo`) → **Create**
4. Make sure it's selected in the top dropdown

### Enable the Drive API

1. **APIs & Services → Library**
2. Search **Google Drive API** → **Enable**

### Configure the OAuth consent screen

1. **APIs & Services → OAuth consent screen**
2. Select **External** → **Create**
3. Fill in your app name, user support email, and developer contact email → **Save and Continue**
4. On the **Scopes** step click **Add or Remove Scopes** and check:
   - `https://www.googleapis.com/auth/drive.appdata`
   - `openid`, `email`, `profile` (pre-checked by default)
5. **Update → Save and Continue**
6. On **Test Users** click **Add Users**, enter your own Google email → **Save and Continue**

> **Note:** While your app is in Testing mode only accounts on the test-users list can sign in.
> Publishing the app to remove this restriction requires a Google review for the sensitive
> `drive.appdata` scope.

### Create OAuth credentials

1. **APIs & Services → Credentials → + Create Credentials → OAuth client ID**
2. Application type: **Web application**
3. Under **Authorized redirect URIs** click **Add URI** and enter:

```
   http://localhost:3000/api/auth/callback/google
```

4. Click **Create** — copy the **Client ID** and **Client Secret** shown in the popup

---

## 2 — Installation

```bash
git clone https://github.com/SomewhatMay/drivestore-demo
cd drivestore-demo
npm install
```

---

## 3 — Environment variables

Create `.env.local` in the project root:

```bash
# Generate this value by running: npx auth secret
AUTH_SECRET=your_random_secret

# From Google Cloud Console → APIs & Services → Credentials
AUTH_GOOGLE_ID=your_client_id.apps.googleusercontent.com
AUTH_GOOGLE_SECRET=your_client_secret
```

---

## 4 — Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), sign in with a Google account on your
test-users list, grant the Drive permissions, and you're live.

---

## How it works

### Auth flow

```
User clicks "Sign in with Google"
  → Auth.js redirects to Google requesting the drive.appdata scope
  → Google returns an access_token
  → Auth.js stores it in an encrypted, httpOnly JWT cookie
  → session.accessToken is available server-side in all API routes
```

### drivestore flow

```
Page load
  store.exists("counter/state.json")   → true | false
  store.read("counter/state.json")     → { count, lastUpdated }

User presses + or −
  store.append("counter/activity.log", "<iso> | INCREMENT | count=5\n")

3 s after last press  (or "Save now")
  store.write("counter/state.json", JSON.stringify({ count, lastUpdated }))

Reset button
  store.exists("counter/state.json")   → true
  store.delete("counter/state.json")
  store.exists("counter/activity.log") → true
  store.delete("counter/activity.log")
  store.append("counter/activity.log", "<iso> | RESET      | count=0\n")
```

### File layout in Drive

```
appDataFolder/
└── drivestore-demo/            ← rootName passed to createDriveStore()
    └── counter/
        ├── state.json          ← write() / read()
        └── activity.log        ← append()
```

These files live in the user's `appDataFolder` — invisible in the Drive UI, scoped to this
app only, and tied to the user's Google account across devices.

---

## Project structure

```
app/
├── api/
│   ├── auth/[...nextauth]/route.ts   # Auth.js handler (sign-in, sign-out, callbacks)
│   └── counter/
│       ├── route.ts                  # GET (exists+read)  POST (write)
│       │                             # PATCH (append)     DELETE (delete)
│       └── log/route.ts              # GET — read activity log lines from Drive
├── layout.tsx
└── page.tsx

components/
├── counter.tsx                       # Counter UI, API panel, call log, activity log
├── login-screen.tsx                  # Unauthenticated landing page
└── providers.tsx                     # SessionProvider wrapper

lib/
└── auth.ts                           # Google provider + drive.appdata scope config

types/
└── next-auth.d.ts                    # Augments Session / JWT with accessToken
```

---

## Extending this to your own app

### Store structured data instead of a number

```ts
type Settings = { theme: "light" | "dark"; language: string };

await store.write("settings.json", JSON.stringify(settings));

const raw = await store.read("settings.json");
const settings = JSON.parse(raw) as Settings;
```

### Handle a missing file gracefully on first run

```ts
import { DriveError } from "drivestore";

try {
  const raw = await store.read("config.json");
  return JSON.parse(raw);
} catch (err) {
  if (err instanceof DriveError && err.status === 404) {
    return defaultConfig; // first-time user — seed with defaults
  }
  throw err;
}
```

### Refresh tokens automatically in long-lived sessions

```ts
const store = createDriveStore({
  // Pass an async function — it's called before every API request
  accessToken: () => getValidAccessToken(),
  rootName: "my-app",
});
```

### Namespace multiple features in one app

```ts
const store = createDriveStore({ accessToken, rootName: "my-app" });

// Each feature gets its own subfolder automatically
await store.write("notes/2025-01.md", content);
await store.write("settings/ui.json", JSON.stringify(uiPrefs));
await store.write("cache/search-results.json", JSON.stringify(cache));
```

---

## License

[MIT](./LICENSE) © SomewhatMay
