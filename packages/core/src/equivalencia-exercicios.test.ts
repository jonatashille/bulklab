import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Equivalência dos exercícios novos das importações (02/01/2027):
// 18 dos 33 cadastros novos apontavam, pelo destino do link do
// vídeo, para exercício já existente no catálogo e são mesclados;
// os 15 restantes têm aula própria e ficam. Este teste trava o
// mapa e garante que todo destino existe no catálogo.
const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20270101000121_equivalencia_exercicios.sql",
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

const mapMatch = migration.match(/v_map constant jsonb := '(\{[^']*\})'/s);
const map = JSON.parse(mapMatch![1]) as Record<string, number>;

// Cadastros novos mantidos: destino do vídeo é aula própria,
// sem equivalente no catálogo.
const mantidos = [
  9002, 9003, 9005, 9006, 9031, 9043, 9044, 9046, 9054, 9055,
  9056, 9057, 9061, 9063, 9091,
];

describe("equivalência de exercícios das importações", () => {
  it("mescla 18 cadastros e mantém os 15 de aula própria", () => {
    expect(Object.keys(map)).toHaveLength(18);
    for (const id of mantidos) {
      expect(map[String(id)]).toBeUndefined();
    }
    // Nenhum destino é um cadastro que também está sendo mesclado,
    // exceto o Encolhimento na Polia (9043), que fica.
    for (const destino of Object.values(map)) {
      expect(map[String(destino)]).toBeUndefined();
    }
  });

  it("todo destino existe no catálogo (ou é cadastro mantido)", () => {
    const exerciseIds = new Set(
      [...catalogSeed.split("insert into public.techniques")[0]
        .matchAll(/^\((\d+), '/gm)].map((m) => Number(m[1])),
    );
    for (const id of mantidos) exerciseIds.add(id);
    for (const [origem, destino] of Object.entries(map)) {
      expect(exerciseIds.has(destino), `${origem} -> ${destino}`)
        .toBe(true);
    }
  });

  it("atualiza itens, payload de seed, apelidos e arquiva o duplicado", () => {
    expect(migration).toContain("update public.plan_items");
    expect(migration).toContain("update public.plan_seed_payload");
    expect(migration).toContain("insert into public.exercise_aliases");
    expect(migration).toContain("set archived = true");
    expect(migration).not.toContain("execution_records");
  });
});
