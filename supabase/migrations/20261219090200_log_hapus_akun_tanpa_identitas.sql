-- Log penghapusan dari cascade akun tidak menyimpan ID pengguna.
-- Pelepasan identitas di lepas_identitas_log berjalan di akhir statement, sedangkan baris 'hapus'
-- dari cascade dicatat setelahnya, sehingga perlu ditangani langsung di trigger audit.
-- Pemilik yang sudah tidak ada di auth.users -> target_user_id = null. Waktu, aksi, tabel, dan IP tetap.
create or replace function public.catat_aktivitas_data()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_peran text;
  v_baris jsonb;
  v_owner uuid;
  v_kolom text[];
begin
  if v_actor is null then
    v_peran := 'Sistem';
  else
    select ur.role into v_peran
    from public.user_roles ur
    where ur.user_id = v_actor
    order by array_position(array['super_admin','admin','support','analyst'], ur.role) nulls last
    limit 1;
    v_peran := coalesce(v_peran, 'User');
  end if;

  v_baris := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_owner := nullif(v_baris->>'user_id', '')::uuid;

  if tg_op = 'DELETE' and v_owner is not null
     and not exists (select 1 from auth.users u where u.id = v_owner) then
    v_owner := null;
  end if;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(n.k order by n.k), '{}') into v_kolom
    from jsonb_each(to_jsonb(new)) as n(k, v)
    where n.k <> 'updated_at' and (to_jsonb(old) -> n.k) is distinct from n.v;
    if cardinality(v_kolom) = 0 then return null; end if;
  end if;

  insert into public.activity_logs
    (actor_id, actor_peran, modul, aksi, status, tabel, target_id, target_user_id, ip, user_agent, detail)
  values (
    v_actor, v_peran, public.admin_modul_tabel(tg_table_name),
    case tg_op when 'INSERT' then 'tambah' when 'UPDATE' then 'ubah' else 'hapus' end,
    'berhasil', tg_table_name, left(coalesce(v_baris->>'id', ''), 64), v_owner,
    public.log_ip_permintaan(), public.log_user_agent(),
    case when tg_op = 'UPDATE' then jsonb_build_object('kolom', to_jsonb(v_kolom)) end
  );
  return null;
end $function$;
