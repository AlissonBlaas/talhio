import type { Periodo, Relatorio } from "@talhio/shared";
import { useState } from "react";

import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { decimal, diaPorExtenso, hectares, hoje, horas, litros, reais, somarDias } from "~/shared/lib/formato";

import { useArquivosDoRelatorio, useRelatorio } from "../hooks/useRelatorio";

const PERIODOS: { valor: Exclude<Periodo, "intervalo">; rotulo: string; passo: number }[] = [
  { valor: "dia", rotulo: "Dia", passo: 1 },
  { valor: "semana", rotulo: "7 dias", passo: 7 },
  { valor: "mes", rotulo: "Mês", passo: 30 },
];
/** A planilha de diesel aceita até 62 dias. */
const DIAS_DA_PLANILHA = 62;
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000) + 1;
const duracao = (minutos: number) => (minutos < 60 ? `${Math.round(minutos)} min` : `${Math.floor(minutos / 60)} h ${String(Math.round(minutos % 60)).padStart(2, "0")}`);

/** Variação contra o período anterior ("+12%"), ou nada quando não dá para comparar. */
function contraAntes(valor: number | null, anterior: number | null): string | null {
  if (valor === null || anterior === null || anterior === 0) return null;
  const pct = Math.round(((valor - anterior) / anterior) * 100);
  return `${pct > 0 ? "+" : ""}${pct}% contra o período anterior`;
}

/**
 * O relatório da fazenda na tela grande: os números do período, o que vale olhar primeiro, cada máquina numa tabela
 * e os arquivos para baixar (PDF e planilha de diesel). Toda conta vem pronta do servidor; a tela só mostra.
 */
export function RelatoriosScreen() {
  const [periodo, setPeriodo] = useState<Exclude<Periodo, "intervalo">>("semana");
  const [data, setData] = useState<string | null>(null);
  const { relatorio, carregando, trocando, buscando, erro, atualizar } = useRelatorio(periodo, data);
  const arquivos = useArquivosDoRelatorio(periodo, data);
  const passo = PERIODOS.find((p) => p.valor === periodo)!.passo;
  const fim = data ?? hoje();
  const andar = (sentido: 1 | -1) => {
    const novo = somarDias(fim, sentido * passo);
    setData(novo >= hoje() ? null : novo);
  };

  return (
    <section className="tela">
      <header className="tela__topo">
        <div>
          <h1>Relatórios</h1>
          <p className="apoio">{relatorio ? (relatorio.inicio === relatorio.fim ? diaPorExtenso(relatorio.inicio) : `${diaPorExtenso(relatorio.inicio)} a ${diaPorExtenso(relatorio.fim)}`) : " "}</p>
        </div>
        <div className="acoes">
          <button type="button" className="botao botao--neutro" disabled={!relatorio || buscando || arquivos.baixandoPlanilha || diasEntre(relatorio.inicio, relatorio.fim) > DIAS_DA_PLANILHA} onClick={() => relatorio && arquivos.baixarPlanilha({ de: relatorio.inicio, ate: relatorio.fim })}>
            {arquivos.baixandoPlanilha ? "Gerando…" : "Planilha de diesel"}
          </button>
          <button type="button" className="botao botao--principal" disabled={!relatorio || buscando || arquivos.baixandoPdf} onClick={arquivos.baixarPdf}>
            {arquivos.baixandoPdf ? "Gerando…" : "Baixar PDF"}
          </button>
        </div>
      </header>

      <div className="filtros">
        <div className="segmentos" role="tablist" aria-label="Período">
          {PERIODOS.map((p) => (
            <button
              key={p.valor}
              type="button"
              role="tab"
              aria-selected={periodo === p.valor}
              className={periodo === p.valor ? "segmento segmento--ativo" : "segmento"}
              onClick={() => {
                setPeriodo(p.valor);
                setData(null);
              }}>
              {p.rotulo}
            </button>
          ))}
        </div>
        <button type="button" className="botao botao--neutro" aria-label="Período anterior" onClick={() => andar(-1)}>
          ‹
        </button>
        <button type="button" className="botao botao--neutro" aria-label="Período seguinte" disabled={data === null} onClick={() => andar(1)}>
          ›
        </button>
        {data !== null ? (
          <button type="button" className="elo" onClick={() => setData(null)}>
            Ir para hoje
          </button>
        ) : null}
        {buscando && relatorio ? <span className="filtros__conta">Atualizando…</span> : null}
      </div>

      {arquivos.erro ? (
        <p className="erro" role="alert">
          {arquivos.erro.message}
        </p>
      ) : null}

      {carregando ? <Carregando texto="Montando o relatório…" /> : erro || !relatorio ? <ErroComTentarDeNovo mensagem={erro?.message ?? "Não consegui montar o relatório."} aoTentar={atualizar} /> : <Conteudo relatorio={relatorio} esmaecido={trocando} />}
    </section>
  );
}

function Conteudo({ relatorio, esmaecido }: { relatorio: Relatorio; esmaecido: boolean }) {
  const i = relatorio.indicadores;
  const numeros = [
    { rotulo: "Área trabalhada", valor: hectares(i.areaHa.valor), apoio: contraAntes(i.areaHa.valor, i.areaHa.anterior) },
    { rotulo: "Horas de máquina", valor: horas(i.horas.valor), apoio: contraAntes(i.horas.valor, i.horas.anterior) },
    { rotulo: "Diesel", valor: litros(i.litros.valor), apoio: i.custo.diesel !== null ? reais(i.custo.diesel) : contraAntes(i.litros.valor, i.litros.anterior) },
    { rotulo: "Litros por hora", valor: decimal(i.consumoLPorHora.valor), apoio: i.consumoLPorHora.valor === null ? "Sem medição no período" : contraAntes(i.consumoLPorHora.valor, i.consumoLPorHora.anterior) },
    { rotulo: "Litros por hectare", valor: decimal(i.consumoLPorHa.valor), apoio: i.custo.porHectare !== null ? `${reais(i.custo.porHectare)} por hectare` : contraAntes(i.consumoLPorHa.valor, i.consumoLPorHa.anterior) },
    { rotulo: "Motor ligado, parada", valor: duracao(i.paradoMin.valor), apoio: contraAntes(i.paradoMin.valor, i.paradoMin.anterior) },
  ];
  const semTrabalho = i.horas.valor <= 0;
  return (
    <div className={esmaecido ? "pilha pilha--esmaecida" : "pilha"}>
      <div className="numeros">
        {numeros.map((n) => (
          <div key={n.rotulo} className="numero">
            <span className="numero__rotulo">{n.rotulo}</span>
            <strong>{n.valor}</strong>
            {n.apoio ? <span className="numero__apoio">{n.apoio}</span> : null}
          </div>
        ))}
      </div>

      {relatorio.destaques.length > 0 ? (
        <div className="cartao">
          <h2>Para olhar primeiro</h2>
          <ul className="destaques">
            {relatorio.destaques.map((d) => (
              <li key={d.texto} className={`destaque destaque--${d.tom}`}>
                {d.texto}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="cartao">
        <h2>Resumo</h2>
        <p>{relatorio.resumo}</p>
      </div>

      <div className="cartao">
        <h2>Por máquina</h2>
        {semTrabalho || relatorio.porMaquina.length === 0 ? (
          <p className="apoio">Nenhuma máquina trabalhou neste período.</p>
        ) : (
          <div className="tabela-rolavel">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Máquina</th>
                  <th className="tabela__numero">Área</th>
                  <th className="tabela__numero">Horas</th>
                  <th className="tabela__numero">Diesel</th>
                  <th className="tabela__numero">L/h</th>
                  <th className="tabela__numero">L/ha</th>
                  <th className="tabela__numero">Parada</th>
                </tr>
              </thead>
              <tbody>
                {relatorio.porMaquina.map((m) => (
                  <tr key={m.maquinaId}>
                    <td className="tabela__nome">{m.nome}</td>
                    <td className="tabela__numero">{hectares(m.areaHa)}</td>
                    <td className="tabela__numero">{horas(m.horas)}</td>
                    <td className="tabela__numero">
                      {litros(m.litros)}
                      {m.litrosEstimados ? "*" : ""}
                    </td>
                    <td className="tabela__numero">{decimal(m.consumoLPorHora)}</td>
                    <td className="tabela__numero">{decimal(m.consumoLPorHa)}</td>
                    <td className="tabela__numero">{duracao(m.paradoMin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="nota">"—" quer dizer que não houve leitura (não é zero){relatorio.porMaquina.some((m) => m.litrosEstimados) ? "; * é estimado pela queda do nível do tanque" : ""}. O relatório completo, com gráficos e talhões, está no PDF.</p>
      </div>
    </div>
  );
}
