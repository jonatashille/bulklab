import { useEffect, useMemo, useState } from "react";
import {
  MUSCLE_GROUPS,
  TECHNIQUE_KINDS,
  VIDEO_BADGES,
  VIDEO_SOURCES,
  VIDEO_SOURCE_LABELS,
  applyVideoEdit,
  availableVideoSources,
  buildTechniqueParams,
  canEditCatalogItem,
  canToggleCatalogGlobal,
  catalogNameConflict,
  catalogVisibilityBadge,
  emptyVideoLinks,
  parseAliases,
  validateCatalogExerciseInput,
  validateCatalogTechniqueInput,
  detectVideoSource,
  filterExercises,
  filterTechniques,
  isValidVideoUrlForSource,
  muscleGroups,
  overallVideoStatus,
  parseVideoUrl,
  type CatalogExercise,
  type CatalogTechnique,
  type CatalogVisibility,
  type VideoLinks,
  type VideoSource,
  type VideoStatus,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { Collapsible } from "./ui";
import { MuscleIcon } from "./MuscleIcon";
import { VideoPlayer, VideoSourceIcon, videosFromRow } from "./Video";

interface ExerciseRow {
  id: number;
  name: string;
  muscle_group: string;
  description?: string | null;
  owner_id?: string | null;
  visibility?: CatalogVisibility;
  subgroup: string | null;
  modality: string | null;
  video_url: string | null;
  video_status: VideoStatus;
  video_note: string | null;
  youtube_video_url?: string | null;
  youtube_video_status?: VideoStatus;
  youtube_video_note?: string | null;
  tiktok_video_url?: string | null;
  tiktok_video_status?: VideoStatus;
  tiktok_video_note?: string | null;
  instagram_video_url?: string | null;
  instagram_video_status?: VideoStatus;
  instagram_video_note?: string | null;
  archived: boolean;
}

interface TechniqueRow {
  id: number;
  name: string;
  kind: string;
  owner_id?: string | null;
  visibility?: CatalogVisibility;
  description: string | null;
  params: Record<string, unknown>;
  video_url: string | null;
  video_status: VideoStatus;
  video_note: string | null;
  youtube_video_url?: string | null;
  youtube_video_status?: VideoStatus;
  youtube_video_note?: string | null;
  tiktok_video_url?: string | null;
  tiktok_video_status?: VideoStatus;
  tiktok_video_note?: string | null;
  instagram_video_url?: string | null;
  instagram_video_status?: VideoStatus;
  instagram_video_note?: string | null;
  archived: boolean;
}

const KIND_LABELS: Record<string, string> = Object.fromEntries(
  TECHNIQUE_KINDS.map((kind) => [kind.key, kind.label]),
);

function paramsText(params: Record<string, unknown>): string | null {
  const parts: string[] = [];
  if (typeof params.drops === "number") parts.push(`${params.drops} queda(s)`);
  if (typeof params.pauseSec === "number") parts.push(`pausa de ${params.pauseSec}s`);
  if (typeof params.blockReps === "number") parts.push(`blocos de ${params.blockReps} reps`);
  if (typeof params.blockRestSec === "number") parts.push(`descanso de ${params.blockRestSec}s entre blocos`);
  if (params.recordType === "ladder" || typeof params.ladderStepSec === "number") {
    parts.push(typeof params.ladderStepSec === "number"
      ? `registro em escada (${params.ladderStepSec}s por degrau)`
      : "registro em escada");
  }
  if (typeof params.holdSec === "number") parts.push(`segurar ${params.holdSec}s`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

type Selected =
  | { type: "exercise"; item: CatalogExercise }
  | { type: "technique"; item: CatalogTechnique };

export default function Catalog({ embedded = false }: { embedded?: boolean }) {
  const [tab, setTab] = useState<"exercises" | "techniques">("exercises");
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [techniques, setTechniques] = useState<CatalogTechnique[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [videoDrafts, setVideoDrafts] = useState<Record<VideoSource, string>>({
    youtube: "", tiktok: "", instagram: "",
  });
  const [videoMessage, setVideoMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [descriptionMessage, setDescriptionMessage] = useState<string | null>(null);
  const [savingDescription, setSavingDescription] = useState(false);
  // CRUD do catálogo (31/12/2026): quem está logado e se é o dono
  // (admin). Só o dono vê o interruptor Global; quem barra de
  // verdade é o banco (RLS + trigger), a tela só não oferece.
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editing, setEditing] = useState<
    { type: "exercise" | "technique"; item: CatalogExercise | CatalogTechnique | null } | null
  >(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formGlobal, setFormGlobal] = useState(false);
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [listMessage, setListMessage] = useState<string | null>(null);
  const actor = { userId, isAdmin };

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const load = async () => {
      const { data: sessionData } = await client.auth.getSession();
      setUserId(sessionData.session?.user.id ?? null);
      const { data: admin } = await client.rpc("is_app_admin");
      setIsAdmin(admin === true);
      const [ex, tech, exAliases, techAliases] = await Promise.all([
        client.from("exercises").select("*").order("name").range(0, 1999),
        client.from("techniques").select("*").order("name").range(0, 1999),
        client.from("exercise_aliases").select("*").range(0, 4999),
        client.from("technique_aliases").select("*").range(0, 4999),
      ]);
      const failure = ex.error ?? tech.error ?? exAliases.error ?? techAliases.error;
      if (failure) {
        setError("Não consegui carregar o catálogo. Tente recarregar a página.");
        setLoading(false);
        return;
      }
      const aliasMap = (rows: { alias: string }[], key: string) => {
        const map = new Map<number, string[]>();
        for (const row of rows as Record<string, unknown>[]) {
          const id = row[key] as number;
          map.set(id, [...(map.get(id) ?? []), row.alias as string]);
        }
        return map;
      };
      const exMap = aliasMap(exAliases.data ?? [], "exercise_id");
      const techMap = aliasMap(techAliases.data ?? [], "technique_id");
      setExercises(
        ((ex.data ?? []) as ExerciseRow[]).map((row) => ({
          id: row.id,
          name: row.name,
          muscleGroup: row.muscle_group,
          subgroup: row.subgroup,
          modality: row.modality,
          aliases: exMap.get(row.id) ?? [],
          videos: videosFromRow(row as unknown as Record<string, unknown>),
          archived: row.archived,
          description: row.description ?? null,
          ownerId: row.owner_id ?? null,
          visibility: row.visibility ?? (row.owner_id ? "personal" : "global"),
        })),
      );
      setTechniques(
        ((tech.data ?? []) as TechniqueRow[]).map((row) => ({
          id: row.id,
          name: row.name,
          kind: row.kind,
          description: row.description,
          params: row.params ?? {},
          aliases: techMap.get(row.id) ?? [],
          videos: videosFromRow(row as unknown as Record<string, unknown>),
          archived: row.archived,
          ownerId: row.owner_id ?? null,
          visibility: row.visibility ?? (row.owner_id ? "personal" : "global"),
        })),
      );
      setLoading(false);
    };
    void load();
  }, []);

  // Ícone da área atual tocado de novo: volta à lista do catálogo.
  useEffect(() => {
    const onHome = (event: Event) => {
      if ((event as CustomEvent<string>).detail === "catalog") {
        setSelected(null);
      }
    };
    window.addEventListener("bulklab:area-home", onHome);
    return () => window.removeEventListener("bulklab:area-home", onHome);
  }, []);

  const groups = useMemo(() => muscleGroups(exercises), [exercises]);
  const visibleExercises = useMemo(
    () => filterExercises(exercises, query, group),
    [exercises, query, group],
  );
  const visibleTechniques = useMemo(
    () => filterTechniques(techniques, query),
    [techniques, query],
  );

  const open = (next: Selected) => {
    setSelected(next);
    setVideoDrafts({
      youtube: next.item.videos.youtube.url ?? "",
      tiktok: next.item.videos.tiktok.url ?? "",
      instagram: next.item.videos.instagram.url ?? "",
    });
    setVideoMessage(null);
    setDescriptionDraft(next.type === "technique" ? next.item.description ?? "" : "");
    setDescriptionMessage(null);
  };

  const saveVideo = async () => {
    if (!selected || !supabase) return;
    const drafts = { ...videoDrafts };
    for (const source of VIDEO_SOURCES) {
      const url = drafts[source].trim();
      if (!url) continue;
      if (!isValidVideoUrlForSource(source, url)) {
        const detected = detectVideoSource(url);
        setVideoMessage(detected
          ? `Esse link é do ${VIDEO_SOURCE_LABELS[detected]}, não do ${VIDEO_SOURCE_LABELS[source]}. Cole no campo certo.`
          : `Essa URL não parece ser de um vídeo do ${VIDEO_SOURCE_LABELS[source]}. Confira e tente de novo.`);
        return;
      }
    }
    setSaving(true);
    // Link curto do TikTok não traz o id: tenta resolver pelo
    // oEmbed oficial para tocar embutido; se não der, guarda o
    // link curto e o botão "Abrir no TikTok" é a reserva.
    const tiktok = drafts.tiktok.trim();
    if (tiktok && parseVideoUrl(tiktok)?.id === null) {
      try {
        const response = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(tiktok)}`);
        const data = await response.json() as { embed_product_id?: string };
        if (data.embed_product_id && /^\d+$/.test(data.embed_product_id)) {
          drafts.tiktok = `https://www.tiktok.com/video/${data.embed_product_id}`;
        }
      } catch {
        // Sem rede ou bloqueado: o link curto continua válido.
      }
    }
    let videos: VideoLinks = selected.item.videos;
    for (const source of VIDEO_SOURCES) {
      videos = applyVideoEdit(videos, source, drafts[source]);
    }
    const table = selected.type === "exercise" ? "exercises" : "techniques";
    const { error: updateError } = await supabase
      .from(table)
      .update({
        youtube_video_url: videos.youtube.url,
        youtube_video_status: videos.youtube.status,
        youtube_video_note: videos.youtube.note,
        tiktok_video_url: videos.tiktok.url,
        tiktok_video_status: videos.tiktok.status,
        tiktok_video_note: videos.tiktok.note,
        instagram_video_url: videos.instagram.url,
        instagram_video_status: videos.instagram.status,
        instagram_video_note: videos.instagram.note,
        // Colunas antigas seguem espelhando o YouTube.
        video_url: videos.youtube.url,
        video_status: videos.youtube.status,
        video_note: videos.youtube.note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", selected.item.id);
    setSaving(false);
    if (updateError) {
      setVideoMessage("Não consegui salvar os vídeos. Tente de novo.");
      return;
    }
    const updated = { ...selected.item, videos };
    if (selected.type === "exercise") {
      setExercises((list) => list.map((e) => (e.id === updated.id ? (updated as CatalogExercise) : e)));
      setSelected({ type: "exercise", item: updated as CatalogExercise });
    } else {
      setTechniques((list) => list.map((t) => (t.id === updated.id ? (updated as CatalogTechnique) : t)));
      setSelected({ type: "technique", item: updated as CatalogTechnique });
    }
    setVideoDrafts({
      youtube: videos.youtube.url ?? "",
      tiktok: videos.tiktok.url ?? "",
      instagram: videos.instagram.url ?? "",
    });
    setVideoMessage("Vídeos salvos.");
  };

  const saveDescription = async () => {
    if (!selected || selected.type !== "technique" || !supabase) return;
    const description = descriptionDraft.trim() || null;
    setSavingDescription(true);
    const { error: updateError } = await supabase
      .from("techniques")
      .update({ description, updated_at: new Date().toISOString() })
      .eq("id", selected.item.id);
    setSavingDescription(false);
    if (updateError) {
      setDescriptionMessage("Não consegui salvar a descrição. Tente de novo.");
      return;
    }
    const updated = { ...selected.item, description };
    setTechniques((list) => list.map((t) => (t.id === updated.id ? updated : t)));
    setSelected({ type: "technique", item: updated });
    setDescriptionMessage("Descrição salva.");
  };

  // ---- CRUD: criar, editar, excluir/arquivar, global ----
  const openForm = (
    type: "exercise" | "technique",
    item: CatalogExercise | CatalogTechnique | null,
  ) => {
    const params = item && type === "technique"
      ? (item as CatalogTechnique).params : {};
    const paramText = (key: string) =>
      typeof params[key] === "number" ? String(params[key]) : "";
    setForm({
      name: item?.name ?? "",
      muscleGroup: type === "exercise"
        ? (item as CatalogExercise | null)?.muscleGroup ?? "" : "",
      subgroup: type === "exercise"
        ? (item as CatalogExercise | null)?.subgroup ?? "" : "",
      modality: type === "exercise"
        ? (item as CatalogExercise | null)?.modality ?? "" : "",
      kind: type === "technique"
        ? (item as CatalogTechnique | null)?.kind ?? "estrutura" : "",
      description: item
        ? (type === "technique"
          ? (item as CatalogTechnique).description ?? ""
          : (item as CatalogExercise).description ?? "")
        : "",
      aliases: item?.aliases.join(", ") ?? "",
      drops: paramText("drops"),
      pauseSec: paramText("pauseSec"),
      blockReps: paramText("blockReps"),
      blockRestSec: paramText("blockRestSec"),
      ladderStepSec: paramText("ladderStepSec"),
      holdSec: paramText("holdSec"),
      youtube: item?.videos.youtube.url ?? "",
      tiktok: item?.videos.tiktok.url ?? "",
      instagram: item?.videos.instagram.url ?? "",
    });
    setFormGlobal(item?.visibility === "global");
    setFormMessage(null);
    setConfirmDelete(false);
    setEditing({ type, item });
  };

  const resolveFormVideos = async (
    current: VideoLinks,
  ): Promise<VideoLinks | null> => {
    const drafts: Record<VideoSource, string> = {
      youtube: form.youtube ?? "", tiktok: form.tiktok ?? "",
      instagram: form.instagram ?? "",
    };
    for (const source of VIDEO_SOURCES) {
      const url = drafts[source].trim();
      if (!url) continue;
      if (!isValidVideoUrlForSource(source, url)) {
        const detected = detectVideoSource(url);
        setFormMessage(detected
          ? `Esse link é do ${VIDEO_SOURCE_LABELS[detected]}, não do ${VIDEO_SOURCE_LABELS[source]}. Cole no campo certo.`
          : `Essa URL não parece ser de um vídeo do ${VIDEO_SOURCE_LABELS[source]}. Confira e tente de novo.`);
        return null;
      }
    }
    const tiktok = drafts.tiktok.trim();
    if (tiktok && parseVideoUrl(tiktok)?.id === null) {
      try {
        const response = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(tiktok)}`);
        const data = await response.json() as { embed_product_id?: string };
        if (data.embed_product_id && /^\d+$/.test(data.embed_product_id)) {
          drafts.tiktok = `https://www.tiktok.com/video/${data.embed_product_id}`;
        }
      } catch {
        // Link curto continua válido; "Abrir no TikTok" é a reserva.
      }
    }
    let videos = current;
    for (const source of VIDEO_SOURCES) {
      videos = applyVideoEdit(videos, source, drafts[source]);
    }
    return videos;
  };

  const videoColumns = (videos: VideoLinks) => ({
    youtube_video_url: videos.youtube.url,
    youtube_video_status: videos.youtube.status,
    youtube_video_note: videos.youtube.note,
    tiktok_video_url: videos.tiktok.url,
    tiktok_video_status: videos.tiktok.status,
    tiktok_video_note: videos.tiktok.note,
    instagram_video_url: videos.instagram.url,
    instagram_video_status: videos.instagram.status,
    instagram_video_note: videos.instagram.note,
    video_url: videos.youtube.url,
    video_status: videos.youtube.status,
    video_note: videos.youtube.note,
  });

  const saveForm = async () => {
    if (!editing || !supabase) return;
    const { type, item } = editing;
    const name = (form.name ?? "").trim();
    const list = type === "exercise" ? exercises : techniques;
    const invalid = type === "exercise"
      ? ((MUSCLE_GROUPS as readonly string[]).includes(form.muscleGroup ?? "")
        ? validateCatalogExerciseInput({ name, muscleGroup: form.muscleGroup })
        : (!name ? "Dê um nome ao exercício."
          : !(form.muscleGroup ?? "").trim()
            ? "Escolha o grupo muscular do exercício." : null))
      : validateCatalogTechniqueInput({ name, kind: form.kind });
    if (invalid) { setFormMessage(invalid); return; }
    const conflict = catalogNameConflict(list, name, {
      userId, excludeId: item?.id,
      itemLabel: type === "exercise" ? "exercício" : "técnica",
    });
    if (conflict) { setFormMessage(conflict); return; }
    let params: Record<string, unknown> = {};
    if (type === "technique") {
      const built = buildTechniqueParams({
        drops: form.drops, pauseSec: form.pauseSec,
        blockReps: form.blockReps, blockRestSec: form.blockRestSec,
        ladderStepSec: form.ladderStepSec, holdSec: form.holdSec,
      });
      if (built.error) { setFormMessage(built.error); return; }
      params = built.params;
    }
    setSavingForm(true);
    const videos = await resolveFormVideos(item?.videos ?? emptyVideoLinks());
    if (!videos) { setSavingForm(false); return; }
    const visibility: CatalogVisibility = isAdmin && formGlobal
      ? "global" : "personal";
    const base = {
      name,
      description: (form.description ?? "").trim() || null,
      ...videoColumns(videos),
      updated_at: new Date().toISOString(),
    };
    const payload = type === "exercise"
      ? {
        ...base,
        muscle_group: form.muscleGroup,
        subgroup: (form.subgroup ?? "").trim() || null,
        modality: (form.modality ?? "").trim() || null,
      }
      : { ...base, kind: form.kind, params };
    const table = type === "exercise" ? "exercises" : "techniques";
    let savedId = item?.id ?? null;
    if (item) {
      const { error: updateError } = await supabase.from(table)
        .update(isAdmin || item.ownerId === userId
          ? { ...payload, ...(canToggleCatalogGlobal(item, actor) ? { visibility } : {}) }
          : payload)
        .eq("id", item.id);
      if (updateError) {
        setSavingForm(false);
        setFormMessage("Não consegui salvar. Tente de novo.");
        return;
      }
    } else {
      const { data, error: insertError } = await supabase.from(table)
        .insert({ ...payload, owner_id: userId, visibility })
        .select("id").single();
      if (insertError || !data) {
        setSavingForm(false);
        setFormMessage(insertError?.message?.includes("duplicate")
          || insertError?.code === "23505"
          ? "Já existe um item com esse nome. Escolha outro nome."
          : "Não consegui criar. Tente de novo.");
        return;
      }
      savedId = (data as { id: number }).id;
    }
    // Apelidos: substitui o conjunto pelo digitado.
    const aliasTable = type === "exercise" ? "exercise_aliases" : "technique_aliases";
    const aliasKey = type === "exercise" ? "exercise_id" : "technique_id";
    const aliases = parseAliases(form.aliases);
    await supabase.from(aliasTable).delete().eq(aliasKey, savedId);
    if (aliases.length > 0) {
      await supabase.from(aliasTable).insert(
        aliases.map((alias) => ({ [aliasKey]: savedId, alias })));
    }
    setSavingForm(false);
    const savedVisibility = item && !canToggleCatalogGlobal(item, actor)
      ? item.visibility ?? "personal" : visibility;
    if (type === "exercise") {
      const saved: CatalogExercise = {
        id: savedId as number, name, muscleGroup: form.muscleGroup,
        subgroup: (form.subgroup ?? "").trim() || null,
        modality: (form.modality ?? "").trim() || null,
        description: base.description, aliases, videos,
        archived: item?.archived ?? false,
        ownerId: item ? item.ownerId ?? null : userId,
        visibility: savedVisibility,
      };
      setExercises((rows) => item
        ? rows.map((row) => (row.id === saved.id ? saved : row))
        : [...rows, saved].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setEditing(null);
      open({ type: "exercise", item: saved });
    } else {
      const saved: CatalogTechnique = {
        id: savedId as number, name, kind: form.kind,
        description: base.description, params, aliases, videos,
        archived: item?.archived ?? false,
        ownerId: item ? item.ownerId ?? null : userId,
        visibility: savedVisibility,
      };
      setTechniques((rows) => item
        ? rows.map((row) => (row.id === saved.id ? saved : row))
        : [...rows, saved].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setEditing(null);
      open({ type: "technique", item: saved });
    }
    setListMessage(item ? "Alterações salvas." : "Item criado no catálogo.");
  };

  const deleteSelected = async () => {
    if (!selected || !supabase) return;
    const { data, error: rpcError } = await supabase.rpc(
      "delete_or_archive_catalog_item",
      { p_kind: selected.type, p_id: selected.item.id });
    if (rpcError) {
      setListMessage("Não consegui excluir. Tente de novo.");
      return;
    }
    const archived = data === "archived";
    if (selected.type === "exercise") {
      setExercises((rows) => archived
        ? rows.map((row) => row.id === selected.item.id
          ? { ...row, archived: true } : row)
        : rows.filter((row) => row.id !== selected.item.id));
    } else {
      setTechniques((rows) => archived
        ? rows.map((row) => row.id === selected.item.id
          ? { ...row, archived: true } : row)
        : rows.filter((row) => row.id !== selected.item.id));
    }
    setConfirmDelete(false);
    setSelected(null);
    setListMessage(archived
      ? `"${selected.item.name}" estava em uso e foi arquivado: some do catálogo e das buscas, sem quebrar planilhas nem histórico.`
      : `"${selected.item.name}" excluído do catálogo.`);
  };

  const restoreItem = async (
    type: "exercise" | "technique",
    item: CatalogExercise | CatalogTechnique,
  ) => {
    if (!supabase) return;
    const table = type === "exercise" ? "exercises" : "techniques";
    const { error: updateError } = await supabase.from(table)
      .update({ archived: false, updated_at: new Date().toISOString() })
      .eq("id", item.id);
    if (updateError) {
      setListMessage("Não consegui restaurar. Tente de novo.");
      return;
    }
    if (type === "exercise") {
      setExercises((rows) => rows.map((row) =>
        row.id === item.id ? { ...row, archived: false } : row));
    } else {
      setTechniques((rows) => rows.map((row) =>
        row.id === item.id ? { ...row, archived: false } : row));
    }
    setListMessage(`"${item.name}" voltou ao catálogo.`);
  };

  const toggleGlobal = async (next: boolean) => {
    if (!selected || !supabase) return;
    const table = selected.type === "exercise" ? "exercises" : "techniques";
    const visibility: CatalogVisibility = next ? "global" : "personal";
    const { error: updateError } = await supabase.from(table)
      .update({ visibility, updated_at: new Date().toISOString() })
      .eq("id", selected.item.id);
    if (updateError) {
      setListMessage("Não consegui mudar a visibilidade. Tente de novo.");
      return;
    }
    const updated = { ...selected.item, visibility };
    if (selected.type === "exercise") {
      setExercises((rows) => rows.map((row) =>
        row.id === updated.id ? updated as CatalogExercise : row));
      setSelected({ type: "exercise", item: updated as CatalogExercise });
    } else {
      setTechniques((rows) => rows.map((row) =>
        row.id === updated.id ? updated as CatalogTechnique : row));
      setSelected({ type: "technique", item: updated as CatalogTechnique });
    }
  };

  const visibilityBadge = (item: CatalogExercise | CatalogTechnique) => {
    const badgeValue = catalogVisibilityBadge(item, actor);
    return badgeValue
      ? <span className={`badge badge-${badgeValue}`}>{badgeValue}</span>
      : null;
  };

  const badge = (status: VideoStatus) =>
    VIDEO_BADGES[status] ? <span className={`badge badge-${status}`}>{VIDEO_BADGES[status]}</span> : null;

  const detail = selected && (
    <section className="detail" aria-label={`Detalhe de ${selected.item.name}`}>
      <button className="ghost" onClick={() => setSelected(null)}>
        ← Voltar ao catálogo
      </button>
      <div className="detail-title">
        {selected.type === "exercise" && (
          <MuscleIcon group={selected.item.muscleGroup} />
        )}
        <h2>{selected.item.name}</h2>
        {visibilityBadge(selected.item)}
      </div>
      {canEditCatalogItem(selected.item, actor) && (
        <div className="catalog-actions">
          <button className="ghost"
            onClick={() => openForm(selected.type, selected.item)}>
            {selected.type === "exercise" ? "Editar exercício" : "Editar técnica"}
          </button>
          {!confirmDelete ? (
            <button className="ghost danger"
              onClick={() => setConfirmDelete(true)}>
              {selected.type === "exercise" ? "Excluir exercício" : "Excluir técnica"}
            </button>
          ) : (
            <>
              <span className="hint">
                Excluir de verdade, ou arquivar se estiver em uso?
              </span>
              <button className="ghost danger" onClick={deleteSelected}>
                Confirmar exclusão
              </button>
              <button className="ghost" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
            </>
          )}
        </div>
      )}
      {canToggleCatalogGlobal(selected.item, actor) && (
        <div className="switches">
          <label className="switch-row">
            <span>
              Global
              <span className="hint"> — aparece no catálogo de todo mundo</span>
            </span>
            <input type="checkbox"
              aria-label="Global"
              checked={selected.item.visibility === "global"}
              onChange={(event) => void toggleGlobal(event.target.checked)} />
          </label>
        </div>
      )}
      {selected.type === "exercise" ? (
        <>
          {(selected.item.subgroup || selected.item.modality) && (
            <p className="hint">
              {[selected.item.subgroup, selected.item.modality]
                .filter(Boolean).join(" · ")}
            </p>
          )}
          {selected.item.description?.trim() && (
            <p>{selected.item.description}</p>
          )}
        </>
      ) : (
        <>
          <p className="hint">{KIND_LABELS[selected.item.kind] ?? selected.item.kind}</p>
          {selected.item.description?.trim() ? (
            <p>{selected.item.description}</p>
          ) : (
            <p className="missing">⚠️ Esta técnica ainda não tem descrição.</p>
          )}
          {paramsText(selected.item.params) && (
            <p className="hint">Parâmetros padrão: {paramsText(selected.item.params)}</p>
          )}
          <Collapsible title={selected.item.description?.trim() ? "Editar descrição" : "Adicionar descrição"}>
            <label className="video-form">
              Descrição da técnica
              <textarea
                value={descriptionDraft}
                onChange={(event) => setDescriptionDraft(event.target.value)}
                placeholder="Como executar a técnica e como registrar…"
                rows={5}
              />
            </label>
            <button onClick={saveDescription} disabled={savingDescription}>
              {savingDescription ? "Salvando…" : "Salvar descrição"}
            </button>
          </Collapsible>
          {descriptionMessage && <p className="hint">{descriptionMessage}</p>}
        </>
      )}
      {/* Catálogo é só catálogo (29/12/2026): histórico e máximas
          moram na área Histórico, não no detalhe do exercício. */}
      {selected.item.aliases.length > 0 && (
        <p className="hint">Também conhecido como: {selected.item.aliases.join(", ")}</p>
      )}
      <VideoPlayer videos={selected.item.videos} title={selected.item.name} />
      {VIDEO_SOURCES.filter(
        (source) => selected.item.videos[source].status === "review"
          && selected.item.videos[source].url,
      ).map((source) => (
        <p key={source} className="missing">
          ⚠️ Vídeo do {VIDEO_SOURCE_LABELS[source]} marcado para revisar
          {selected.item.videos[source].note
            ? `: ${selected.item.videos[source].note}` : "."}
        </p>
      ))}
      <Collapsible title={availableVideoSources(selected.item.videos).length
        ? "Editar vídeos" : "Adicionar vídeos"}>
        {VIDEO_SOURCES.map((source) => (
          <label key={source} className="video-form">
            <span className="video-form-label">
              <VideoSourceIcon source={source} />
              {VIDEO_SOURCE_LABELS[source]}
              {selected.item.videos[source].status === "review"
                && selected.item.videos[source].url
                ? " · para revisar" : ""}
            </span>
            <input
              aria-label={`URL do vídeo no ${VIDEO_SOURCE_LABELS[source]}`}
              value={videoDrafts[source]}
              onChange={(event) => setVideoDrafts(
                (drafts) => ({ ...drafts, [source]: event.target.value }))}
              placeholder={source === "youtube"
                ? "https://www.youtube.com/watch?v=… ou /shorts/…"
                : source === "tiktok"
                  ? "https://www.tiktok.com/@usuario/video/…"
                  : "https://www.instagram.com/reel/…"}
              inputMode="url"
            />
          </label>
        ))}
        <p className="hint">
          Um link por fonte. Apagar o link remove aquela fonte; link novo
          entra conferido. Shorts, TikTok e Reels tocam verticais.
        </p>
        <button onClick={saveVideo} disabled={saving}>
          {saving ? "Salvando…" : "Salvar vídeos"}
        </button>
      </Collapsible>
      {videoMessage && <p className="hint">{videoMessage}</p>}
    </section>
  );

  const formField = (key: string) => ({
    value: form[key] ?? "",
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const groupOptions = [...new Set([
    ...MUSCLE_GROUPS, ...groups,
    ...(form.muscleGroup ? [form.muscleGroup] : []),
  ])].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const formView = editing && (
    <section className="detail" aria-label={
      editing.item
        ? `Editar ${editing.type === "exercise" ? "exercício" : "técnica"}`
        : `Novo ${editing.type === "exercise" ? "exercício" : "técnica"}`}>
      <button className="ghost" onClick={() => setEditing(null)}>
        ← Voltar
      </button>
      <h2>
        {editing.item
          ? `Editar ${editing.type === "exercise" ? "exercício" : "técnica"}`
          : editing.type === "exercise" ? "Novo exercício" : "Nova técnica"}
      </h2>
      <div className="form">
        <label>Nome
          <input {...formField("name")}
            placeholder={editing.type === "exercise"
              ? "Ex.: Supino Inclinado com Halteres" : "Ex.: Pausa no Pico"}
            autoFocus />
        </label>
        {editing.type === "exercise" ? (
          <>
            <label>Grupo muscular
              <select aria-label="Grupo muscular do exercício"
                value={form.muscleGroup ?? ""}
                onChange={(event) => setForm((current) => ({
                  ...current, muscleGroup: event.target.value }))}>
                <option value="">Escolha o grupo…</option>
                {groupOptions.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            <div className="grid2">
              <label>Subgrupo (opcional)
                <input {...formField("subgroup")} />
              </label>
              <label>Modalidade (opcional)
                <input {...formField("modality")}
                  placeholder="musculação, aeróbio…" />
              </label>
            </div>
          </>
        ) : (
          <>
            <label>Tipo de registro
              <select aria-label="Tipo de registro da técnica"
                value={form.kind ?? "estrutura"}
                onChange={(event) => setForm((current) => ({
                  ...current, kind: event.target.value }))}>
                {TECHNIQUE_KINDS.map((kind) => (
                  <option key={kind.key} value={kind.key}>{kind.label}</option>
                ))}
              </select>
            </label>
            <Collapsible title="Parâmetros padrão (opcional)">
              <div className="grid2">
                <label>Quedas
                  <input type="number" min={1} inputMode="numeric" {...formField("drops")} />
                </label>
                <label>Pausa entre quedas (s)
                  <input type="number" min={0} inputMode="numeric" {...formField("pauseSec")} />
                </label>
                <label>Reps por bloco (Cluster)
                  <input type="number" min={1} inputMode="numeric" {...formField("blockReps")} />
                </label>
                <label>Descanso entre blocos (s)
                  <input type="number" min={0} inputMode="numeric" {...formField("blockRestSec")} />
                </label>
                <label>Segundos por degrau (escada)
                  <input type="number" min={1} inputMode="numeric" {...formField("ladderStepSec")} />
                </label>
                <label>Segurar no pico (s)
                  <input type="number" min={0} inputMode="numeric" {...formField("holdSec")} />
                </label>
              </div>
            </Collapsible>
          </>
        )}
        <label>Descrição (opcional)
          <textarea {...formField("description")} rows={4}
            placeholder={editing.type === "exercise"
              ? "Como executar, cuidados, ajustes…"
              : "Como executar a técnica e como registrar…"} />
        </label>
        <label>Apelidos (opcional, separados por vírgula)
          <input {...formField("aliases")} placeholder="Ex.: testa com barra W" />
        </label>
        <Collapsible title="Vídeos (opcional)">
          {VIDEO_SOURCES.map((source) => (
            <label key={source} className="video-form">
              <span className="video-form-label">
                <VideoSourceIcon source={source} />
                {VIDEO_SOURCE_LABELS[source]}
              </span>
              <input aria-label={`URL do vídeo no ${VIDEO_SOURCE_LABELS[source]}`}
                {...formField(source)} inputMode="url"
                placeholder={source === "youtube"
                  ? "https://www.youtube.com/watch?v=… ou /shorts/…"
                  : source === "tiktok"
                    ? "https://www.tiktok.com/@usuario/video/…"
                    : "https://www.instagram.com/reel/…"} />
            </label>
          ))}
        </Collapsible>
        {isAdmin && (!editing.item || canToggleCatalogGlobal(editing.item, actor)) && (
          <div className="switches">
            <label className="switch-row">
              <span>
                Global
                <span className="hint"> — aparece no catálogo de todo mundo</span>
              </span>
              <input type="checkbox" aria-label="Global"
                checked={formGlobal}
                onChange={(event) => setFormGlobal(event.target.checked)} />
            </label>
          </div>
        )}
        {!isAdmin && !editing.item && (
          <p className="hint">
            Item pessoal: aparece só no seu catálogo, nas suas buscas
            do montador e do exercício extra.
          </p>
        )}
        {formMessage && <p className="missing" role="alert">{formMessage}</p>}
        <button onClick={saveForm} disabled={savingForm}>
          {savingForm ? "Salvando…"
            : editing.type === "exercise" ? "Salvar exercício" : "Salvar técnica"}
        </button>
      </div>
    </section>
  );

  const archivedMine = (tab === "exercises" ? exercises : techniques)
    .filter((item) => item.archived && canEditCatalogItem(item, actor));

  return (
    <main className={embedded ? "embedded" : "catalog"}>
      {editing ? (
        formView
      ) : selected ? (
        detail
      ) : (
        <>
          <div className="tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === "exercises"}
              className={tab === "exercises" ? "tab active" : "tab"}
              onClick={() => setTab("exercises")}
            >
              Exercícios ({exercises.filter((e) => !e.archived).length})
            </button>
            <button
              role="tab"
              aria-selected={tab === "techniques"}
              className={tab === "techniques" ? "tab active" : "tab"}
              onClick={() => setTab("techniques")}
            >
              Técnicas ({techniques.filter((t) => !t.archived).length})
            </button>
          </div>

          <div className="catalog-actions">
            <button onClick={() => openForm(
              tab === "exercises" ? "exercise" : "technique", null)}>
              {tab === "exercises" ? "+ Novo exercício" : "+ Nova técnica"}
            </button>
          </div>
          {listMessage && <p className="hint" role="status">{listMessage}</p>}

          <input
            className="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tab === "exercises" ? "Buscar exercício ou apelido…" : "Buscar técnica ou apelido…"}
            aria-label="Buscar no catálogo"
          />

          {tab === "exercises" && (
            <label className="filter-label">
              Grupo muscular
              <select value={group ?? ""} onChange={(e) => setGroup(e.target.value || null)}>
                <option value="">Todos os grupos</option>
                {groups.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
          )}

          {loading && <p>Carregando o catálogo…</p>}
          {error && <p className="missing">{error}</p>}
          {!loading && !error && tab === "exercises" && (
            <>
              <p className="hint">{visibleExercises.length} exercício(s)</p>
              {visibleExercises.length === 0 && <p>Nenhum exercício encontrado com essa busca.</p>}
              <ul className="items">
                {visibleExercises.map((exercise) => (
                  <li key={exercise.id}>
                    <button className="item item-with-icon" onClick={() => open({ type: "exercise", item: exercise })}>
                      <MuscleIcon group={exercise.muscleGroup} small />
                      <span className="item-text">
                        <span className="item-name">{exercise.name}</span>
                        {exercise.modality && (
                          <span className="hint">{exercise.modality}</span>
                        )}
                        {visibilityBadge(exercise)}
                        {badge(overallVideoStatus(exercise.videos))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!loading && !error && tab === "techniques" && (
            <>
              <p className="hint">{visibleTechniques.length} técnica(s)</p>
              {visibleTechniques.length === 0 && <p>Nenhuma técnica encontrada com essa busca.</p>}
              <ul className="items">
                {visibleTechniques.map((technique) => (
                  <li key={technique.id}>
                    <button className="item" onClick={() => open({ type: "technique", item: technique })}>
                      <span className="item-name">{technique.name}</span>
                      <span className="hint">{KIND_LABELS[technique.kind] ?? technique.kind}</span>
                      {visibilityBadge(technique)}
                      {badge(overallVideoStatus(technique.videos))}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {archivedMine.length > 0 && (
            <Collapsible title={`Arquivados (${archivedMine.length})`}>
              <ul className="items">
                {archivedMine.map((item) => (
                  <li key={item.id} className="row-between">
                    <span>{item.name}</span>
                    <button className="ghost"
                      onClick={() => void restoreItem(
                        tab === "exercises" ? "exercise" : "technique", item)}>
                      Restaurar
                    </button>
                  </li>
                ))}
              </ul>
            </Collapsible>
          )}
        </>
      )}
    </main>
  );
}
