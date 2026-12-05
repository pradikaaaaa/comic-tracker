export type ColKey = "title" | "vol" | "status" | "publisher" | "price" | "date" | "note";

/** Posisi kolom di sheet (indeks 0-based) dan jumlah kolom. */
export type Layout = { cols: Partial<Record<ColKey, number>>; width: number };

export type Volume = {
  row?: number; // nomor baris di sheet (ada bila mode edit aktif)
  title: string; // judul persis seperti di sheet
  vol: string; // "" bila judul tunggal (tanpa nomor volume)
  owned: boolean;
  publisher?: string;
  price?: string;
  date?: string;
  note?: string;
};

export type Series = {
  key: string;
  title: string;
  publisher?: string;
  items: Volume[];
};

export type ComicData = {
  series: Series[];
  fetchedAt: string; // ISO
  demo: boolean;
  error?: string;
  /** true bila Apps Script + password admin sudah diatur. */
  editable: boolean;
  /** true bila kolom Status di sheet memakai checkbox (TRUE/FALSE). */
  checkboxStatus: boolean;
  layout?: Layout;
};

export type VolumeInput = {
  title: string;
  owned: boolean;
  publisher?: string;
  price?: string;
  date?: string;
  note?: string;
};

export type ActionResult = { ok: true; data: ComicData } | { ok: false; error: string };
