-- Permissões de acesso às tabelas para usuários autenticados.
-- O RLS continua decidindo quais linhas cada um enxerga; sem o grant,
-- nem a própria linha é legível pelo cliente.
grant select, insert, update on public.profiles to authenticated;
grant select on public.invites to authenticated;
