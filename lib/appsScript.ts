import "server-only";

export type ScriptTable = { header: string[]; rows: { row: number; values: string[] }[] };

type Cell = string | boolean;
export type ScriptPayload =
  | { action: "list" }
  | { action: "create"; rows: Record<number, Cell>[] }
  | { action: "update"; row: number; expect: Record<number, string>; cells: Record<number, Cell> }
  | { action: "delete"; items: { row: number; expect: Record<number, string> }[] };

export function scriptConfigured() {
  return !!process.env.APPS_SCRIPT_URL && !!process.env.APPS_SCRIPT_SECRET;
}

/** Panggil web app Apps Script. Semua aksi mengembalikan isi sheet terbaru. */
export const COMICS_TAG = "comics";

export async function callScript(
  payload: ScriptPayload,
  opts: { cached?: boolean } = {}
): Promise<ScriptTable> {
  const url = process.env.APPS_SCRIPT_URL;
  const secret = process.env.APPS_SCRIPT_SECRET;
  if (!url || !secret) throw new Error("APPS_SCRIPT_URL / APPS_SCRIPT_SECRET belum diatur.");

  const res = await fetch(url, {
    method: "POST",
    // text/plain supaya Apps Script menerima body apa adanya.
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...payload, secret }),
    redirect: "follow",
    ...(opts.cached
      ? { next: { revalidate: 60, tags: [COMICS_TAG] } }
      : { cache: "no-store" as const }),
  });
  const text = await res.text();

  let json: { ok: boolean; error?: string } & Partial<ScriptTable>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(
      "Apps Script tidak mengembalikan JSON. Pastikan web app di-deploy dengan akses \"Anyone\" dan URL berakhiran /exec."
    );
  }
  if (!json.ok) throw new Error(json.error || "Apps Script gagal.");
  return { header: json.header ?? [], rows: json.rows ?? [] };
}
