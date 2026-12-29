import { SeloDeStatus } from "~/features/maquinas";
import { MapaBase } from "~/mapa-motor";
import { decimal, hectares } from "~/shared/lib/formato";

import { ControlesDoRelevo } from "../components/ControlesDoRelevo";
import { useMapaDoAplicativo } from "../hooks/useMapaDoAplicativo";
import { metros } from "../hooks/useRelevo";

/**
 * O mapa 3D mostrado DENTRO do aplicativo do celular (a biblioteca de mapas de lá não desenha terreno). Não pede login
 * nem fala com a API: aberta num navegador comum, fica vazia.
 */
export function MapaDoAplicativoScreen() {
  const mapa = useMapaDoAplicativo();
  const { talhao, maquina } = mapa;
  return (
    <main className={`mapa-no-aplicativo quadro-3d${talhao || maquina ? " mapa-no-aplicativo--com-ficha" : ""}`}>
      <MapaBase
        talhoes={mapa.talhoesGeo}
        maquinas={mapa.maquinasGeo}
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
      {talhao || maquina ? (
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
