// Shared by the timed jobs (jobs.js) and the backup (backup.js): India time, and Firestore with the service account.
export const IST = 330 * 60 * 1000;
export const istNow = () => new Date(Date.now() + IST); // read with getUTC* = India clock
export const ymd = (d) => d.toISOString().slice(0, 10);

// (FIRESTORE_URL is only set for tests against the local Firestore emulator)
const docsUrl = (env) => env.FIRESTORE_URL || `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents`;

export async function fs(env, token, path, body, method = "POST") {
  const res = await fetch(`${docsUrl(env)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw Object.assign(new Error(`Firestore ${path.split("?")[0]} ${res.status}: ${(await res.text()).slice(0, 200)}`), { status: res.status });
  return res;
}
