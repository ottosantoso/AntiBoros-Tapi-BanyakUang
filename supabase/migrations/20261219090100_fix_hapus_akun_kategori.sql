-- Penjaga kategori sistem: sama seperti subkategori. Hapus langsung ditolak,
-- cascade saat hapus akun diizinkan.
create or replace function public.tg_guard_system_kategori()
returns trigger
language plpgsql
set search_path = public
as $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system AND pg_trigger_depth() = 1 THEN RAISE EXCEPTION 'Kategori sistem tidak bisa dihapus'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.is_system AND (NEW.aktif = false OR NEW.nama <> OLD.nama OR NEW.jenis <> OLD.jenis) THEN
    RAISE EXCEPTION 'Kategori sistem tidak bisa diubah atau dinonaktifkan';
  END IF;
  RETURN NEW;
END;
$function$;
