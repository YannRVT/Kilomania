-- Phase 14 : ligues hebdomadaires (lundi 0 h au dimanche 23 h 59, heure de Paris).
-- Groupes de 30 au plus, par palier et niveau proche ; le serveur règle chaque groupe en fin de semaine.

create type public.palier as enum ('bronze', 'argent', 'or', 'platine', 'diamant');

create table public.ligue_groupes (
  id uuid primary key default gen_random_uuid(),
  -- Lundi de la semaine (heure de Paris).
  semaine date not null,
  palier public.palier not null,
  -- Niveau du premier membre : les suivants doivent en être proches.
  niveau_ref integer not null,
  cree_le timestamptz not null default now(),
  regle_le timestamptz
);
create index ligue_groupes_ouverts_idx on public.ligue_groupes (semaine, palier) where regle_le is null;

create table public.ligue_membres (
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  semaine date not null,
  groupe_id uuid not null references public.ligue_groupes (id) on delete cascade,
  palier public.palier not null,
  -- Rempli au règlement du groupe.
  score_final numeric,
  rang integer,
  taille integer,
  resultat text check (resultat in ('monte', 'reste', 'descend')),
  palier_suivant public.palier,
  recompense integer,
  versee_le timestamptz,
  primary key (joueur_id, semaine)
);
create index ligue_membres_groupe_idx on public.ligue_membres (groupe_id);

alter table public.ligue_groupes enable row level security;
alter table public.ligue_membres enable row level security;
grant select, insert, update, delete on public.ligue_groupes, public.ligue_membres to service_role;

-- Place un joueur dans un groupe de la semaine (le sien s'il en a déjà un). Verrou par semaine et palier :
-- deux inscriptions simultanées ne peuvent pas dépasser la taille maximale d'un groupe.
create function public.rejoindre_ligue(p_joueur uuid, p_semaine date, p_palier public.palier, p_niveau integer, p_ecart integer, p_max integer)
returns uuid language plpgsql as $$
declare
  g uuid;
begin
  perform pg_advisory_xact_lock(hashtext('ligue:' || p_semaine || ':' || p_palier));
  select groupe_id into g from public.ligue_membres where joueur_id = p_joueur and semaine = p_semaine;
  if found then
    return g;
  end if;
  select lg.id into g
  from public.ligue_groupes lg
  where lg.semaine = p_semaine
    and lg.palier = p_palier
    and lg.regle_le is null
    and abs(lg.niveau_ref - p_niveau) <= p_ecart
    and (select count(*) from public.ligue_membres m where m.groupe_id = lg.id) < p_max
  order by abs(lg.niveau_ref - p_niveau), lg.cree_le
  limit 1;
  if g is null then
    insert into public.ligue_groupes (semaine, palier, niveau_ref) values (p_semaine, p_palier, p_niveau) returning id into g;
  end if;
  insert into public.ligue_membres (joueur_id, semaine, groupe_id, palier) values (p_joueur, p_semaine, g, p_palier);
  return g;
end $$;

-- Règle un groupe une seule fois : faux s'il l'était déjà (deux joueurs du groupe en même temps).
create function public.regler_ligue(p_groupe uuid, p_resultats jsonb)
returns boolean language plpgsql as $$
begin
  update public.ligue_groupes set regle_le = now() where id = p_groupe and regle_le is null;
  if not found then
    return false;
  end if;
  update public.ligue_membres m
  set score_final = (r ->> 'score')::numeric,
      rang = (r ->> 'rang')::integer,
      taille = (r ->> 'taille')::integer,
      resultat = r ->> 'resultat',
      palier_suivant = (r ->> 'palier_suivant')::public.palier,
      recompense = (r ->> 'recompense')::integer
  from jsonb_array_elements(p_resultats) r
  where m.groupe_id = p_groupe and m.joueur_id = (r ->> 'joueur_id')::uuid;
  return true;
end $$;

revoke execute on function public.rejoindre_ligue, public.regler_ligue from public, anon, authenticated;
grant execute on function public.rejoindre_ligue, public.regler_ligue to service_role;
