-- =====================================================================
--  WEBGIS DESA SENGGIGI — SETUP DATABASE VERSI 2
--  Aman dijalankan di proyek yang SUDAH memakai versi 1 (data tidak hilang)
--  maupun di proyek baru. Boleh dijalankan ulang.
--
--  Cara pakai: Supabase → SQL Editor → New query → tempel SEMUA isi file
--  ini → GANTI email admin di bagian paling bawah → klik "Run".
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. PROFIL & PERAN PENGGUNA
--    admin    : semua akses, termasuk hapus, lihat NIK lengkap, kelola pengguna
--    petugas  : tambah & ubah data (tidak bisa hapus, NIK hanya tersamar)
--    pimpinan : hanya melihat (NIK tersamar)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  nama       text,
  role       text not null default 'pimpinan' check (role in ('admin','petugas','pimpinan')),
  created_at timestamptz not null default now()
);

-- Pengguna lama yang sudah ada → dibuatkan profil.
-- Pengguna yang sudah ada dari versi 1 dijadikan 'petugas' agar tetap bisa bekerja.
insert into public.profiles (id, email, role)
select id, email, 'petugas' from auth.users
on conflict (id) do nothing;

-- Pengguna baru otomatis mendapat profil 'pimpinan' (lihat saja) sampai admin mengubahnya
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'none')
$$;

alter table public.profiles enable row level security;
drop policy if exists "profil baca"       on public.profiles;
drop policy if exists "profil admin ubah" on public.profiles;
create policy "profil baca" on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() = 'admin');
create policy "profil admin ubah" on public.profiles for update to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');


-- ---------------------------------------------------------------------
-- 2. TABEL DATA PETA
-- ---------------------------------------------------------------------
create table if not exists public.features (
  id          uuid primary key default gen_random_uuid(),
  layer       text not null,
  geometry    jsonb not null,
  props       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  text default (auth.jwt() ->> 'email'),
  updated_by  text default (auth.jwt() ->> 'email')
);
alter table public.features add column if not exists deleted_at timestamptz;
alter table public.features add column if not exists deleted_by text;

alter table public.features drop constraint if exists features_layer_check;
alter table public.features add constraint features_layer_check check (layer in
  ('jalan','jembatan','sungai','rumah','batas','fasilitas','wisata','rawan','evakuasi','titik_kumpul'));

create index if not exists features_layer_idx   on public.features (layer);
create index if not exists features_deleted_idx on public.features (deleted_at);

create or replace function public.features_set_updated()
returns trigger language plpgsql as $$
begin
  if new.deleted_at is distinct from old.deleted_at
     and public.my_role() <> 'admin' and auth.uid() is not null then
    raise exception 'Hanya admin yang boleh menghapus atau memulihkan data';
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', old.updated_by);
  if new.deleted_at is not null and old.deleted_at is null then
    new.deleted_by := auth.jwt() ->> 'email';
  elsif new.deleted_at is null then
    new.deleted_by := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_features_updated on public.features;
create trigger trg_features_updated
  before update on public.features
  for each row execute function public.features_set_updated();

alter table public.features enable row level security;
drop policy if exists "petugas baca"   on public.features;
drop policy if exists "petugas tambah" on public.features;
drop policy if exists "petugas ubah"   on public.features;
drop policy if exists "petugas hapus"  on public.features;
drop policy if exists "data baca"      on public.features;
drop policy if exists "data tambah"    on public.features;
drop policy if exists "data ubah"      on public.features;
drop policy if exists "data hapus"     on public.features;
drop policy if exists "publik baca"    on public.features;

create policy "data baca"   on public.features for select to authenticated
  using (public.my_role() in ('admin','petugas','pimpinan'));
create policy "data tambah" on public.features for insert to authenticated
  with check (public.my_role() in ('admin','petugas'));
create policy "data ubah"   on public.features for update to authenticated
  using (public.my_role() in ('admin','petugas')) with check (public.my_role() in ('admin','petugas'));
create policy "data hapus"  on public.features for delete to authenticated
  using (public.my_role() = 'admin');

-- Peta publik (tanpa login): hanya infrastruktur, fasilitas, wisata, kebencanaan.
-- Data rumah warga TIDAK pernah terlihat publik, begitu juga email petugas.
create policy "publik baca" on public.features for select to anon
  using (deleted_at is null and layer <> 'rumah');
revoke all on public.features from anon;
grant select (id, layer, geometry, props, created_at, updated_at, deleted_at) on public.features to anon;

do $$ begin
  alter publication supabase_realtime add table public.features;
exception when duplicate_object then null; end $$;


-- ---------------------------------------------------------------------
-- 3. DATA PRIBADI (NIK & No. HP) — tabel terpisah, hanya admin yang bisa membaca
--    Petugas tetap bisa mengisi/mengganti lewat fungsi simpan_data_pribadi.
-- ---------------------------------------------------------------------
create table if not exists public.data_pribadi (
  feature_id uuid primary key references public.features(id) on delete cascade,
  nik        text,
  hp         text,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.data_pribadi enable row level security;
drop policy if exists "pribadi admin baca" on public.data_pribadi;
create policy "pribadi admin baca" on public.data_pribadi for select to authenticated
  using (public.my_role() = 'admin');
revoke all on public.data_pribadi from anon;

create or replace function public.mask_nik(t text) returns text language sql immutable as $$
  select case when coalesce(t,'') = '' then ''
              when length(t) <= 8 then repeat('*', length(t))
              else left(t,4) || repeat('*', length(t)-8) || right(t,4) end
$$;
create or replace function public.mask_hp(t text) returns text language sql immutable as $$
  select case when coalesce(t,'') = '' then ''
              when length(t) <= 7 then repeat('*', length(t))
              else left(t,4) || repeat('*', length(t)-7) || right(t,3) end
$$;

create or replace function public.simpan_data_pribadi(items jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare it jsonb;
begin
  if public.my_role() not in ('admin','petugas') then
    raise exception 'Tidak diizinkan menyimpan data pribadi';
  end if;
  for it in select * from jsonb_array_elements(items) loop
    insert into public.data_pribadi (feature_id, nik, hp, updated_at, updated_by)
    values ((it->>'id')::uuid, nullif(it->>'nik',''), nullif(it->>'hp',''), now(), auth.jwt()->>'email')
    on conflict (feature_id) do update set
      nik = case when it ? 'nik' then nullif(it->>'nik','') else public.data_pribadi.nik end,
      hp  = case when it ? 'hp'  then nullif(it->>'hp','')  else public.data_pribadi.hp  end,
      updated_at = now(),
      updated_by = auth.jwt()->>'email';
  end loop;
end $$;

-- Cek NIK ganda (hanya mengembalikan ya/tidak, tidak membocorkan data)
create or replace function public.cek_nik(p_nik text, p_kecuali uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin','petugas') and exists (
    select 1 from public.data_pribadi d join public.features f on f.id = d.feature_id
    where d.nik = p_nik and f.deleted_at is null
      and (p_kecuali is null or d.feature_id <> p_kecuali))
$$;

revoke execute on function public.simpan_data_pribadi(jsonb) from public, anon;
revoke execute on function public.cek_nik(text, uuid)        from public, anon;
grant  execute on function public.simpan_data_pribadi(jsonb) to authenticated;
grant  execute on function public.cek_nik(text, uuid)        to authenticated;

-- Pindahkan NIK & HP lama (versi 1, tersimpan terbuka) ke tabel aman lalu samarkan
insert into public.data_pribadi (feature_id, nik, hp, updated_by)
select id, nullif(props->>'nik',''), nullif(props->>'hp',''), 'migrasi v2'
from public.features
where layer = 'rumah' and (coalesce(props->>'nik','') <> '' or coalesce(props->>'hp','') <> '')
on conflict (feature_id) do nothing;

update public.features
set props = (props - 'nik' - 'hp')
            || jsonb_build_object('nik_mask', public.mask_nik(props->>'nik'),
                                  'hp_mask',  public.mask_hp(props->>'hp'))
where layer = 'rumah' and (props ? 'nik' or props ? 'hp');


-- ---------------------------------------------------------------------
-- 4. RIWAYAT PERUBAHAN (otomatis, tidak bisa diubah pengguna)
-- ---------------------------------------------------------------------
create table if not exists public.riwayat (
  id         bigserial primary key,
  feature_id uuid,
  layer      text,
  nama       text,
  aksi       text,
  data_lama  jsonb,
  data_baru  jsonb,
  oleh       text,
  waktu      timestamptz not null default now()
);
create index if not exists riwayat_feature_idx on public.riwayat (feature_id);
create index if not exists riwayat_waktu_idx   on public.riwayat (waktu desc);

create or replace function public.catat_riwayat()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_aksi text; v_lama jsonb; v_baru jsonb; r public.features;
begin
  if tg_op = 'INSERT' then
    v_aksi := 'tambah'; r := new;
    v_baru := jsonb_build_object('props', new.props, 'geometry', new.geometry);
  elsif tg_op = 'UPDATE' then
    r := new;
    if new.deleted_at is not null and old.deleted_at is null then v_aksi := 'hapus';
    elsif new.deleted_at is null and old.deleted_at is not null then v_aksi := 'pulihkan';
    elsif new.props is not distinct from old.props and new.geometry is not distinct from old.geometry then return null;
    else v_aksi := 'ubah'; end if;
    v_lama := jsonb_build_object('props', old.props, 'geometry', old.geometry);
    v_baru := jsonb_build_object('props', new.props, 'geometry', new.geometry);
  else
    v_aksi := 'hapus permanen'; r := old;
    v_lama := jsonb_build_object('props', old.props, 'geometry', old.geometry);
  end if;
  insert into public.riwayat (feature_id, layer, nama, aksi, data_lama, data_baru, oleh)
  values (r.id, r.layer, coalesce(r.props->>'nama', r.props->>'kk'), v_aksi, v_lama, v_baru,
          coalesce(auth.jwt()->>'email', 'sistem'));
  return null;
end $$;

drop trigger if exists trg_riwayat on public.features;
create trigger trg_riwayat
  after insert or update or delete on public.features
  for each row execute function public.catat_riwayat();

alter table public.riwayat enable row level security;
drop policy if exists "riwayat baca" on public.riwayat;
create policy "riwayat baca" on public.riwayat for select to authenticated
  using (public.my_role() in ('admin','petugas','pimpinan'));
revoke all on public.riwayat  from anon;
revoke all on public.profiles from anon;


-- ---------------------------------------------------------------------
-- 5. FOTO (bucket privat). Foto tidak dihapus saat diganti agar foto
--    "sebelum" tetap tersimpan di riwayat; hanya admin yang bisa menghapus.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('foto', 'foto', false)
on conflict (id) do nothing;

drop policy if exists "petugas lihat foto"  on storage.objects;
drop policy if exists "petugas unggah foto" on storage.objects;
drop policy if exists "petugas hapus foto"  on storage.objects;
drop policy if exists "foto lihat"  on storage.objects;
drop policy if exists "foto unggah" on storage.objects;
drop policy if exists "foto hapus"  on storage.objects;

create policy "foto lihat"  on storage.objects for select to authenticated
  using (bucket_id = 'foto' and public.my_role() in ('admin','petugas','pimpinan'));
create policy "foto unggah" on storage.objects for insert to authenticated
  with check (bucket_id = 'foto' and public.my_role() in ('admin','petugas'));
create policy "foto hapus"  on storage.objects for delete to authenticated
  using (bucket_id = 'foto' and public.my_role() = 'admin');


-- ---------------------------------------------------------------------
-- 6. TETAPKAN ADMIN PERTAMA  ← GANTI dengan email Anda
-- ---------------------------------------------------------------------
update public.profiles set role = 'admin' where email = 'dodiye@gis.org';

-- Cek hasil: daftar pengguna & perannya
select email, role from public.profiles order by role, email;
