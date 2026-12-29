-- Vídeos de três fontes (29/12/2026): YouTube, TikTok e Instagram,
-- um link por fonte em exercícios e técnicas. O vídeo antigo (coluna
-- única) vira a fonte YouTube, com status e nota preservados — a tag
-- "para revisar" é da fonte, não do item. Faltando só com as três
-- fontes vazias; qualquer fonte preenchida resolve.
-- Idempotente: rodar de novo não sobrescreve vídeo editado no app
-- (o backfill só preenche coluna nova ainda vazia).

alter table public.exercises
  add column if not exists youtube_video_url text,
  add column if not exists youtube_video_status text not null default 'missing',
  add column if not exists youtube_video_note text,
  add column if not exists tiktok_video_url text,
  add column if not exists tiktok_video_status text not null default 'missing',
  add column if not exists tiktok_video_note text,
  add column if not exists instagram_video_url text,
  add column if not exists instagram_video_status text not null default 'missing',
  add column if not exists instagram_video_note text;

alter table public.techniques
  add column if not exists youtube_video_url text,
  add column if not exists youtube_video_status text not null default 'missing',
  add column if not exists youtube_video_note text,
  add column if not exists tiktok_video_url text,
  add column if not exists tiktok_video_status text not null default 'missing',
  add column if not exists tiktok_video_note text,
  add column if not exists instagram_video_url text,
  add column if not exists instagram_video_status text not null default 'missing',
  add column if not exists instagram_video_note text;

-- Status de cada fonte nos mesmos valores do vídeo antigo.
do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('exercises', 'youtube_video_status'),
      ('exercises', 'tiktok_video_status'),
      ('exercises', 'instagram_video_status'),
      ('techniques', 'youtube_video_status'),
      ('techniques', 'tiktok_video_status'),
      ('techniques', 'instagram_video_status')
    ) as t(table_name, column_name)
  loop
    if not exists (
      select 1 from pg_constraint
      where conname = item.table_name || '_' || item.column_name || '_check'
    ) then
      execute format(
        'alter table public.%I add constraint %I check (%I in (''ok'', ''review'', ''missing''))',
        item.table_name,
        item.table_name || '_' || item.column_name || '_check',
        item.column_name
      );
    end if;
  end loop;
end $$;

-- Backfill: vídeo antigo é a fonte YouTube. Só onde a coluna nova
-- ainda está vazia e existe vídeo antigo — rerodar não desfaz
-- edição feita no app depois da migração.
update public.exercises
set youtube_video_url = video_url,
    youtube_video_status = video_status,
    youtube_video_note = video_note
where youtube_video_url is null
  and video_url is not null;

update public.techniques
set youtube_video_url = video_url,
    youtube_video_status = video_status,
    youtube_video_note = video_note
where youtube_video_url is null
  and video_url is not null;

-- Edição segue o padrão atual: convidado aprovado edita só as
-- colunas de vídeo (agora as três fontes + espelho antigo).
grant update (
  youtube_video_url, youtube_video_status, youtube_video_note,
  tiktok_video_url, tiktok_video_status, tiktok_video_note,
  instagram_video_url, instagram_video_status, instagram_video_note
) on public.exercises to authenticated;

grant update (
  youtube_video_url, youtube_video_status, youtube_video_note,
  tiktok_video_url, tiktok_video_status, tiktok_video_note,
  instagram_video_url, instagram_video_status, instagram_video_note
) on public.techniques to authenticated;

-- Conferência embutida: nenhum vídeo antigo pode ficar sem a fonte
-- YouTube correspondente, e nenhum status pode sair do conjunto.
do $$
begin
  if exists (
    select 1 from public.exercises
    where video_url is not null and youtube_video_url is null
  ) or exists (
    select 1 from public.techniques
    where video_url is not null and youtube_video_url is null
  ) then
    raise exception 'vídeos três fontes: backfill do YouTube incompleto';
  end if;
  if exists (
    select 1 from public.exercises
    where youtube_video_status not in ('ok', 'review', 'missing')
       or tiktok_video_status not in ('ok', 'review', 'missing')
       or instagram_video_status not in ('ok', 'review', 'missing')
  ) or exists (
    select 1 from public.techniques
    where youtube_video_status not in ('ok', 'review', 'missing')
       or tiktok_video_status not in ('ok', 'review', 'missing')
       or instagram_video_status not in ('ok', 'review', 'missing')
  ) then
    raise exception 'vídeos três fontes: status fora do conjunto';
  end if;
end $$;
