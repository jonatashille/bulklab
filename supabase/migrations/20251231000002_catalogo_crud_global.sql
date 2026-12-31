-- CRUD do catálogo com pessoal x global (31/12/2026, pedido de
-- Jonatas): exercício/técnica criado pelo dono do app (admin em
-- app_admins) pode nascer ou virar GLOBAL, para todo usuário
-- aprovado ver e usar; criado por outro usuário nasce só PESSOAL,
-- sem conseguir marcar global nem chamando a API direto (trigger
-- força dono e visibilidade, não é só a tela). O seed atual segue
-- global e sem dono (owner_id null): só admin edita/exclui item de
-- seed, e admin não promove nem edita o cadastro de item de outra
-- pessoa. Desligar o global de item em uso não quebra prescrição
-- nem histórico de quem já usa: quem referencia o item (planilha
-- visível, registro ou extra próprio) continua lendo ele, mas ele
-- some do catálogo/busca dos demais. Aprovado comum continua
-- editando só vídeo/descrição de item global, como hoje.
--
-- Nome duplicado no seed (conferido em 20251226000002): três pares
-- de exercícios globais têm o mesmo nome normalizado — "Flexão
-- Nórdica na Bola Suíça" (380/381), "Levantamento Terra Sumô com
-- Halteres" (415/416) e "Stiff com Halteres" (613/614); técnicas
-- não têm duplicado. Por isso o índice único global cobre só item
-- global COM dono, e um trigger de conflito barra nome global novo
-- ou renomeado colidindo com qualquer global vivo (seed incluído).
-- Os pares antigos ficam como estão (nada é renomeado/apagado);
-- editar vídeo/descrição deles não é barrado, mas desligar o
-- global de um e religar depois colide com o gêmeo e é barrado
-- até um dos dois ser renomeado ou arquivado.
--
-- Idempotente e aditiva: reaplicar não desfaz global desligado na
-- mão, não muda dono de ninguém e não reescreve dado real (o
-- backfill só preenche coluna nova). Sem sessão (migração, seed,
-- service role) guard e auditoria não agem, como no resto do app.

-- ------------------------------------------------------------------
-- Nome normalizado do catálogo: pontas aparadas, espaços
-- colapsados, caixa e acento ignorados (mesma ideia da busca e do
-- audit_normalize). Imutável para poder morar em índice.
-- ------------------------------------------------------------------
create or replace function public.normalize_catalog_name(p_name text)
returns text language sql immutable as $$
  select translate(
    lower(regexp_replace(
      regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'),
      '^ | $', '', 'g')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ',
    'aaaaaeeeeiiiiooooouuuucn');
$$;
revoke all on function public.normalize_catalog_name(text)
  from public, anon;
grant execute on function public.normalize_catalog_name(text)
  to authenticated;

-- ------------------------------------------------------------------
-- Colunas novas: dono + visibilidade nas duas tabelas, descrição
-- no exercício (técnica já tinha). Seed existente nasce global sem
-- dono pelo default; reaplicar não mexe em quem já tem valor.
-- ------------------------------------------------------------------
alter table public.exercises
  add column if not exists owner_id uuid,
  add column if not exists visibility text not null default 'global',
  add column if not exists description text;
alter table public.techniques
  add column if not exists owner_id uuid,
  add column if not exists visibility text not null default 'global';

-- Só corrige nulo de uma aplicação parcial anterior; item pessoal
-- ou global desligado na mão nunca é reescrito aqui.
update public.exercises set visibility = 'global'
 where visibility is null;
update public.techniques set visibility = 'global'
 where visibility is null;
alter table public.exercises
  alter column visibility set default 'global',
  alter column visibility set not null;
alter table public.techniques
  alter column visibility set default 'global',
  alter column visibility set not null;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'exercises_owner_id_fkey'
                    and conrelid = 'public.exercises'::regclass) then
    alter table public.exercises
      add constraint exercises_owner_id_fkey
      foreign key (owner_id) references auth.users (id)
      on delete set null;
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'techniques_owner_id_fkey'
                    and conrelid = 'public.techniques'::regclass) then
    alter table public.techniques
      add constraint techniques_owner_id_fkey
      foreign key (owner_id) references auth.users (id)
      on delete set null;
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'exercises_visibility_check'
                    and conrelid = 'public.exercises'::regclass) then
    alter table public.exercises
      add constraint exercises_visibility_check
      check (visibility in ('personal', 'global'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'techniques_visibility_check'
                    and conrelid = 'public.techniques'::regclass) then
    alter table public.techniques
      add constraint techniques_visibility_check
      check (visibility in ('personal', 'global'));
  end if;
end $$;

-- Nome único normalizado entre pessoais vivos do mesmo dono e
-- entre globais vivos COM dono (seed sem dono fica fora do índice
-- por causa dos pares duplicados acima; o trigger abaixo cobre a
-- colisão com o seed). Arquivado libera o nome.
create unique index if not exists exercises_personal_name_norm_idx
  on public.exercises (owner_id, public.normalize_catalog_name(name))
  where visibility = 'personal' and not archived
    and owner_id is not null;
create unique index if not exists exercises_global_name_norm_idx
  on public.exercises (public.normalize_catalog_name(name))
  where visibility = 'global' and not archived
    and owner_id is not null;
create unique index if not exists techniques_personal_name_norm_idx
  on public.techniques (owner_id, public.normalize_catalog_name(name))
  where visibility = 'personal' and not archived
    and owner_id is not null;
create unique index if not exists techniques_global_name_norm_idx
  on public.techniques (public.normalize_catalog_name(name))
  where visibility = 'global' and not archived
    and owner_id is not null;

-- Índices das checagens de leitura "em uso" e da lista pessoal.
create index if not exists exercises_owner_idx
  on public.exercises (owner_id) where owner_id is not null;
create index if not exists techniques_owner_idx
  on public.techniques (owner_id) where owner_id is not null;
create index if not exists plan_items_exercise_idx
  on public.plan_items (exercise_id);
create index if not exists plan_item_techniques_technique_idx
  on public.plan_item_techniques (technique_id);
create index if not exists execution_extra_exercises_owner_exercise_idx
  on public.execution_extra_exercises (owner_id, exercise_id);

-- ------------------------------------------------------------------
-- Leitura "em uso": security definer para a política do catálogo
-- não depender (nem recursar) na RLS de plan_items/registros.
-- Exercício referenciado em planilha visível para quem pergunta
-- (própria ou modelo global, via plan_visible) ou em registro/
-- extra/reset de máxima da própria pessoa continua legível mesmo
-- com o global desligado ou arquivado. Técnica idem pela
-- prescrição; no registro/extra ela já vai como fotografia
-- (nome/tipo/parâmetros em jsonb), sem precisar da linha viva.
-- ------------------------------------------------------------------
create or replace function public.catalog_exercise_referenced(
  p_exercise_id bigint)
returns boolean language sql stable security definer
set search_path = public as $$
  select public.is_approved_user() and (
    exists (select 1 from public.plan_items pi
             where pi.exercise_id = p_exercise_id
               and public.plan_visible(pi.plan_id))
    or exists (select 1 from public.execution_records r
                where r.exercise_id = p_exercise_id
                  and r.owner_id = auth.uid())
    or exists (select 1 from public.execution_extra_exercises x
                where x.exercise_id = p_exercise_id
                  and x.owner_id = auth.uid())
    or exists (select 1 from public.personal_record_resets pr
                where pr.exercise_id = p_exercise_id
                  and pr.owner_id = auth.uid()));
$$;

create or replace function public.catalog_technique_referenced(
  p_technique_id bigint)
returns boolean language sql stable security definer
set search_path = public as $$
  select public.is_approved_user() and exists (
    select 1 from public.plan_item_techniques pit
     where pit.technique_id = p_technique_id
       and public.plan_visible(pit.plan_id));
$$;

-- Visível para quem pergunta (mesma regra da política de select
-- do pai; os aliases leem por aqui, seguindo o pai). Admin também
-- lê item de seed com global desligado, senão não teria como
-- religar; pessoal de outra pessoa ele NÃO lê.
create or replace function public.catalog_exercise_visible(
  p_exercise_id bigint)
returns boolean language plpgsql stable security definer
set search_path = public as $$
declare
  v_owner uuid;
  v_visibility text;
begin
  if not public.is_approved_user() then
    return false;
  end if;
  select owner_id, visibility into v_owner, v_visibility
    from public.exercises where id = p_exercise_id;
  if not found then
    return false;
  end if;
  if v_visibility = 'global'
     or v_owner = auth.uid()
     or (v_owner is null and public.is_app_admin()) then
    return true;
  end if;
  return public.catalog_exercise_referenced(p_exercise_id);
end $$;

create or replace function public.catalog_technique_visible(
  p_technique_id bigint)
returns boolean language plpgsql stable security definer
set search_path = public as $$
declare
  v_owner uuid;
  v_visibility text;
begin
  if not public.is_approved_user() then
    return false;
  end if;
  select owner_id, visibility into v_owner, v_visibility
    from public.techniques where id = p_technique_id;
  if not found then
    return false;
  end if;
  if v_visibility = 'global'
     or v_owner = auth.uid()
     or (v_owner is null and public.is_app_admin()) then
    return true;
  end if;
  return public.catalog_technique_referenced(p_technique_id);
end $$;

-- Quem gerencia o cadastro (editar tudo, alias, excluir): o dono
-- do item, ou admin em item de seed (sem dono). Admin em item de
-- outra pessoa não gerencia, mesmo sendo global.
create or replace function public.catalog_exercise_manageable(
  p_exercise_id bigint)
returns boolean language sql stable security definer
set search_path = public as $$
  select public.is_approved_user() and exists (
    select 1 from public.exercises e
     where e.id = p_exercise_id
       and (e.owner_id = auth.uid()
            or (e.owner_id is null and public.is_app_admin())));
$$;

create or replace function public.catalog_technique_manageable(
  p_technique_id bigint)
returns boolean language sql stable security definer
set search_path = public as $$
  select public.is_approved_user() and exists (
    select 1 from public.techniques t
     where t.id = p_technique_id
       and (t.owner_id = auth.uid()
            or (t.owner_id is null and public.is_app_admin())));
$$;

revoke all on function
  public.catalog_exercise_referenced(bigint),
  public.catalog_technique_referenced(bigint),
  public.catalog_exercise_visible(bigint),
  public.catalog_technique_visible(bigint),
  public.catalog_exercise_manageable(bigint),
  public.catalog_technique_manageable(bigint)
  from public, anon;
grant execute on function
  public.catalog_exercise_referenced(bigint),
  public.catalog_technique_referenced(bigint),
  public.catalog_exercise_visible(bigint),
  public.catalog_technique_visible(bigint),
  public.catalog_exercise_manageable(bigint),
  public.catalog_technique_manageable(bigint)
  to authenticated;

-- ------------------------------------------------------------------
-- Trava de escrita (antes de gravar): dono forçado na criação,
-- pessoal forçado para não-admin, visibilidade só admin mexe e
-- nunca em item de outra pessoa, dono/id/criação imutáveis, quem
-- não gerencia só toca vídeo/descrição de item global, e nome
-- novo/renomeado não colide no espaço que ele ocupa (pessoal do
-- dono ou global). Sem sessão é sistema (migração/seed/service
-- role) e passa direto, como no plans_guard.
-- ------------------------------------------------------------------
create or replace function public.catalog_item_guard()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_manageable boolean;
  v_norm text;
  v_entering_global boolean := false;
  v_entering_personal boolean := false;
  v_conflict boolean := false;
  -- Colunas que aprovado comum pode editar em item global: as de
  -- vídeo (antiga + três fontes), a descrição e o carimbo.
  v_video_keys text[] := array[
    'video_url', 'video_title', 'video_channel', 'video_status',
    'video_note', 'youtube_video_url', 'youtube_video_status',
    'youtube_video_note', 'tiktok_video_url', 'tiktok_video_status',
    'tiktok_video_note', 'instagram_video_url',
    'instagram_video_status', 'instagram_video_note',
    'description', 'updated_at'];
begin
  if v_uid is null then
    return new;
  end if;
  v_admin := public.is_app_admin();
  v_norm := public.normalize_catalog_name(new.name);

  if tg_op = 'INSERT' then
    -- Dono é sempre quem está na sessão, venha o que vier no
    -- payload; não-admin nasce pessoal mesmo pedindo global.
    new.owner_id := v_uid;
    new.archived := coalesce(new.archived, false);
    if v_admin then
      new.visibility := coalesce(new.visibility, 'global');
    else
      new.visibility := 'personal';
    end if;
    if v_norm = '' then
      raise exception 'nome do item do catálogo é obrigatório';
    end if;
    v_entering_global := new.visibility = 'global'
      and not new.archived;
    v_entering_personal := new.visibility = 'personal'
      and not new.archived;
  else
    if new.owner_id is distinct from old.owner_id then
      raise exception 'dono do item do catálogo não pode mudar';
    end if;
    if new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'identidade do item do catálogo não pode mudar';
    end if;
    if new.visibility is distinct from old.visibility then
      if not v_admin then
        raise exception
          'só o dono do app pode ligar ou desligar o global do catálogo';
      end if;
      if old.owner_id is not null and old.owner_id <> v_uid then
        raise exception
          'o dono do app não muda a visibilidade de item de outra pessoa';
      end if;
    end if;
    v_manageable := old.owner_id = v_uid
      or (old.owner_id is null and v_admin);
    if not v_manageable then
      -- Regra atual preservada: aprovado comum edita só vídeo e
      -- descrição, e só de item global. Qualquer outra coluna
      -- mexida (nome, grupo, tipo, parâmetros, arquivado, dono,
      -- visibilidade...) derruba a escrita inteira.
      if old.visibility <> 'global'
         or (to_jsonb(new) - v_video_keys)
            is distinct from (to_jsonb(old) - v_video_keys) then
        raise exception
          'só o dono do item (ou o dono do app, no item de seed) edita o cadastro; em item global, os demais editam só vídeo e descrição';
      end if;
      return new;
    end if;
    if new.name is distinct from old.name and v_norm = '' then
      raise exception 'nome do item do catálogo é obrigatório';
    end if;
    -- Só confere colisão ao ENTRAR no espaço (nascer/virar global
    -- ou pessoal, desarquivar, renomear dentro dele). Editar
    -- vídeo/descrição de um dos pares duplicados do seed, por
    -- exemplo, nunca é barrado por esta trava.
    v_entering_global := new.visibility = 'global'
      and not coalesce(new.archived, false)
      and (old.visibility <> 'global'
           or coalesce(old.archived, false)
           or public.normalize_catalog_name(old.name) <> v_norm);
    v_entering_personal := new.visibility = 'personal'
      and not coalesce(new.archived, false)
      and new.owner_id is not null
      and (old.visibility <> 'personal'
           or coalesce(old.archived, false)
           or public.normalize_catalog_name(old.name) <> v_norm);
  end if;

  if v_entering_global then
    -- Serializa a reivindicação do nome global: o índice único
    -- não cobre o seed sem dono, então sem a trava duas escritas
    -- simultâneas (renomear seed x criar global) poderiam passar
    -- uma pela outra. Escrita no catálogo é rara; a trava é por
    -- nome e dura só a transação.
    perform pg_advisory_xact_lock(
      hashtext('catalog-global:' || tg_table_name || ':' || v_norm));
    if tg_table_name = 'exercises' then
      select exists (select 1 from public.exercises e
                      where e.id is distinct from new.id
                        and e.visibility = 'global'
                        and not e.archived
                        and public.normalize_catalog_name(e.name)
                            = v_norm)
        into v_conflict;
    else
      select exists (select 1 from public.techniques t
                      where t.id is distinct from new.id
                        and t.visibility = 'global'
                        and not t.archived
                        and public.normalize_catalog_name(t.name)
                            = v_norm)
        into v_conflict;
    end if;
    if v_conflict then
      raise exception 'já existe um item global com esse nome: %',
        new.name;
    end if;
  end if;

  if v_entering_personal then
    -- Mensagem amigável; a garantia sob concorrência é o índice
    -- único parcial de pessoais do dono.
    if tg_table_name = 'exercises' then
      select exists (select 1 from public.exercises e
                      where e.id is distinct from new.id
                        and e.owner_id = new.owner_id
                        and e.visibility = 'personal'
                        and not e.archived
                        and public.normalize_catalog_name(e.name)
                            = v_norm)
        into v_conflict;
    else
      select exists (select 1 from public.techniques t
                      where t.id is distinct from new.id
                        and t.owner_id = new.owner_id
                        and t.visibility = 'personal'
                        and not t.archived
                        and public.normalize_catalog_name(t.name)
                            = v_norm)
        into v_conflict;
    end if;
    if v_conflict then
      raise exception 'você já tem um item pessoal com esse nome: %',
        new.name;
    end if;
  end if;

  return new;
end $$;
revoke all on function public.catalog_item_guard()
  from public, anon, authenticated;

drop trigger if exists catalog_item_guard on public.exercises;
create trigger catalog_item_guard
  before insert or update on public.exercises
  for each row execute function public.catalog_item_guard();
drop trigger if exists catalog_item_guard on public.techniques;
create trigger catalog_item_guard
  before insert or update on public.techniques
  for each row execute function public.catalog_item_guard();

-- ------------------------------------------------------------------
-- RLS: ler global, próprio, seed (admin) ou em uso; criar sendo
-- aprovado (o guard força dono/visibilidade); atualizar quem
-- gerencia ou, em global, qualquer aprovado (o guard limita as
-- colunas); excluir direto só quem gerencia — a tela usa a RPC
-- abaixo, que arquiva quando está em uso em vez de apagar.
-- ------------------------------------------------------------------
alter table public.exercises enable row level security;
alter table public.techniques enable row level security;
alter table public.exercise_aliases enable row level security;
alter table public.technique_aliases enable row level security;

drop policy if exists "exercises: leitura para convidados"
  on public.exercises;
drop policy if exists "exercises: editar vídeo" on public.exercises;
drop policy if exists "exercises: ler visível" on public.exercises;
create policy "exercises: ler visível" on public.exercises
  for select
  using (public.is_approved_user()
         and (visibility = 'global'
              or owner_id = auth.uid()
              or (owner_id is null and public.is_app_admin())
              or public.catalog_exercise_referenced(id)));
drop policy if exists "exercises: criar" on public.exercises;
create policy "exercises: criar" on public.exercises
  for insert
  with check (public.is_approved_user());
drop policy if exists "exercises: atualizar" on public.exercises;
create policy "exercises: atualizar" on public.exercises
  for update
  using (public.is_approved_user()
         and (owner_id = auth.uid()
              or (owner_id is null and public.is_app_admin())
              or visibility = 'global'))
  with check (public.is_approved_user());
drop policy if exists "exercises: excluir" on public.exercises;
create policy "exercises: excluir" on public.exercises
  for delete
  using (public.is_approved_user()
         and (owner_id = auth.uid()
              or (owner_id is null and public.is_app_admin())));

drop policy if exists "techniques: leitura para convidados"
  on public.techniques;
drop policy if exists "techniques: editar vídeo" on public.techniques;
drop policy if exists "techniques: ler visível" on public.techniques;
create policy "techniques: ler visível" on public.techniques
  for select
  using (public.is_approved_user()
         and (visibility = 'global'
              or owner_id = auth.uid()
              or (owner_id is null and public.is_app_admin())
              or public.catalog_technique_referenced(id)));
drop policy if exists "techniques: criar" on public.techniques;
create policy "techniques: criar" on public.techniques
  for insert
  with check (public.is_approved_user());
drop policy if exists "techniques: atualizar" on public.techniques;
create policy "techniques: atualizar" on public.techniques
  for update
  using (public.is_approved_user()
         and (owner_id = auth.uid()
              or (owner_id is null and public.is_app_admin())
              or visibility = 'global'))
  with check (public.is_approved_user());
drop policy if exists "techniques: excluir" on public.techniques;
create policy "techniques: excluir" on public.techniques
  for delete
  using (public.is_approved_user()
         and (owner_id = auth.uid()
              or (owner_id is null and public.is_app_admin())));

-- Aliases: leitura segue a visibilidade do pai; escrita só de
-- quem gerencia o pai. Sem update: renomear alias é apagar e
-- criar de novo.
drop policy if exists "exercise_aliases: leitura para convidados"
  on public.exercise_aliases;
drop policy if exists "exercise_aliases: ler do pai visível"
  on public.exercise_aliases;
create policy "exercise_aliases: ler do pai visível"
  on public.exercise_aliases for select
  using (public.catalog_exercise_visible(exercise_id));
drop policy if exists "exercise_aliases: criar do pai gerenciável"
  on public.exercise_aliases;
create policy "exercise_aliases: criar do pai gerenciável"
  on public.exercise_aliases for insert
  with check (public.catalog_exercise_manageable(exercise_id));
drop policy if exists "exercise_aliases: excluir do pai gerenciável"
  on public.exercise_aliases;
create policy "exercise_aliases: excluir do pai gerenciável"
  on public.exercise_aliases for delete
  using (public.catalog_exercise_manageable(exercise_id));

drop policy if exists "technique_aliases: leitura para convidados"
  on public.technique_aliases;
drop policy if exists "technique_aliases: ler do pai visível"
  on public.technique_aliases;
create policy "technique_aliases: ler do pai visível"
  on public.technique_aliases for select
  using (public.catalog_technique_visible(technique_id));
drop policy if exists "technique_aliases: criar do pai gerenciável"
  on public.technique_aliases;
create policy "technique_aliases: criar do pai gerenciável"
  on public.technique_aliases for insert
  with check (public.catalog_technique_manageable(technique_id));
drop policy if exists "technique_aliases: excluir do pai gerenciável"
  on public.technique_aliases;
create policy "technique_aliases: excluir do pai gerenciável"
  on public.technique_aliases for delete
  using (public.catalog_technique_manageable(technique_id));

-- Grants de tabela para authenticated; quem pode o quê é a RLS
-- mais o guard (os grants antigos só de coluna de vídeo/
-- descrição ficam absorvidos). Anônimo não lê nem escreve.
revoke all on public.exercises, public.techniques,
  public.exercise_aliases, public.technique_aliases
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.exercises, public.techniques to authenticated;
grant select, insert, delete
  on public.exercise_aliases, public.technique_aliases
  to authenticated;

-- ------------------------------------------------------------------
-- Excluir pela tela: p_kind 'exercise' ou 'technique' (plural
-- também aceito). Em uso, arquiva e devolve 'archived' — some do
-- catálogo/busca, prescrição e histórico seguem lendo pela regra
-- "em uso"; sem uso, apaga de verdade (aliases em cascata) e
-- devolve 'deleted'. Só dono do item ou admin em item de seed.
-- Exercício em uso = prescrição, registro, extra ou reset de
-- máxima (este último tem FK para exercises: sem entrar na
-- checagem, apagar item só com reset estouraria a FK em vez de
-- arquivar). Técnica em uso = prescrição (registro/extra guardam
-- fotografia da técnica, não dependem da linha).
-- ------------------------------------------------------------------
create or replace function public.delete_or_archive_catalog_item(
  p_kind text, p_id bigint)
returns text language plpgsql security definer
set search_path = public as $$
declare
  v_kind text := lower(trim(coalesce(p_kind, '')));
  v_owner uuid;
  v_archived boolean;
  v_in_use boolean := false;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  if not public.is_approved_user() then
    raise exception 'usuário sem convite aprovado';
  end if;
  if v_kind = 'exercises' then
    v_kind := 'exercise';
  elsif v_kind = 'techniques' then
    v_kind := 'technique';
  end if;
  if v_kind not in ('exercise', 'technique') or p_id is null then
    raise exception 'tipo de item do catálogo inválido: %', p_kind;
  end if;

  if v_kind = 'exercise' then
    select owner_id, archived into v_owner, v_archived
      from public.exercises where id = p_id for update;
  else
    select owner_id, archived into v_owner, v_archived
      from public.techniques where id = p_id for update;
  end if;
  -- Inexistente e de outra pessoa respondem igual: a RPC não vira
  -- oráculo de item pessoal alheio.
  if not found
     or not (v_owner = auth.uid()
             or (v_owner is null and public.is_app_admin())) then
    raise exception
      'item do catálogo não encontrado ou sem permissão para excluir';
  end if;

  if v_kind = 'exercise' then
    v_in_use := exists (select 1 from public.plan_items
                         where exercise_id = p_id)
      or exists (select 1 from public.execution_records
                  where exercise_id = p_id)
      or exists (select 1 from public.execution_extra_exercises
                  where exercise_id = p_id)
      or exists (select 1 from public.personal_record_resets
                  where exercise_id = p_id);
  else
    v_in_use := exists (select 1 from public.plan_item_techniques
                         where technique_id = p_id);
  end if;

  if v_in_use then
    if v_archived then
      return 'archived';
    end if;
    -- Contexto para a auditoria gravar "excluiu (arquivado)" e
    -- não uma edição comum de arquivamento.
    perform set_config('bulklab.catalog_archive_delete', '1', true);
    if v_kind = 'exercise' then
      update public.exercises
         set archived = true, updated_at = now() where id = p_id;
    else
      update public.techniques
         set archived = true, updated_at = now() where id = p_id;
    end if;
    perform set_config('bulklab.catalog_archive_delete', '', true);
    return 'archived';
  end if;

  if v_kind = 'exercise' then
    delete from public.exercises where id = p_id;
  else
    delete from public.techniques where id = p_id;
  end if;
  return 'deleted';
end $$;
revoke all on function
  public.delete_or_archive_catalog_item(text, bigint)
  from public, anon;
grant execute on function
  public.delete_or_archive_catalog_item(text, bigint)
  to authenticated;

-- ------------------------------------------------------------------
-- Auditoria do catálogo: criar/editar é normal na funcionalidade
-- nova 'catalogo', ligar/desligar global é atenção em 'catalogo'
-- e excluir (apagando ou arquivando pela RPC) é crítico em
-- 'exclusoes', como as outras exclusões. Edição só de vídeo não
-- entra (ruído, regra atual); descrição entra como edição.
-- Constraint, audit_log e filtro da tela ganham o novo juntos —
-- ação que o trigger grava e a constraint recusa derrubaria a
-- transação inteira (incidente do exercício extra, 29/12).
-- ------------------------------------------------------------------
alter table public.audit_events
  drop constraint if exists audit_events_action_check;
alter table public.audit_events
  add constraint audit_events_action_check check (action in (
    'invite_created', 'invite_revoked', 'first_access',
    'model_global_on', 'model_global_off',
    'plan_cloned', 'execution_started', 'execution_paused',
    'execution_resumed', 'plan_created', 'model_created',
    'model_published', 'model_edited',
    'extra_exercise_added', 'extra_exercise_deleted',
    'notifications_enabled', 'notifications_disabled',
    'catalog_exercise_created', 'catalog_exercise_edited',
    'catalog_exercise_deleted', 'catalog_exercise_global_on',
    'catalog_exercise_global_off',
    'catalog_technique_created', 'catalog_technique_edited',
    'catalog_technique_deleted', 'catalog_technique_global_on',
    'catalog_technique_global_off',
    'plan_deleted', 'model_deleted', 'record_deleted',
    'maximum_reset'));
alter table public.audit_events
  drop constraint if exists audit_events_feature_check;
alter table public.audit_events
  add constraint audit_events_feature_check
  check (feature in ('acessos', 'modelos', 'planilhas',
                     'exclusoes', 'catalogo'));

-- Mesma função central de 20251230000001_notificacoes.sql, só com
-- as ações do catálogo a mais no mapa.
create or replace function public.audit_log(
  p_action text, p_item_type text, p_item_id text,
  p_item_name text, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer
set search_path = public as $$
declare
  v_feature text;
  v_severity text;
begin
  if auth.uid() is null
     or coalesce(current_setting('bulklab.audit_suppress', true), '') = '1'
  then
    return;
  end if;
  select feature, severity into v_feature, v_severity
    from (values
      ('invite_created', 'acessos', 'atencao'),
      ('invite_revoked', 'acessos', 'atencao'),
      ('first_access', 'acessos', 'atencao'),
      ('model_global_on', 'modelos', 'atencao'),
      ('model_global_off', 'modelos', 'atencao'),
      ('plan_cloned', 'planilhas', 'normal'),
      ('execution_started', 'planilhas', 'normal'),
      ('execution_paused', 'planilhas', 'normal'),
      ('execution_resumed', 'planilhas', 'normal'),
      ('plan_created', 'planilhas', 'normal'),
      ('model_created', 'modelos', 'normal'),
      ('model_published', 'modelos', 'normal'),
      ('model_edited', 'modelos', 'normal'),
      ('extra_exercise_added', 'planilhas', 'normal'),
      ('extra_exercise_deleted', 'exclusoes', 'critico'),
      ('notifications_enabled', 'acessos', 'normal'),
      ('notifications_disabled', 'acessos', 'normal'),
      ('catalog_exercise_created', 'catalogo', 'normal'),
      ('catalog_exercise_edited', 'catalogo', 'normal'),
      ('catalog_exercise_deleted', 'exclusoes', 'critico'),
      ('catalog_exercise_global_on', 'catalogo', 'atencao'),
      ('catalog_exercise_global_off', 'catalogo', 'atencao'),
      ('catalog_technique_created', 'catalogo', 'normal'),
      ('catalog_technique_edited', 'catalogo', 'normal'),
      ('catalog_technique_deleted', 'exclusoes', 'critico'),
      ('catalog_technique_global_on', 'catalogo', 'atencao'),
      ('catalog_technique_global_off', 'catalogo', 'atencao'),
      ('plan_deleted', 'exclusoes', 'critico'),
      ('model_deleted', 'exclusoes', 'critico'),
      ('record_deleted', 'exclusoes', 'critico'),
      ('maximum_reset', 'exclusoes', 'critico')
    ) as meta(action, feature, severity)
   where meta.action = p_action;
  if not found then
    raise exception 'ação de auditoria desconhecida: %', p_action;
  end if;
  insert into public.audit_events (
    actor_id, actor_email, actor_name, action, feature, severity,
    item_type, item_id, item_name, details)
  values (
    auth.uid(),
    nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''),
    public.current_author_name(),
    p_action, v_feature, v_severity,
    p_item_type, p_item_id, p_item_name,
    coalesce(p_details, '{}'::jsonb));
end $$;
revoke all on function public.audit_log(text, text, text, text, jsonb)
  from public, anon, authenticated;

-- Filtro da tela de auditoria aceita a funcionalidade nova (mesma
-- função de 20251229000003_auditoria.sql, só a lista muda).
create or replace function public.list_audit_events(
  p_feature text default null,
  p_severity text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_actor_email text default null,
  p_search text default null,
  p_limit int default 50,
  p_offset int default 0)
returns table (
  id uuid, actor_id uuid, actor_email text, actor_name text,
  action text, feature text, severity text,
  item_type text, item_id text, item_name text,
  details jsonb, created_at timestamptz, total_count bigint)
language plpgsql stable security definer
set search_path = public as $$
declare
  v_search text := public.audit_normalize(trim(coalesce(p_search, '')));
  v_actor text := lower(trim(coalesce(p_actor_email, '')));
begin
  if not public.is_app_admin() then
    raise exception 'Só o dono do app vê a auditoria.';
  end if;
  if p_feature is not null
     and p_feature not in ('acessos', 'modelos', 'planilhas',
                           'exclusoes', 'catalogo')
  then
    raise exception 'funcionalidade de auditoria inválida: %', p_feature;
  end if;
  if p_severity is not null
     and p_severity not in ('attention_critical', 'critical') then
    raise exception 'criticidade de auditoria inválida: %', p_severity;
  end if;
  return query
    select e.id, e.actor_id, e.actor_email, e.actor_name, e.action,
           e.feature, e.severity, e.item_type, e.item_id, e.item_name,
           e.details, e.created_at, count(*) over () as total_count
      from public.audit_events e
     where (p_feature is null or e.feature = p_feature)
       and (p_severity is null
            or (p_severity = 'critical' and e.severity = 'critico')
            or (p_severity = 'attention_critical'
                and e.severity <> 'normal'))
       and (p_from is null or e.created_at >= p_from)
       and (p_to is null or e.created_at < p_to)
       and (v_actor = '' or lower(coalesce(e.actor_email, '')) = v_actor)
       and (v_search = '' or public.audit_normalize(
              coalesce(e.actor_name, '') || ' '
              || coalesce(e.actor_email, '') || ' '
              || coalesce(e.item_name, '') || ' '
              || e.action || ' ' || e.details::text)
            like '%' || v_search || '%')
     order by e.created_at desc, e.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 100)
     offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function public.list_audit_events(
  text, text, timestamptz, timestamptz, text, text, int, int)
  from public, anon;
grant execute on function public.list_audit_events(
  text, text, timestamptz, timestamptz, text, text, int, int)
  to authenticated;

-- Trigger de auditoria das duas tabelas: uma ação principal por
-- escrita, na ordem excluir > global > editar. Arquivar direto
-- (sem a RPC) é edição; arquivar pela RPC é exclusão arquivada.
create or replace function public.audit_catalog_item_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_prefix text := case when tg_table_name = 'exercises'
                        then 'catalog_exercise'
                        else 'catalog_technique' end;
  v_item_type text := case when tg_table_name = 'exercises'
                           then 'exercise' else 'technique' end;
  v_relevant text[] := case when tg_table_name = 'exercises'
    then array['name', 'muscle_group', 'subgroup', 'modality',
               'description', 'archived']
    else array['name', 'kind', 'description', 'params',
               'archived'] end;
  v_changed text[] := '{}';
  v_key text;
begin
  if tg_op = 'INSERT' then
    perform public.audit_log(v_prefix || '_created', v_item_type,
      new.id::text, new.name,
      jsonb_build_object('visibility', new.visibility,
                         'owner_id', new.owner_id,
                         'archived', new.archived));
    return new;
  end if;

  if tg_op = 'DELETE' then
    perform public.audit_log(v_prefix || '_deleted', v_item_type,
      old.id::text, old.name,
      jsonb_build_object('visibility', old.visibility,
                         'owner_id', old.owner_id,
                         -- archived=true nos detalhes significa
                         -- "arquivou em vez de apagar" (RPC); apagar
                         -- item já arquivado é exclusão comum.
                         'archived', false,
                         'was_archived', old.archived,
                         'hard_delete', true));
    return old;
  end if;

  if not old.archived and new.archived
     and coalesce(current_setting(
           'bulklab.catalog_archive_delete', true), '') = '1' then
    perform public.audit_log(v_prefix || '_deleted', v_item_type,
      new.id::text, new.name,
      jsonb_build_object('visibility', new.visibility,
                         'owner_id', new.owner_id,
                         'archived', true,
                         'hard_delete', false));
  elsif new.visibility is distinct from old.visibility then
    perform public.audit_log(
      v_prefix || case when new.visibility = 'global'
                       then '_global_on' else '_global_off' end,
      v_item_type, new.id::text, new.name,
      jsonb_build_object('before', old.visibility,
                         'after', new.visibility,
                         'name_before', case
                           when new.name is distinct from old.name
                           then old.name end));
  else
    foreach v_key in array v_relevant loop
      if (to_jsonb(new) -> v_key)
           is distinct from (to_jsonb(old) -> v_key) then
        v_changed := v_changed || v_key;
      end if;
    end loop;
    if array_length(v_changed, 1) is not null then
      perform public.audit_log(v_prefix || '_edited', v_item_type,
        new.id::text, new.name,
        jsonb_build_object('visibility', new.visibility,
                           'changed', to_jsonb(v_changed),
                           'name_before', case
                             when new.name is distinct from old.name
                             then old.name end,
                           'archived_before', case
                             when new.archived is distinct from old.archived
                             then old.archived end,
                           'archived_after', case
                             when new.archived is distinct from old.archived
                             then new.archived end));
    end if;
  end if;
  return new;
end $$;
revoke all on function public.audit_catalog_item_trigger()
  from public, anon, authenticated;

drop trigger if exists audit_catalog_item on public.exercises;
create trigger audit_catalog_item
  after insert or update or delete on public.exercises
  for each row execute function public.audit_catalog_item_trigger();
drop trigger if exists audit_catalog_item on public.techniques;
create trigger audit_catalog_item
  after insert or update or delete on public.techniques
  for each row execute function public.audit_catalog_item_trigger();

-- Conferência embutida: colunas, constraints, índices, políticas,
-- triggers, grants e auditoria no lugar; nenhum valor fora do
-- desenho. Não afirma seed global nem nome único no seed: global
-- desligado na mão e os pares duplicados antigos são legítimos.
do $$
declare
  v_count int;
  v_def text;
begin
  select count(*) into v_count
    from information_schema.columns
   where table_schema = 'public'
     and ((table_name = 'exercises'
           and column_name in ('owner_id', 'visibility',
                               'description'))
          or (table_name = 'techniques'
              and column_name in ('owner_id', 'visibility')));
  if v_count <> 5 then
    raise exception 'colunas do CRUD do catálogo incompletas: %',
      v_count;
  end if;
  if exists (select 1 from public.exercises
              where visibility not in ('personal', 'global'))
     or exists (select 1 from public.techniques
                 where visibility not in ('personal', 'global')) then
    raise exception 'visibilidade do catálogo inválida';
  end if;
  select count(*) into v_count
    from pg_constraint
   where conname in ('exercises_owner_id_fkey',
                     'techniques_owner_id_fkey',
                     'exercises_visibility_check',
                     'techniques_visibility_check');
  if v_count <> 4 then
    raise exception 'constraints do CRUD do catálogo incompletas: %',
      v_count;
  end if;
  select count(*) into v_count
    from pg_indexes
   where schemaname = 'public'
     and indexname in ('exercises_personal_name_norm_idx',
                       'exercises_global_name_norm_idx',
                       'techniques_personal_name_norm_idx',
                       'techniques_global_name_norm_idx',
                       'plan_items_exercise_idx',
                       'plan_item_techniques_technique_idx');
  if v_count <> 6 then
    raise exception 'índices do CRUD do catálogo incompletos: %',
      v_count;
  end if;
  select count(*) into v_count
    from pg_policies
   where schemaname = 'public'
     and ((tablename in ('exercises', 'techniques')
           and policyname in (tablename || ': ler visível',
                              tablename || ': criar',
                              tablename || ': atualizar',
                              tablename || ': excluir'))
          or (tablename in ('exercise_aliases', 'technique_aliases')
              and cmd in ('SELECT', 'INSERT', 'DELETE')));
  if v_count <> 14 then
    raise exception 'políticas do CRUD do catálogo incompletas: %',
      v_count;
  end if;
  select count(*) into v_count
    from pg_trigger
   where not tgisinternal
     and tgname in ('catalog_item_guard', 'audit_catalog_item')
     and tgrelid in ('public.exercises'::regclass,
                     'public.techniques'::regclass);
  if v_count <> 4 then
    raise exception 'triggers do CRUD do catálogo incompletos: %',
      v_count;
  end if;
  if not has_table_privilege('authenticated',
                             'public.exercises', 'INSERT')
     or not has_table_privilege('authenticated',
                                'public.exercises', 'UPDATE')
     or not has_table_privilege('authenticated',
                                'public.exercises', 'DELETE')
     or not has_table_privilege('authenticated',
                                'public.techniques', 'INSERT')
     or not has_table_privilege('authenticated',
                                'public.techniques', 'UPDATE')
     or not has_table_privilege('authenticated',
                                'public.techniques', 'DELETE')
     or not has_table_privilege('authenticated',
                                'public.exercise_aliases', 'INSERT')
     or not has_table_privilege('authenticated',
                                'public.exercise_aliases', 'DELETE')
     or not has_table_privilege('authenticated',
                                'public.technique_aliases', 'INSERT')
     or not has_table_privilege('authenticated',
                                'public.technique_aliases', 'DELETE')
     or has_table_privilege('anon', 'public.exercises', 'SELECT')
     or has_table_privilege('anon', 'public.techniques', 'SELECT')
     or has_table_privilege('authenticated',
                            'public.exercise_aliases', 'UPDATE')
     or has_table_privilege('authenticated',
                            'public.technique_aliases', 'UPDATE') then
    raise exception 'grants do CRUD do catálogo fora do desenho';
  end if;
  if to_regprocedure(
       'public.delete_or_archive_catalog_item(text,bigint)') is null
     or not has_function_privilege('authenticated',
       'public.delete_or_archive_catalog_item(text,bigint)',
       'EXECUTE')
     or has_function_privilege('anon',
       'public.delete_or_archive_catalog_item(text,bigint)',
       'EXECUTE') then
    raise exception 'RPC de excluir do catálogo fora do desenho';
  end if;
  select pg_get_constraintdef(oid) into v_def
    from pg_constraint
   where conname = 'audit_events_action_check'
     and conrelid = 'public.audit_events'::regclass;
  if v_def is null
     or v_def not like '%catalog_exercise_created%'
     or v_def not like '%catalog_exercise_global_off%'
     or v_def not like '%catalog_technique_deleted%'
     or v_def not like '%catalog_technique_global_on%'
     or v_def not like '%notifications_enabled%'
     or v_def not like '%extra_exercise_deleted%' then
    raise exception 'constraint de ação da auditoria sem o catálogo';
  end if;
  select pg_get_constraintdef(oid) into v_def
    from pg_constraint
   where conname = 'audit_events_feature_check'
     and conrelid = 'public.audit_events'::regclass;
  if v_def is null or v_def not like '%catalogo%' then
    raise exception 'constraint de funcionalidade sem catalogo';
  end if;
  select pg_get_functiondef(
           'public.audit_log(text,text,text,text,jsonb)'::regprocedure)
    into v_def;
  if v_def not like '%catalog_exercise_edited%'
     or v_def not like '%catalog_technique_global_off%'
     or v_def not like '%notifications_disabled%' then
    raise exception 'audit_log sem as ações do catálogo';
  end if;
end $$;
