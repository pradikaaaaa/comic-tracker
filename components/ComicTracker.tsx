"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionResult, ColKey, ComicData, Series, Volume } from "@/lib/types";
import { volNum } from "@/lib/volumes";
import {
  createVolumes,
  deleteVolumes,
  getSession,
  login,
  logout,
  setOwned,
  updateVolume,
} from "@/app/actions";
import Sheet from "./Sheet";
import VolumeForm, { type FormValues } from "./VolumeForm";

type Filter = "all" | "owned" | "missing";
type Sort = "az" | "missing" | "progress";
type FormState =
  | { mode: "create"; initial: FormValues }
  | { mode: "edit"; initial: FormValues; v: Volume };
type Toast = { msg: string; error?: boolean; id: number };

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ref = (v: Volume) => ({ row: v.row!, title: v.title, vol: v.vol });
const volLabel = (v: Volume) => (v.vol ? `Vol ${v.vol}` : "Buku");

const EMPTY_FORM: FormValues = { title: "", vol: "", owned: true, publisher: "", price: "", date: "", note: "" };

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${terms.map(escapeRe).join("|")})`, "gi"));
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>))}</>;
}

/** Pecah query: "naruto 12" -> judul "naruto", volume "12". */
function parseQuery(q: string) {
  const full = fold(q).trim();
  const m = full.match(/^(.*?)\s+(?:vol(?:ume)?\.?\s*|v\.?\s*|#)?(\d+(?:\.\d+)?)$/);
  return {
    full,
    fullTokens: full.split(/\s+/).filter(Boolean),
    titleTokens: m ? m[1].split(/\s+/).filter(Boolean) : null,
    vol: m ? m[2] : null,
  };
}

/** Seri dengan volume lebih dari ini ditampilkan ringkas. */
const MANY = 24;
/** Maks. tombol volume "belum" yang tampil saat ringkas. */
const MAX_MISSING_CHIPS = 30;

/** ["1","2","3","5","7","8"] -> "1–3, 5, 7–8" */
function toRanges(vols: string[]): string {
  const nums: number[] = [];
  const other: string[] = [];
  for (const v of vols) {
    const n = Number(v);
    if (v !== "" && Number.isInteger(n)) nums.push(n);
    else other.push(v || "tanpa nomor");
  }
  nums.sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < nums.length; ) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    parts.push(i === j ? `${nums[i]}` : `${nums[i]}–${nums[j]}`);
    i = j + 1;
  }
  return [...parts, ...other].join(", ");
}

function formatPrice(p: string) {
  const n = Number(p.replace(/[^\d]/g, ""));
  if (!n || /[a-z]/i.test(p.replace(/^rp/i, ""))) return p;
  return "Rp " + n.toLocaleString("id-ID");
}

type View = { s: Series; owned: number; total: number; shown: Volume[]; volQuery: string | null; terms: string[] };

export default function ComicTracker({ initial }: { initial: ComicData }) {
  const [data, setData] = useState<ComicData>(initial);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("az");
  const [loading, setLoading] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const [admin, setAdmin] = useState(false);
  const [detail, setDetail] = useState<{ s: Series; v: Volume } | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const canEdit = admin && data.editable;

  useEffect(() => {
    if (initial.editable) getSession().then((s) => setAdmin(s.admin)).catch(() => {});
  }, [initial.editable]);

  function notify(msg: string, error = false) {
    clearTimeout(toastTimer.current);
    setToast({ msg, error, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), error ? 5000 : 2500);
  }

  /** Jalankan aksi server lalu pakai data terbaru yang dikembalikan. */
  async function apply(res: ActionResult, success: string): Promise<string | null> {
    if (res.ok) {
      setData(res.data);
      notify(success);
      return null;
    }
    if (/Sesi admin/.test(res.error)) setAdmin(false);
    notify(res.error, true);
    return res.error;
  }

  async function refresh() {
    setLoading(true);
    setRefreshError(null);
    try {
      const res = await fetch("/api/comics", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setData(await res.json());
    } catch {
      setRefreshError("Gagal memuat ulang. Periksa koneksi internet. Data di bawah adalah data terakhir.");
    } finally {
      setLoading(false);
    }
  }

  /* ---------- Aksi admin ---------- */

  async function toggleOwned(s: Series, v: Volume) {
    setDetail(null);
    const prev = data;
    const owned = !v.owned;
    // Ubah tampilan dulu supaya terasa cepat.
    setData((d) => ({
      ...d,
      series: d.series.map((x) =>
        x.key !== s.key ? x : { ...x, items: x.items.map((i) => (i.row === v.row ? { ...i, owned } : i)) }
      ),
    }));
    const res = await setOwned(ref(v), owned);
    if (!res.ok) setData(prev);
    await apply(res, `${s.title} ${volLabel(v)} ditandai ${owned ? "sudah" : "belum"} dibeli`);
  }

  async function removeVolume(s: Series, v: Volume) {
    if (!confirm(`Hapus ${s.title} ${volLabel(v)} dari daftar?`)) return;
    setDetail(null);
    await apply(await deleteVolumes([ref(v)]), `${volLabel(v)} dihapus`);
  }

  async function removeSeries(s: Series) {
    if (!confirm(`Hapus seluruh “${s.title}” (${s.items.length} baris) dari sheet?`)) return;
    await apply(await deleteVolumes(s.items.map(ref)), `“${s.title}” dihapus`);
  }

  function openCreate(s?: Series) {
    if (!s) return setForm({ mode: "create", initial: { ...EMPTY_FORM, title: q.trim() } });
    const max = Math.max(0, ...s.items.map((i) => volNum(i.vol)).filter((n) => !isNaN(n)));
    setForm({
      mode: "create",
      initial: { ...EMPTY_FORM, title: s.title, publisher: s.publisher ?? "", vol: String(Math.floor(max) + 1) },
    });
  }

  function openEdit(v: Volume) {
    setDetail(null);
    setForm({
      mode: "edit",
      v,
      initial: {
        title: v.title,
        vol: v.vol,
        owned: v.owned,
        publisher: v.publisher ?? "",
        price: v.price ?? "",
        date: v.date ?? "",
        note: v.note ?? "",
      },
    });
  }

  async function submitForm(values: FormValues): Promise<string | null> {
    if (!form) return null;
    const input = { ...values };
    const err =
      form.mode === "create"
        ? await apply(await createVolumes(input, values.vol), `“${values.title.trim()}” ditambahkan`)
        : await apply(await updateVolume(ref(form.v), input), "Perubahan disimpan");
    if (!err) setForm(null);
    return err;
  }

  async function doLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const pw = String(new FormData(e.currentTarget).get("password") ?? "");
    const res = await login(pw);
    if (res.ok) {
      setAdmin(true);
      setLoginOpen(false);
      notify("Mode edit aktif");
      refresh();
    } else notify(res.error ?? "Gagal masuk", true);
  }

  async function doLogout() {
    await logout();
    setAdmin(false);
    notify("Keluar dari mode edit");
  }

  /* ---------- Data turunan ---------- */

  const totals = useMemo(() => {
    let owned = 0, total = 0;
    for (const s of data.series) {
      total += s.items.length;
      owned += s.items.filter((i) => i.owned).length;
    }
    return { owned, total, missing: total - owned, series: data.series.length };
  }, [data]);

  const columns = useMemo(
    () => new Set(Object.keys(data.layout?.cols ?? {}) as ColKey[]),
    [data.layout]
  );
  const titles = useMemo(() => data.series.map((s) => s.title).sort((a, b) => a.localeCompare(b, "id")), [data]);
  const publisherOf = (t: string) => data.series.find((s) => fold(s.title) === fold(t.trim()))?.publisher;

  const views = useMemo<View[]>(() => {
    const pq = parseQuery(q);
    const out: View[] = [];
    for (const s of data.series) {
      const hay = fold(`${s.title} ${s.publisher ?? ""}`);
      let volQuery: string | null = null;
      let terms: string[] = [];
      if (pq.full) {
        if (pq.fullTokens.every((t) => hay.includes(t))) terms = pq.fullTokens;
        else if (pq.titleTokens && pq.titleTokens.every((t) => hay.includes(t))) {
          terms = pq.titleTokens;
          volQuery = pq.vol;
        } else continue;
      }
      const shown = s.items.filter((i) => (filter === "all" ? true : filter === "owned" ? i.owned : !i.owned));
      if (!shown.length && !volQuery) continue;
      const owned = s.items.filter((i) => i.owned).length;
      out.push({ s, owned, total: s.items.length, shown, volQuery, terms });
    }
    const ratio = (v: View) => v.owned / v.total;
    out.sort((a, b) => {
      if (sort === "missing") return b.total - b.owned - (a.total - a.owned) || a.s.title.localeCompare(b.s.title);
      if (sort === "progress") return ratio(b) - ratio(a) || a.s.title.localeCompare(b.s.title);
      return a.s.title.localeCompare(b.s.title, "id");
    });
    return out;
  }, [data, q, filter, sort]);

  const updated = new Date(data.fetchedAt).toLocaleString("id-ID", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <div className="top-row">
            <h1>Rak Komik</h1>
            <div className="top-actions">
              {data.editable && (
                <button
                  className={`icon-btn${canEdit ? " on" : ""}`}
                  onClick={() => (canEdit ? doLogout() : setLoginOpen(true))}
                  aria-label={canEdit ? "Keluar dari mode edit" : "Masuk mode edit"}
                  title={canEdit ? "Keluar mode edit" : "Mode edit"}
                >
                  {canEdit ? (
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 7.8-1.2" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                  )}
                </button>
              )}
              <button
                className="icon-btn"
                onClick={refresh}
                disabled={loading}
                aria-label="Muat ulang data dari Google Sheet"
                title="Muat ulang"
              >
                <svg className={loading ? "spin" : ""} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>
              </button>
            </div>
          </div>

          <div className="stats" aria-live="polite">
            <span><b>{totals.series}</b> judul</span>
            <span><b>{totals.total}</b> buku</span>
            <span className="s-owned"><b>{totals.owned}</b> sudah</span>
            <span className="s-miss"><b>{totals.missing}</b> belum</span>
            {canEdit && <span className="s-edit">● mode edit</span>}
          </div>

          <div className="search-wrap">
            <svg className="search-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input
              type="search"
              inputMode="search"
              autoComplete="off"
              placeholder="Cari judul… (contoh: naruto 12)"
              aria-label="Cari komik"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && <button className="clear-btn" onClick={() => setQ("")} aria-label="Hapus pencarian">×</button>}
          </div>

          <div className="toolbar">
            <div className="chips" role="group" aria-label="Filter status">
              {([["all", "Semua"], ["owned", "Sudah"], ["missing", "Belum"]] as const).map(([key, label]) => (
                <button key={key} className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {label}
                </button>
              ))}
            </div>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Urutkan">
              <option value="az">A–Z</option>
              <option value="missing">Paling banyak belum</option>
              <option value="progress">Progres tertinggi</option>
            </select>
          </div>
        </div>
      </header>

      {data.demo && (
        <div className="notice-wrap">
          <div className="notice">
            <b>Mode contoh.</b> Isi <code>GOOGLE_SHEET_URL</code> di file <code>.env.local</code> untuk memakai Google Sheet kamu.
          </div>
        </div>
      )}
      {(data.error || refreshError) && (
        <div className="notice-wrap">
          <div className="notice error">{refreshError ?? data.error}</div>
        </div>
      )}

      <main className="list">
        {views.length === 0 && !data.error && (
          <div className="empty">
            {q ? (
              <>
                <div className="big">Tidak ada di daftar</div>
                <div>“{q}” belum tercatat di sheet, jadi kemungkinan besar belum dibeli.</div>
                {canEdit && (
                  <button className="btn small" onClick={() => openCreate()}>+ Tambahkan “{q.trim()}”</button>
                )}
              </>
            ) : (
              <>
                <div className="big">Kosong</div>
                <div>Tidak ada komik untuk filter ini.</div>
              </>
            )}
          </div>
        )}

        {views.map(({ s, owned, total, shown, volQuery, terms }) => {
          const target = volQuery
            ? s.items.find((i) => volNum(i.vol) === parseFloat(volQuery) || fold(i.vol) === volQuery)
            : undefined;
          const pct = Math.round((owned / total) * 100);
          const single = s.items.length === 1 && !s.items[0].vol;

          return (
            <article className="card" key={s.key}>
              <div className="card-head">
                <div>
                  <h3><Highlight text={s.title} terms={terms} /></h3>
                  {s.publisher && <div className="pub">{s.publisher}</div>}
                </div>
                {!single && <div className={`count${owned === total ? " done" : ""}`}>{owned}/{total}</div>}
              </div>

              {volQuery && (
                <div className={`answer ${target ? (target.owned ? "yes" : "no") : "unknown"}`}>
                  <span className="big">Vol {volQuery}</span>
                  <span>{target ? (target.owned ? "✓ Sudah dibeli" : "✗ Belum dibeli") : "Tidak ada di daftar"}</span>
                  {canEdit && !target && (
                    <button
                      className="answer-add"
                      onClick={() =>
                        setForm({
                          mode: "create",
                          initial: { ...EMPTY_FORM, title: s.title, publisher: s.publisher ?? "", vol: volQuery },
                        })
                      }
                    >
                      + Tambah
                    </button>
                  )}
                </div>
              )}

              {!single && (
                <div className="bar" role="img" aria-label={`${pct}% sudah dimiliki`}>
                  <span style={{ width: `${pct}%` }} />
                </div>
              )}

              {(() => {
                const many = shown.length > MANY;
                const isOpen = expanded.has(s.key);
                const chip = (v: Volume, i: number) => (
                  <button
                    key={v.row ?? `${v.vol}-${i}`}
                    className={`vol${v.owned ? "" : " miss"}${target === v ? " hit" : ""}`}
                    onClick={() => setDetail({ s, v })}
                    aria-label={`${s.title} ${v.vol ? `volume ${v.vol}` : ""}: ${v.owned ? "sudah dibeli" : "belum dibeli"}`}
                  >
                    {v.vol || (v.owned ? "✓ Sudah dibeli" : "✗ Belum dibeli")}
                  </button>
                );

                if (!many) return <div className="vols">{shown.map(chip)}</div>;

                if (isOpen) {
                  return (
                    <>
                      <div className="vols dense">{shown.map(chip)}</div>
                      <button className="more" onClick={() => toggleExpanded(s.key)} aria-expanded="true">
                        Ringkas ▲
                      </button>
                    </>
                  );
                }

                // Tampilan ringkas: rentang volume + tombol untuk volume yang belum dibeli.
                const ownedVols = shown.filter((v) => v.owned);
                const missing = shown.filter((v) => !v.owned);
                const missingChips = missing.slice(0, MAX_MISSING_CHIPS);
                if (target && !target.owned && !missingChips.includes(target)) missingChips.push(target);
                const extraMissing = missing.length - missingChips.length;
                return (
                  <>
                    <dl className="ranges">
                      {ownedVols.length > 0 && (
                        <div className="r-yes">
                          <dt>✓ Sudah {ownedVols.length}</dt>
                          <dd>{toRanges(ownedVols.map((v) => v.vol))}</dd>
                        </div>
                      )}
                      {missing.length > 0 && (
                        <div className="r-no">
                          <dt>✗ Belum {missing.length}</dt>
                          <dd>{toRanges(missing.map((v) => v.vol))}</dd>
                        </div>
                      )}
                    </dl>
                    {missingChips.length > 0 && (
                      <div className="vols dense">
                        {missingChips.map(chip)}
                        {extraMissing > 0 && <span className="vol-more">+{extraMissing}</span>}
                      </div>
                    )}
                    <button className="more" onClick={() => toggleExpanded(s.key)} aria-expanded="false">
                      Lihat semua {shown.length} volume ▼
                    </button>
                  </>
                );
              })()}

              {canEdit && (
                <div className="card-admin">
                  <button onClick={() => openCreate(s)}>+ Volume</button>
                  <button className="danger" onClick={() => removeSeries(s)}>Hapus seri</button>
                </div>
              )}
            </article>
          );
        })}
      </main>

      <p className="foot">
        {data.demo ? "Data contoh" : "Sumber: Google Sheet"} · diperbarui {updated}
        {data.editable && !canEdit && " · ketuk 🔒 untuk mengedit"}
      </p>

      {canEdit && (
        <button className="fab" onClick={() => openCreate()} aria-label="Tambah komik">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      )}

      {/* Detail volume */}
      <Sheet open={!!detail} onClose={() => setDetail(null)} label="Detail volume">
        {detail && (
          <>
            <div>
              <h2>
                {detail.s.title}
                {detail.v.vol && ` · Vol ${detail.v.vol}`}
              </h2>
              <span className={`pill ${detail.v.owned ? "yes" : "no"}`}>
                {detail.v.owned ? "✓ Sudah dibeli" : "✗ Belum dibeli"}
              </span>
              <dl className="kv">
                {(detail.v.publisher || detail.s.publisher) && (
                  <><dt>Penerbit</dt><dd>{detail.v.publisher || detail.s.publisher}</dd></>
                )}
                {detail.v.price && <><dt>Harga</dt><dd>{formatPrice(detail.v.price)}</dd></>}
                {detail.v.date && <><dt>Tanggal</dt><dd>{detail.v.date}</dd></>}
                {detail.v.note && <><dt>Catatan</dt><dd>{detail.v.note}</dd></>}
              </dl>
            </div>
            {canEdit && detail.v.row ? (
              <>
                <button
                  className={`btn ${detail.v.owned ? "ghost" : "go"}`}
                  onClick={() => toggleOwned(detail.s, detail.v)}
                >
                  {detail.v.owned ? "Tandai belum dibeli" : "✓ Tandai sudah dibeli"}
                </button>
                <div className="actions">
                  <button className="btn ghost" onClick={() => openEdit(detail.v)}>Edit</button>
                  <button className="btn ghost danger" onClick={() => removeVolume(detail.s, detail.v)}>Hapus</button>
                </div>
              </>
            ) : (
              <button className="btn" onClick={() => setDetail(null)}>Tutup</button>
            )}
          </>
        )}
      </Sheet>

      {/* Tambah / edit */}
      <Sheet open={!!form} onClose={() => setForm(null)} label={form?.mode === "edit" ? "Edit volume" : "Tambah komik"}>
        {form && (
          <VolumeForm
            key={form.mode === "edit" ? `e${form.v.row}` : `c${form.initial.title}${form.initial.vol}`}
            mode={form.mode}
            initial={form.initial}
            columns={columns}
            titles={titles}
            publisherOf={publisherOf}
            onSubmit={submitForm}
            onCancel={() => setForm(null)}
          />
        )}
      </Sheet>

      {/* Login */}
      <Sheet open={loginOpen} onClose={() => setLoginOpen(false)} label="Masuk mode edit">
        <form className="form" onSubmit={doLogin}>
          <h2>Mode edit</h2>
          <label className="field">
            <span>Password admin</span>
            <input name="password" type="password" autoComplete="current-password" required autoFocus />
          </label>
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => setLoginOpen(false)}>Batal</button>
            <button type="submit" className="btn">Masuk</button>
          </div>
        </form>
      </Sheet>

      {toast && (
        <div key={toast.id} className={`toast${toast.error ? " error" : ""}`} role="status">
          {toast.msg}
        </div>
      )}
    </>
  );
}
