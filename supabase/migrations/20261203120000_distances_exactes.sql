-- Les double precision sortent de l'API avec 15 chiffres : relue, la distance annoncée ne valait plus
-- exactement la somme des segments du moteur. En numeric, la valeur écrite est relue à l'identique.
alter table public.etapes
  alter column distance_m type numeric using distance_m::numeric,
  alter column debut_distance_m type numeric using debut_distance_m::numeric;
