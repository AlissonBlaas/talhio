import { CORES_DO_RELEVO, CREDITO_DO_RELEVO } from "@talhio/shared";

import type { RelevoDaTela } from "../hooks/useRelevo";
import { LegendaDaAgua } from "./LegendaDaAgua";

const DEGRADE = `linear-gradient(90deg, ${CORES_DO_RELEVO.map((c) => `rgb(${c.join(",")})`).join(", ")})`;

/** Por cima do mapa: 2D ou 3D, as camadas de relevo e de água e, com algum ligado, a legenda, a imagem e o PDF (no aplicativo o PDF fica no topo da tela dele). */
export function ControlesDoRelevo({ relevo, noCelular = false }: { relevo: RelevoDaTela; noCelular?: boolean }) {
  return (
    <>
      <div className="mapa-botoes">
        <div className="mapa-botoes__par" role="group" aria-label="Como ver o mapa">
          <button type="button" aria-pressed={!relevo.tresD} onClick={() => relevo.alternar3D(false)}>
            2D
          </button>
          <button type="button" aria-pressed={relevo.tresD} onClick={() => relevo.alternar3D(true)}>
            3D
          </button>
        </div>
        <button type="button" className="mapa-botoes__um" aria-pressed={relevo.cores} onClick={relevo.alternarCores}>
          Relevo
        </button>
        {relevo.agua.disponivel ? (
          <button type="button" className="mapa-botoes__um" aria-pressed={relevo.agua.ligada} onClick={relevo.alternarAgua}>
            Água
          </button>
        ) : null}
      </div>

      {relevo.ligado ? (
        <div className="legenda-do-relevo" aria-live="polite">
          {relevo.lendo ? <p>Lendo o relevo da fazenda…</p> : null}
          {relevo.erro ? (
            <p>
              {relevo.erro.message}{" "}
              <button type="button" className="elo" onClick={relevo.tentarDeNovo}>
                Tentar de novo
              </button>
            </p>
          ) : null}
          {relevo.vazio ? <p>Desenhe ou importe um talhão para ver o relevo.</p> : null}
          {relevo.noMapa && relevo.cores && relevo.escala ? (
            <div>
              <span className="legenda-do-relevo__barra" style={{ background: DEGRADE }} />
              <span className="legenda-do-relevo__pontas">
                <span>Baixo, {relevo.escala.baixoM} m</span>
                <span>Alto, {relevo.escala.altoM} m</span>
              </span>
            </div>
          ) : null}
          {relevo.agua.ligada && !relevo.vazio ? <LegendaDaAgua agua={relevo.agua} /> : null}
          {relevo.noMapa && relevo.tresD && relevo.sugerido > 1 ? (
            <div className="legenda-do-relevo__linha">
              <span>Altura do terreno</span>
              <div className="mapa-botoes__par" role="group" aria-label="Altura do terreno">
                <button type="button" aria-pressed={relevo.tamanhoReal} onClick={() => relevo.mudarTamanho(true)}>
                  Real
                </button>
                <button type="button" aria-pressed={!relevo.tamanhoReal} onClick={() => relevo.mudarTamanho(false)}>
                  {relevo.sugerido}×
                </button>
              </div>
            </div>
          ) : null}
          {relevo.noMapa && relevo.tresD && !(noCelular && relevo.agua.ligada) ? <p className="nota">{noCelular ? "Use dois dedos para girar e inclinar." : "Arraste com o botão direito para girar e inclinar."}</p> : null}
          {relevo.noMapa ? (
            <>
              {noCelular ? null : (
                <button type="button" className="botao botao--principal botao--pequeno" disabled={relevo.baixandoPdf} onClick={relevo.baixarPdf}>
                  {relevo.baixandoPdf ? "Montando o PDF…" : "PDF do relevo e da água"}
                </button>
              )}
              {relevo.erroDoPdf ? <p>{relevo.erroDoPdf.message}</p> : null}
              {relevo.agua.ligada ? null : (
                <button type="button" className="botao botao--neutro botao--pequeno" disabled={relevo.montandoImagem} onClick={relevo.baixarImagem}>
                  {relevo.montandoImagem ? "Montando a imagem…" : noCelular ? "Compartilhar imagem" : "Baixar imagem"}
                </button>
              )}
              {relevo.erroDaImagem ? <p>Não foi possível montar a imagem. Tente de novo.</p> : null}
            </>
          ) : null}
          {relevo.noMapa && !relevo.agua.ligada ? (
            <details className="legenda-do-relevo__sobre">
              <summary>Sobre o relevo</summary>
              <p className="nota">Um ponto a cada 30 m, com erro de alguns metros. Serve para comparar talhões, não para nivelar. Mato fechado conta como terreno.</p>
              <p className="nota">{CREDITO_DO_RELEVO}.</p>
            </details>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
