import type { CSSProperties } from "react";
import { useSearchParams } from "react-router";

import { SeloDeStatus } from "~/features/maquinas";
import { MapaBase } from "~/mapa-motor";
import { decimal, hectares } from "~/shared/lib/formato";

import { ControlesDoRelevo } from "../components/ControlesDoRelevo";
import { useMapaDoAplicativo } from "../hooks/useMapaDoAplicativo";
import { metros } from "../hooks/useRelevo";

/**
 * O mapa 3D mostrado DENTRO do aplicativo do celular (a biblioteca de mapas de lá não desenha terreno). Não pede login
 * nem fala com a API: aberta num navegador comum, fica vazia. A ficha do que foi tocado é a do aplicativo, por cima da
 * página; a daqui só aparece nos aplicativos que ainda não a mostram.
 */
export function MapaDoAplicativoScreen() {
  const mapa = useMapaDoAplicativo();
  const { talhao, maquina } = mapa;
  // `?topo=30`: quantos pontos do alto da página ficam debaixo do cabeçalho arredondado do aplicativo (os antigos não mandam).
  const [busca] = useSearchParams();
  const topo = Math.min(80, Math.max(0, Number(busca.get("topo")) || 0));
  return (
    <main className={`mapa-no-aplicativo quadro-3d${talhao || maquina ? " mapa-no-aplicativo--com-ficha" : ""}`} style={{ "--topo-coberto": `${topo}px` } as CSSProperties}>
      <MapaBase
        talhoes={mapa.talhoesGeo}
        maquinas={mapa.maquinasGeo}
        areaFeita={mapa.areaFeitaGeo}
        rotulos={mapa.rotulos}
        limites={mapa.limites}
        foco={mapa.foco}
        talhaoSelecionadoId={talhao?.id ?? null}
        maquinaSelecionadaId={maquina?.id ?? null}
        aoTocarTalhao={mapa.selecionarTalhao}
        aoTocarMaquina={mapa.selecionarMaquina}
        relevo={mapa.relevo.noMapa}
      />
      {mapa.esperando ? null : <ControlesDoRelevo relevo={mapa.relevo} noCelular />}
      {(talhao || maquina) && !mapa.fichaNoAplicativo ? (
        <div className="ficha-no-aplicativo" aria-live="polite">
          <div>
            <h2>{(talhao ?? maquina)!.nome}</h2>
            {talhao ? (
              <p>
                {hectares(talhao.areaHa)}
                {talhao.altitude ? `. Altitude média ${metros(talhao.altitude.mediaM)}, de ${decimal(talhao.altitude.minM)} a ${metros(talhao.altitude.maxM)}` : ""}
              </p>
            ) : (
              <SeloDeStatus status={maquina!.status} />
            )}
          </div>
          <button type="button" className="elo" onClick={mapa.fechar}>
            Fechar
          </button>
        </div>
      ) : null}
    </main>
  );
}
