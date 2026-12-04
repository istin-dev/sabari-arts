-- =====================================================================
--  SABARI ARTS — Supabase database schema + security rules
--  Run this ONCE in: Supabase Dashboard → SQL Editor → New query → Run
--  Safe to re-run (uses IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS)
-- =====================================================================

-- ---------- 1. ADMINS (who is allowed to manage the site) ----------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Helper used by every write policy. SECURITY DEFINER so it can read
-- the admins table even though nobody else can.
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- 2. SITE SETTINGS (single row of JSON) ----------
create table if not exists public.site_settings (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.site_settings (id, data) values (1, '{}'::jsonb)
on conflict (id) do nothing;

-- ---------- 3. CATEGORIES ----------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 60),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{1,40}$'),
  sort_order int  not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- 4. WORKS (portfolio gallery) ----------
create table if not exists public.works (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 120),
  description text check (char_length(description) <= 600),
  category    text not null default 'other' check (category ~ '^[a-z0-9-]{1,40}$'),
  image_path  text not null check (char_length(image_path) <= 300),
  image_url   text not null check (image_url ~ '^https://'),
  featured    boolean not null default false,
  published   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists works_order_idx on public.works (sort_order, created_at desc);

-- ---------- 5. SERVICES ----------
create table if not exists public.services (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 80),
  description text check (char_length(description) <= 400),
  icon        text check (char_length(icon) <= 8),
  price_from  text check (char_length(price_from) <= 40),
  published   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

-- ---------- 6. TESTIMONIALS ----------
create table if not exists public.testimonials (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  message    text not null check (char_length(message) between 1 and 500),
  rating     int  not null default 5 check (rating between 1 and 5),
  published  boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- 7. ENQUIRIES (customer orders / contact form) ----------
create table if not exists public.enquiries (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 80),
  phone      text not null check (phone ~ '^[0-9+ -]{8,16}$'),
  service    text check (char_length(service) <= 80),
  event_date date,
  message    text check (char_length(message) <= 1000),
  status     text not null default 'new' check (status in ('new','contacted','in-progress','done','spam')),
  notes      text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists enquiries_created_idx on public.enquiries (created_at desc);

-- Anti-spam: max 3 enquiries per phone per hour, max 60 per hour overall.
-- Also forces status='new' and empty notes so the public can't tamper.
create or replace function public.enquiry_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  new.status := 'new';
  new.notes  := null;
  new.created_at := now();
  if (select count(*) from public.enquiries
        where phone = new.phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many requests. Please call or WhatsApp us.';
  end if;
  if (select count(*) from public.enquiries
        where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many requests right now. Please try again later.';
  end if;
  return new;
end $$;
drop trigger if exists enquiry_guard_trg on public.enquiries;
create trigger enquiry_guard_trg before insert on public.enquiries
  for each row execute function public.enquiry_guard();

-- ---------- 8. ROW LEVEL SECURITY ----------
alter table public.admins        enable row level security;
alter table public.site_settings enable row level security;
alter table public.categories    enable row level security;
alter table public.works         enable row level security;
alter table public.services      enable row level security;
alter table public.testimonials  enable row level security;
alter table public.enquiries     enable row level security;

-- admins: an admin can see the admin list; nobody can modify it from the browser
drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins for select to authenticated using (public.is_admin());

-- settings: everyone reads, only admin writes
drop policy if exists settings_read  on public.site_settings;
drop policy if exists settings_write on public.site_settings;
create policy settings_read  on public.site_settings for select using (true);
create policy settings_write on public.site_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- categories
drop policy if exists categories_read  on public.categories;
drop policy if exists categories_admin on public.categories;
create policy categories_read  on public.categories for select using (true);
create policy categories_admin on public.categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- works: public sees only published; admin sees & edits everything
drop policy if exists works_read  on public.works;
drop policy if exists works_admin on public.works;
create policy works_read  on public.works for select using (published or public.is_admin());
create policy works_admin on public.works for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- services
drop policy if exists services_read  on public.services;
drop policy if exists services_admin on public.services;
create policy services_read  on public.services for select using (published or public.is_admin());
create policy services_admin on public.services for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- testimonials
drop policy if exists testimonials_read  on public.testimonials;
drop policy if exists testimonials_admin on public.testimonials;
create policy testimonials_read  on public.testimonials for select using (published or public.is_admin());
create policy testimonials_admin on public.testimonials for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- enquiries: public can ONLY insert (cannot read anyone's data); admin full control
drop policy if exists enquiries_insert on public.enquiries;
drop policy if exists enquiries_admin  on public.enquiries;
create policy enquiries_insert on public.enquiries for insert to anon, authenticated with check (true);
create policy enquiries_admin  on public.enquiries for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Column-level hardening: anonymous users may only insert these columns
revoke insert on public.enquiries from anon;
grant  insert (name, phone, service, event_date, message) on public.enquiries to anon;
revoke update, delete on public.enquiries from anon;
revoke insert, update, delete on public.works, public.services, public.testimonials,
  public.categories, public.site_settings, public.admins from anon;

-- ---------- 9. STORAGE (image bucket) ----------
-- Public bucket for READING images; only admins can upload / change / delete.
-- 5 MB limit, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('works', 'works', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists works_bucket_admin_insert on storage.objects;
drop policy if exists works_bucket_admin_update on storage.objects;
drop policy if exists works_bucket_admin_delete on storage.objects;
create policy works_bucket_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'works' and public.is_admin());
create policy works_bucket_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'works' and public.is_admin());
create policy works_bucket_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'works' and public.is_admin());

-- ---------- 10. STARTER DATA ----------
insert into public.categories (name, slug, sort_order) values
  ('Birthday', 'birthday', 1),
  ('Wedding', 'wedding', 2),
  ('Flex Banners', 'flex', 3),
  ('Invitations', 'invitation', 4),
  ('Custom Frames', 'custom', 5)
on conflict (slug) do nothing;

insert into public.services (title, description, icon, price_from, sort_order)
select * from (values
  ('Flex Banners', 'Big, bright flex banners for weddings, birthdays, temple festivals and shop openings — printed in any size.', '🎉', '', 1),
  ('Birthday Posters', 'First birthday, kids and friends birthday posters with custom names, photos and themes.', '🎂', '', 2),
  ('Wedding Designs', 'Wedding wishes, welcome boards, cutouts and standees with Tamil & English lettering.', '💍', '', 3),
  ('Photo Frames', 'Premium photo frames, collage frames and love-story timeline frames for gifting.', '🖼️', '', 4),
  ('Invitation Cards', 'Creative wedding & function invitations — traditional, modern or fun.', '💌', '', 5),
  ('Logo & Branding', 'Logos, visiting cards and social media posters for your business.', '✨', '', 6)
) v(title, description, icon, price_from, sort_order)
where not exists (select 1 from public.services);

-- =====================================================================
--  AFTER RUNNING THIS:
--  1. Authentication → Users → "Add user" → create the owner's email + password
--  2. Run (replace the email):
--       insert into public.admins (user_id)
--       select id from auth.users where email = 'owner@example.com';
--  3. Authentication → Providers → Email → turn OFF "Allow new users to sign up"
-- =====================================================================
