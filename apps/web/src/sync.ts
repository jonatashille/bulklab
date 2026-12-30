import {
  dequeueOp, enqueueOp, orderSyncOps, syncErrorMessage,
  syncOpDependsOn, type SyncOp,
} from "@bulklab/core";
import { supabase } from "./supabase";

// Offline mínimo real: cache local do último estado + fila de mutações
// persistida no aparelho. IDs gerados no cliente e upsert idempotente
// fazem a sincronização não duplicar registros.
//
// Gestão de planilhas (28/12/2026): cache e fila são do dono. Sem
// isso, trocar de conta no mesmo aparelho podia abrir o treino da
// conta anterior, e uma fila antiga podia tentar sincronizar na
// conta nova. A fila também é ordenada para pausar a execução atual
// antes de ativar outra — ativar primeiro batia no índice único do
// banco, a fila travava no primeiro erro e o servidor continuava
// com a planilha antiga enquanto o cache mostrava a nova.

const CACHE_KEY = "bulklab-cache-v1";
const QUEUE_KEY = "bulklab-queue-v1";

let syncOwnerId: string | null = null;

export function loadCache<T>(): T | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Cache só vale para o dono dele; de outra conta, é como se não existisse. */
export function loadCacheForOwner<T extends { ownerId?: string }>(
  ownerId: string,
): T | null {
  if (!ownerId) return null;
  const cache = loadCache<T>();
  return cache?.ownerId === ownerId ? cache : null;
}

export function saveCache(value: unknown): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch {
    // Cache cheio/indisponível não pode travar o treino.
  }
}

/**
 * Atualiza campos do cache sem apagar o resto (ex.: Planilhas muda a
 * execução em uso e o Treino não pode reabrir com o cache velho).
 * Só mexe se o cache for do mesmo dono.
 */
export function patchCache(
  ownerId: string,
  patch: Record<string, unknown>,
): void {
  if (!ownerId) return;
  const cache = loadCache<Record<string, unknown>>();
  if (!cache || cache.ownerId !== ownerId) return;
  saveCache({ ...cache, ...patch });
}

function queueKey(): string {
  return syncOwnerId ? `${QUEUE_KEY}:${syncOwnerId}` : QUEUE_KEY;
}

function readQueue(key: string): SyncOp[] {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? orderSyncOps(JSON.parse(raw) as SyncOp[]) : [];
  } catch {
    return [];
  }
}

export function loadQueue(): SyncOp[] {
  return readQueue(queueKey());
}

function saveQueue(queue: SyncOp[]): void {
  try {
    window.localStorage.setItem(queueKey(), JSON.stringify(queue));
  } catch {
    // idem cache
  }
}

let queue: SyncOp[] = [];
let flushing = false;
let lastSyncError: string | null = null;
const listeners = new Set<(pending: number) => void>();

/** Último erro de sincronização, para a tela avisar em vez de calar. */
export function syncError(): string | null {
  return lastSyncError;
}

function notify(): void {
  for (const listener of listeners) listener(queue.length);
}

/**
 * Define o dono da fila ao entrar/sair. A fila legada (sem dono) só
 * migra se o cache do aparelho for dessa mesma conta; senão fica
 * guardada sem sincronizar na conta errada.
 */
export function setSyncOwner(ownerId: string | null): void {
  if (syncOwnerId === ownerId) return;
  syncOwnerId = ownerId;
  queue = [];
  if (ownerId) {
    queue = readQueue(queueKey());
    if (queue.length === 0) {
      const cache = loadCache<{ ownerId?: string }>();
      if (cache?.ownerId === ownerId) {
        const legacy = readQueue(QUEUE_KEY);
        if (legacy.length > 0) {
          queue = legacy;
          saveQueue(queue);
          try { window.localStorage.removeItem(QUEUE_KEY); } catch { /* ok */ }
        }
      }
    }
  }
  notify();
  if (ownerId) void flushQueue();
}

export function onQueueChange(listener: (pending: number) => void): () => void {
  listeners.add(listener);
  listener(queue.length);
  return () => listeners.delete(listener);
}

export function pendingCount(): number {
  return queue.length;
}

export function queueMutation(
  table: string,
  kind: "upsert" | "delete",
  row: Record<string, unknown>,
): void {
  queue = enqueueOp(queue, {
    id: crypto.randomUUID(),
    table,
    kind,
    row,
    queuedAt: Date.now(),
  });
  saveQueue(queue);
  notify();
  void flushQueue();
}

/**
 * Drena a fila em ordem segura (pai antes do filho). Operação
 * recusada pelo servidor fica isolada nesta passada: continua na
 * fila, guardada no aparelho, e as seguintes que não dependem dela
 * sobem mesmo assim — uma operação inválida não trava o resto para
 * sempre (incidente de 30/12/2026: 17 alterações presas atrás de
 * um registro cuja FK ainda não existia no servidor). Na próxima
 * volta ao app a recusada tenta de novo, já reordenada.
 */
export async function flushQueue(): Promise<void> {
  if (flushing || !supabase || !navigator.onLine || !syncOwnerId) return;
  flushing = true;
  try {
    queue = orderSyncOps(queue);
    const refused = new Set<string>();
    for (;;) {
      const op = orderSyncOps(queue).find((q) =>
        !refused.has(q.id)
        && !queue.some((p) => refused.has(p.id) && syncOpDependsOn(q, p)));
      if (!op) break;
      // Ativar uma execução com outra ativa no servidor (mudou em
      // outro aparelho, ou a pausa ficou para trás): pausa a outra
      // primeiro, na mesma sincronização. Sem isso o índice único
      // recusava o upsert e a fila inteira travava atrás dele.
      if (
        op.kind === "upsert" && op.table === "executions"
        && op.row.status === "active" && typeof op.row.id === "string"
      ) {
        const { error: pauseError } = await supabase
          .from("executions")
          .update({ status: "paused", updated_at: new Date().toISOString() })
          .eq("owner_id", syncOwnerId)
          .eq("status", "active")
          .neq("id", op.row.id);
        if (pauseError) {
          lastSyncError = syncErrorMessage(pauseError.message);
          refused.add(op.id);
          notify();
          continue;
        }
      }
      const { error } =
        op.kind === "upsert"
          ? await supabase.from(op.table).upsert(op.row)
          : await supabase.from(op.table).delete().eq("id", op.row.id as string);
      if (error) {
        // Erro não pode ser silencioso nem travar o resto: a
        // operação fica guardada no aparelho, o aviso mostra o
        // motivo legível e as seguintes independentes sobem.
        // Sem rede, para a passada inteira.
        lastSyncError = syncErrorMessage(error.message);
        refused.add(op.id);
        notify();
        if (!navigator.onLine
          || /failed to fetch|network/i.test(error.message)) break;
        continue;
      }
      if (refused.size === 0) lastSyncError = null;
      queue = dequeueOp(queue, op.id);
      saveQueue(queue);
      notify();
    }
  } catch {
    // Sem rede: a fila fica persistida para a próxima tentativa.
  } finally {
    flushing = false;
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushQueue());
  // Voltar ao app tenta drenar de novo: fila travada por erro do
  // servidor se recupera sozinha quando a causa é corrigida.
  window.addEventListener("focus", () => void flushQueue());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flushQueue();
  });
}
