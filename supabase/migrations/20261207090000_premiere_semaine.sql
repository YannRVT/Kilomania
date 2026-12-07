-- Phase 12 : première grande direction choisie entre le jour 2 et le jour 4 (cap du choix d'étape).
alter table public.joueurs
  add column direction text check (direction in ('roubaix', 'normandie', 'morvan'));
