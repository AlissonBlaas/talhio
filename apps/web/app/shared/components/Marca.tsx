/** O símbolo do Talhio: as passadas (cheia = feito, tracejada = falta) e o nome. */
export function Marca({ clara = false }: { clara?: boolean }) {
  const cor = clara ? "#F1F2EC" : "#15321F";
  return (
    <span className="marca" aria-label="Talhio">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
        <path d="M5 9h22M5 16h22" stroke={cor} strokeWidth="3.2" strokeLinecap="round" />
        <path d="M5 23h22" stroke="#E7B31F" strokeWidth="3.2" strokeLinecap="round" strokeDasharray="5 5" />
      </svg>
      <span style={{ color: cor }}>Talhio</span>
    </span>
  );
}
