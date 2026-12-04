-- Phase 6 : gains lisibles et historique des étapes.

-- Nom affiché d'un gain (« Col de … », nom de la ville), fixé à l'écriture : l'étape qui le portait peut disparaître.
alter table public.transactions add column libelle text;

-- Fin d'une étape, pour l'historique du Profil.
alter table public.etapes add column terminee_le timestamptz;
create index etapes_terminees_idx on public.etapes (coureur_id, terminee_le desc) where statut = 'terminee';
