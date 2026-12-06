-- Phase 8 : notifications push programmées par le serveur à partir de la chronologie.

-- Types de notification désactivés par le joueur (énergie, fringale, arrivee, colFerme, col, ville, reprise).
alter table public.joueurs add column notifications_off text[] not null default '{}';

-- Jetons push Expo des appareils du joueur.
create table public.appareils (
  jeton text primary key,
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  maj_le timestamptz not null default now()
);
create index appareils_joueur_idx on public.appareils (joueur_id);

-- Prochain recalcul du programme quand le joueur n'agit pas (minute Unix) ; null : rien à prévoir.
alter table public.coureurs add column replanifier_t integer;
create index coureurs_replanifier_idx on public.coureurs (replanifier_t) where replanifier_t is not null;

-- Programme des notifications : une ligne par envoi (une notification ou un résumé).
-- Les envois futurs sont recalculés à chaque action du joueur ; les envois passés restent (anti-spam, plafond).
create table public.notifications (
  id bigint generated always as identity primary key,
  coureur_id uuid not null references public.coureurs (id) on delete cascade,
  -- Heure d'envoi prévue (minute Unix).
  envoi_t integer not null,
  type text not null,
  niveau text not null check (niveau in ('agir', 'fierte', 'info')),
  titre text not null,
  texte text not null,
  -- Événements portés par l'envoi (repris s'il est recalculé).
  faits jsonb not null,
  -- Minute où l'envoi a été pris en charge ; null tant qu'il est à venir.
  envoyee_t integer
);
create index notifications_coureur_idx on public.notifications (coureur_id, envoi_t);
create index notifications_a_envoyer_idx on public.notifications (envoi_t) where envoyee_t is null;

alter table public.appareils enable row level security;
alter table public.notifications enable row level security;
create policy "ses notifications" on public.notifications for select to authenticated
  using (coureur_id in (select id from public.coureurs where joueur_id = auth.uid()));
grant select on public.notifications to authenticated;

-- Remplace d'un bloc les envois à venir d'un coureur (après la minute `apres`) et fixe le prochain recalcul.
-- Le verrou sur le coureur sérialise deux recalculs simultanés (sinon chacun insérerait ses envois).
create or replace function public.reprogrammer_notifications(coureur uuid, apres integer, envois jsonb, prochain integer)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.coureurs where id = coureur for update;
  delete from public.notifications where coureur_id = coureur and envoi_t > apres and envoyee_t is null;
  insert into public.notifications (coureur_id, envoi_t, type, niveau, titre, texte, faits)
    select coureur, (e ->> 't')::integer, e ->> 'type', e ->> 'niveau', e ->> 'titre', e ->> 'texte', e -> 'faits'
    from jsonb_array_elements(envois) e;
  update public.coureurs set replanifier_t = prochain where id = coureur;
end;
$$;
revoke execute on function public.reprogrammer_notifications(uuid, integer, jsonb, integer) from public, anon, authenticated;

-- Les projets récents n'accordent plus de droits par défaut (voir 20261203110000_droits_api.sql).
grant select, insert, update, delete on public.appareils, public.notifications to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.reprogrammer_notifications(uuid, integer, jsonb, integer) to service_role;
