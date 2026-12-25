-- Bloco 0: perfis e convites, com Row Level Security desde o primeiro dia.
-- Regra: cada usuário só enxerga e altera as próprias linhas.
-- Entrar no app exige convite com status 'approved' para o e-mail da conta.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text,
  created_at timestamptz not null default now()
);

create table public.invites (
  email text primary key check (email = lower(email)),
  status text not null default 'pending' check (status in ('pending', 'approved', 'revoked')),
  invited_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.invites enable row level security;

-- profiles: dono = auth.uid()
create policy "profiles: ler o próprio"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles: criar o próprio"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles: atualizar o próprio"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- invites: cada um lê apenas o convite do próprio e-mail (para o app
-- decidir o acesso). Criar/aprovar/revogar convites é operação do dono
-- pelo painel ou por service role, nunca pelo cliente.
create policy "invites: ler o próprio convite"
  on public.invites for select
  using (lower(auth.jwt() ->> 'email') = email);
