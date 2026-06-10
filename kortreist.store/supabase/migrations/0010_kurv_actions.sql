-- 0010_kurv_actions.sql — RPC for å fjerne linje fra kurv + oppdatere mengde

create or replace function public.fjern_fra_kurv(
  p_kurv_id uuid,
  p_parti_id uuid
)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_kurv kurv%rowtype;
  v_nye_linjer jsonb;
begin
  select * into v_kurv from public.kurv where id = p_kurv_id;
  if not found then raise exception 'Kurv finnes ikke'; end if;
  if v_kurv.forbruker_id is distinct from public.gjeldende_bruker_id() then
    raise exception 'Ikke eier av kurv';
  end if;
  -- Filtrer ut linjen
  select coalesce(jsonb_agg(elt), '[]'::jsonb) into v_nye_linjer
    from jsonb_array_elements(coalesce(v_kurv.linjer, '[]'::jsonb)) as elt
    where (elt->>'parti_id')::uuid <> p_parti_id;
  update public.kurv set linjer = v_nye_linjer where id = p_kurv_id;
  -- Frigi aktiv reservasjon
  update public.reservasjon set status = 'frigitt'
    where kurv_id = p_kurv_id and parti_id = p_parti_id and status = 'aktiv';
  -- Oppdater parti.mengde_reservert
  update public.parti set mengde_reservert = (
    select coalesce(sum(mengde),0) from public.reservasjon
    where parti_id = p_parti_id and status = 'aktiv' and utloper_tid > now()
  ), version = version + 1 where id = p_parti_id;
  return json_build_object('kurv_id', p_kurv_id, 'linjer', v_nye_linjer);
end; $$;
grant execute on function public.fjern_fra_kurv(uuid, uuid) to authenticated;

create or replace function public.oppdater_kurv_mengde(
  p_kurv_id uuid,
  p_parti_id uuid,
  p_ny_mengde numeric
)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_kurv kurv%rowtype;
  v_nye_linjer jsonb;
  v_elt jsonb;
  v_oppdatert jsonb := '[]'::jsonb;
begin
  select * into v_kurv from public.kurv where id = p_kurv_id;
  if not found then raise exception 'Kurv finnes ikke'; end if;
  if v_kurv.forbruker_id is distinct from public.gjeldende_bruker_id() then
    raise exception 'Ikke eier av kurv';
  end if;
  for v_elt in select * from jsonb_array_elements(coalesce(v_kurv.linjer, '[]'::jsonb))
  loop
    if (v_elt->>'parti_id')::uuid = p_parti_id then
      v_oppdatert := v_oppdatert || jsonb_build_array(jsonb_build_object('parti_id', p_parti_id, 'mengde', p_ny_mengde));
    else
      v_oppdatert := v_oppdatert || jsonb_build_array(v_elt);
    end if;
  end loop;
  update public.kurv set linjer = v_oppdatert where id = p_kurv_id;
  return json_build_object('kurv_id', p_kurv_id, 'linjer', v_oppdatert);
end; $$;
grant execute on function public.oppdater_kurv_mengde(uuid, uuid, numeric) to authenticated;
