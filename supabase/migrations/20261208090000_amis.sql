-- Phase 13 : amis par code ou lien de partage, fil d'activité.

-- Code ami : 6 caractères sans ambiguïté de lecture (ni 0/O, ni 1/I/L).
create function public.nouveau_code_ami() returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 6)
$$;

alter table public.joueurs add column code_ami text not null default public.nouveau_code_ami();
alter table public.joueurs add constraint joueurs_code_ami_unique unique (code_ami);

-- Une ligne par paire, joueur_a < joueur_b : l'amitié est symétrique par construction.
create table public.amities (
  joueur_a uuid not null references public.joueurs (id) on delete cascade,
  joueur_b uuid not null references public.joueurs (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (joueur_a, joueur_b),
  constraint amities_ordre check (joueur_a < joueur_b)
);
create index amities_b_idx on public.amities (joueur_b);

-- Lu et écrit par le serveur seulement : aucune politique pour les joueurs.
alter table public.amities enable row level security;
grant select, insert, update, delete on public.amities to service_role;
