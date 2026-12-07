-- Phase 15 : classements amis, pays et monde, en km ou en D+, semaine en cours et précédente.

-- Pays du joueur (code ISO 3166-1 alpha-2), tiré de la région de son téléphone à l'inscription.
alter table public.joueurs add column pays text not null default 'FR' check (pays ~ '^[A-Z]{2}$');

-- Totaux de la semaine de chaque joueur, tenus à jour par le serveur : à chaque écriture du coureur,
-- et par la tâche minute pour les coureurs qui roulent sans que leur joueur ouvre l'app.
create table public.classement_semaines (
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  -- Lundi de la semaine (heure de Paris).
  semaine date not null,
  km numeric not null,
  dplus numeric not null,
  -- Minute jusqu'à laquelle ces totaux sont calculés.
  calcule_t integer not null,
  primary key (joueur_id, semaine)
);
create index classement_semaines_km_idx on public.classement_semaines (semaine, km desc);
create index classement_semaines_dplus_idx on public.classement_semaines (semaine, dplus desc);

-- Dernier calcul des totaux, pour que la tâche minute rattrape d'abord les plus anciens.
alter table public.coureurs add column classement_t integer not null default 0;
create index coureurs_classement_t_idx on public.coureurs (classement_t);

alter table public.classement_semaines enable row level security;
grant select, insert, update, delete on public.classement_semaines to service_role;

-- Classement pays ou monde : le top et la ligne du joueur. Les comptes « jeune » n'y figurent jamais
-- (ni ceux en attente de consentement). À égalité, l'ordre des pseudos.
create function public.classement(p_semaine date, p_mesure text, p_pays text, p_joueur uuid, p_limite integer)
returns table (joueur_id uuid, pseudo text, valeur numeric, rang bigint, total bigint)
language sql stable as $$
  with classes as (
    select c.joueur_id, j.pseudo, case when p_mesure = 'dplus' then c.dplus else c.km end as valeur
    from public.classement_semaines c
    join public.joueurs j on j.id = c.joueur_id
    where c.semaine = p_semaine
      and j.compte = 'normal'
      and (p_pays is null or j.pays = p_pays)
      and (c.km > 0 or c.dplus > 0)
  ),
  rangs as (
    select *, row_number() over (order by valeur desc, pseudo) as rang, count(*) over () as total from classes
  )
  select joueur_id, pseudo, valeur, rang, total from rangs
  where rang <= p_limite or joueur_id = p_joueur
  order by rang;
$$;

revoke execute on function public.classement from public, anon, authenticated;
grant execute on function public.classement to service_role;
