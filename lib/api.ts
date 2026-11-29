// Client-side JSON call that surfaces the server's validation message.
export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<{ data?: T; error?: string }> {
  try {
    const r = await fetch(url, {
      method, headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    return r.ok ? { data: j as T } : { error: (j as { error?: string }).error ?? `Request failed (${r.status})` };
  } catch {
    return { error: "Network error: the change was not saved." };
  }
}
