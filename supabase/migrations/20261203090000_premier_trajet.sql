-- Phase 2 : premier trajet de bout en bout.
-- Le serveur de jeu (serveur/) écrit avec la clé secrète ; l'app ne lit rien directement
-- pour l'instant, mais chaque joueur ne peut lire que ses propres lignes.

create extension if not exists postgis with schema extensions;
create extension if not exists citext with schema extensions;

-- Communes de France métropolitaine (geo.api.gouv.fr), importées une fois.
create table public.villes (
  code text primary key,
  nom text not null,
  population integer not null default 0,
  lieu extensions.geography(Point, 4326) not null
);
create index villes_lieu_idx on public.villes using gist (lieu);
create index villes_population_idx on public.villes (population);

create table public.joueurs (
  id uuid primary key references auth.users (id) on delete cascade,
  pseudo extensions.citext not null,
  cree_le timestamptz not null default now(),
  constraint joueurs_pseudo_unique unique (pseudo),
  constraint joueurs_pseudo_format check (pseudo ~ '^[[:alnum:]_.-]{3,20}$')
);

create table public.coureurs (
  id uuid primary key default gen_random_uuid(),
  joueur_id uuid not null unique references public.joueurs (id) on delete cascade,
  -- EtatCoureur du moteur, avancé paresseusement jusqu'à « maintenant ».
  etat jsonb not null,
  -- Verrou optimiste : chaque écriture incrémente la version.
  version integer not null default 0,
  -- Dernier point atteint (point zéro au départ), pour placer le coureur au repos.
  lon double precision not null,
  lat double precision not null,
  maj_le timestamptz not null default now()
);

create type public.statut_etape as enum ('apercu', 'en_cours', 'terminee', 'abandonnee');

create table public.etapes (
  id uuid primary key default gen_random_uuid(),
  coureur_id uuid not null references public.coureurs (id) on delete cascade,
  statut public.statut_etape not null default 'apercu',
  depart_lon double precision not null,
  depart_lat double precision not null,
  arrivee_code text references public.villes (code),
  arrivee_nom text not null,
  arrivee_lon double precision not null,
  arrivee_lat double precision not null,
  distance_m double precision not null,
  dplus_m double precision not null,
  -- Points tous les 100 m (lon, lat, altitude) : le tracé de l'étape, segment par segment.
  points jsonb not null,
  -- Itinéraire du moteur (segments avec pente, cap, cols, ville d'arrivée).
  itineraire jsonb not null,
  cols jsonb not null default '[]',
  duree_estimee_min integer not null,
  -- Distance cumulée du coureur au départ de l'étape (moteur), fixée à la validation.
  debut_distance_m double precision,
  cree_le timestamptz not null default now(),
  valide_le timestamptz,
  trace extensions.geography(LineString, 4326)
);
create index etapes_coureur_idx on public.etapes (coureur_id, cree_le desc);
create unique index etapes_une_en_cours on public.etapes (coureur_id) where statut = 'en_cours';

-- Journal de toutes les entrées et sorties de pignons : le solde égale leur somme.
create table public.transactions (
  id bigint generated always as identity primary key,
  coureur_id uuid not null references public.coureurs (id) on delete cascade,
  t integer not null,
  motif text not null,
  montant integer not null,
  detail text
);
create index transactions_coureur_idx on public.transactions (coureur_id, t);

alter table public.villes enable row level security;
alter table public.joueurs enable row level security;
alter table public.coureurs enable row level security;
alter table public.etapes enable row level security;
alter table public.transactions enable row level security;

create policy "villes lisibles par tous" on public.villes for select using (true);
create policy "son joueur" on public.joueurs for select to authenticated using (id = auth.uid());
create policy "son coureur" on public.coureurs for select to authenticated using (joueur_id = auth.uid());
create policy "ses etapes" on public.etapes for select to authenticated
  using (coureur_id in (select id from public.coureurs where joueur_id = auth.uid()));
create policy "ses transactions" on public.transactions for select to authenticated
  using (coureur_id in (select id from public.coureurs where joueur_id = auth.uid()));

-- Villes à vol d'oiseau entre min_m et max_m d'un point, les plus peuplées d'abord.
create or replace function public.villes_autour(
  lon double precision,
  lat double precision,
  min_m double precision,
  max_m double precision,
  population_min integer,
  limite integer default 2000
) returns table (code text, nom text, population integer, lon double precision, lat double precision, distance_m double precision)
language sql stable
set search_path = public, extensions
as $$
  with centre as (select st_setsrid(st_makepoint(lon, lat), 4326)::geography as g)
  select v.code, v.nom, v.population,
         st_x(v.lieu::geometry), st_y(v.lieu::geometry),
         st_distance(v.lieu, centre.g)
  from public.villes v, centre
  where v.population >= population_min
    and st_dwithin(v.lieu, centre.g, max_m)
    and st_distance(v.lieu, centre.g) >= min_m
  order by v.population desc
  limit limite;
$$;

-- Commune la plus proche d'un point (nom des côtes et cols détectés).
create or replace function public.ville_proche(lon double precision, lat double precision)
returns table (code text, nom text, distance_m double precision)
language sql stable
set search_path = public, extensions
as $$
  with centre as (select st_setsrid(st_makepoint(lon, lat), 4326)::geography as g)
  select v.code, v.nom, st_distance(v.lieu, centre.g)
  from public.villes v, centre
  order by v.lieu <-> centre.g
  limit 1;
$$;

-- Distance à vol d'oiseau entre un point et une ville.
create or replace function public.distance_ville(code_ville text, lon double precision, lat double precision)
returns double precision
language sql stable
set search_path = public, extensions
as $$
  select st_distance(v.lieu, st_setsrid(st_makepoint(lon, lat), 4326)::geography)
  from public.villes v where v.code = code_ville;
$$;

revoke execute on function public.villes_autour, public.ville_proche, public.distance_ville from public, anon, authenticated;
