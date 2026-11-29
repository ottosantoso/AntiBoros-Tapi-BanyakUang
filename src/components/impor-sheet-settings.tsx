import { useState } from 'react';
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase-client';
import { insertTransactions, type NewTransactionInput } from '@/lib/data/transactions';
import { fetchSubkategoriSemua } from '@/lib/data/master';
import {
  ambilBagianTransaksi,
  kunciDuplikat,
  parseCsv,
  petakanBarisImpor,
  type BarisImpor,
  type HasilPetaImpor,
} from '@/lib/impor-sheet';

const UKURAN_BATCH = 200;

interface Pratinjau {
  namaFile: string;
  hasil: HasilPetaImpor;
  lewati: BarisImpor[];
  siap: BarisImpor[];
}

/** Impor transaksi dari ekspor Google Sheet (CSV) ke aplikasi, dengan pratinjau sebelum disimpan. */
export function ImporSheetSettings({ onImported }: { onImported?: () => void }) {
  const [membaca, setMembaca] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [pratinjau, setPratinjau] = useState<Pratinjau | null>(null);

  async function onPilihFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMembaca(true);
    try {
      const teks = await file.text();
      const rows = parseCsv(ambilBagianTransaksi(teks));

      const [{ data: dompetRows, error: errDompet }, { data: subRes, error: errSub }] = await Promise.all([
        supabase.from('wallets').select('id,nama').eq('is_archived', false),
        fetchSubkategoriSemua(),
      ]);
      if (errDompet || errSub) {
        toast.error('Gagal memuat dompet atau subkategori', { description: errDompet?.message ?? errSub ?? '' });
        return;
      }

      const hasil = petakanBarisImpor(rows, dompetRows ?? [], subRes);

      // Lewati baris yang sudah ada: tanggal, deskripsi, nominal, dan dompet sama (aturan form tambah transaksi).
      let lewati: BarisImpor[] = [];
      let siap = hasil.ok;
      if (hasil.ok.length > 0) {
        const tanggalList = hasil.ok.map((b) => b.tanggal).sort();
        const { data: existing, error: errEx } = await supabase
          .from('transactions')
          .select('tanggal,deskripsi,nominal,wallet_id')
          .gte('tanggal', tanggalList[0])
          .lte('tanggal', tanggalList[tanggalList.length - 1])
          .is('deleted_at', null);
        if (errEx) {
          toast.error('Gagal memeriksa transaksi yang sudah ada', { description: errEx.message });
          return;
        }
        const sudahAda = new Set(
          (existing ?? []).map((t) =>
            kunciDuplikat({
              tanggal: String(t.tanggal),
              deskripsi: String(t.deskripsi ?? ''),
              nominal: Number(t.nominal),
              walletId: String(t.wallet_id ?? ''),
            }),
          ),
        );
        lewati = hasil.ok.filter((b) => sudahAda.has(kunciDuplikat(b)));
        siap = hasil.ok.filter((b) => !sudahAda.has(kunciDuplikat(b)));
      }

      if (hasil.ok.length === 0 && hasil.salah.length === 0) {
        toast.error('Tidak ada baris transaksi di file ini');
        return;
      }
      setPratinjau({ namaFile: file.name, hasil, lewati, siap });
    } catch (err) {
      toast.error('Gagal membaca file', { description: err instanceof Error ? err.message : 'Coba file lain.' });
    } finally {
      setMembaca(false);
    }
  }

  async function onSimpan() {
    if (!pratinjau || pratinjau.siap.length === 0) return;
    setMenyimpan(true);
    let tersimpan = 0;
    let gagal: string | null = null;
    for (let i = 0; i < pratinjau.siap.length; i += UKURAN_BATCH) {
      const potongan: NewTransactionInput[] = pratinjau.siap.slice(i, i + UKURAN_BATCH).map((b) => ({
        tanggal: b.tanggal,
        deskripsi: b.deskripsi,
        tipe: b.tipe,
        nominal: b.nominal,
        walletId: b.walletId,
        kategori: b.kategori,
        subkategoriId: b.subkategoriId ?? null,
      }));
      const res = await insertTransactions(potongan);
      if (!res.success) {
        gagal = res.error;
        break;
      }
      tersimpan += res.saved;
    }
    setMenyimpan(false);

    if (gagal) {
      toast.error('Sebagian transaksi gagal disimpan', { description: `${tersimpan} tersimpan. ${gagal}` });
    } else {
      toast.success(`${tersimpan} transaksi berhasil diimpor`);
    }
    setPratinjau(null);
    onImported?.();
  }

  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-income-soft">
          <FileSpreadsheet className="h-5 w-5 text-income" strokeWidth={2.2} />
        </div>
        <div className="flex-1">
          <h3 className="font-display text-base font-bold tracking-tight">Impor transaksi dari Google Sheet</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Unduh sheet <span className="font-semibold">Transaksi</span> sebagai CSV (File → Download → Comma-separated values),
            lalu pilih file di sini. Dompet dan subkategori harus sudah ada di aplikasi.
          </p>
        </div>
      </div>

      {!pratinjau && (
        <label className="mt-5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-sm font-semibold text-muted-foreground hover:bg-muted/50">
          {membaca ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {membaca ? 'Membaca file...' : 'Pilih file CSV'}
          <input type="file" accept=".csv,text/csv" className="sr-only" disabled={membaca} onChange={onPilihFile} />
        </label>
      )}

      {pratinjau && (
        <div className="mt-5 space-y-4">
          <p className="text-sm text-muted-foreground">
            File <span className="font-semibold text-foreground">{pratinjau.namaFile}</span>
          </p>
          <ul className="grid grid-cols-3 gap-2 text-center text-sm">
            <li className="rounded-xl bg-income-soft p-3">
              <span className="block text-lg font-bold">{pratinjau.siap.length}</span>
              <span className="text-xs text-muted-foreground">akan diimpor</span>
            </li>
            <li className="rounded-xl bg-muted p-3">
              <span className="block text-lg font-bold">{pratinjau.lewati.length}</span>
              <span className="text-xs text-muted-foreground">sudah ada</span>
            </li>
            <li className="rounded-xl bg-destructive/10 p-3">
              <span className="block text-lg font-bold">{pratinjau.hasil.salah.length}</span>
              <span className="text-xs text-muted-foreground">dilewati (tidak valid)</span>
            </li>
          </ul>

          {pratinjau.hasil.salah.length > 0 && (
            <div className="max-h-48 overflow-auto rounded-xl border border-border p-3 text-xs">
              <p className="mb-2 font-semibold">Baris yang dilewati</p>
              <ul className="space-y-1 text-muted-foreground">
                {pratinjau.hasil.salah.slice(0, 50).map((s, i) => (
                  <li key={`${s.baris}-${i}`}>
                    Baris {s.baris}: {s.alasan}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setPratinjau(null)} disabled={menyimpan}>
              Batal
            </Button>
            <Button onClick={onSimpan} disabled={menyimpan || pratinjau.siap.length === 0}>
              {menyimpan && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Impor {pratinjau.siap.length} transaksi
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
