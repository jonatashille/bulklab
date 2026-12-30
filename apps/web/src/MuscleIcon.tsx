import type { CSSProperties } from "react";
import { muscleIconKey, muscleIconPath } from "@bulklab/core";

// Ícone do grupo muscular (30/12/2026, mock aprovado): desenho da
// folha que Jonatas enviou, recortado como máscara alfa
// (/icons/grupos/*.png) e tingido com var(--accent) — verde escuro
// no tema claro, verde menta no escuro, como a logo em traço, sem
// quadrado preto. O nome do grupo vai em negrito logo abaixo do
// ícone, na coluna dele (ajuste pedido por Jonatas em 30/12/2026),
// e não mais no começo da descrição do card. O desenho é
// decorativo para leitor de tela; o grupo é lido uma vez só, no
// rótulo abaixo do ícone.
export function MuscleIcon({ group, small = false }: {
  group: string | null | undefined;
  small?: boolean;
}) {
  const key = muscleIconKey(group);
  const label = group?.trim();
  return (
    <span className={small ? "muscle-icon-wrap muscle-icon-wrap-small" : "muscle-icon-wrap"}>
      <span
        className={small ? "muscle-icon muscle-icon-small" : "muscle-icon"}
        data-muscle-icon={key}
        aria-hidden="true"
        style={{ "--muscle-icon-url": `url(${muscleIconPath(key)})` } as CSSProperties}
      >
        <span className="muscle-icon-mask" />
      </span>
      {label && <span className="muscle-icon-label">{label}</span>}
    </span>
  );
}
