-- 1) Semua tabel milik pengguna dicatat aktivitasnya.
drop trigger if exists aktivitas_audit on public.recurring_rules;
create trigger aktivitas_audit after insert or update or delete on public.recurring_rules
  for each row execute function public.catat_aktivitas_data();

drop trigger if exists aktivitas_audit on public.transaksi_log;
create trigger aktivitas_audit after insert or update or delete on public.transaksi_log
  for each row execute function public.catat_aktivitas_data();

drop trigger if exists aktivitas_audit on public.ai_chat_usage;
create trigger aktivitas_audit after insert or update or delete on public.ai_chat_usage
  for each row execute function public.catat_aktivitas_data();

drop trigger if exists aktivitas_audit on public.ai_usage_logs;
create trigger aktivitas_audit after insert or update or delete on public.ai_usage_logs
  for each row execute function public.catat_aktivitas_data();

-- 2) Akun lama (dibuat sebelum persetujuan dicatat) dianggap sudah menyetujui.
-- Versi yang dicatat adalah versi yang berlaku saat akun dibuat, supaya tidak tercatat seolah menyetujui dokumen baru.
-- Tanpa IP, karena saat itu belum ada pencatatan IP.
alter table public.persetujuan_pengguna drop constraint if exists persetujuan_pengguna_sumber_check;
alter table public.persetujuan_pengguna add constraint persetujuan_pengguna_sumber_check
  check (sumber in ('daftar', 'masuk_ulang', 'backfill'));

insert into public.persetujuan_pengguna (user_id, versi_dokumen, sumber, disetujui_at, ip, user_agent)
select u.id, 'TOS-PRIVASI-2026-11-27', 'backfill', u.created_at, null, null
from auth.users u
where not exists (select 1 from public.persetujuan_pengguna p where p.user_id = u.id);

insert into public.activity_logs (actor_id, actor_peran, modul, aksi, status, tabel, target_id, target_user_id, detail)
select p.user_id, 'User', 'Akses', 'setujui_ketentuan', 'berhasil', 'persetujuan_pengguna', p.user_id::text, p.user_id,
       jsonb_build_object('versi', p.versi_dokumen, 'sumber', 'backfill')
from public.persetujuan_pengguna p
where p.sumber = 'backfill';
