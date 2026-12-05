"use server";

import { revalidatePath, updateTag } from "next/cache";
import { checkPassword, endSession, isAdmin, startSession } from "@/lib/auth";
import { callScript, COMICS_TAG, type ScriptPayload } from "@/lib/appsScript";
import { editingEnabled, getComics, scriptTableToData } from "@/lib/sheet";
import { expandVolumes, volNum } from "@/lib/volumes";
import type { ActionResult, ColKey, ComicData, Layout, VolumeInput } from "@/lib/types";

type Cell = string | boolean;
type RowRef = { row: number; title: string; vol: string };

/* ---------------- Sesi ---------------- */

export async function getSession() {
  return { admin: editingEnabled() && (await isAdmin()) };
}

export async function login(password: string): Promise<{ ok: boolean; error?: string }> {
  if (!editingEnabled()) return { ok: false, error: "Mode edit belum diatur di server." };
  if (typeof password !== "string" || !checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 800)); // perlambat tebak-tebakan
    return { ok: false, error: "Password salah." };
  }
  await startSession();
  return { ok: true };
}

export async function logout() {
  await endSession();
}

/* ---------------- Helper ---------------- */

const text = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function cleanInput(input: VolumeInput): VolumeInput {
  const title = text(input?.title, 200);
  if (!title) throw new Error("Judul wajib diisi.");
  return {
    title,
    owned: !!input.owned,
    publisher: text(input.publisher, 120),
    price: text(input.price, 40),
    date: text(input.date, 40),
    note: text(input.note, 500),
  };
}

function today() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function statusCell(owned: boolean, checkbox: boolean): Cell {
  return checkbox ? owned : owned ? "Sudah" : "Belum";
}

/** Isi sel sesuai posisi kolom. Kolom yang tidak ada di sheet dilewati. */
function cellsFor(layout: Layout, values: Partial<Record<ColKey, Cell>>) {
  const cells: Record<number, Cell> = {};
  for (const [k, v] of Object.entries(values) as [ColKey, Cell | undefined][]) {
    const idx = layout.cols[k];
    if (idx !== undefined && v !== undefined) cells[idx] = v;
  }
  return cells;
}

/** Nilai yang harus masih sama di sheet sebelum baris diubah/dihapus. */
function expectFor(layout: Layout, ref: RowRef) {
  return cellsFor(layout, { title: ref.title, vol: ref.vol }) as Record<number, string>;
}

function validRef(ref: RowRef): RowRef {
  const row = Number(ref?.row);
  if (!Number.isInteger(row) || row < 2) throw new Error("Baris tidak valid.");
  return { row, title: text(ref.title, 200), vol: text(ref.vol, 40) };
}

/** Jalankan aksi tulis: cek admin, kirim ke Apps Script, segarkan cache. */
async function mutate(
  build: (current: ComicData, layout: Layout) => ScriptPayload,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<ActionResult> {
  try {
    if (!editingEnabled()) throw new Error("Mode edit belum diatur di server.");
    if (!(await isAdmin())) throw new Error("Sesi admin berakhir. Silakan masuk lagi.");

    // Ubah/hapus cukup memakai cache: baris dicek ulang oleh Apps Script (expect).
    // Tambah butuh data terbaru supaya pengecekan duplikat akurat.
    const current = await getComics({ fresh });
    if (current.error) throw new Error(current.error);
    if (!current.layout) throw new Error("Struktur sheet tidak terbaca.");

    const table = await callScript(build(current, current.layout));
    updateTag(COMICS_TAG);
    revalidatePath("/");
    return { ok: true, data: scriptTableToData(table) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan." };
  }
}

/* ---------------- CRUD ---------------- */

/** Tambah satu atau banyak volume. volumes boleh "5", "1-10", atau "1-3, 7". */
export async function createVolumes(input: VolumeInput, volumes: string): Promise<ActionResult> {
  return mutate((current, layout) => {
    const data = cleanInput(input);
    const vols = expandVolumes(text(volumes, 200));

    // Lewati volume yang sudah tercatat untuk judul ini.
    const key = data.title.toLowerCase().replace(/\s+/g, " ");
    const existing = current.series.find((s) => s.key === key)?.items ?? [];
    const has = (v: string) =>
      existing.some((i) => i.vol === v || (!isNaN(volNum(v)) && volNum(i.vol) === volNum(v)));
    const fresh = vols.filter((v) => !has(v));
    if (!fresh.length) {
      throw new Error(vols.length === 1 && vols[0] ? `Vol ${vols[0]} sudah ada di daftar.` : "Semua volume sudah ada di daftar.");
    }

    return {
      action: "create",
      rows: fresh.map((vol) =>
        cellsFor(layout, {
          title: data.title,
          vol,
          status: statusCell(data.owned, current.checkboxStatus),
          publisher: data.publisher,
          price: data.price,
          date: data.date,
          note: data.note,
        })
      ),
    };
  }, { fresh: true });
}

/** Ubah semua isi satu baris. */
export async function updateVolume(ref: RowRef, input: VolumeInput & { vol: string }): Promise<ActionResult> {
  return mutate((current, layout) => {
    const r = validRef(ref);
    const data = cleanInput(input);
    return {
      action: "update",
      row: r.row,
      expect: expectFor(layout, r),
      cells: cellsFor(layout, {
        title: data.title,
        vol: text(input.vol, 40),
        status: statusCell(data.owned, current.checkboxStatus),
        publisher: data.publisher,
        price: data.price,
        date: data.date,
        note: data.note,
      }),
    };
  });
}

/** Ubah status sudah/belum. Saat ditandai sudah & tanggal kosong, isi tanggal hari ini. */
export async function setOwned(ref: RowRef, owned: boolean): Promise<ActionResult> {
  return mutate((current, layout) => {
    const r = validRef(ref);
    const item = current.series.flatMap((s) => s.items).find((i) => i.row === r.row);
    const values: Partial<Record<ColKey, Cell>> = { status: statusCell(!!owned, current.checkboxStatus) };
    if (owned && item && !item.date) values.date = today();
    return { action: "update", row: r.row, expect: expectFor(layout, r), cells: cellsFor(layout, values) };
  });
}

/** Hapus satu atau banyak baris (mis. satu seri sekaligus). */
export async function deleteVolumes(refs: RowRef[]): Promise<ActionResult> {
  return mutate((_current, layout) => {
    if (!Array.isArray(refs) || !refs.length) throw new Error("Tidak ada yang dihapus.");
    if (refs.length > 1000) throw new Error("Terlalu banyak baris.");
    return {
      action: "delete",
      items: refs.map(validRef).map((r) => ({ row: r.row, expect: expectFor(layout, r) })),
    };
  });
}
