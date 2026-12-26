import { useEffect, useRef, useState, type ReactNode } from "react";

export interface MenuAction {
  label: string;
  onClick: () => void;
  danger?: boolean;
}

/** Botão ⋯ que abre as ações secundárias de um item, sem poluir a tela. */
export function ContextMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const toggle = () => {
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const width = Math.min(260, window.innerWidth - 32);
      const menuHeight = actions.length * 46 + 12;
      setPos({
        top: Math.max(16, Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 16)),
        left: Math.max(16, Math.min(rect.right - width, window.innerWidth - width - 16)),
      });
    }
    setOpen(!open);
  };

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (actions.length === 0) return null;
  return (
    <div className="menu-wrap" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="icon-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        ⋯
      </button>
      {open && (
        <div className="menu" role="menu" style={pos ? { top: pos.top, left: pos.left } : undefined}>
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              className={action.danger ? "menu-item danger" : "menu-item"}
              onClick={() => {
                setOpen(false);
                action.onClick();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Seção recolhida: opções avançadas só aparecem depois de um toque. */
export function Collapsible({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="collapsible">
      <button
        type="button"
        className="collapsible-head"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>{title}</span>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="collapsible-body">{children}</div>}
    </div>
  );
}
