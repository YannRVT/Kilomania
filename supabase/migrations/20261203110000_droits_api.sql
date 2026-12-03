-- Droits explicites des rôles de l'API : les projets récents n'en accordent plus par défaut.
-- Le serveur de jeu (service_role) lit et écrit tout ; un joueur connecté ne fait que lire,
-- dans les limites des règles RLS ; l'anonyme ne lit que les villes.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.villes_autour, public.ville_proche, public.distance_ville, public.ville_coord to service_role;
grant select on public.villes to anon, authenticated;
grant select on public.joueurs, public.coureurs, public.etapes, public.transactions to authenticated;
