-- 1) Persetujuan: simpan IP dan user-agent, dan izinkan persetujuan ulang untuk versi dokumen baru.
alter table public.persetujuan_pengguna
  add column if not exists ip text,
  add column if not exists user_agent text;

alter table public.persetujuan_pengguna
  drop constraint if exists persetujuan_pengguna_sumber_check,
  add constraint persetujuan_pengguna_sumber_check check (sumber in ('daftar', 'masuk_ulang'));

-- Pendaftaran (signUp) tidak meneruskan header request ke database, jadi IP diisi klien setelah daftar.
-- Hanya mengisi baris pendaftaran terbaru milik user itu yang IP-nya belum ada, dalam 15 menit terakhir.
create or replace function public.catat_ip_pendaftaran(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.persetujuan_pengguna
  set ip = public.log_ip_permintaan(), user_agent = public.log_user_agent()
  where id = (
    select id from public.persetujuan_pengguna
    where user_id = p_user and sumber = 'daftar' and ip is null
      and created_at > now() - interval '15 minutes'
    order by created_at desc limit 1
  );
end $$;

-- Versi persetujuan terbaru milik pengguna yang sedang masuk.
create or replace function public.persetujuan_terbaru()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select versi_dokumen from public.persetujuan_pengguna
  where user_id = (select auth.uid())
  order by disetujui_at desc limit 1
$$;

-- Persetujuan ulang oleh pengguna yang sudah masuk (akun lama, atau dokumen sudah diperbarui).
create or replace function public.setujui_ulang(p_versi text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := (select auth.uid());
  v_versi text := left(coalesce(nullif(btrim(p_versi), ''), 'tidak diketahui'), 40);
begin
  if v_admin is null then raise exception 'Sesi tidak valid.'; end if;

  insert into public.persetujuan_pengguna (user_id, versi_dokumen, sumber, disetujui_at, ip, user_agent)
  values (v_admin, v_versi, 'masuk_ulang', now(), public.log_ip_permintaan(), public.log_user_agent());

  insert into public.activity_logs
    (actor_id, actor_peran, modul, aksi, status, tabel, target_id, target_user_id, ip, user_agent, detail)
  values (
    v_admin, 'User', 'Akses', 'setujui_ketentuan', 'berhasil', 'persetujuan_pengguna',
    v_admin::text, v_admin, public.log_ip_permintaan(), public.log_user_agent(),
    jsonb_build_object('versi', v_versi, 'sumber', 'masuk_ulang')
  );
end $$;

-- 2) Log masuk: berhasil (oleh pengguna yang masuk) dan gagal (oleh tamu, tanpa email).
create or replace function public.catat_masuk()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := (select auth.uid());
  v_peran text;
begin
  if v_actor is null then return; end if;
  select ur.role into v_peran from public.user_roles ur where ur.user_id = v_actor
    order by array_position(array['super_admin','admin','support','analyst'], ur.role) nulls last limit 1;
  insert into public.activity_logs
    (actor_id, actor_peran, modul, aksi, status, tabel, target_id, target_user_id, ip, user_agent)
  values (v_actor, coalesce(v_peran, 'User'), 'Akses', 'masuk', 'berhasil', 'auth',
          v_actor::text, v_actor, public.log_ip_permintaan(), public.log_user_agent());
end $$;

create or replace function public.catat_masuk_gagal()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ip text := public.log_ip_permintaan();
begin
  -- Batas wajar: lebih dari 30 kegagalan dari IP yang sama dalam 10 menit tidak dicatat lagi,
  -- supaya tabel log tidak bisa dibanjiri oleh satu sumber.
  if v_ip is not null and (
    select count(*) from public.activity_logs
    where aksi = 'masuk' and status = 'gagal' and ip = v_ip and created_at > now() - interval '10 minutes'
  ) >= 30 then
    return;
  end if;
  insert into public.activity_logs
    (actor_id, actor_peran, modul, aksi, status, tabel, target_id, target_user_id, ip, user_agent, detail)
  values (null, 'Tidak dikenal', 'Akses', 'masuk', 'gagal', 'auth', null, null,
          v_ip, public.log_user_agent(), jsonb_build_object('alasan', 'kredensial_salah'));
end $$;

-- 3) Akun dihapus: lepaskan identitas dari log (ID pengguna), tetapi waktu, aksi, dan IP tetap untuk keamanan.
-- Persetujuan_pengguna juga lepas dari user (ON DELETE SET NULL sudah berlaku).
create or replace function public.lepaskan_identitas_log_hapus()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.activity_logs set actor_id = null, target_user_id = null, target_id = null
  where actor_id in (select id from dihapus) or target_user_id in (select id from dihapus);
  update public.admin_audit set admin_id = null
  where admin_id in (select id from dihapus);
  return null;
end $$;

drop trigger if exists lepas_identitas_log on auth.users;
create trigger lepas_identitas_log
  after delete on auth.users
  referencing old table as dihapus
  for each statement
  execute function public.lepaskan_identitas_log_hapus();

-- 4) Masa simpan log: 12 bulan, lalu dihapus otomatis.
create or replace function public.purge_log_lama()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.activity_logs where created_at < now() - interval '12 months';
  delete from public.admin_audit where created_at < now() - interval '12 months';
end $$;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'purge-log-lama') then
    perform cron.unschedule('purge-log-lama');
  end if;
  perform cron.schedule('purge-log-lama', '0 2 * * *', 'select public.purge_log_lama()');
exception when others then
  raise notice 'pg_cron tidak tersedia, jadwal purge perlu diatur manual: %', sqlerrm;
end $$;

-- Hak akses
revoke execute on function public.catat_ip_pendaftaran(uuid) from public;
grant execute on function public.catat_ip_pendaftaran(uuid) to anon, authenticated;
revoke execute on function public.persetujuan_terbaru() from public, anon;
grant execute on function public.persetujuan_terbaru() to authenticated;
revoke execute on function public.setujui_ulang(text) from public, anon;
grant execute on function public.setujui_ulang(text) to authenticated;
revoke execute on function public.catat_masuk() from public, anon;
grant execute on function public.catat_masuk() to authenticated;
revoke execute on function public.catat_masuk_gagal() from public;
grant execute on function public.catat_masuk_gagal() to anon, authenticated;
revoke execute on function public.lepaskan_identitas_log_hapus() from public, anon, authenticated;
revoke execute on function public.purge_log_lama() from public, anon, authenticated;
