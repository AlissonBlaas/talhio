/**
 * O painel web, como ele é: captura de verdade da tela Início de `apps/web` com a fazenda de demonstração
 * (API local + `pnpm web`, 1440x900). Para atualizar, troque `public/painel-inicio.webp`.
 */
export function Navegador() {
  return (
    <div className="navegador">
      <div className="navegador-barra" aria-hidden="true">
        <i />
        <i />
        <i />
        <span />
      </div>
      <img src="/painel-inicio.webp" width={1600} height={1000} alt="Painel do Talhio no navegador, na tela Início: máquinas trabalhando, paradas e sem sinal, o mapa da fazenda, o relatório de hoje e a escala, com dados de demonstração" loading="lazy" decoding="async" />
    </div>
  );
}
