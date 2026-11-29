-- Versi persetujuan terbaru: urutan kedua pakai id supaya stabil bila dua persetujuan
-- punya disetujui_at yang sama (misalnya dicatat dalam satu transaksi).
create or replace function public.persetujuan_terbaru()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select versi_dokumen from public.persetujuan_pengguna
  where user_id = (select auth.uid())
  order by disetujui_at desc, id desc limit 1
$$;
