-- 0012_velferd_demo.sql — kjøtt-velferd jsonb + demo-flagg konvensjon
-- Legger til strukturert dyrevelferd-info på produkt for kjøtt-kategorien.
-- bilde_meta brukes til er_demo + attribusjon (allerede finnes fra 0009).

alter table public.produkt
  add column if not exists velferd jsonb not null default '{}'::jsonb;
comment on column public.produkt.velferd is 'Dyrevelferd-info for kjøtt: flokk_storrelse, beite_dager, opphav_rase, slaktested_avstand_km, ute_aar_rundt';
-- bilde_meta brukes til er_demo + attribusjon (allerede finnes fra 0009)
