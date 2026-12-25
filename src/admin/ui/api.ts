/**
 * How an admin page talks to /api/admin/*.
 *
 * Every write carries the header the server's guard asks for (src/admin/guard.ts): a
 * cross-site form can't set it, so a request without it is refused.
 */
export const ADMIN_HEADERS = { 'x-cleatus-admin': '1' } as const;

/** A request the server answered with an error. `code` is the server's own word for it ("conflict"). */
export class AdminError extends Error {
  readonly status: number;
  readonly code: string;
  /** Whatever else the server sent back with the error. */
  readonly body: Record<string, unknown>;
  constructor(status: number, code: string, body: Record<string, unknown> = {}) {
    super(code);
    this.name = 'AdminError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * POSTs JSON and returns the JSON answer. Throws AdminError when the server says no (its
 * `error` text is the code; "HTTP 500" when it sent none), and whatever fetch throws when
 * the request never arrived.
 */
export async function adminPost<T = Record<string, unknown>>(path: string, body: unknown, init: { signal?: AbortSignal; fetch?: Fetch } = {}): Promise<T> {
  const send = init.fetch ?? fetch;
  const res = await send(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...ADMIN_HEADERS },
    body: JSON.stringify(body),
    signal: init.signal,
  });
  const out = await res.json().catch(() => null);
  const data: Record<string, unknown> = out && typeof out === 'object' && !Array.isArray(out) ? out : {};
  if (!res.ok) {
    const code = typeof data.error === 'string' && data.error ? data.error : `HTTP ${res.status}`;
    throw new AdminError(res.status, code, data);
  }
  return data as T;
}

/** What to show for something that went wrong: the server's word, a lost connection, or a fallback. */
export function reasonOf(e: unknown, known: Record<string, string> = {}): string {
  if (e instanceof AdminError) return known[e.code] ?? e.code;
  if (e instanceof TypeError) return "couldn't reach the site (check the connection)";
  return e instanceof Error && e.message ? e.message : 'something went wrong';
}
