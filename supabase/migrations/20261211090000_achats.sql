-- Phase 20 : achats de packs de pignons, vérifiés auprès de RevenueCat.
-- Un achat = une transaction du store, identifiée par RevenueCat ; la clé primaire garantit
-- qu'un reçu n'est crédité qu'une seule fois.
create table public.achats (
  id text primary key,
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  produit text not null,
  pack text not null,
  pignons integer not null check (pignons > 0),
  magasin text,
  achete_le timestamptz not null,
  credite_le timestamptz not null default now()
);
create index achats_joueur_idx on public.achats (joueur_id);

alter table public.achats enable row level security;
create policy "achats lisibles par leur joueur" on public.achats for select to authenticated
  using (joueur_id = auth.uid());

-- Crédit d'un achat en une seule transaction SQL : enregistrement du reçu, nouvel état du coureur
-- (verrou optimiste sur la version) et ligne du journal des pignons. Faux si le reçu est déjà crédité ;
-- exception (tout est annulé) si le coureur a changé entre-temps.
create function public.crediter_achat(p_achat jsonb, p_coureur uuid, p_version integer, p_etat jsonb, p_transaction jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.achats (id, joueur_id, produit, pack, pignons, magasin, achete_le)
  values (
    p_achat ->> 'id', (p_achat ->> 'joueur_id')::uuid, p_achat ->> 'produit', p_achat ->> 'pack',
    (p_achat ->> 'pignons')::integer, p_achat ->> 'magasin', (p_achat ->> 'achete_le')::timestamptz
  )
  on conflict (id) do nothing;
  if not found then
    return false;
  end if;
  update public.coureurs set etat = p_etat, version = p_version + 1, maj_le = now()
  where id = p_coureur and version = p_version;
  if not found then
    raise exception 'conflit de version du coureur' using errcode = '40001';
  end if;
  insert into public.transactions (coureur_id, t, motif, montant, detail, libelle)
  values (
    p_coureur, (p_transaction ->> 't')::integer, p_transaction ->> 'motif', (p_transaction ->> 'montant')::integer,
    p_transaction ->> 'detail', p_transaction ->> 'libelle'
  );
  return true;
end;
$$;

revoke execute on function public.crediter_achat(jsonb, uuid, integer, jsonb, jsonb) from public, anon, authenticated;
grant select, insert, update, delete on public.achats to service_role;
grant select on public.achats to authenticated;
grant execute on function public.crediter_achat(jsonb, uuid, integer, jsonb, jsonb) to service_role;
