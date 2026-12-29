/**
 * Marca do BulkLab em traço (decisão de Jonatas em 28/12/2026):
 * hexágono e haltere sem o quadrado preto da marca antiga. A cor
 * vem de `currentColor` (classe .logo-mark usa o --accent do tema):
 * verde escuro no claro, verde menta no escuro. O ícone do PWA é a
 * versão escura desta mesma marca (fundo escuro, traço menta).
 */
export function LogoMark({ size = 32, title, className }: {
  size?: number; title?: string; className?: string;
}) {
  return (
    <svg
      className={className ? `logo-mark ${className}` : "logo-mark"}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : "presentation"}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <polygon points="24,3.2 42.2,13.8 42.2,34.2 24,44.8 5.8,34.2 5.8,13.8" />
      <path d="M18.2 24h11.6" />
      <rect x="12.2" y="18.2" width="5.2" height="11.6" rx="1.4" />
      <rect x="30.6" y="18.2" width="5.2" height="11.6" rx="1.4" />
      <path d="M9.6 20.4v7.2M38.4 20.4v7.2" />
    </svg>
  );
}

export function BrandLockup({ size = 32, title }: {
  size?: number; title?: string;
}) {
  return (
    <span className="brand-lockup">
      <LogoMark size={size} title={title} />
      <span className="brand-name">BulkLab</span>
    </span>
  );
}
