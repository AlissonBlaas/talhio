import { DIAS_MAXIMOS_DO_INTERVALO, pontasDoIntervalo, type Periodo, type Relatorio } from "@talhio/shared";
import { Link } from "react-router";
import { useState } from "react";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Icone } from "~/shared/components/Icone";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { decimal, diaPorExtenso, hectares, hoje, horas, litros, reais, somarDias } from "~/shared/lib/formato";

import { useEnviarAoGrupo } from "~/features/whatsapp";

import { consultaDoRelatorio } from "../api/relatoriosApi";
import { CartaoCobertura, CartaoCusto, CartaoOperacoes, CartaoOperadores, CartaoParado, CartaoPlanos, CartaoPorDia, CartaoTalhoes, CartaoTurnos } from "../components/Cartoes";
import { SeletorDeMaquinas } from "../components/SeletorDeMaquinas";
import { useArquivosDoRelatorio, useRelatorio } from "../hooks/useRelatorio";

const PERIODOS: { valor: Periodo; rotulo: string; passo: number }[] = [
  { valor: "dia", rotulo: "Dia", passo: 1 },
  { valor: "semana", rotulo: "7 dias", passo: 7 },
  { valor: "mes", rotulo: "Mês", passo: 30 },
  { valor: "intervalo", rotulo: "Período", passo: 30 },
];
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000) + 1;
const duracao = (minutos: number) => (minutos < 60 ? `${Math.round(minutos)} min` : `${Math.floor(minutos / 60)} h ${String(Math.round(minutos % 60)).padStart(2, "0")}`);

/** Variação contra o período anterior ("+12%"), ou nada quando não dá para comparar. */
function contraAntes(valor: number | null, anterior: number | null): string | null {
  if (valor === null || anterior === null || anterior === 0) return null;
  const pct = Math.round(((valor - anterior) / anterior) * 100);
  return `${pct > 0 ? "+" : ""}${pct}% contra o período anterior`;
}

/**
 * O relatório da fazenda na tela grande: os números do período, o que vale olhar primeiro, os mesmos cartões do
 * aplicativo e os arquivos para baixar (PDF e planilha de diesel). Toda conta vem pronta do servidor; a tela só mostra.
 */
export function RelatoriosScreen() {
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  // No período livre a data é "de~até" (o mesmo jeito do aplicativo); nos outros, o dia final ou nulo = agora.
  const [data, setData] = useState<string | null>(null);
  const [maquinaIds, setMaquinaIds] = useState<string[]>([]);
  const { relatorio, carregando, trocando, buscando, erro, atualizar } = useRelatorio(periodo, data, maquinaIds);
  const arquivos = useArquivosDoRelatorio(periodo, data, maquinaIds);
  const grupo = useEnviarAoGrupo();
  const pontas = pontasDoIntervalo(data);
  const passo = pontas ? diasEntre(pontas.de, pontas.ate) : (PERIODOS.find((p) => p.valor === periodo)?.passo ?? 1);
  const escolherPeriodo = (novo: Periodo) => {
    grupo.limpar();
    setPeriodo(novo);
    setData(novo === "intervalo" ? `${somarDias(hoje(), -29)}~${hoje()}` : null);
  };
  const andar = (sentido: 1 | -1) => {
    grupo.limpar();
    if (pontas) {
      const ate = somarDias(pontas.ate, sentido * passo);
      if (ate > hoje()) return;
      return setData(`${somarDias(pontas.de, sentido * passo)}~${ate}`);
    }
    const novo = somarDias(data ?? hoje(), sentido * passo);
    setData(novo >= hoje() ? null : novo);
  };
  const mudarPonta = (qual: "de" | "ate", valor: string) => {
    if (!pontas || !valor) return;
    const novas = { ...pontas, [qual]: valor };
    if (novas.de > novas.ate) novas[qual === "de" ? "ate" : "de"] = valor;
    if (diasEntre(novas.de, novas.ate) > DIAS_MAXIMOS_DO_INTERVALO) novas[qual === "de" ? "ate" : "de"] = somarDias(valor, (qual === "de" ? 1 : -1) * (DIAS_MAXIMOS_DO_INTERVALO - 1));
    if (novas.ate > hoje()) novas.ate = hoje();
    setData(`${novas.de}~${novas.ate}`);
  };
  const noFim = pontas ? pontas.ate >= hoje() : data === null;

  return (
    <section className="tela">
      <Cabecalho
        titulo="Relatórios"
        subtitulo={relatorio ? `${relatorio.inicio === relatorio.fim ? diaPorExtenso(relatorio.inicio) : `${diaPorExtenso(relatorio.inicio)} a ${diaPorExtenso(relatorio.fim)}`}${relatorio.soMaquinas ? ` · só ${relatorio.soMaquinas.map((m) => m.nome).join(", ")}` : ""}` : null}
        direita={
          <>
            <button type="button" className="botao botao--neutro" disabled={grupo.falta !== null || grupo.enviando || !relatorio || buscando} onClick={() => grupo.enviarRelatorio({ periodo, consulta: consultaDoRelatorio(data, maquinaIds) })}>
              <Icone nome="enviar" tamanho={18} /> {buscando && relatorio ? "Atualizando o relatório…" : grupo.enviando ? "Enviando…" : (grupo.falta ?? "Enviar ao grupo")}
            </button>
            <button type="button" className="botao botao--principal" disabled={!relatorio || buscando || arquivos.baixandoPdf} onClick={arquivos.baixarPdf}>
              <Icone nome="baixar" tamanho={18} /> {arquivos.baixandoPdf ? "Gerando…" : "Baixar PDF"}
            </button>
          </>
        }
      />

      <div className="filtros">
        <div className="segmentos" role="tablist" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={p.valor} type="button" role="tab" aria-selected={periodo === p.valor} className={periodo === p.valor ? "segmento segmento--ativo" : "segmento"} onClick={() => escolherPeriodo(p.valor)}>
              {p.rotulo}
            </button>
          ))}
        </div>
        <button type="button" className="botao botao--neutro botao--seta" aria-label="Período anterior" onClick={() => andar(-1)}>
          <Icone nome="voltar" tamanho={18} espessura={2.2} />
        </button>
        <button type="button" className="botao botao--neutro botao--seta botao--avancar" aria-label="Período seguinte" disabled={noFim} onClick={() => andar(1)}>
          <Icone nome="voltar" tamanho={18} espessura={2.2} />
        </button>
        {pontas ? (
          <>
            <label className="so-leitor" htmlFor="periodo-de">Do dia</label>
            <input id="periodo-de" type="date" value={pontas.de} max={hoje()} onChange={(e) => mudarPonta("de", e.target.value)} />
            <span className="apoio">até</span>
            <label className="so-leitor" htmlFor="periodo-ate">Até o dia</label>
            <input id="periodo-ate" type="date" value={pontas.ate} max={hoje()} onChange={(e) => mudarPonta("ate", e.target.value)} />
          </>
        ) : data !== null ? (
          <button type="button" className="elo" onClick={() => setData(null)}>
            Ir para hoje
          </button>
        ) : null}
        <SeletorDeMaquinas escolhidas={maquinaIds} aoEscolher={(ids) => { grupo.limpar(); setMaquinaIds(ids); }} />
        {buscando && relatorio ? <span className="filtros__conta">Atualizando…</span> : null}
      </div>

      {grupo.enviadoPara ? <p className="aviso">Relatório enviado ao grupo {grupo.enviadoPara}.</p> : null}
      {(arquivos.erro ?? grupo.erro) ? (
        <p className="erro" role="alert">
          {(arquivos.erro ?? grupo.erro)?.message}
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

      <div className="colunas">
        <CartaoCusto relatorio={relatorio} />
        <CartaoParado relatorio={relatorio} />
      </div>
      <CartaoPorDia relatorio={relatorio} />
      <CartaoPlanos relatorio={relatorio} />
      <CartaoTalhoes relatorio={relatorio} />
      <CartaoCobertura relatorio={relatorio} />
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
      <CartaoOperacoes relatorio={relatorio} />
      <CartaoOperadores relatorio={relatorio} />
      <CartaoTurnos relatorio={relatorio} />
      <Link to={`/relatorios/diesel?de=${relatorio.inicio}&ate=${relatorio.fim}`} className="cartao cartao--elo cartao--linha">
        <span>
          <strong>Fechamento de diesel</strong>
          <span className="apoio">Máquina por máquina, dia a dia, com a planilha para baixar</span>
        </span>
        <Icone nome="voltar" tamanho={18} />
      </Link>
    </div>
  );
}
