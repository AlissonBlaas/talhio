/**
 * Símbolo do Talhio, o desenho oficial da logo (o mesmo do aplicativo): quatro passadas curvas, três feitas (linha
 * cheia) e uma por fazer (tracejada). `clara`: para fundo verde.
 */
export function Marca({ clara = false, tamanho = 28 }: { clara?: boolean; tamanho?: number }) {
  const base = clara ? "#FFFFFF" : "#15321F";
  return (
    <span className="marca" aria-label="Talhio">
      <svg width={(tamanho * 136) / 111} height={tamanho} viewBox="12 16 136 111" fill="none" aria-hidden>
        <path d="M18 58 Q66 21 142 23" stroke="#E7B31F" strokeWidth={13} strokeLinecap="round" />
        <path d="M18 84 Q68 48 142 49" stroke="#3F7A2C" strokeWidth={13} strokeLinecap="round" />
        <path d="M18 110 Q69 75 142 75" stroke={base} strokeWidth={13} strokeLinecap="round" />
        <path d="M41 121 Q86 96 142 100" stroke={base} strokeWidth={11} strokeLinecap="round" strokeDasharray="12 14" />
      </svg>
      <span style={{ color: clara ? "#F1F2EC" : "#15321F" }}>Talhio</span>
    </span>
  );
}
