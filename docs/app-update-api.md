# SlimShot API: the update screen

The app asks at every opening whether there is a newer version and whether its update screen can be
passed. The owner sets it in the dashboard, System › App update.

- **Base URLs:** app `https://<server>/api/app/v1`, dashboard `https://<server>/api/admin/v1`. The usual envelope.

## App: `POST /app-update`

No sign-in. `deviceToken` (from `POST /devices`) is optional: with it, the server notes what the install
runs, which is what the dashboard counts.

```json
{ "platform": "android", "version": "2.2.1", "build": 12, "deviceToken": "…" }
```

`200`

```json
{ "mode": "required", "version": "3.0.0", "build": 13, "notes": ["Auto edit cuts your clips to the beat"] }
```

- `mode`: `off` (show nothing), `optional` (can be passed) or `required` (cannot).
- **The app compares**: show the screen only when `build` is higher than its own. The answer is the same for
  every install, so it can be kept on the phone and used with no connection.
- `notes`: up to four short lines, in order.

| Status | `code` | When |
|---|---|---|
| 422 | `VALIDATION_FAILED` | a malformed request |
| 429 | `RATE_LIMITED` | over 240 a minute from one address; use the answer kept |

## Dashboard: `GET /app-update` (`updates.manage`, owner)

```json
{
  "mode": "optional", "version": "3.0.0", "build": 13, "notes": ["…"],
  "updatedAt": "2026-12-29T10:00:00.000Z",
  "installs": { "current": 27, "older": 68, "unknown": 5 }
}
```

`installs` are those seen in the last 30 days: on that build or a newer one, on an older one, and those that
never said (every version before 3.0.0). `updatedAt` is `null` until it is first saved.

## Dashboard: `PUT /app-update` (`updates.manage`, owner)

```json
{ "mode": "required", "version": "3.0.0", "build": 13, "notes": ["…"] }
```

The whole thing, every time. `version` is three numbers; `build` is the store's version code, 1 or more; at
most 4 notes of at most 80 characters, empty lines dropped. Answers as `GET`. Audited as `app_update.saved`.

**Turn on `required` only once the store shows that version to everyone.** Until then an install is told to
update and has nothing to update to.
