-- Auto-checagem do servidor de push (30/12/2026): o Worker
-- pergunta ao banco se o segredo que ele carrega confere com o
-- hash gravado, sem expor segredo nenhum — só sim/não. Nasceu
-- do diagnóstico da falha do botão de teste: assinatura e RPC
-- estavam certas, faltava provar o segredo do Worker.
create or replace function public.push_server_configured(p_secret text)
returns boolean language sql stable security definer
set search_path = public as $$
  select public.push_server_secret_ok(p_secret);
$$;
revoke all on function public.push_server_configured(text) from public;
grant execute on function public.push_server_configured(text)
  to anon, authenticated;

do $$
begin
  if to_regprocedure('public.push_server_configured(text)') is null then
    raise exception 'push_server_configured não criada';
  end if;
end $$;
