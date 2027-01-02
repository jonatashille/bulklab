import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Protocol Mass completo (01/01/2027): a migração preenche o modelo
// seed-13 que existia listado sem planilha. Este teste trava as
// contagens e garante que todo exercício/técnica referenciado existe
// no catálogo (seed + os 6 cadastros novos da própria migração).
const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20270101000001_protocol_mass.sql",
    import.meta.url,
  ),
  "utf8",
);
const catalogSeed = readFileSync(
  new URL(
    "../../../supabase/migrations/20251226000002_catalog_seed.sql",
    import.meta.url,
  ),
  "utf8",
);

interface SeedItem {
  e: number;
  d: string;
  s: number;
  r: string;
  t: [number, string, number | null, Record<string, unknown>, number][];
}
interface SeedPlan {
  k: string;
  n: string;
  a: string;
  w: { n: number; d: { k: string; i: SeedItem[] }[] }[];
}

const payloadMatch = migration.match(/\$pm\$(\{.*?\})\$pm\$::jsonb/s);
const plan = JSON.parse(payloadMatch![1]) as SeedPlan;

describe("seed do Protocol Mass", () => {
  it("tem 12 semanas, 72 dias e 591 itens prescritos", () => {
    expect(plan.k).toBe("seed-13");
    expect(plan.n).toBe("Protocol Mass");
    expect(plan.a).toBe("available");
    expect(plan.w).toHaveLength(12);
    expect(plan.w.map((w) => w.n)).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const days = plan.w.flatMap((w) => w.d);
    expect(days).toHaveLength(72);
    expect(days.every((d) => d.i.length > 0)).toBe(true);
    expect(days.reduce((sum, d) => sum + d.i.length, 0)).toBe(591);
  });

  it("referencia só exercícios e técnicas do catálogo", () => {
    const exerciseIds = new Set(
      [...catalogSeed.matchAll(/^\((\d+), '/gm)].map((m) => Number(m[1])),
    );
    for (const id of [9001, 9002, 9003, 9004, 9005, 9006]) {
      exerciseIds.add(id);
      expect(migration).toContain(`(${id}, '`);
    }
    const techniqueIds = new Set(
      [...catalogSeed.split("insert into public.techniques")[1]
        .matchAll(/^\((\d+), '/gm)].map((m) => Number(m[1])),
    );
    for (const week of plan.w) {
      for (const day of week.d) {
        for (const item of day.i) {
          expect(exerciseIds.has(item.e), item.d).toBe(true);
          expect(item.s).toBeGreaterThanOrEqual(1);
          expect(item.r).not.toBe("");
          for (const tech of item.t) {
            expect(techniqueIds.has(tech[0]), item.d).toBe(true);
          }
        }
      }
    }
  });

  it("preenche só o modelo vazio e atualiza o payload de seed", () => {
    expect(migration).toContain("p.seed_key = 'seed-13'");
    expect(migration).toContain(
      "not exists (select 1 from public.plan_weeks w where w.plan_id = p.id)");
    expect(migration).toContain("update public.plan_seed_payload");
    expect(migration).toContain("availability = 'available'");
  });
});
