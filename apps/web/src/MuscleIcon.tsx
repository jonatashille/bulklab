import type { CSSProperties } from "react";
import { muscleIconKey, muscleIconPath } from "@bulklab/core";

// Ícone do grupo muscular (30/12/2026, mock aprovado): desenho da
// folha que Jonatas enviou, recortado como máscara alfa
// (/icons/grupos/*.png) e tingido com var(--accent) — verde escuro
// no tema claro, verde menta no escuro, como a logo em traço, sem
// quadrado preto. Decorativo para leitor de tela: o nome do grupo
// vai escrito na linha de baixo do card.
export function MuscleIcon({ group, small = false }: {
  group: string | null | undefined;
  small?: boolean;
}) {
  const key = muscleIconKey(group);
  return (
    <span
      className={small ? "muscle-icon muscle-icon-small" : "muscle-icon"}
      data-muscle-icon={key}
      aria-hidden="true"
      style={{ "--muscle-icon-url": `url(${muscleIconPath(key)})` } as CSSProperties}
    >
      <span className="muscle-icon-mask" />
    </span>
  );
}
