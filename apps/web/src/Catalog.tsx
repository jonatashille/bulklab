import { useEffect, useMemo, useState } from "react";
import {
  filterExercises,
  filterTechniques,
  isValidYoutubeUrl,
  muscleGroups,
  VIDEO_BADGES,
  youtubeEmbedUrl,
  type CatalogExercise,
  type CatalogTechnique,
  type VideoStatus,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { Collapsible } from "./ui";

interface ExerciseRow {
  id: number;
  name: string;
  muscle_group: string;
  subgroup: string | null;
  modality: string | null;
  video_url: string | null;
  video_status: VideoStatus;
  video_note: string | null;
  archived: boolean;
}

interface TechniqueRow {
  id: number;
  name: string;
  kind: string;
  description: string | null;
  params: Record<string, unknown>;
  video_url: string | null;
  video_status: VideoStatus;
  video_note: string | null;
  archived: boolean;
}

const KIND_LABELS: Record<string, string> = {
  estrutura: "estrutura da série",
  execucao: "jeito de executar",
  intensidade: "intensidade",
  prescricao: "prescrição",
  agrupamento: "agrupamento",
  item_proprio: "item próprio do dia",
  validar: "a validar",
};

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
  const [videoDraft, setVideoDraft] = useState("");
  const [videoMessage, setVideoMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [descriptionMessage, setDescriptionMessage] = useState<string | null>(null);
  const [savingDescription, setSavingDescription] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const load = async () => {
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
          videoUrl: row.video_url,
          videoStatus: row.video_status,
          videoNote: row.video_note,
          archived: row.archived,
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
          videoUrl: row.video_url,
          videoStatus: row.video_status,
          videoNote: row.video_note,
          archived: row.archived,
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
    setVideoDraft(next.item.videoUrl ?? "");
    setVideoMessage(null);
    setDescriptionDraft(next.type === "technique" ? next.item.description ?? "" : "");
    setDescriptionMessage(null);
  };

  const saveVideo = async () => {
    if (!selected || !supabase) return;
    const url = videoDraft.trim();
    if (!isValidYoutubeUrl(url)) {
      setVideoMessage("Essa URL não parece ser de um vídeo do YouTube. Confira e tente de novo.");
      return;
    }
    setSaving(true);
    const table = selected.type === "exercise" ? "exercises" : "techniques";
    const { error: updateError } = await supabase
      .from(table)
      .update({ video_url: url, video_status: "ok", video_note: null, updated_at: new Date().toISOString() })
      .eq("id", selected.item.id);
    setSaving(false);
    if (updateError) {
      setVideoMessage("Não consegui salvar o vídeo. Tente de novo.");
      return;
    }
    const updated = { ...selected.item, videoUrl: url, videoStatus: "ok" as VideoStatus, videoNote: null };
    if (selected.type === "exercise") {
      setExercises((list) => list.map((e) => (e.id === updated.id ? (updated as CatalogExercise) : e)));
      setSelected({ type: "exercise", item: updated as CatalogExercise });
    } else {
      setTechniques((list) => list.map((t) => (t.id === updated.id ? (updated as CatalogTechnique) : t)));
      setSelected({ type: "technique", item: updated as CatalogTechnique });
    }
    setVideoMessage("Vídeo salvo.");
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

  const badge = (status: VideoStatus) =>
    VIDEO_BADGES[status] ? <span className={`badge badge-${status}`}>{VIDEO_BADGES[status]}</span> : null;

  const detail = selected && (
    <section className="detail" aria-label={`Detalhe de ${selected.item.name}`}>
      <button className="ghost" onClick={() => setSelected(null)}>
        ← Voltar ao catálogo
      </button>
      <h2>{selected.item.name}</h2>
      {selected.type === "exercise" ? (
        <p className="hint">
          {selected.item.muscleGroup}
          {selected.item.subgroup ? ` · ${selected.item.subgroup}` : ""}
          {selected.item.modality ? ` · ${selected.item.modality}` : ""}
        </p>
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
      {youtubeEmbedUrl(selected.item.videoUrl) ? (
        <div className="video">
          <iframe
            src={youtubeEmbedUrl(selected.item.videoUrl)!}
            title={`Vídeo de ${selected.item.name}`}
            allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
      ) : (
        <p className="missing">⚠️ Ainda sem vídeo confiável para este item.</p>
      )}
      {selected.item.videoStatus === "review" && (
        <p className="missing">⚠️ Vídeo marcado para revisar{selected.item.videoNote ? `: ${selected.item.videoNote}` : "."}</p>
      )}
      <Collapsible title={selected.item.videoUrl ? "Trocar vídeo" : "Adicionar vídeo"}>
        <label className="video-form">
          URL do vídeo no YouTube
          <input
            value={videoDraft}
            onChange={(event) => setVideoDraft(event.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
            inputMode="url"
          />
        </label>
        <button onClick={saveVideo} disabled={saving}>
          {saving ? "Salvando…" : "Salvar vídeo"}
        </button>
      </Collapsible>
      {videoMessage && <p className="hint">{videoMessage}</p>}
    </section>
  );

  return (
    <main className={embedded ? "embedded" : "catalog"}>
      {selected ? (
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
                    <button className="item" onClick={() => open({ type: "exercise", item: exercise })}>
                      <span className="item-name">{exercise.name}</span>
                      <span className="hint">
                        {exercise.muscleGroup}
                        {exercise.modality ? ` · ${exercise.modality}` : ""}
                      </span>
                      {badge(exercise.videoStatus)}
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
                      {badge(technique.videoStatus)}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </main>
  );
}
