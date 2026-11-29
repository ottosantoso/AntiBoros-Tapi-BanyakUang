import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase-client';
import { LINK_PRIVASI, LINK_SYARAT, VERSI_KETENTUAN } from '@/lib/legal';

type Status = 'memeriksa' | 'disetujui' | 'perlu_setujui' | 'gagal';

/**
 * Memastikan pengguna yang sudah masuk menyetujui versi dokumen terbaru.
 * Akun lama (dibuat sebelum persetujuan dicatat) atau dokumen yang sudah diperbarui
 * akan diminta menyetujui ulang sebelum bisa memakai aplikasi.
 */
export function PersetujuanGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('memeriksa');

  const periksa = useCallback(async () => {
    setStatus('memeriksa');
    const { data, error } = await supabase.rpc('persetujuan_terbaru');
    if (error) {
      // Gagal memeriksa: tutup akses sampai pemeriksaan berhasil, supaya persetujuan tidak terlewat.
      setStatus('gagal');
      return;
    }
    setStatus(data === VERSI_KETENTUAN ? 'disetujui' : 'perlu_setujui');
  }, []);

  useEffect(() => {
    void periksa();
  }, [periksa]);

  if (status === 'disetujui') return <>{children}</>;

  return (
    <div className="grid min-h-screen place-items-center bg-background p-6">
      {status === 'memeriksa' && <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Memeriksa persetujuan" />}
      {status === 'gagal' && <GagalPeriksa onRetry={periksa} />}
      {status === 'perlu_setujui' && <SetujuiUlang onDone={() => setStatus('disetujui')} />}
    </div>
  );
}

function GagalPeriksa({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
      <p className="font-semibold">Gagal memeriksa persetujuan akun</p>
      <p className="mt-2 text-sm text-muted-foreground">Periksa koneksi Anda, lalu coba lagi.</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 h-10 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90"
      >
        Coba lagi
      </button>
    </div>
  );
}

function SetujuiUlang({ onDone }: { onDone: () => void }) {
  const [setuju, setSetuju] = useState(false);
  const [busy, setBusy] = useState(false);

  async function lanjut() {
    setBusy(true);
    const { error } = await supabase.rpc('setujui_ulang', { p_versi: VERSI_KETENTUAN });
    setBusy(false);
    if (error) {
      toast.error('Gagal menyimpan persetujuan', { description: 'Coba lagi beberapa saat.' });
      return;
    }
    toast.success('Persetujuan tersimpan');
    onDone();
  }

  async function keluar() {
    const { error } = await supabase.auth.signOut();
    if (error) toast.error('Gagal keluar', { description: error.message });
  }

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="persetujuan-judul"
      className="w-full max-w-md rounded-[28px] border border-border bg-card p-6 shadow-lg md:p-8"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <h2 id="persetujuan-judul" className="text-lg font-bold">Setujui dokumen terbaru</h2>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        Kami telah memperbarui{' '}
        <a href={LINK_SYARAT} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
          Syarat & Ketentuan
        </a>{' '}
        dan{' '}
        <a href={LINK_PRIVASI} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
          Kebijakan Privasi
        </a>
        . Untuk memakai aplikasi, Anda perlu membacanya dan menyetujuinya. Kami mencatat IP dan waktu persetujuan ini untuk keamanan.
      </p>

      <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
        <input
          type="checkbox"
          checked={setuju}
          onChange={(e) => setSetuju(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
        />
        <span>Saya telah membaca dan menyetujui dokumen tersebut.</span>
      </label>

      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={keluar}
          disabled={busy}
          className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
        >
          Tidak setuju, keluar
        </button>
        <button
          type="button"
          onClick={lanjut}
          disabled={!setuju || busy}
          className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Setujui dan lanjut
        </button>
      </div>
    </section>
  );
}
