import "server-only";
import type { ColKey, ComicData, Layout, Series, Volume } from "./types";
import { DEMO_ROWS } from "./demo";
import { volNum } from "./volumes";
import { callScript, COMICS_TAG, scriptConfigured, type ScriptTable } from "./appsScript";

/** Bangun URL CSV dari link Google Sheet / ID / link "publish to web". */
export function buildCsvUrl(sheetUrl: string, sheetName?: string): string | null {
  const s = sheetUrl.trim();
  if (!s) return null;
  if (/output=csv|tqx=out:csv/.test(s)) return s;

  const idMatch = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const id = idMatch ? idMatch[1] : s;
  const gid = s.match(/[#&?]gid=(\d+)/);

  const u = new URL(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq`);
  u.searchParams.set("tqx", "out:csv");
  u.searchParams.set("headers", "1"); // paksa baris 1 sebagai header
  if (sheetName?.trim()) u.searchParams.set("sheet", sheetName.trim());
  else if (gid) u.searchParams.set("gid", gid[1]);
  return u.toString();
}

/** Parser CSV sederhana yang mendukung kutip dan baris baru di dalam sel. */
export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const COLS: Record<ColKey, readonly string[]> = {
  title: ["judul", "title", "series", "seri", "nama", "komik", "name"],
  vol: ["volume", "vol", "no", "nomor", "jilid", "#"],
  status: ["status", "dibeli", "sudah dibeli", "beli", "owned", "punya", "milik"],
  publisher: ["penerbit", "publisher"],
  price: ["harga", "price"],
  date: ["tanggal", "tgl", "date", "tanggal beli"],
  note: ["catatan", "keterangan", "ket", "note", "notes"],
};

function norm(s: string) {
  return s.trim().toLowerCase().replace(/[.:_]/g, " ").replace(/\s+/g, " ").trim();
}

function mapHeaders(header: string[]): Layout["cols"] {
  const h = header.map(norm);
  const out: Layout["cols"] = {};
  const used = new Set<number>();
  // Cocok persis dulu, baru awalan kata.
  for (const pass of ["exact", "prefix"] as const) {
    for (const key of Object.keys(COLS) as ColKey[]) {
      if (out[key] !== undefined) continue;
      const idx = h.findIndex(
        (name, i) =>
          !used.has(i) &&
          COLS[key].some((k) => (pass === "exact" ? name === k : name.startsWith(k + " ")))
      );
      if (idx >= 0) { out[key] = idx; used.add(idx); }
    }
  }
  return out;
}

const YES = /^(sudah|udah|sdh|ya|yes|y|true|1|v|✓|✔|☑|x|owned|punya|ada|dibeli|beli|done|ok)\b/i;
export const isOwned = (v: string) => YES.test(v.trim());

type Table = { header: string[]; rows: { row?: number; values: string[] }[] };

function tableToData(table: Table, base: Pick<ComicData, "demo" | "editable">): ComicData {
  const fetchedAt = new Date().toISOString();
  const empty: ComicData = { ...base, series: [], fetchedAt, checkboxStatus: false };
  if (!table.header.length) return empty;

  const cols = mapHeaders(table.header);
  if (cols.title === undefined) cols.title = 0;
  if (cols.status === undefined) {
    throw new Error(
      'Kolom "Status" tidak ditemukan. Pastikan baris pertama sheet berisi judul kolom: Judul, Volume, Status.'
    );
  }
  const layout: Layout = { cols, width: table.header.length };

  const get = (r: string[], k: ColKey) => (cols[k] !== undefined ? (r[cols[k]!] ?? "").trim() : "");
  const map = new Map<string, Series>();
  let statusSeen = 0;
  let statusBool = 0;

  for (const { row, values } of table.rows) {
    const title = get(values, "title");
    if (!title) continue;
    const status = get(values, "status");
    if (status) {
      statusSeen++;
      if (/^(true|false)$/i.test(status)) statusBool++;
    }
    const item: Volume = {
      row,
      title,
      vol: get(values, "vol"),
      owned: isOwned(status),
      publisher: get(values, "publisher") || undefined,
      price: get(values, "price") || undefined,
      date: get(values, "date") || undefined,
      note: get(values, "note") || undefined,
    };
    const key = title.toLowerCase().replace(/\s+/g, " ");
    let s = map.get(key);
    if (!s) {
      s = { key, title, publisher: item.publisher, items: [] };
      map.set(key, s);
    }
    if (!s.publisher && item.publisher) s.publisher = item.publisher;
    s.items.push(item);
  }

  const series = [...map.values()];
  const n = (v: string) => (isNaN(volNum(v)) ? Number.POSITIVE_INFINITY : volNum(v));
  for (const s of series) {
    s.items.sort((a, b) => n(a.vol) - n(b.vol) || a.vol.localeCompare(b.vol));
  }

  return {
    ...base,
    series,
    fetchedAt,
    layout,
    checkboxStatus: statusSeen > 0 && statusBool === statusSeen,
  };
}

/** Ubah hasil Apps Script menjadi ComicData. */
export function scriptTableToData(t: ScriptTable): ComicData {
  return tableToData(t, { demo: false, editable: editingEnabled() });
}

export function editingEnabled() {
  return scriptConfigured() && !!process.env.ADMIN_PASSWORD;
}

function errorData(e: unknown): ComicData {
  return {
    series: [],
    fetchedAt: new Date().toISOString(),
    demo: false,
    editable: false,
    checkboxStatus: false,
    error: e instanceof Error ? e.message : "Gagal memuat data.",
  };
}

/** fresh=false: boleh dari cache (maks. 60 detik). fresh=true: selalu ambil langsung. */
export async function getComics({ fresh = false }: { fresh?: boolean } = {}): Promise<ComicData> {
  try {
    // Mode baca-tulis: data diambil lewat Apps Script supaya nomor baris diketahui.
    if (scriptConfigured()) {
      return scriptTableToData(await callScript({ action: "list" }, { cached: !fresh }));
    }

    const url = buildCsvUrl(process.env.GOOGLE_SHEET_URL ?? "", process.env.GOOGLE_SHEET_NAME);
    if (!url) {
      const [header, ...body] = DEMO_ROWS;
      return tableToData(
        { header, rows: body.map((values) => ({ values })) },
        { demo: true, editable: false }
      );
    }

    const res = await fetch(
      url,
      fresh ? { cache: "no-store" } : { next: { revalidate: 60, tags: [COMICS_TAG] } }
    );
    const text = await res.text();
    if (!res.ok || /^\s*</.test(text)) {
      throw new Error(
        'Tidak bisa membaca Google Sheet. Pastikan sheet dibagikan ke "Siapa saja yang memiliki link" (Viewer) dan link/nama tab benar.'
      );
    }
    const [header = [], ...body] = parseCSV(text);
    return tableToData({ header, rows: body.map((values) => ({ values })) }, { demo: false, editable: false });
  } catch (e) {
    return errorData(e);
  }
}
