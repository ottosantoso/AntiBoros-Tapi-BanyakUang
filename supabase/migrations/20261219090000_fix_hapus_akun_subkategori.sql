-- Penjaga subkategori sistem: hapus langsung dari klien tetap ditolak,
-- tetapi cascade saat akun dihapus (kedalaman trigger > 1) diizinkan.
-- Sebelumnya cascade ini diblokir sehingga akun yang punya subkategori sistem tidak bisa dihapus.
create or replace function public.tg_guard_system_subkategori()
returns trigger
language plpgsql
set search_path = public
as $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system AND pg_trigger_depth() = 1 THEN RAISE EXCEPTION 'Subkategori sistem tidak bisa dihapus'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.is_system AND (
    NEW.aktif = false OR NEW.nama <> OLD.nama OR NEW.kategori <> OLD.kategori
    OR NEW.jenis <> OLD.jenis OR NEW.budgeting IS DISTINCT FROM OLD.budgeting
  ) THEN
    RAISE EXCEPTION 'Subkategori sistem tidak bisa diubah atau dinonaktifkan';
  END IF;
  RETURN NEW;
END;
$function$;
