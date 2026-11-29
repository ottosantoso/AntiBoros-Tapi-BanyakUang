/**
 * Impor transaksi dari ekspor Google Sheet (CSV) ke format transaksi aplikasi.
 * Modul ini murni (tanpa akses database) supaya bisa diuji sendiri.
 *
 * Format yang diterima: sheet bernama "Transaksi" dengan kolom:
 *   Tanggal, Deskripsi, Tipe Transaksi, Jumlah, Account, Sub Kategori, Kategori, 50/30/20
 * - Tanggal: M/D/YYYY dengan jam opsional (contoh "7/9/2026 8:55:00"), karena sheet memakai format en-US.
 * - Jumlah: boleh berisi "Rp" dan pemisah ribuan (contoh "Rp 12,800").
 * - Kolom 50/30/20 tidak dipakai: aplikasi menentukan budgeting dari subkategori.
 * Ekspor satu file berisi banyak sheet juga diterima. Yang diambil hanya bagian "Transaksi".
 */

export interface DompetRef {
  id: string;
  nama: string;
}

export interface SubkategoriRef {
  id: string;
  nama: string;
  kategori: string;
  jenis: 'Pengeluaran' | 'Pemasukan';
}

export interface BarisImpor {
  tanggal: string;
  deskripsi: string;
  tipe: 'Pengeluaran' | 'Pemasukan';
  nominal: number;
  walletId: string;
  namaDompet: string;
  kategori?: string;
  subkategoriId?: string | null;
  namaSubkategori?: string;
}

export interface HasilPetaImpor {
  ok: BarisImpor[];
  salah: { baris: number; alasan: string }[];
}

/** Parser CSV sederhana yang menghormati tanda kutip dan koma di dalam kutip. */
export function parseCsv(teks: string): string[][] {
  const hasil: string[][] = [];
  let baris: string[] = [];
  let sel = '';
  let dalamKutip = false;
  const isi = teks.replace(/^\uFEFF/, '');

  for (let i = 0; i < isi.length; i++) {
    const c = isi[i];
    if (dalamKutip) {
      if (c === '"') {
        if (isi[i + 1] === '"') {
          sel += '"';
          i++;
        } else {
          dalamKutip = false;
        }
      } else {
        sel += c;
      }
    } else if (c === '"') {
      dalamKutip = true;
    } else if (c === ',') {
      baris.push(sel);
      sel = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && isi[i + 1] === '\n') i++;
      baris.push(sel);
      hasil.push(baris);
      baris = [];
      sel = '';
    } else {
      sel += c;
    }
  }
  if (sel !== '' || baris.length > 0) {
    baris.push(sel);
    hasil.push(baris);
  }
  return hasil.filter((b) => b.some((s) => s.trim() !== ''));
}

/** Ambil bagian sheet "Transaksi" kalau file berisi banyak sheet (penanda "## Sheet name: ..."). */
export function ambilBagianTransaksi(teks: string): string {
  const penanda = [...teks.matchAll(/^## Sheet name:[ \t]*(.+)$/gm)];
  if (penanda.length === 0) return teks;
  const bagian = penanda.find((m) => m[1].trim().toLowerCase() === 'transaksi');
  if (!bagian || bagian.index === undefined) return '';
  const mulai = bagian.index + bagian[0].length;
  const berikut = penanda.find((m) => (m.index ?? 0) > (bagian.index ?? 0));
  const akhir = berikut?.index ?? teks.length;
  return teks.slice(mulai, akhir);
}

/** "7/9/2026 8:55:00" atau "7/9/2026" (M/D/YYYY) -> "2026-07-09". Null kalau tidak valid. */
export function tanggalDariSheet(teks: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(teks.trim());
  if (!m) return null;
  const bulan = Number(m[1]);
  const hari = Number(m[2]);
  const tahun = Number(m[3]);
  const tgl = new Date(tahun, bulan - 1, hari);
  if (tgl.getFullYear() !== tahun || tgl.getMonth() !== bulan - 1 || tgl.getDate() !== hari) return null;
  return `${tahun}-${String(bulan).padStart(2, '0')}-${String(hari).padStart(2, '0')}`;
}

/** "Rp 12,800" -> 12800. Null kalau tidak berisi angka atau bernilai negatif. */
export function nominalDariSheet(teks: string): number | null {
  const t = teks.trim();
  if (t.startsWith('-') || t.includes('-Rp')) return null;
  const angka = t.replace(/Rp/i, '').replace(/[\s.,]/g, '');
  if (!/^\d+$/.test(angka)) return null;
  const n = Number(angka);
  return n > 0 ? n : null;
}

function normal(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Header di sheet sering diberi emoji (contoh "🕒 Tanggal"). Emoji dibuang sebelum dicocokkan. */
function headerBersih(s: string): string {
  return normal(s.replace(/[^\p{L}\p{N}/ ]/gu, ''));
}

/** Petakan baris CSV ke input transaksi. Baris yang tidak valid dicatat dengan alasannya. */
export function petakanBarisImpor(
  rows: string[][],
  dompet: DompetRef[],
  subkategori: SubkategoriRef[],
): HasilPetaImpor {
  const idxHeader = rows.findIndex((r) => headerBersih(r[0] ?? '') === 'tanggal' && headerBersih(r[1] ?? '') === 'deskripsi');
  if (idxHeader === -1) {
    return { ok: [], salah: [{ baris: 0, alasan: 'Header "Tanggal" dan "Deskripsi" tidak ditemukan. Pastikan file berisi sheet Transaksi.' }] };
  }
  const kolom = rows[idxHeader].map(headerBersih);
  const at = (nama: string) => kolom.indexOf(nama);
  const cTgl = at('tanggal');
  const cDesk = at('deskripsi');
  const cTipe = at('tipe transaksi');
  const cJumlah = at('jumlah');
  const cAkun = at('account');
  const cSub = at('sub kategori');
  const cKat = at('kategori');

  const dompetMap = new Map(dompet.map((d) => [normal(d.nama), d]));
  const subMap = new Map(subkategori.map((s) => [normal(s.nama), s]));

  const ok: BarisImpor[] = [];
  const salah: { baris: number; alasan: string }[] = [];

  rows.slice(idxHeader + 1).forEach((r, i) => {
    const nomorBaris = idxHeader + 2 + i;
    const ambil = (idx: number) => (idx >= 0 ? (r[idx] ?? '').trim() : '');
    const semuaKosong = r.every((s) => s.trim() === '');
    if (semuaKosong) return;

    const tanggal = tanggalDariSheet(ambil(cTgl));
    if (!tanggal) return salah.push({ baris: nomorBaris, alasan: `Tanggal tidak valid: "${ambil(cTgl)}"` });

    const deskripsi = ambil(cDesk);
    if (!deskripsi) return salah.push({ baris: nomorBaris, alasan: 'Deskripsi kosong' });

    const tipeRaw = normal(ambil(cTipe));
    const tipe = tipeRaw === 'pengeluaran' ? 'Pengeluaran' : tipeRaw === 'pemasukan' ? 'Pemasukan' : null;
    if (!tipe) return salah.push({ baris: nomorBaris, alasan: `Tipe tidak dikenal: "${ambil(cTipe)}"` });

    const nominal = nominalDariSheet(ambil(cJumlah));
    if (nominal === null) return salah.push({ baris: nomorBaris, alasan: `Jumlah tidak valid: "${ambil(cJumlah)}"` });

    const namaDompet = ambil(cAkun);
    const d = dompetMap.get(normal(namaDompet));
    if (!d) return salah.push({ baris: nomorBaris, alasan: `Dompet "${namaDompet}" belum ada di aplikasi` });

    const namaSub = ambil(cSub);
    const sub = namaSub ? subMap.get(normal(namaSub)) : undefined;
    const kategoriSheet = ambil(cKat);

    ok.push({
      tanggal,
      deskripsi,
      tipe,
      nominal,
      walletId: d.id,
      namaDompet: d.nama,
      kategori: sub?.kategori ?? (kategoriSheet || undefined),
      subkategoriId: sub?.id ?? null,
      namaSubkategori: namaSub || undefined,
    });
  });

  return { ok, salah };
}

/** Kunci duplikat sama dengan aturan di form tambah transaksi: tanggal, deskripsi, nominal, dompet. */
export function kunciDuplikat(t: { tanggal: string; deskripsi: string; nominal: number; walletId: string }): string {
  return `${t.tanggal}|${t.deskripsi.trim().toLowerCase()}|${t.nominal}|${t.walletId}`;
}
