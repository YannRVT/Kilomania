-- Phase 5 : file d'étapes et variantes.
alter type public.statut_etape add value if not exists 'en_file';

alter table public.etapes
  -- Rang dans la file (1, 2, 3…) tant que l'étape attend son tour.
  add column rang integer,
  -- « remplacer » l'étape en cours ou s'ajouter à la « file ».
  add column mode text not null default 'remplacer' check (mode in ('remplacer', 'file')),
  -- Étape sur laquelle l'aperçu se branche : l'étape en cours (remplacer) ou la dernière de la file.
  add column base_id uuid references public.etapes (id) on delete set null,
  -- Remplacer en roulant : distance sur l'étape de base où le nouvel itinéraire bifurque.
  add column pivot_m numeric,
  -- Libellé de variante : « le plus court » ou « le plus montagneux ».
  add column variante text;
