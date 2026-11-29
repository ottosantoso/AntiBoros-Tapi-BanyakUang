-- RPC admin yang dipanggil halaman Sistem dan Kategori, tetapi belum ada di database.
-- Hanya untuk admin (public.is_admin()).

create or replace function public.admin_status_sistem()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Akses ditolak'; end if;
  return jsonb_build_object(
    'database_mb', round(pg_database_size(current_database()) / 1024.0 / 1024.0, 1),
    'batas_free_mb', 500,
    'versi_postgres', split_part(version(), ' ', 2),
    'waktu_server', to_char(now() at time zone 'Asia/Jakarta', 'DD Mon YYYY HH24:MI'),
    'jumlah_tabel', (select count(*) from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
  );
end $$;

create or replace function public.admin_kategori_master()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Akses ditolak'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.kategori)
    from (
      select
        s.kategori,
        count(*) as jumlah_sub,
        count(*) filter (where s.aktif) as jumlah_aktif,
        (array_agg(distinct s.budgeting) filter (where s.budgeting is not null))[1] as budgeting,
        (select count(*) from public.transactions t where t.kategori = s.kategori and t.deleted_at is null) as pemakaian
      from public.subkategori s
      where s.is_system
      group by s.kategori
    ) x
  ), '[]'::jsonb);
end $$;

revoke execute on function public.admin_status_sistem() from public, anon;
grant execute on function public.admin_status_sistem() to authenticated;
revoke execute on function public.admin_kategori_master() from public, anon;
grant execute on function public.admin_kategori_master() to authenticated;
