-- 0013_legg_i_kurv_upsert.sql
-- Fiks kurv-duplikat: legg_i_kurv skal SUMMERE på parti_id, ikke alltid appende.
-- Tidligere oppførsel (0006): hvert kall la til ny linje, så 1 klikk på «Legg i kurv» kunne
-- produsere 2 identiske kurvlinjer (verifisert i dogfooding 2026-06-07).
--
-- Ny kontrakt:
--   * Hvis parti_id allerede finnes i kurv.linjer → ny_mengde = eksisterende + p_mengde.
--   * Hvis ikke → append som før.
--   * Ikke idempotent: «Legg i kurv 1 stk» × 2 = 2 stk total. Det er ønsket semantikk.
--   * For SET-mengde brukes eksisterende oppdater_kurv_mengde (uendret).
--
-- Migrasjon: create or replace function. Ingen mutasjon av eksisterende kurv-rader.

create or replace function public.legg_i_kurv(
  p_parti_id uuid,
  p_mengde numeric
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kurv_id uuid;
  v_linjer jsonb;
  v_funnet boolean := false;
  v_nye jsonb := '[]'::jsonb;
  v_elt jsonb;
begin
  -- Finn eller opprett aktiv ("åpen") kurv for bruker.
  select id, linjer into v_kurv_id, v_linjer
    from public.kurv
    where forbruker_id = public.gjeldende_bruker_id() and status = 'åpen'
    limit 1;

  if v_kurv_id is null then
    insert into public.kurv (forbruker_id, linjer, status)
    values (public.gjeldende_bruker_id(), '[]'::jsonb, 'åpen')
    returning id, linjer into v_kurv_id, v_linjer;
  end if;

  -- Loop: hvis linje for parti_id finnes, oppdater mengden; ellers behold.
  for v_elt in select * from jsonb_array_elements(coalesce(v_linjer, '[]'::jsonb))
  loop
    if (v_elt->>'parti_id')::uuid = p_parti_id then
      v_nye := v_nye || jsonb_build_array(jsonb_build_object(
        'parti_id', p_parti_id,
        'mengde', ((v_elt->>'mengde')::numeric + p_mengde)
      ));
      v_funnet := true;
    else
      v_nye := v_nye || jsonb_build_array(v_elt);
    end if;
  end loop;

  -- Hvis ikke funnet: append ny linje.
  if not v_funnet then
    v_nye := v_nye || jsonb_build_array(jsonb_build_object(
      'parti_id', p_parti_id,
      'mengde', p_mengde
    ));
  end if;

  update public.kurv set linjer = v_nye where id = v_kurv_id;

  return json_build_object('kurv_id', v_kurv_id, 'linjer', v_nye);
end;
$$;

revoke all on function public.legg_i_kurv(uuid, numeric) from public;
grant execute on function public.legg_i_kurv(uuid, numeric) to authenticated;

comment on function public.legg_i_kurv is
  'M2+ B2C-løft / 0013: SUMMERER mengde på eksisterende parti_id i kurv.linjer i stedet for å appende ny linje. Fix for duplikat-buggen fra dogfooding 2026-06-07.';
