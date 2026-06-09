-- 0011_pakk_signer_v2.sql — utvidet pakk_signer som godtar A/B/E + rescue_story
-- Bygger oppå 0004_pakk_signer.sql og 0009_handleopplevelse.sql.
-- Kaller v1-RPC for atomisk pakk→signer-flyt, så patcher parti med ny klasse +
-- rescue_story (kun klasse E). RAISE EXCEPTION ved manglende rescue_story for E.

create or replace function public.pakk_signer_hendelse_a_v2(
  p_produkt_id uuid,
  p_kvalitetsklasse text,  -- A | B | E (eller 1_kurant/2_ukurant)
  p_mengde_tilgjengelig numeric,
  p_selger_av_rekord text,
  p_holdbarhet date,
  p_pris_grunnlag numeric,
  p_temp_sone text,
  p_signatur text default null,
  p_rescue_story text default null
) returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_resultat json;
  v_parti_id uuid;
begin
  if p_kvalitetsklasse = 'E' and p_rescue_story is null then
    raise exception 'rescue_story påkrevd for klasse E';
  end if;
  -- Kall eksisterende v1, så oppdater parti med ny klasse + story
  v_resultat := public.pakk_signer_hendelse_a(
    p_produkt_id,
    case when p_kvalitetsklasse in ('A','1_kurant') then '1_kurant' else '2_ukurant' end,
    p_mengde_tilgjengelig, p_selger_av_rekord, p_holdbarhet, p_pris_grunnlag,
    p_temp_sone, p_signatur, 0.150, null
  );
  v_parti_id := (v_resultat->>'parti_id')::uuid;
  update public.parti
     set kvalitetsklasse = p_kvalitetsklasse,
         rescue_story = p_rescue_story
   where id = v_parti_id;
  return v_resultat;
end; $$;

grant execute on function public.pakk_signer_hendelse_a_v2(
  uuid, text, numeric, text, date, numeric, text, text, text
) to authenticated;

comment on function public.pakk_signer_hendelse_a_v2 is
  'T05-v2: wrapper som godtar klasse A/B/E + rescue_story. Kaller v1 atomisk og patcher parti etter.';
