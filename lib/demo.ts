// Data contoh, dipakai saat GOOGLE_SHEET_URL belum diisi.
const rows: string[][] = [["Judul", "Volume", "Status", "Penerbit", "Harga", "Catatan"]];

const add = (title: string, total: number, owned: number[], publisher: string, price: string) => {
  for (let v = 1; v <= total; v++) {
    rows.push([title, String(v), owned.includes(v) ? "Sudah" : "Belum", publisher, price, ""]);
  }
};

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

add("Petualang Laut Selatan", 14, [...range(1, 9), 11, 12], "Penerbit Pelangi", "35000");
add("Detektif Sekolah", 8, range(1, 8), "Komik Nusantara", "30000");
add("Ksatria Bintang", 20, [...range(1, 5), 7, 8, 10], "Penerbit Pelangi", "38000");
add("Dapur Rahasia Nenek", 5, [1, 2], "Komik Nusantara", "32000");
rows.push(["Sang Penjaga Hutan (One Shot)", "", "Belum", "Studio Rimba", "55000", "Edisi hardcover"]);
rows.push(["Kumpulan Cerita Hantu Kampung", "", "Sudah", "Studio Rimba", "45000", "Dapat tanda tangan"]);

export const DEMO_ROWS = rows;
