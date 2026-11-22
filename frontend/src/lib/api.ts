export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** The message an API error carries: `{error}` from TaskBoard's API, or a
 *  FastAPI-style `{detail}`. */
function messageOf(data: unknown, status: number): string {
  const body = data as { error?: unknown; detail?: unknown } | null;
  if (typeof body?.error === "string") return body.error;
  const detail = body?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((d: { msg: string }) => d.msg).join(". ");
  return status === 401
    ? "Sign in to continue"
    : "The server is unavailable. Please try again.";
}

async function send(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    const readOnly = ["GET", "HEAD"].includes(
      (init.method ?? "GET").toUpperCase(),
    );
    throw new ApiError(
      readOnly
        ? "TaskBoard could not be reached. Check your connection and refresh."
        : "TaskBoard could not confirm whether your changes were saved. Check your connection and refresh before retrying.",
      0,
    );
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(messageOf(data, response.status), response.status);
  }
  return response;
}

/** Every browser call to the API goes through here. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  return (await send(path, init)).json();
}

export function post<T>(path: string, body: unknown): Promise<T> {
  return api<T>(path, { method: "POST", body: JSON.stringify(body) });
}

/** A server-side read made with the visitor's session token. */
export async function backendApi<T>(
  origin: string,
  token: string,
  path: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${origin}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ApiError("The TaskBoard API is unavailable.", 503);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(messageOf(data, response.status), response.status);
  }
  return response.json();
}
