import { dequeueOp, enqueueOp, nextOp, type SyncOp } from "@bulklab/core";
import { supabase } from "./supabase";

// Offline mínimo real: cache local do último estado + fila de mutações
// persistida no aparelho. IDs gerados no cliente e upsert idempotente
// fazem a sincronização não duplicar registros.

const CACHE_KEY = "bulklab-cache-v1";
const QUEUE_KEY = "bulklab-queue-v1";

export function loadCache<T>(): T | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function saveCache(value: unknown): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch {
    // Cache cheio/indisponível não pode travar o treino.
  }
}

export function loadQueue(): SyncOp[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as SyncOp[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: SyncOp[]): void {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // idem cache
  }
}

let queue: SyncOp[] = loadQueue();
let flushing = false;
const listeners = new Set<(pending: number) => void>();

function notify(): void {
  for (const listener of listeners) listener(queue.length);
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

/** Drena a fila em ordem; para no primeiro erro e tenta de novo depois. */
export async function flushQueue(): Promise<void> {
  if (flushing || !supabase || !navigator.onLine) return;
  flushing = true;
  try {
    for (;;) {
      const op = nextOp(queue);
      if (!op) break;
      const { error } =
        op.kind === "upsert"
          ? await supabase.from(op.table).upsert(op.row)
          : await supabase.from(op.table).delete().eq("id", op.row.id as string);
      if (error) break;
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
}
