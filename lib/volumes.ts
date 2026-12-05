/** Nomor volume sebagai angka (untuk urutan & pencocokan). NaN bila tidak ada angka. */
export function volNum(v: string): number {
  const m = v.match(/\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
}

/**
 * Ubah teks volume menjadi daftar: "1-5, 8, 10.5" -> ["1","2","3","4","5","8","10.5"].
 * Teks kosong -> [""] (buku tunggal tanpa nomor volume).
 */
export function expandVolumes(input: string): string[] {
  const parts = input.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return [""];
  const out: string[] = [];
  for (const part of parts) {
    const m = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (m) {
      let a = +m[1];
      let b = +m[2];
      if (a > b) [a, b] = [b, a];
      if (b - a >= 300) throw new Error("Rentang volume terlalu besar (maks. 300).");
      for (let i = a; i <= b; i++) out.push(String(i));
    } else {
      out.push(part);
    }
  }
  return [...new Set(out)];
}
