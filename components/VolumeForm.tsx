"use client";

import { useId, useState } from "react";
import type { ColKey } from "@/lib/types";

export type FormValues = {
  title: string;
  vol: string;
  owned: boolean;
  publisher: string;
  price: string;
  date: string;
  note: string;
};

export default function VolumeForm({
  mode,
  initial,
  columns,
  titles,
  publisherOf,
  onSubmit,
  onCancel,
}: {
  mode: "create" | "edit";
  initial: FormValues;
  columns: Set<ColKey>;
  titles: string[];
  publisherOf: (title: string) => string | undefined;
  onSubmit: (v: FormValues) => Promise<string | null>; // pesan error atau null
  onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listId = useId();

  const set = <K extends keyof FormValues>(k: K, val: FormValues[K]) => setV((p) => ({ ...p, [k]: val }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!v.title.trim()) return setError("Judul wajib diisi.");
    setBusy(true);
    setError(null);
    const err = await onSubmit(v);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <form className="form" onSubmit={submit}>
      <h2>{mode === "create" ? "Tambah komik" : "Edit volume"}</h2>

      <label className="field">
        <span>Judul</span>
        <input
          required
          list={listId}
          value={v.title}
          autoComplete="off"
          onChange={(e) => set("title", e.target.value)}
          onBlur={() => {
            const p = publisherOf(v.title);
            if (p && !v.publisher) set("publisher", p);
          }}
        />
        <datalist id={listId}>
          {titles.map((t) => <option key={t} value={t} />)}
        </datalist>
      </label>

      {columns.has("vol") && (
        <label className="field">
          <span>
            Volume{" "}
            {mode === "create" && <em>(kosongkan untuk one-shot · bisa “1-10” atau “1, 3, 5”)</em>}
          </span>
          <input
            value={v.vol}
            inputMode={mode === "create" ? "text" : "decimal"}
            autoComplete="off"
            onChange={(e) => set("vol", e.target.value)}
          />
        </label>
      )}

      <div className="field">
        <span>Status</span>
        <div className="seg" role="radiogroup" aria-label="Status">
          <button type="button" role="radio" aria-checked={v.owned} className="seg-yes" onClick={() => set("owned", true)}>
            ✓ Sudah dibeli
          </button>
          <button type="button" role="radio" aria-checked={!v.owned} className="seg-no" onClick={() => set("owned", false)}>
            ✗ Belum
          </button>
        </div>
      </div>

      <div className="row2">
        {columns.has("publisher") && (
          <label className="field">
            <span>Penerbit</span>
            <input value={v.publisher} onChange={(e) => set("publisher", e.target.value)} />
          </label>
        )}
        {columns.has("price") && (
          <label className="field">
            <span>Harga</span>
            <input value={v.price} inputMode="numeric" onChange={(e) => set("price", e.target.value)} />
          </label>
        )}
      </div>

      {columns.has("date") && (
        <label className="field">
          <span>Tanggal beli</span>
          <input value={v.date} placeholder="2026-12-05" onChange={(e) => set("date", e.target.value)} />
        </label>
      )}

      {columns.has("note") && (
        <label className="field">
          <span>Catatan</span>
          <input value={v.note} onChange={(e) => set("note", e.target.value)} />
        </label>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="actions">
        <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Batal</button>
        <button type="submit" className="btn" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</button>
      </div>
    </form>
  );
}
