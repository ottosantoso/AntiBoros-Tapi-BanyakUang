/*
# Catat waktu setiap perubahan saldo dompet

1. Tabel `wallet_saldo_log` mencatat setiap edit saldo (selisih dan waktunya).
   Dipakai detail dompet supaya koreksi saldo tidak dihitung sebagai "perubahan bulan ini".
2. `ubah_saldo_dompet` sekarang juga menulis ke log.
*/

CREATE TABLE IF NOT EXISTS public.wallet_saldo_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.wallets(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  selisih numeric NOT NULL,
  saldo_sesudah numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_saldo_log_wallet_created_idx
  ON public.wallet_saldo_log (wallet_id, created_at);

ALTER TABLE public.wallet_saldo_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wallet_saldo_log_owner_select" ON public.wallet_saldo_log;
CREATE POLICY "wallet_saldo_log_owner_select" ON public.wallet_saldo_log
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

GRANT SELECT ON public.wallet_saldo_log TO authenticated;

CREATE OR REPLACE FUNCTION public.ubah_saldo_dompet(p_wallet uuid, p_saldo_baru numeric)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_saldo numeric;
  v_selisih numeric;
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

  v_selisih := p_saldo_baru - v_saldo;
  IF v_selisih = 0 THEN
    RETURN p_saldo_baru;
  END IF;

  UPDATE public.wallets
  SET saldo_awal = saldo_awal + v_selisih
  WHERE id = p_wallet AND user_id = auth.uid();

  INSERT INTO public.wallet_saldo_log (wallet_id, user_id, selisih, saldo_sesudah)
  VALUES (p_wallet, auth.uid(), v_selisih, p_saldo_baru);

  RETURN p_saldo_baru;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ubah_saldo_dompet(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ubah_saldo_dompet(uuid, numeric) TO authenticated;
