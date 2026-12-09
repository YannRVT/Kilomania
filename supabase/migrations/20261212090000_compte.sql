-- Phase 24 : réglages et compte.
-- Unités d'affichage, rattachement d'un e-mail (connexion sur un nouveau téléphone par code),
-- suppression du compte avec 7 jours pour annuler.

alter table public.joueurs
  add column unites text not null default 'km' check (unites in ('km', 'mi')),
  -- Date de la demande de suppression : le compte est caché des autres joueurs et effacé 7 jours après.
  add column suppression_le timestamptz;

create index joueurs_suppression_idx on public.joueurs (suppression_le) where suppression_le is not null;

-- Un envoi de code par adresse : rattachement d'un e-mail (code_hash, vérifié ici) ou connexion
-- (code généré et vérifié par Supabase Auth ; seule la date d'envoi sert, contre les envois en rafale).
create table public.codes_email (
  email extensions.citext primary key,
  joueur_id uuid references public.joueurs (id) on delete cascade,
  code_hash text,
  expire_le timestamptz,
  essais integer not null default 0,
  envoye_le timestamptz not null
);
alter table public.codes_email enable row level security;
grant select, insert, update, delete on public.codes_email to service_role;

-- Joueur dont l'e-mail confirmé est p_email (connexion sur un nouveau téléphone), sinon null.
create function public.joueur_par_email(p_email text)
returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id
  from auth.users u
  join public.joueurs j on j.id = u.id
  where lower(u.email) = lower(p_email) and u.email_confirmed_at is not null
  limit 1;
$$;
revoke execute on function public.joueur_par_email(text) from public, anon, authenticated;
grant execute on function public.joueur_par_email(text) to service_role;

-- Classement pays ou monde : sans les comptes « jeune », ceux en attente de consentement
-- et, désormais, ceux dont la suppression est demandée.
create or replace function public.classement(p_semaine date, p_mesure text, p_pays text, p_joueur uuid, p_limite integer)
returns table (joueur_id uuid, pseudo text, valeur numeric, rang bigint, total bigint)
language sql stable as $$
  with classes as (
    select c.joueur_id, j.pseudo, case when p_mesure = 'dplus' then c.dplus else c.km end as valeur
    from public.classement_semaines c
    join public.joueurs j on j.id = c.joueur_id
    where c.semaine = p_semaine
      and j.compte = 'normal'
      and j.suppression_le is null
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
