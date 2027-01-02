import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Muscular Base e Muscular Base Woman completos (01/01/2027): a
// migração cria os oito modelos globais do dono (um por frequência,
// 22 semanas expandindo os 4 ciclos) e os acrescenta ao payload de
// seed. Este teste trava as contagens e garante que todo
// exercício/técnica referenciado existe no catálogo.
const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20270101000061_muscular_base.sql",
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

const payloadMatch = migration.match(/\$mb\$(\[.*?\])\$mb\$::jsonb/s);
const plans = JSON.parse(payloadMatch![1]) as SeedPlan[];

describe("seed do Muscular Base", () => {
  it("tem os oito modelos com 22 semanas e contagens fechadas", () => {
    expect(plans.map((p) => [p.k, p.n])).toEqual([
      ["muscular-base-3x", "Muscular Base 3x"],
      ["muscular-base-4x", "Muscular Base 4x"],
      ["muscular-base-5x", "Muscular Base 5x"],
      ["muscular-base-6x", "Muscular Base 6x"],
      ["muscular-base-woman-3x", "Muscular Base Woman 3x"],
      ["muscular-base-woman-4x", "Muscular Base Woman 4x"],
      ["muscular-base-woman-5x", "Muscular Base Woman 5x"],
      ["muscular-base-woman-6x", "Muscular Base Woman 6x"],
    ]);
    const expected: Record<string, [number, number]> = {
      "muscular-base-3x": [66, 462],
      "muscular-base-4x": [88, 584],
      "muscular-base-5x": [110, 612],
      "muscular-base-6x": [132, 852],
      "muscular-base-woman-3x": [66, 462],
      "muscular-base-woman-4x": [88, 562],
      "muscular-base-woman-5x": [110, 678],
      "muscular-base-woman-6x": [132, 788],
    };
    for (const plan of plans) {
      expect(plan.a).toBe("available");
      expect(plan.w).toHaveLength(22);
      expect(plan.w.map((w) => w.n)).toEqual(
        Array.from({ length: 22 }, (_, i) => i + 1));
      const days = plan.w.flatMap((w) => w.d);
      expect(days).toHaveLength(expected[plan.k][0]);
      expect(days.every((d) => d.i.length > 0)).toBe(true);
      expect(days.reduce((sum, d) => sum + d.i.length, 0))
        .toBe(expected[plan.k][1]);
    }
  });

  it("referencia só exercícios e técnicas do catálogo", () => {
    const exerciseIds = new Set(
      [...catalogSeed.split("insert into public.techniques")[0]
        .matchAll(/^\((\d+), '/gm)].map((m) => Number(m[1])),
    );
    // Cadastros novos das importações anteriores e desta.
    for (const id of [9001, 9002, 9003, 9004, 9005, 9006, 9021,
      9031, 9032, 9033, 9034, 9041,
      9051, 9052, 9053, 9054, 9055, 9056, 9057, 9058, 9059, 9060,
      9061, 9062, 9063, 9071]) {
      exerciseIds.add(id);
    }
    const techniqueIds = new Set(
      [...catalogSeed.split("insert into public.techniques")[1]
        .matchAll(/^\((\d+), '/gm)].map((m) => Number(m[1])),
    );
    for (const plan of plans) {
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
    }
  });

  it("cria só os modelos que faltam e atualiza o payload de seed", () => {
    expect(migration).toContain("seed_key = v_plan ->> 'k'");
    expect(migration).toContain("'model', false, false");
    expect(migration).toContain("'global', v_author");
    expect(migration).toContain("update public.plan_seed_payload");
  });
});
