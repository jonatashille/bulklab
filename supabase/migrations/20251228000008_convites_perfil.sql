-- Convites geridos pelo dono na tela de Perfil (28/12/2026).
--
-- Quem é o dono: tabela app_admins, sem e-mail pessoal no
-- repositório. Na primeira aplicação, o dono é o convite aprovado
-- mais antigo (quem já entrava antes de existir tela de convites).
-- Num banco novo (produção), o dono entra na mão uma única vez —
-- convite aprovado + linha em app_admins pelo painel — e daí em
-- diante convida pelo app.
--
-- Segurança no banco, não só na tela: app_admins tem RLS sem
-- política alguma (cliente não lê nem escreve direto) e toda a
-- gestão passa por funções security definer que conferem o admin
-- antes de qualquer leitura ou escrita em invites.

create table if not exists public.app_admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;
revoke all on public.app_admins from public, anon, authenticated;

-- Semente do dono: só quando ainda não há admin nenhum.
insert into public.app_admins (email)
select email from public.invites
where status = 'approved'
  and not exists (select 1 from public.app_admins)
order by created_at, email
limit 1
on conflict (email) do nothing;

-- A conta da sessão é admin/dona do app?
create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_admins
    where email = lower(auth.jwt() ->> 'email')
  );
$$;

revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

-- Lista de convites para a tela de Perfil. Só admin; convidado
-- comum chamando a função recebe erro, sem enxergar linha alguma.
-- has_entered: já existe conta (auth.users) com aquele e-mail.
create or replace function public.list_invites()
returns table (
  email text,
  status text,
  created_at timestamptz,
  has_entered boolean,
  is_admin boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_app_admin() then
    raise exception 'Só o dono do app gerencia convites.';
  end if;
  return query
    select i.email, i.status, i.created_at,
      exists (
        select 1 from auth.users u
        where lower(u.email) = i.email
      ) as has_entered,
      exists (
        select 1 from public.app_admins a where a.email = i.email
      ) as is_admin
    from public.invites i
    order by i.created_at, i.email;
end;
$$;

revoke all on function public.list_invites() from public, anon;
grant execute on function public.list_invites() to authenticated;

-- Convidar: nasce aprovado, para logar com o Google daquele
-- e-mail. Duplicado aprovado/pendente é barrado; convite revogado
-- é reativado. Sem envio de e-mail automático.
create or replace function public.invite_user(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_status text;
begin
  if not public.is_app_admin() then
    raise exception 'Só o dono do app gerencia convites.';
  end if;
  if length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'E-mail inválido.';
  end if;
  select status into v_status from public.invites where email = v_email;
  if found and v_status <> 'revoked' then
    raise exception 'Este e-mail já tem convite.';
  end if;
  if found then
    update public.invites
    set status = 'approved', invited_by = auth.uid(), updated_at = now()
    where email = v_email;
  else
    insert into public.invites (email, status, invited_by)
    values (v_email, 'approved', auth.uid());
  end if;
  return v_email;
end;
$$;

revoke all on function public.invite_user(text) from public, anon;
grant execute on function public.invite_user(text) to authenticated;

-- Revogar: bloqueia novos logins (decideAccess recusa convite
-- revogado) sem apagar dado nenhum da pessoa — planilhas e
-- registros continuam guardados e voltam se ela for reconvidada.
-- O dono não revoga a si mesmo nem outro admin pela tela.
create or replace function public.revoke_invite(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_app_admin() then
    raise exception 'Só o dono do app gerencia convites.';
  end if;
  if v_email = lower(auth.jwt() ->> 'email')
     or exists (select 1 from public.app_admins where email = v_email) then
    raise exception 'O dono do app não pode ser revogado.';
  end if;
  update public.invites
  set status = 'revoked', updated_at = now()
  where email = v_email and status <> 'revoked';
  if not found then
    raise exception 'Convite não encontrado ou já revogado.';
  end if;
  return v_email;
end;
$$;

revoke all on function public.revoke_invite(text) from public, anon;
grant execute on function public.revoke_invite(text) to authenticated;

-- Conferência: havendo convite aprovado, tem que haver dono;
-- e nenhum admin pode ficar sem convite aprovado (travaria o
-- próprio acesso à gestão).
do $$
begin
  if exists (select 1 from public.invites where status = 'approved')
     and not exists (select 1 from public.app_admins) then
    raise exception 'Convites sem dono: app_admins vazia com convite aprovado.';
  end if;
  if exists (
    select 1 from public.app_admins a
    where not exists (
      select 1 from public.invites i
      where i.email = a.email and i.status = 'approved'
    )
  ) then
    raise exception 'Admin sem convite aprovado.';
  end if;
end;
$$;
