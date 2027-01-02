import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Protocol Woman, Start e Black completos (01/01/2027): a migração
// cria os três como modelos globais do dono e os acrescenta ao
// payload de seed. Este teste trava as contagens e garante que todo
// exercício/técnica referenciado existe no catálogo.
const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20270101000011_protocol_woman.sql",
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

const payloadMatch = migration.match(/\$pw\$(\[.*?\])\$pw\$::jsonb/s);
const plans = JSON.parse(payloadMatch![1]) as SeedPlan[];

describe("seed dos Protocol Woman", () => {
  it("tem os três modelos com 12 semanas e contagens fechadas", () => {
    expect(plans.map((p) => [p.k, p.n])).toEqual([
      ["protocol-woman", "Protocol Woman"],
      ["protocol-woman-start", "Protocol Woman: Start"],
      ["protocol-woman-black", "Protocol Woman: Black"],
    ]);
    const expected: Record<string, [number, number]> = {
      "protocol-woman": [69, 462],
      "protocol-woman-start": [59, 331],
      "protocol-woman-black": [72, 596],
    };
    for (const plan of plans) {
      expect(plan.a).toBe("available");
      expect(plan.w).toHaveLength(12);
      expect(plan.w.map((w) => w.n)).toEqual(
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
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
    // Cadastros novos do Protocol Mass, já no catálogo.
    for (const id of [9001, 9002, 9003, 9004, 9005, 9006]) {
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
