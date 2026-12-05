/**
 * Rak Komik — backend Google Apps Script.
 *
 * Cara pasang (lihat README):
 * 1. Buka Google Sheet → Extensions / Ekstensi → Apps Script.
 *    (Kalau gagal dibuka, buat project baru di https://script.google.com
 *     lalu isi SPREADSHEET_ID di bawah.)
 * 2. Hapus isi Code.gs, tempel seluruh file ini.
 * 3. Ganti SECRET di bawah dengan teks acak panjang (sama dengan APPS_SCRIPT_SECRET di .env.local).
 * 4. Deploy → New deployment → Web app
 *      Execute as: Me
 *      Who has access: Anyone
 * 5. Salin URL web app (…/exec) ke APPS_SCRIPT_URL di .env.local.
 */

const SECRET = 'GANTI_DENGAN_TEKS_RAHASIA_PANJANG';
const SHEET_NAME = ''; // kosongkan untuk memakai tab pertama

// Isi bila script dibuat terpisah di script.google.com (bukan lewat menu Ekstensi di sheet).
// Ambil dari link sheet: https://docs.google.com/spreadsheets/d/<ID_INI>/edit
const SPREADSHEET_ID = '';

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ ok: false, error: 'Bad request' });
  }
  if (!SECRET || SECRET.indexOf('GANTI_') === 0 || body.secret !== SECRET) {
    return out_({ ok: false, error: 'Unauthorized: SECRET tidak cocok.' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = getSheet_();
    switch (body.action) {
      case 'list': break;
      case 'create': create_(sh, body); break;
      case 'update': update_(sh, body); break;
      case 'delete': delete_(sh, body); break;
      default: throw new Error('Aksi tidak dikenal: ' + body.action);
    }
    SpreadsheetApp.flush();
    return out_(Object.assign({ ok: true }, list_(sh)));
  } catch (err) {
    return out_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return out_({ ok: true, message: 'Rak Komik API aktif.' });
}

function getSheet_() {
  const ss = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Spreadsheet tidak ditemukan. Isi SPREADSHEET_ID di Code.gs.');
  const sh = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
  if (!sh) throw new Error('Tab "' + SHEET_NAME + '" tidak ditemukan.');
  return sh;
}

function list_(sh) {
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { header: [], rows: [] };
  const values = sh.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i].some(function (v) { return String(v).trim() !== ''; })) {
      rows.push({ row: i + 1, values: values[i] });
    }
  }
  return { header: values[0], rows: rows };
}

// Cegah teks dibaca sebagai formula.
function clean_(v) {
  return typeof v === 'string' && /^[=+@]/.test(v) ? "'" + v : v;
}

function create_(sh, body) {
  const width = sh.getLastColumn();
  const rows = (body.rows || []).map(function (cells) {
    const r = new Array(width).fill('');
    Object.keys(cells).forEach(function (k) {
      const i = Number(k);
      if (i >= 0 && i < width) r[i] = clean_(cells[k]);
    });
    return r;
  });
  if (!rows.length) return;

  const lastRow = sh.getLastRow();
  const target = sh.getRange(lastRow + 1, 1, rows.length, width);
  // Salin format & validasi (mis. checkbox) dari baris data terakhir.
  if (lastRow >= 2) {
    const tpl = sh.getRange(lastRow, 1, 1, width);
    tpl.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    tpl.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  }
  target.setValues(rows);
}

// Pastikan baris masih berisi data yang sama seperti yang dilihat pengguna.
function check_(sh, row, expect, width) {
  if (!(row >= 2 && row <= sh.getLastRow())) {
    throw new Error('Baris tidak ditemukan. Muat ulang data lalu coba lagi.');
  }
  const vals = sh.getRange(row, 1, 1, width).getDisplayValues()[0];
  Object.keys(expect || {}).forEach(function (k) {
    if (String(vals[Number(k)]).trim() !== String(expect[k]).trim()) {
      throw new Error('Data di sheet sudah berubah. Muat ulang lalu coba lagi.');
    }
  });
}

function update_(sh, body) {
  const width = sh.getLastColumn();
  check_(sh, body.row, body.expect, width);
  Object.keys(body.cells || {}).forEach(function (k) {
    const i = Number(k);
    if (i >= 0 && i < width) sh.getRange(body.row, i + 1).setValue(clean_(body.cells[k]));
  });
}

function delete_(sh, body) {
  const width = sh.getLastColumn();
  const items = (body.items || []).slice().sort(function (a, b) { return b.row - a.row; });
  items.forEach(function (it) { check_(sh, it.row, it.expect, width); });

  // Hapus dari bawah ke atas, gabungkan baris yang berurutan.
  let i = 0;
  while (i < items.length) {
    let start = items[i].row;
    let count = 1;
    while (i + count < items.length && items[i + count].row === start - 1) {
      start--;
      count++;
    }
    sh.deleteRows(start, count);
    i += count;
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
