-- Exécuter ce fichier dans Supabase > SQL Editor.

begin;

create table if not exists public.gala_dossiers (
  id uuid primary key,
  type text not null check (type in ('tickets', 'awards', 'sponsors')),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'review', 'confirmed', 'approved', 'declined')),
  created_at timestamptz not null default now()
);
alter table public.gala_dossiers enable row level security;
revoke all on public.gala_dossiers from public, anon, authenticated;
alter table public.gala_dossiers
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.gala_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.gala_admins enable row level security;
revoke all on public.gala_admins from public, anon, authenticated;

-- Après avoir créé le compte dans Authentication > Users, remplacer l’UUID ci-dessous.
-- insert into public.gala_admins (user_id) values ('UUID_DU_COMPTE') on conflict do nothing;

create or replace function public.gala_is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.gala_admins where user_id = (select auth.uid()));
$$;
revoke all on function public.gala_is_admin() from public, anon, authenticated;
grant execute on function public.gala_is_admin() to authenticated;

drop policy if exists gala_admin_read on public.gala_dossiers;
create policy gala_admin_read on public.gala_dossiers for select to authenticated
  using ((select public.gala_is_admin()));
drop policy if exists gala_admin_delete on public.gala_dossiers;
create policy gala_admin_delete on public.gala_dossiers for delete to authenticated
  using ((select public.gala_is_admin()));
grant select, delete on public.gala_dossiers to authenticated;

create or replace function public.gala_public_summary()
returns table (type text, status text, total bigint)
language sql stable security definer set search_path = ''
as $$
  select dossier.type, dossier.status, count(*)
  from public.gala_dossiers as dossier
  group by dossier.type, dossier.status;
$$;
revoke all on function public.gala_public_summary() from public, anon, authenticated;
grant execute on function public.gala_public_summary() to anon, authenticated;

create or replace function public.gala_validate_dossier(p_type text, p_data jsonb)
returns void
language plpgsql set search_path = ''
as $$
declare
  allowed text[];
  required text[];
  field text;
begin
  case p_type
    when 'tickets' then
      required := array['name', 'phone', 'email', 'ticket', 'qty', 'payment'];
      allowed := required || array['org'];
    when 'awards' then
      required := array['candidate', 'phone', 'email', 'category', 'bio', 'reason'];
      allowed := required || array['role', 'link'];
    when 'sponsors' then
      required := array['company', 'contact', 'phone', 'email', 'package'];
      allowed := required || array['message'];
    else
      raise exception 'Type de dossier invalide' using errcode = '22023';
  end case;

  if jsonb_typeof(p_data) is distinct from 'object'
    or length(p_data::text) > 40000 then
    raise exception 'Dossier invalide' using errcode = '22023';
  end if;

  for field in select jsonb_object_keys(p_data) loop
    if not (field = any(allowed)) or jsonb_typeof(p_data -> field) <> 'string'
      or length(p_data ->> field) > 10000 then
      raise exception 'Champ invalide' using errcode = '22023';
    end if;
  end loop;

  foreach field in array required loop
    if coalesce(btrim(p_data ->> field), '') = '' then
      raise exception 'Champ obligatoire manquant' using errcode = '22023';
    end if;
  end loop;

  if length(p_data ->> 'email') > 254 or (p_data ->> 'email') !~ '^[^[:space:]@]+@[^[:space:]@]+$' then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;
  if p_type = 'tickets' and ((p_data ->> 'qty') !~ '^[1-9][0-9]{0,8}$'
    or (p_data ->> 'ticket') not in ('Standard', 'VIP', 'Table 8 pers.')) then
    raise exception 'Billet ou quantité invalide' using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.gala_validate_dossier(text, jsonb) from public, anon, authenticated;

create or replace function public.gala_submit(p_id uuid, p_type text, p_data jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_id is null then
    raise exception 'Dossier invalide' using errcode = '22023';
  end if;
  perform public.gala_validate_dossier(p_type, p_data);
  insert into public.gala_dossiers (id, type, data) values (p_id, p_type, p_data)
  on conflict (id) do nothing;
end;
$$;
revoke all on function public.gala_submit(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.gala_submit(uuid, text, jsonb) to anon, authenticated;

create or replace function public.gala_admin_update(
  p_id uuid, p_updated_at timestamptz, p_status text, p_data jsonb
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  dossier_type text;
begin
  if not public.gala_is_admin() then
    raise exception 'Accès réservé à l’organisation' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('pending', 'review', 'confirmed', 'approved', 'declined') then
    raise exception 'Statut invalide' using errcode = '22023';
  end if;
  select type into dossier_type from public.gala_dossiers where id = p_id;
  if not found then return false; end if;
  perform public.gala_validate_dossier(dossier_type, p_data);
  update public.gala_dossiers
    set data = p_data, status = p_status, updated_at = pg_catalog.clock_timestamp()
    where id = p_id and updated_at = p_updated_at;
  return found;
end;
$$;
revoke all on function public.gala_admin_update(uuid, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.gala_admin_update(uuid, timestamptz, text, jsonb) to authenticated;

-- Les choix affichés publiquement doivent correspondre aux libellés des formulaires.
create or replace function public.gala_public_choices()
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'tickets', array['Standard', 'VIP', 'Table 8 pers.'],
    'awards', array[
      'Prix de la révélation technologique, de l’innovation et énergie du futur',
      'Grand Prix de la Trajectoire Scientifique',
      'Prix de la Révélation Musicale',
      'Prix Spécial « Femme, Art et Culture »',
      'Prix des Arts Visuels et créativité',
      'Prix de la littérature',
      'Prix de la performance oratoire',
      'Prix de l''impact entrepreneuriat',
      'Prix de l''entrepreneur du futur',
      'Prix du meilleur incubateur et accélérateur de croissance',
      'Prix des universités pionnières',
      'Prix Ambassadeur de la jeunesse',
      'Prix du leadership intégrité, bonne gouvernance et éthique',
      'Prix de la carrière inspirante et modèle de réussite',
      'Prix de la Création de Contenu Digital & Influence d’Impact',
      'Médias d''Impact',
      'Journaliste d''Impact',
      'Trophée d’Honneur',
      'Prix de révélation du football congolais — Légendes du Football Congolais',
      'Prix de l’Ambassadeur du Sport & Soft Power Congolais'
    ],
    'sponsors', array['Partenaire Or', 'Partenaire Argent', 'Partenaire Bronze', 'Partenaire Média',
      'Partenaire officiel', 'Gold Sponsor', 'Silver Sponsor', 'Partenaire média', 'Autre']
  );
$$;
revoke all on function public.gala_public_choices() from public, anon, authenticated;
grant execute on function public.gala_public_choices() to anon, authenticated;

-- Le type de retour a changé pour inclure le nom et le téléphone publics.
drop function if exists public.gala_public_dossiers(integer);
create function public.gala_public_dossiers(p_offset integer)
returns table (id uuid, type text, choice text, quantity integer, updated_at timestamptz, display_name text, phone text)
language sql stable security definer set search_path = ''
as $$
  select dossier.id, dossier.type,
    case when (public.gala_public_choices() -> dossier.type) ? fields.choice then fields.choice end,
    case when dossier.type = 'tickets' and dossier.data ->> 'qty' ~ '^[1-9][0-9]{0,8}$'
      then (dossier.data ->> 'qty')::integer end,
    dossier.updated_at,
    nullif(btrim(dossier.data ->> case dossier.type
      when 'tickets' then 'name' when 'awards' then 'candidate' when 'sponsors' then 'contact'
    end), ''),
    nullif(btrim(dossier.data ->> 'phone'), '')
  from public.gala_dossiers as dossier
  cross join lateral (select dossier.data ->> case dossier.type
    when 'tickets' then 'ticket' when 'awards' then 'category' when 'sponsors' then 'package'
  end as choice) as fields
  order by dossier.created_at desc, dossier.id
  limit 200 offset greatest(p_offset, 0);
$$;
revoke all on function public.gala_public_dossiers(integer) from public, anon, authenticated;
grant execute on function public.gala_public_dossiers(integer) to anon, authenticated;

create or replace function public.gala_public_update(
  p_id uuid, p_updated_at timestamptz, p_choice text, p_quantity integer
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  dossier_type text;
  patch jsonb;
begin
  select type into dossier_type from public.gala_dossiers where id = p_id;
  if not found then return false; end if;

  if not coalesce((public.gala_public_choices() -> dossier_type) ? p_choice, false)
    or (dossier_type = 'tickets' and coalesce(p_quantity, 0) not between 1 and 999999999)
    or (dossier_type <> 'tickets' and p_quantity is not null) then
    raise exception 'Choix invalide' using errcode = '22023';
  end if;

  patch := case dossier_type
    when 'tickets' then jsonb_build_object('ticket', p_choice, 'qty', p_quantity::text)
    when 'awards' then jsonb_build_object('category', p_choice)
    when 'sponsors' then jsonb_build_object('package', p_choice)
  end;

  update public.gala_dossiers
    set data = data || patch, updated_at = pg_catalog.clock_timestamp()
    where id = p_id and updated_at = p_updated_at;
  return found;
end;
$$;
revoke all on function public.gala_public_update(uuid, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.gala_public_update(uuid, timestamptz, text, integer) to anon, authenticated;

commit;
