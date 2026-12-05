import type { Relatorio } from "@talhio/shared";
import { useState, type ReactNode } from "react";

import { decimal, diaPorExtenso, hectares, horas, litros, reais } from "~/shared/lib/formato";
import { duracao } from "~/shared/lib/tempo";

import { DesenhoDoTalhao } from "./DesenhoDoTalhao";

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
  const quem = relatorio.porMaquina.filter((x) => (x.litrosOciosos ?? 0) > 0).sort((a, b) => (b.litrosOciosos ?? 0) - (a.litrosOciosos ?? 0)).slice(0, 5);
  const custo = relatorio.indicadores.custo.marchaLenta;
  return (
    <div className="cartao">
      <h2>Diesel com a máquina parada</h2>
      <p>
        <strong>{litros(m.litrosOciosos)}</strong>
        {custo !== null ? ` (${reais(custo)})` : ""} foram gastos com o motor ligado e a máquina parada
        {m.horasOciosas !== null ? `, em ${horas(m.horasOciosas)}` : ""}
        {m.parteDoConsumoPct !== null ? `: ${pct(m.parteDoConsumoPct)} do diesel` : ""}.
      </p>
      {quem.length > 0 ? (
        <>
          <h3>Quem mais gastou assim</h3>
          <ul className="barras">
            {quem.map((x) => (
              <li key={x.maquinaId}>
                <span>{x.nome}</span>
                <span className="barra"><span style={{ width: `${((x.litrosOciosos ?? 0) / (quem[0]!.litrosOciosos ?? 1)) * 100}%` }} /></span>
                <strong>{litros(x.litrosOciosos)}</strong>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="nota">A porcentagem vale para os dias em que a máquina informou o consumo separado por estado.</p>
    </div>
  );
}

export function CartaoPorDia({ relatorio }: Props) {
  if (relatorio.porDia.length < 2) return null;
  const maior = Math.max(...relatorio.porDia.map((d) => d.areaHa), 0);
  if (maior <= 0) return null;
  return (
    <div className="cartao">
      <h2>Área por dia</h2>
      <div className="colunas-do-grafico" role="img" aria-label="Hectares trabalhados em cada dia do período">
        {relatorio.porDia.map((d) => (
          <div key={d.dia} title={`${diaPorExtenso(d.dia)}: ${hectares(d.areaHa)}`}>
            <span style={{ height: `${(d.areaHa / maior) * 100}%` }} />
            {relatorio.porDia.length <= 14 ? <small>{d.dia.slice(8)}</small> : null}
          </div>
        ))}
      </div>
      <p className="nota">Maior dia: {hectares(maior)}.</p>
    </div>
  );
}

export function CartaoOperacoes({ relatorio }: Props) {
  const comPlano = relatorio.porOperacao.filter((o) => tipoDe(o) !== null);
  if (comPlano.length === 0) return null;
  return (
    <div className="cartao">
      <h2>Por operação, pelos planos</h2>
      <Tabela cabecalho={["Operação", "Área", "Diesel", "L/ha", "R$/ha"]}>
        {relatorio.porOperacao.map((o) => (
          <tr key={tipoDe(o) ?? "sem"}>
            <td className="tabela__nome">{tipoDe(o) ? OPERACAO[tipoDe(o) as keyof typeof OPERACAO] ?? tipoDe(o) : "Sem plano"}</td>
            <td className="tabela__numero">{hectares(o.areaHa)}</td>
            <td className="tabela__numero">{litros(o.litros)}</td>
            <td className="tabela__numero">{decimal(o.consumoLPorHa)}</td>
            <td className="tabela__numero">{reais(o.custoPorHectare)}</td>
          </tr>
        ))}
      </Tabela>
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
      <Tabela cabecalho={["Turno", "Trabalhando", "Parada", "Área", "ha/h", "% parada"]}>
        {relatorio.porTurno.map((t) => (
          <tr key={t.turno}>
            <td className="tabela__nome">{TURNO[t.turno]}</td>
            <td className="tabela__numero">{horas(t.trabalhandoH)}</td>
            <td className="tabela__numero">{horas(t.ociosoH)}</td>
            <td className="tabela__numero">{hectares(t.areaHa)}</td>
            <td className="tabela__numero">{decimal(t.rendimento)}</td>
            <td className="tabela__numero">{pct(t.parteOciosaPct)}</td>
          </tr>
        ))}
      </Tabela>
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
      <ul className="turnos">
        {planos.map((p) => (
          <li key={p.planoId}>
            <div>
              <strong>
                {OPERACAO[p.operacao]}
                {p.cultura ? ` de ${p.cultura.toLowerCase()}` : ""} · {p.talhoes.join(", ")}
              </strong>
              <span className="barra" aria-hidden><span style={{ width: `${Math.min(100, p.feitoPct ?? 0)}%` }} /></span>
              <span className="apoio">
                {p.feitaHa === null ? `Planejado ${hectares(p.planejadaHa)} · sem medição do que foi feito` : `${hectares(p.feitaHa)} de ${hectares(p.planejadaHa)} (${pct(p.feitoPct)})`}
                {p.ritmoDiarioHa !== null ? ` · ${hectares(p.ritmoDiarioHa)} por dia trabalhado` : ""}
                {p.previsaoDeTermino ? ` · no ritmo atual termina em ${diaPorExtenso(p.previsaoDeTermino)}` : ""}
              </span>
            </div>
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
