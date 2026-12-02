/*
# Saldo awal per dompet

1. Kolom `wallets.saldo_awal` menyimpan saldo awal dompet.
   Saldo dompet tetap = saldo_awal + jumlah semua transaksi (dijaga trigger).
2. Backfill: saldo_awal dihitung dari data yang ada (saldo - efek transaksi),
   jadi saldo yang terlihat tidak berubah.
3. Mengubah saldo lewat fungsi `ubah_saldo_dompet`: hanya saldo_awal yang berubah,
   tidak ada transaksi penyesuaian baru.
*/

-- 1. Kolom baru
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS saldo_awal numeric NOT NULL DEFAULT 0;

-- 2. Backfill sebelum trigger dipasang, supaya update ini tidak ikut mengubah saldo
UPDATE public.wallets w
SET saldo_awal = w.saldo - COALESCE((
  SELECT SUM(CASE WHEN t.tipe = 'Pemasukan' THEN t.nominal ELSE -t.nominal END)
  FROM public.transactions t
  WHERE t.wallet_id = w.id AND t.deleted_at IS NULL
), 0);

-- 3. Dompet baru: saldo awal = saldo yang diinput saat membuat dompet
CREATE OR REPLACE FUNCTION public.tg_wallet_saldo_awal_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.saldo_awal := NEW.saldo;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS wallets_saldo_awal_insert ON public.wallets;
CREATE TRIGGER wallets_saldo_awal_insert
  BEFORE INSERT ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.tg_wallet_saldo_awal_insert();

-- 4. Saldo awal berubah: saldo ikut berubah sebesar selisihnya
CREATE OR REPLACE FUNCTION public.tg_wallet_saldo_awal_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.saldo_awal IS DISTINCT FROM OLD.saldo_awal THEN
    NEW.saldo := OLD.saldo + (NEW.saldo_awal - OLD.saldo_awal);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS wallets_saldo_awal_update ON public.wallets;
CREATE TRIGGER wallets_saldo_awal_update
  BEFORE UPDATE OF saldo_awal ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.tg_wallet_saldo_awal_update();

-- 5. Fungsi untuk user: set saldo dompet ke nilai baru tanpa membuat transaksi
CREATE OR REPLACE FUNCTION public.ubah_saldo_dompet(p_wallet uuid, p_saldo_baru numeric)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_saldo numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Belum login';
  END IF;

  SELECT saldo INTO v_saldo
  FROM public.wallets
  WHERE id = p_wallet AND user_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dompet tidak ditemukan';
  END IF;

  UPDATE public.wallets
  SET saldo_awal = saldo_awal + (p_saldo_baru - v_saldo)
  WHERE id = p_wallet AND user_id = auth.uid();

  RETURN p_saldo_baru;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ubah_saldo_dompet(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ubah_saldo_dompet(uuid, numeric) TO authenticated;
