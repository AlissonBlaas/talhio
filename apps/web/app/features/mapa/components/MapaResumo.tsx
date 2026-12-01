import { MapaBase } from "~/mapa-motor";

import { useMapaDaFazenda } from "../hooks/useMapaDaFazenda";

const nada = () => {};

/** O mapa da fazenda num quadro, para o Início: talhões e máquinas, sem painel. Busca os próprios dados. */
export function MapaResumo() {
  const mapa = useMapaDaFazenda();
  if (mapa.carregando || mapa.erro) return <div className="mapa-resumo mapa-resumo--vazio" />;
  return (
    <div className="mapa-resumo">
      <MapaBase talhoes={mapa.talhoesGeo} maquinas={mapa.maquinasGeo} rastros={mapa.rastrosGeo} limites={mapa.limites} talhaoSelecionadoId={null} aoTocarTalhao={nada} aoTocarMaquina={nada} />
    </div>
  );
}
