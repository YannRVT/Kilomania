-- Phase 9 : inscription complète (cycliste, tranche d'âge) et comptes « jeune » avec consentement parental.

-- « attente_consentement » : moins de 15 ans, le parent n'a pas encore validé ; aucun coureur, aucune donnée de jeu.
create type public.compte as enum ('normal', 'jeune', 'attente_consentement');

alter table public.joueurs
  add column compte public.compte not null default 'normal',
  -- Null pour les joueurs inscrits avant la phase 9.
  add column tranche_age text check (tranche_age in ('moins15', '15a17', '18plus')),
  -- Choix de création : { genre, prenom, maillot, velo }. Purement visuel : le moteur ne le lit jamais.
  add column cycliste jsonb;

-- Une demande de consentement par joueur de moins de 15 ans. Le jeton du lien n'est gardé que haché.
create table public.consentements (
  joueur_id uuid primary key references public.joueurs (id) on delete cascade,
  email_parent text not null,
  jeton_hash text not null unique,
  expire_le timestamptz not null,
  -- Fuseau du joueur à l'inscription : le coureur est créé à la validation.
  decalage_horaire_min integer not null,
  envoye_le timestamptz not null,
  envois integer not null default 1,
  valide_le timestamptz
);

-- Lu et écrit par le serveur seulement : aucune politique pour les joueurs.
alter table public.consentements enable row level security;
grant select, insert, update, delete on public.consentements to service_role;
