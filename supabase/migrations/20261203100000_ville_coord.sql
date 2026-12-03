-- Coordonnées d'une ville (arrivée d'étape).
create or replace function public.ville_coord(code_ville text)
returns table (lon double precision, lat double precision)
language sql stable
set search_path = public, extensions
as $$
  select st_x(v.lieu::geometry), st_y(v.lieu::geometry) from public.villes v where v.code = code_ville;
$$;

revoke execute on function public.ville_coord from public, anon, authenticated;

-- Un pseudo est pris quelle que soit la casse (« Yann » bloque « yann »).
create unique index joueurs_pseudo_insensible on public.joueurs (lower(pseudo));
