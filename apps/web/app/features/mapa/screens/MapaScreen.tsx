import { Fragment } from "react";
import type { StatusMaquina } from "@talhio/shared";
import { Link } from "react-router";

import { SeloDeStatus, oQueFazAgora } from "~/features/maquinas";
import { CartaoDoRegistro } from "~/features/registros";
import { MapaBase } from "~/mapa-motor";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { decimal, diaPorExtenso, hectares, quantos } from "~/shared/lib/formato";
import { useSouAdmin } from "~/shared/lib/sessao";
import { horasMinutos } from "~/shared/lib/tempo";

import { ControlesDoRelevo } from "../components/ControlesDoRelevo";
import { HistoricoDaAgua } from "../components/HistoricoDaAgua";
import { OndeAAguaAparece } from "../components/OndeAAguaAparece";
import { RelevoDosPotreiros } from "../components/RelevoDosPotreiros";
import { metros } from "../hooks/useRelevo";
import { OPERACOES, useMapaDaFazenda } from "../hooks/useMapaDaFazenda";

const ESTADO: Record<StatusMaquina, string> = { trabalhando: "Trabalhando", parada: "Parada", "sem-sinal": "Sem sinal" };
const ESTADOS = Object.keys(ESTADO) as StatusMaquina[];

/**
 * O mapa da fazenda na tela grande, com o que o mapa do aplicativo tem: talhões pintados pelo que já foi feito, o
 * chão coberto do talhão clicado, máquinas (clicar leva até ela), caminho de hoje e filtros. Ao lado, o painel do
 * que está selecionado.
 */
export function MapaScreen() {
  const mapa = useMapaDaFazenda();
  const admin = useSouAdmin();
  if (mapa.carregando) return <Carregando />;
  if (mapa.erro) return <ErroComTentarDeNovo mensagem={mapa.erro.message} aoTentar={mapa.atualizar} />;
  const talhao = mapa.talhaoSelecionado;
  const maquina = mapa.maquinaSelecionada;
  const registro = mapa.registroSelecionado;

  return (
    <section className="tela tela--mapa">
      <aside className="lateral" aria-label="O que aparece no mapa">
        <div>
          <h1>Mapa</h1>
          <p className="apoio">{quantos(mapa.quantosTalhoes, "talhão no mapa", "talhões no mapa")}</p>
        </div>
        {mapa.trabalhando > 0 ? (
          <button type="button" className="botao botao--neutro" onClick={mapa.verAsQueTrabalham}>
            <span className="ponto ponto--trabalhando" /> {mapa.trabalhando} trabalhando · ver no mapa
          </button>
        ) : null}

        {talhao ? (
          <div className="cartao" aria-live="polite">
            <h2>{talhao.nome}</h2>
            <dl className="dados">
              <dt>Área</dt>
              <dd>{hectares(talhao.areaHa)}</dd>
              {talhao.altitude ? (
                <>
                  <dt>Altitude média</dt>
                  <dd>{metros(talhao.altitude.mediaM)}</dd>
                  <dt>Do baixo ao alto</dt>
                  <dd>
                    {decimal(talhao.altitude.minM)} a {metros(talhao.altitude.maxM)}
                  </dd>
                </>
              ) : null}
              {talhao.agua.map(({ rotulo, valor }) => (
                <Fragment key={rotulo}>
                  <dt>{rotulo}</dt>
                  <dd>{valor}</dd>
                </Fragment>
              ))}
              <dt>Grupo</dt>
              <dd>{talhao.grupo ?? "—"}</dd>
              <dt>Onde está</dt>
              <dd>{talhao.onde}</dd>
              <dt>Máquinas agora</dt>
              <dd>{talhao.maquinas.length ? talhao.maquinas.map((m) => m.nome).join(", ") : "Nenhuma"}</dd>
            </dl>
            {talhao.aguaNoTempo ? <HistoricoDaAgua tempo={talhao.aguaNoTempo} /> : null}
            <h3>O que já foi feito</h3>
            {talhao.lendoPassadas ? (
              <p className="apoio">Lendo as passadas…</p>
            ) : talhao.feito.length === 0 ? (
              <p className="apoio">Nenhuma passada guardada neste talhão.</p>
            ) : (
              <ul className="feito">
                {talhao.feito.map((f) => {
                  const operacao = OPERACOES.find((o) => o.valor === f.operacao)!;
                  return (
                    <li key={f.operacao} className={f.oculto ? "feito--oculto" : undefined}>
                      <span className="feito__nome">
                        <span className="ponto" style={{ background: operacao.cor }} /> {operacao.rotulo}
                      </span>
                      <strong>{f.oculto ? "oculto" : f.medido ? `${f.pct}%` : "só o rastro"}</strong>
                      {f.medido ? (
                        <span className="barra">
                          <span style={{ width: `${f.pct}%`, background: operacao.cor }} />
                        </span>
                      ) : null}
                      <span className="nota">última passada em {diaPorExtenso(f.ate.slice(0, 10))}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {talhao.feito.some((f) => !f.medido) ? <p className="nota">"Só o rastro": falta a largura do implemento da máquina para medir a área.</p> : null}
            <p className="nota">É por onde a máquina passou em ritmo de serviço. O Talhio não sabe se o implemento estava baixado.</p>
            <div className="acoes acoes--inicio">
              {admin && (talhao.doApp || talhao.deArquivo) ? (
                <Link to={`/talhoes/${encodeURIComponent(talhao.id)}/editar`} className="botao botao--neutro botao--pequeno">
                  Editar este talhão
                </Link>
              ) : null}
              <button type="button" className="elo" onClick={mapa.fechar}>
                Fechar
              </button>
            </div>
          </div>
        ) : null}

        {maquina ? (
          <div className="cartao" aria-live="polite">
            <div className="cartao__topo">
              <h2 className="cartao__titulo">{maquina.nome}</h2>
              <SeloDeStatus status={maquina.status} />
            </div>
            <p>{oQueFazAgora(maquina)}</p>
            <dl className="dados">
              <dt>Operador</dt>
              <dd>{maquina.operador ?? "—"}</dd>
              <dt>Hoje</dt>
              <dd>{horasMinutos(maquina.horasHoje)}</dd>
              <dt>Área hoje</dt>
              <dd>{hectares(maquina.areaHojeHa)}</dd>
              <dt>Motor</dt>
              <dd>{maquina.motorLigado ? "Ligado" : "Desligado"}</dd>
            </dl>
            {maquina.posicao === null ? <p className="nota">Esta máquina ainda não informou a posição.</p> : null}
            {maquina.larguraImplementoM === null ? <p className="nota">Sem a largura do implemento: informe na tela da máquina para a área sair certa.</p> : null}
            <div className="acoes acoes--inicio">
              <Link to={`/maquinas/${encodeURIComponent(maquina.id)}`} className="botao botao--neutro botao--pequeno">
                Ver máquina
              </Link>
              <button type="button" className="elo" onClick={mapa.fechar}>
                Fechar
              </button>
            </div>
          </div>
        ) : null}

        {registro ? (
          <div aria-live="polite">
            <CartaoDoRegistro registro={registro}>
              <Link to="/registros" className="botao botao--neutro botao--pequeno">
                Todos os registros
              </Link>
              <button type="button" className="elo" onClick={mapa.fechar}>
                Fechar
              </button>
            </CartaoDoRegistro>
          </div>
        ) : null}

        {!talhao && !maquina && !registro ? <p className="apoio">Clique num talhão para ver o que já foi feito nele, numa máquina para ir até ela, ou num ponto vermelho para ler o registro de campo.</p> : null}

        {mapa.relevo.cores ? <RelevoDosPotreiros potreiros={mapa.relevo.ordem} aoEscolher={mapa.irParaTalhoes} /> : null}

        <OndeAAguaAparece onde={mapa.ondeAAguaAparece} aoEscolher={mapa.irParaTalhoes} />

        <details className="filtros-do-mapa">
          <summary>Filtros{mapa.escondido > 0 ? ` · ${mapa.escondido}` : ""}</summary>
          <fieldset className="grupo-de-opcoes">
            <legend>O que já foi feito</legend>
            {OPERACOES.map((o) => (
              <label key={o.valor} className="opcao">
                <input type="checkbox" checked={mapa.filtros.operacoes.has(o.valor)} onChange={() => mapa.alternarOperacao(o.valor)} />
                <span className="ponto" style={{ background: o.cor }} />
                <span>{o.rotulo}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="grupo-de-opcoes">
            <legend>Máquinas</legend>
            {ESTADOS.map((estado) => (
              <label key={estado} className="opcao">
                <input type="checkbox" checked={mapa.filtros.estados.has(estado)} onChange={() => mapa.alternarEstado(estado)} />
                <span className={`ponto ponto--${estado}`} />
                <span>{ESTADO[estado]}</span>
              </label>
            ))}
            <label className="opcao">
              <input type="checkbox" checked={mapa.filtros.caminho} onChange={mapa.alternarCaminho} />
              <span>Caminho de hoje e paradas</span>
            </label>
          </fieldset>
          {mapa.registros.disponivel ? (
            <fieldset className="grupo-de-opcoes">
              <legend>Registros de campo</legend>
              <label className="opcao">
                <input type="checkbox" checked={mapa.filtros.registros} onChange={mapa.alternarRegistros} />
                <span className="ponto ponto--registro" />
                <span>
                  O que foi visto na lavoura
                  <small>{quantos(mapa.registros.quantos, "registro", "registros")}</small>
                </span>
              </label>
            </fieldset>
          ) : null}
          {mapa.grupos.length > 1 ? (
            <fieldset className="grupo-de-opcoes">
              <legend>Grupos de talhões</legend>
              {mapa.grupos.map((g) => (
                <label key={g.nome} className="opcao">
                  <input type="checkbox" checked={!mapa.filtros.grupos.has(g.nome)} onChange={() => mapa.alternarGrupo(g.nome)} />
                  <span>
                    {g.nome || "Sem grupo"}
                    <small>
                      {quantos(g.quantos, "talhão", "talhões")} · {hectares(g.areaHa)}
                    </small>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <p className="nota">As passadas vêm do caminho das máquinas. A John Deere devolve o caminho dos últimos 45 dias; o que o Talhio já leu fica guardado.</p>
        </details>

        <h2>Máquinas</h2>
        {mapa.maquinas.length === 0 ? (
          <p className="apoio">Nenhuma máquina ainda.</p>
        ) : (
          <ul className="lista-de-maquinas">
            {mapa.maquinas.map((m) => (
              <li key={m.id}>
                <button type="button" aria-pressed={mapa.maquinaSelecionadaId === m.id} onClick={() => mapa.selecionarMaquina(m.id)}>
                  <span className={`ponto ponto--${m.status}`} aria-hidden />
                  <span>
                    {m.nome}
                    <small>
                      {ESTADO[m.status]}
                      {m.talhaoNome ? ` · ${m.talhaoNome}` : ""}
                      {m.posicao === null ? " · sem posição" : ""}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="quadro-3d">
        <MapaBase
          talhoes={mapa.talhoesGeo}
          maquinas={mapa.maquinasGeo}
          rastros={mapa.rastrosGeo}
          paradas={mapa.paradasGeo}
          areaFeita={mapa.areaFeitaGeo}
          rotulos={mapa.rotulos}
          limites={mapa.limites}
          foco={mapa.foco}
          talhaoSelecionadoId={mapa.talhaoSelecionadoId}
          maquinaSelecionadaId={mapa.maquinaSelecionadaId}
          aoTocarTalhao={mapa.selecionarTalhao}
          aoTocarMaquina={mapa.selecionarMaquina}
          registros={mapa.registrosGeo}
          registroSelecionadoId={mapa.registroSelecionadoId}
          aoTocarRegistro={mapa.selecionarRegistro}
          relevo={mapa.relevo.noMapa}
        />
        <ControlesDoRelevo relevo={mapa.relevo} />
      </div>
    </section>
  );
}
