import type { Relatorio } from "@talhio/shared";
import { useState, type ReactNode } from "react";

import { decimal, diaPorExtenso, hectares, horas, litros, reais } from "~/shared/lib/formato";
import { duracao } from "~/shared/lib/tempo";

import { DesenhoDoTalhao } from "./DesenhoDoTalhao";
import { Anel, BarraDividida, BarrasHorizontais, GraficoPorDia, Progresso } from "./graficos";

/**
 * Os cartões do relatório, os mesmos do aplicativo. Regra de todos: uma ideia por cartão, número com a unidade
 * embaixo, dado ausente como "—" (nunca zero) e nenhuma conta aqui: tudo chega calculado do servidor.
 */
type Props = { relatorio: Relatorio };
const pct = (valor: number | null) => (valor === null ? "—" : `${Math.round(valor)}%`);
const OPERACAO = { plantio: "Plantio", pulverizacao: "Pulverização", adubacao: "Adubação", colheita: "Colheita", preparo: "Preparo do solo" } as const;
/** A operação de verdade da linha: `tipo` quando existe (o preparo do solo vem só nele). */
const tipoDe = (o: Relatorio["porOperacao"][number]) => o.tipo ?? o.operacao;
const TURNO = { manha: "Manhã", tarde: "Tarde", noite: "Noite" } as const;

/** Mostra os primeiros itens e um "Ver todos". */
function Lista<T>({ itens, quantos = 5, children }: { itens: T[]; quantos?: number; children: (visiveis: T[]) => ReactNode }) {
  const [todos, setTodos] = useState(false);
  return (
    <>
      {children(todos ? itens : itens.slice(0, quantos))}
      {itens.length > quantos ? (
        <button type="button" className="elo" onClick={() => setTodos((v) => !v)}>
          {todos ? "Ver menos" : `Ver todos (${itens.length})`}
        </button>
      ) : null}
    </>
  );
}

export function CartaoCusto({ relatorio }: Props) {
  const i = relatorio.indicadores;
  if (i.litros.valor === null && i.rendimento.valor === null) return null;
  const caixas = [
    { rotulo: "Diesel no período", valor: i.custo.diesel !== null ? reais(i.custo.diesel) : litros(i.litros.valor), apoio: i.custo.diesel !== null ? litros(i.litros.valor) : null },
    { rotulo: "Diesel por hectare", valor: i.custo.porHectare !== null ? reais(i.custo.porHectare) : `${decimal(i.consumoLPorHa.valor)} L`, apoio: i.custo.porHectare !== null ? `${decimal(i.consumoLPorHa.valor)} L por hectare` : "litros por hectare" },
    { rotulo: "Rendimento", valor: i.rendimento.valor === null ? "—" : `${decimal(i.rendimento.valor)} ha`, apoio: "por hora de máquina" },
  ];
  return (
    <div className="cartao">
      <h2>Custo e rendimento</h2>
      <div className="numeros numeros--dentro">
        {caixas.map((c) => (
          <div key={c.rotulo} className="numero">
            <span className="numero__rotulo">{c.rotulo}</span>
            <strong>{c.valor}</strong>
            {c.apoio ? <span className="numero__apoio">{c.apoio}</span> : null}
          </div>
        ))}
      </div>
      {relatorio.precoDoDiesel === null ? <p className="nota">Informe o preço do diesel em Config para ver o custo em reais.</p> : null}
    </div>
  );
}

export function CartaoParado({ relatorio }: Props) {
  const m = relatorio.indicadores.marchaLenta;
  if (m.litrosOciosos === null || m.litrosOciosos <= 0) return null;
  const quem = relatorio.porMaquina.filter((x) => (x.litrosOciosos ?? 0) > 0);
  const custo = relatorio.indicadores.custo.marchaLenta;
  return (
    <div className="cartao">
      <h2>Diesel com a máquina parada</h2>
      <div className="parado">
        <Anel pct={m.parteDoConsumoPct} rotulo="do diesel" />
        <p>
          <strong>{litros(m.litrosOciosos)}</strong>
          {custo !== null ? ` (${reais(custo)})` : ""} foram gastos com o motor ligado e a máquina parada
          {m.horasOciosas !== null ? `, em ${horas(m.horasOciosas)}` : ""}.
        </p>
      </div>
      {quem.length > 0 ? <BarrasHorizontais titulo="Quem mais gastou assim" quantos={5} itens={quem.map((x) => ({ id: x.maquinaId, nome: x.nome, valor: x.litrosOciosos, texto: litros(x.litrosOciosos) }))} /> : null}
      <p className="nota">A porcentagem vale para os dias em que a máquina informou o consumo separado por estado.</p>
    </div>
  );
}

/** Evolução por dia: uma medida por gráfico (área, horas, diesel, parado), cada uma com o próprio eixo. */
export function CartaoEvolucao({ relatorio }: Props) {
  const dias = relatorio.porDia;
  if (dias.length < 2) return null;
  const medidas = [
    { chave: "area", titulo: "Área trabalhada", pontos: dias.map((d) => ({ dia: d.dia, valor: d.areaHa as number | null })), formatar: (v: number) => hectares(v) },
    { chave: "horas", titulo: "Horas de máquina", pontos: dias.map((d) => ({ dia: d.dia, valor: d.horas as number | null })), formatar: (v: number) => horas(v) },
    { chave: "diesel", titulo: "Diesel", pontos: dias.map((d) => ({ dia: d.dia, valor: d.litros })), formatar: (v: number) => litros(v) },
    { chave: "parado", titulo: "Motor ligado, parada", pontos: dias.map((d) => ({ dia: d.dia, valor: d.paradoMin as number | null })), formatar: (v: number) => duracao(v) },
  ].filter((m) => m.pontos.some((p) => (p.valor ?? 0) > 0));
  if (medidas.length === 0) return null;
  const semDiesel = medidas.some((m) => m.chave === "diesel" && m.pontos.some((p) => p.valor === null));
  return (
    <div className="cartao">
      <h2>Evolução por dia</h2>
      <div className="graficos-dia">
        {medidas.map((m) => (
          <figure key={m.chave} className="grafico">
            <figcaption>{m.titulo}</figcaption>
            <GraficoPorDia titulo={m.titulo} dias={m.pontos} formatar={m.formatar} />
          </figure>
        ))}
      </div>
      <p className="nota">O dia mais alto fica em amarelo; passe o mouse (ou toque) para ver o valor de cada dia.{semDiesel ? " Dia com um traço na base é dia sem leitura de diesel, não é zero litro." : ""}</p>
    </div>
  );
}

export function CartaoOperacoes({ relatorio }: Props) {
  const comPlano = relatorio.porOperacao.filter((o) => tipoDe(o) !== null);
  if (comPlano.length === 0) return null;
  return (
    <div className="cartao">
      <h2>Por operação, pelos planos</h2>
      <BarrasHorizontais
        titulo="Hectares de cada operação"
        quantos={8}
        itens={relatorio.porOperacao.map((o) => ({
          id: tipoDe(o) ?? "sem",
          nome: tipoDe(o) ? (OPERACAO[tipoDe(o) as keyof typeof OPERACAO] ?? tipoDe(o)!) : "Sem plano",
          valor: o.areaHa,
          texto: hectares(o.areaHa),
          detalhe: [o.litros !== null ? litros(o.litros) : null, o.consumoLPorHa !== null ? `${decimal(o.consumoLPorHa)} L/ha` : null, o.custoPorHectare !== null ? `${reais(o.custoPorHectare)}/ha` : null].filter(Boolean).join(" · ") || "sem leitura de diesel",
        }))}
      />
    </div>
  );
}

export function CartaoOperadores({ relatorio }: Props) {
  if (relatorio.porOperador.length === 0) return null;
  const fora = relatorio.foraDosOperadores;
  return (
    <div className="cartao">
      <h2>Por operador</h2>
      <Tabela cabecalho={["Operador", "Dias", "Área", "Horas", "ha/h", "L/ha", "Parado"]}>
        {relatorio.porOperador.map((o) => (
          <tr key={o.operador}>
            <td className="tabela__nome">
              {o.operador}
              <span className="nota"> · {o.maquinas.join(", ")}</span>
            </td>
            <td className="tabela__numero">{o.dias}</td>
            <td className="tabela__numero">{hectares(o.areaHa)}</td>
            <td className="tabela__numero">{horas(o.horas)}</td>
            <td className="tabela__numero">{decimal(o.rendimento)}</td>
            <td className="tabela__numero">{decimal(o.consumoLPorHa)}</td>
            <td className="tabela__numero">{duracao(o.paradoMin)}</td>
          </tr>
        ))}
      </Tabela>
      <p className="nota">
        Só entram os dias em que a máquina teve um operador na escala. Máquinas e serviços diferentes mudam o resultado: é para conversar, não para dar nota.
        {fora.diasSemEscala + fora.diasDivididos > 0 ? ` Ficaram de fora ${fora.diasSemEscala} dia(s) de máquina sem escala e ${fora.diasDivididos} dividido(s) entre pessoas.` : ""}
      </p>
    </div>
  );
}

export function CartaoTurnos({ relatorio }: Props) {
  if (relatorio.porTurno.length === 0) return null;
  return (
    <div className="cartao">
      <h2>Por turno</h2>
      <ul className="turnos-barras">
        {relatorio.porTurno.map((t) => (
          <li key={t.turno}>
            <div className="turnos-barras__topo">
              <strong>{TURNO[t.turno]}</strong>
              <span className="apoio">
                {hectares(t.areaHa)} · {t.rendimento === null ? "—" : `${decimal(t.rendimento)} ha/h`} · {pct(t.parteOciosaPct)} parada
              </span>
            </div>
            <BarraDividida
              descricao={`${TURNO[t.turno]}: ${horas(t.trabalhandoH)} trabalhando, ${horas(t.ociosoH)} parada, ${horas(t.transporteH)} em transporte`}
              partes={[
                { rotulo: "Trabalhando", valor: t.trabalhandoH, texto: horas(t.trabalhandoH), tom: "folha" },
                { rotulo: "Parada", valor: t.ociosoH, texto: horas(t.ociosoH), tom: "milho" },
                { rotulo: "Transporte", valor: t.transporteH, texto: horas(t.transporteH), tom: "neutro" },
              ]}
            />
          </li>
        ))}
      </ul>
      <p className="nota">Manhã das 5h às 12h, tarde até as 18h, noite no resto. A soma dos turnos pode ser menor que o total do relatório.</p>
    </div>
  );
}

export function CartaoPlanos({ relatorio }: Props) {
  // Os planos de preparo do solo vêm em campo à parte (app antigo valida a operação com a lista fechada).
  const planos = [...relatorio.andamentoDosPlanos, ...(relatorio.andamentoDoPreparo ?? [])].sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
  if (planos.length === 0) return null;
  return (
    <div className="cartao">
      <h2>Planejado e realizado</h2>
      <ul className="planos-progresso">
        {planos.map((p) => (
          <li key={p.planoId}>
            <strong>
              {OPERACAO[p.operacao]}
              {p.cultura ? ` de ${p.cultura.toLowerCase()}` : ""} · {p.talhoes.join(", ")}
            </strong>
            <Progresso
              pct={p.feitoPct}
              feito={p.feitaHa === null ? `Planejado ${hectares(p.planejadaHa)} · sem medição do que foi feito` : `${hectares(p.feitaHa)} de ${hectares(p.planejadaHa)}`}
              falta={p.faltamHa !== null ? (p.faltamHa > 0 ? `faltam ${hectares(p.faltamHa)}` : "completo") : null}
            >
              {p.ritmoDiarioHa !== null || p.previsaoDeTermino ? (
                <span className="nota">
                  {p.ritmoDiarioHa !== null ? `${hectares(p.ritmoDiarioHa)} por dia trabalhado` : ""}
                  {p.previsaoDeTermino ? `${p.ritmoDiarioHa !== null ? " · " : ""}no ritmo atual termina em ${diaPorExtenso(p.previsaoDeTermino)}` : ""}
                </span>
              ) : null}
            </Progresso>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CartaoCobertura({ relatorio }: Props) {
  if (relatorio.coberturaDosTalhoes.length === 0) return null;
  return (
    <div className="cartao">
      <h2>Cobertura dos talhões</h2>
      <Lista itens={relatorio.coberturaDosTalhoes}>
        {(visiveis) => (
          <Tabela cabecalho={["Talhão", "Área", "Coberto", "Sem passada", "Repassado"]}>
            {visiveis.map((t) => (
              <tr key={t.talhaoId}>
                <td className="tabela__nome">{t.nome}</td>
                <td className="tabela__numero">{hectares(t.areaHa)}</td>
                <td className="tabela__numero">
                  {hectares(t.cobertaHa)} ({pct(t.cobertaPct)})
                </td>
                <td className="tabela__numero">{hectares(t.semPassadaHa)}</td>
                <td className="tabela__numero">
                  {hectares(t.repassadaHa)}
                  {t.repassadaPct !== null ? ` (${pct(t.repassadaPct)})` : ""}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Lista>
      <p className="nota">É por onde a máquina passou em ritmo de serviço, pela largura do implemento. O Talhio não sabe se o implemento estava baixado.</p>
    </div>
  );
}

export function CartaoTalhoes({ relatorio }: Props) {
  if (relatorio.talhoesTrabalhados.length === 0) return null;
  return (
    <div className="cartao">
      <h2>Talhões trabalhados</h2>
      <Lista itens={relatorio.talhoesTrabalhados} quantos={6}>
        {(visiveis) => (
          <ul className="talhoes-trabalhados">
            {visiveis.map((t) => (
              <li key={t.talhaoId}>
                <DesenhoDoTalhao talhao={t} />
                <div>
                  <strong>{t.nome}</strong>
                  <span className="apoio">
                    {hectares(t.areaHa)} · {horas(t.horas)} andando
                    {t.paradoMin >= 1 ? ` · ${duracao(t.paradoMin)} parada` : ""}
                  </span>
                  <span className="apoio">{t.cobertaHa === null ? "Sem medição de área (falta a largura do implemento)" : `${hectares(t.cobertaHa)} cobertos (${pct(t.cobertaPct)})`}</span>
                  <span className="nota">{t.maquinas.join(", ")}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Lista>
    </div>
  );
}

function Tabela({ cabecalho, children }: { cabecalho: string[]; children: ReactNode }) {
  return (
    <div className="tabela-rolavel">
      <table className="tabela">
        <thead>
          <tr>
            {cabecalho.map((titulo, i) => (
              <th key={titulo} className={i === 0 ? undefined : "tabela__numero"}>
                {titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Por máquina: barras de horas, área e diesel (quem fez mais) e, embaixo, a tabela com o detalhe. */
export function CartaoPorMaquina({ relatorio }: Props) {
  const lista = relatorio.porMaquina;
  const semTrabalho = relatorio.indicadores.horas.valor <= 0 || lista.length === 0;
  const colunas = [
    { titulo: "Horas", itens: lista.map((m) => ({ id: m.maquinaId, nome: m.nome, valor: m.horas as number | null, texto: horas(m.horas) })) },
    { titulo: "Área", itens: lista.map((m) => ({ id: m.maquinaId, nome: m.nome, valor: m.areaHa as number | null, texto: hectares(m.areaHa) })) },
    { titulo: "Diesel", itens: lista.map((m) => ({ id: m.maquinaId, nome: m.nome, valor: m.litros, texto: `${litros(m.litros)}${m.litrosEstimados ? "*" : ""}` })) },
  ].filter((c) => c.itens.some((i) => (i.valor ?? 0) > 0));
  return (
    <div className="cartao">
      <h2>Por máquina</h2>
      {semTrabalho ? (
        <p className="apoio">Nenhuma máquina trabalhou neste período.</p>
      ) : (
        <>
          <div className="rank-colunas">
            {colunas.map((c) => (
              <BarrasHorizontais key={c.titulo} titulo={c.titulo} itens={c.itens} />
            ))}
          </div>
          <Tabela cabecalho={["Máquina", "Área", "Horas", "Diesel", "L/h", "L/ha", "Parada"]}>
            {lista.map((m) => (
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
          </Tabela>
        </>
      )}
      <p className="nota">"—" quer dizer que não houve leitura (não é zero){lista.some((m) => m.litrosEstimados) ? "; * é estimado pela queda do nível do tanque" : ""}. O relatório completo, com talhões, está no PDF.</p>
    </div>
  );
}
