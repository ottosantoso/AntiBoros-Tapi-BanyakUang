-- Satu bulan boleh punya beberapa rencana draf (misal 'Pemakaian Kartu' dan 'Bless').
-- Hanya satu rencana per bulan yang boleh berstatus aktif atau ditutup, supaya analisa
-- akhir bulan tetap punya satu acuan.
alter table public.rencana_bulanan drop constraint if exists rencana_bulanan_user_id_bulan_key;

create unique index if not exists rencana_bulanan_satu_aktif_per_bulan
  on public.rencana_bulanan (user_id, bulan)
  where status <> 'draft';
