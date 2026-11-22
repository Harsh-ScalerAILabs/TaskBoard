export const publicOrigin = (
  process.env.TASKBOARD_PUBLIC_ORIGIN ?? "http://localhost:3002"
).replace(/\/+$/, "");
export const backendOrigin = (
  process.env.TASKBOARD_API_URL ?? "http://127.0.0.1:8102"
).replace(/\/+$/, "");
export const sessionCookie = publicOrigin.startsWith("https://")
  ? "__Host-taskboard_session"
  : "taskboard_session";

/** The session token from a cookie store, under the current name. */
export function sessionToken(cookies: {
  get(name: string): { value: string } | undefined;
}) {
  return cookies.get(sessionCookie)?.value;
}

export function allowedOrigin(origin: string | null) {
  return origin === publicOrigin;
}
