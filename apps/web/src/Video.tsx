import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  VIDEO_SOURCE_LABELS,
  availableVideoSources,
  emptyVideoLinks,
  parseVideoUrl,
  videoChoiceMode,
  videoLinksFromLegacy,
  type VideoLinks,
  type VideoSource,
  type VideoStatus,
} from "@bulklab/core";

/**
 * Vídeos de três fontes (29/12/2026): YouTube, TikTok e Instagram,
 * um link por fonte. Player oficial embutido de cada app; Shorts,
 * TikTok e Reels verticais, vídeo normal do YouTube horizontal.
 * Se não tocar embutido (privado, removido, incorporação desligada,
 * offline), o botão "Abrir no app" é a reserva — sempre visível,
 * discreto, sem quebrar a tela.
 */

const statusOf = (value: unknown): VideoStatus =>
  value === "ok" || value === "review" || value === "missing"
    ? value
    : "missing";

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

/** Linha do banco (colunas por fonte) → VideoLinks, com reserva antiga. */
export function videosFromRow(row: Record<string, unknown>): VideoLinks {
  const hasSourceColumns =
    "youtube_video_url" in row || "tiktok_video_url" in row
    || "instagram_video_url" in row;
  if (!hasSourceColumns) {
    return videoLinksFromLegacy(
      textOrNull(row.video_url), statusOf(row.video_status),
      textOrNull(row.video_note));
  }
  const links = emptyVideoLinks();
  for (const source of ["youtube", "tiktok", "instagram"] as VideoSource[]) {
    links[source] = {
      url: textOrNull(row[`${source}_video_url`]),
      status: statusOf(row[`${source}_video_status`]),
      note: textOrNull(row[`${source}_video_note`]),
    };
  }
  // Cache antigo ou linha anterior à migração: o vídeo único era o
  // YouTube. Só entra se a coluna nova ainda estiver vazia.
  if (!links.youtube.url && textOrNull(row.video_url)) {
    links.youtube = {
      url: textOrNull(row.video_url),
      status: statusOf(row.video_status),
      note: textOrNull(row.video_note),
    };
  }
  return links;
}

export function VideoSourceIcon({ source }: { source: VideoSource }) {
  if (source === "youtube") {
    return (
      <span className="video-source-icon youtube" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5.5v13l11-6.5z" />
        </svg>
      </span>
    );
  }
  if (source === "tiktok") {
    return (
      <span className="video-source-icon tiktok" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
          <path d="M16.6 3c.4 2.2 1.8 3.6 4 3.9v3c-1.6 0-3-.5-4-1.3v6.6c0 3.4-2.4 5.8-5.7 5.8A5.6 5.6 0 0 1 5.3 15c0-3.2 2.6-5.7 5.9-5.5v3.1c-1.5-.3-2.8.8-2.8 2.4 0 1.4 1.1 2.5 2.5 2.5 1.5 0 2.6-1.1 2.6-2.8V3h3.1z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="video-source-icon instagram" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="2.2">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

function VideoFrame({ videos, source, title }: {
  videos: VideoLinks;
  source: VideoSource;
  title: string;
}) {
  const url = videos[source].url;
  const parsed = url ? parseVideoUrl(url) : null;
  if (!url || !parsed) return null;
  const label = VIDEO_SOURCE_LABELS[source];
  return (
    <div className="video-player">
      {parsed.embedUrl ? (
        <div className={`video ${parsed.orientation}`}>
          <iframe
            key={parsed.embedUrl}
            src={parsed.embedUrl}
            title={`Vídeo de ${title} no ${label}`}
            allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      ) : (
        <p className="hint">
          Este link do {label} não abre embutido aqui. Abra no app para assistir.
        </p>
      )}
      <a className="video-open" href={parsed.openUrl} target="_blank" rel="noreferrer">
        Abrir no {label} ↗
      </a>
    </div>
  );
}

/**
 * Catálogo: player no topo e as fontes preenchidas logo abaixo;
 * tocar numa fonte troca o player, com a ativa destacada.
 */
export function VideoPlayer({ videos, title }: {
  videos: VideoLinks;
  title: string;
}) {
  const sources = useMemo(() => availableVideoSources(videos), [videos]);
  const [active, setActive] = useState<VideoSource | null>(null);
  const current = active && sources.includes(active) ? active : sources[0] ?? null;

  useEffect(() => {
    setActive(null);
  }, [title]);

  if (!current) {
    return <p className="missing">⚠️ Ainda sem vídeo confiável para este item.</p>;
  }
  return (
    <div className="video-block">
      <VideoFrame videos={videos} source={current} title={title} />
      {sources.length > 1 && (
        <div className="video-sources" role="tablist" aria-label="Fonte do vídeo">
          {sources.map((source) => (
            <button key={source} type="button" role="tab"
              aria-selected={source === current}
              className={source === current ? "video-source active" : "video-source"}
              onClick={() => setActive(source)}>
              <VideoSourceIcon source={source} />
              {VIDEO_SOURCE_LABELS[source]}
              {videos[source].status === "review" && (
                <span className="video-source-review">revisar</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Treino/folha: botão Vídeo. Uma fonte toca direto; duas ou mais
 * abrem o modal "Assistir onde?" com ícone e nome de cada app.
 */
export function VideoButton({ videos, title, label = "▶ Vídeo" }: {
  videos: VideoLinks;
  title: string;
  label?: string;
}) {
  const sources = availableVideoSources(videos);
  const mode = videoChoiceMode(videos);
  const [playing, setPlaying] = useState<VideoSource | null>(null);
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    if (!choosing) return;
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setChoosing(false);
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [choosing]);

  if (mode === "none") return null;

  const toggle = () => {
    if (playing) {
      setPlaying(null);
    } else if (mode === "direct") {
      setPlaying(sources[0]);
    } else {
      setChoosing(true);
    }
  };

  return (
    <span className="video-button-block">
      <button type="button" className="chip video-button"
        aria-label={`${playing ? "Fechar vídeo" : "Vídeo"} de ${title}`}
        onClick={(event) => {
          event.stopPropagation();
          toggle();
        }}>
        {playing ? "Fechar vídeo" : label}
      </button>
      {playing && (
        <span className="video-button-player"
          onClick={(event) => event.stopPropagation()}>
          <VideoFrame videos={videos} source={playing} title={title} />
        </span>
      )}
      {choosing && createPortal(
        <div className="video-choice-overlay" onClick={() => setChoosing(false)}>
          <section className="video-choice-sheet" role="dialog" aria-modal="true"
            aria-label={`Assistir onde? Vídeo de ${title}`}
            onClick={(event) => event.stopPropagation()}>
            <h3>Assistir onde?</h3>
            <p className="hint">
              {title} tem vídeo em {sources.length} fontes.
            </p>
            {sources.map((source) => {
              const parsed = videos[source].url
                ? parseVideoUrl(videos[source].url!)
                : null;
              return (
                <button key={source} type="button" className="video-choice-option"
                  onClick={() => {
                    setPlaying(source);
                    setChoosing(false);
                  }}>
                  <VideoSourceIcon source={source} />
                  <span>
                    {VIDEO_SOURCE_LABELS[source]}
                    <small>
                      {parsed?.orientation === "vertical" ? "vertical" : "horizontal"}
                      {parsed?.embedUrl ? ", dentro do app" : ", abre no app"}
                    </small>
                  </span>
                </button>
              );
            })}
            <button type="button" className="ghost video-choice-cancel"
              onClick={() => setChoosing(false)}>
              Cancelar
            </button>
          </section>
        </div>,
        document.body,
      )}
    </span>
  );
}
