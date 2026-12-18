import { COR_DO_GRUPO, COR_DO_MANEJO } from "../../textos";

/**
 * Desenhos da apresentação. São EXEMPLOS (números de uma lavoura qualquer), feitos com as mesmas peças das telas de
 * verdade, para a pessoa reconhecer depois o que viu aqui. Nada disto lê dado da fazenda.
 */

/** Abertura: o resumo da safra num papel, como a tela principal da gestão. */
export function IlustracaoDaSafra() {
  const grupos = [
    { cor: COR_DO_GRUPO.semente, pct: 34, nome: "Sementes" },
    { cor: COR_DO_GRUPO.fertilizante, pct: 29, nome: "Fertilizantes" },
    { cor: COR_DO_GRUPO.defensivo, pct: 22, nome: "Defensivos" },
    { cor: COR_DO_GRUPO.combustivel, pct: 15, nome: "Diesel" },
  ];
  return (
    <div className="papel-exemplo" aria-hidden="true">
      <span className="papel-exemplo__rotulo">Safra 2026/27 · exemplo</span>
      <div className="papel-exemplo__numeros">
        <div>
          <small>custo por hectare</small>
          <strong>R$ 3.184</strong>
        </div>
        <div>
          <small>plantados</small>
          <strong>412 ha</strong>
        </div>
      </div>
      <div className="barra-exemplo">
        {grupos.map((g, i) => (
          <span key={g.nome} style={{ width: `${g.pct}%`, background: g.cor, animationDelay: `${120 + i * 90}ms` }} />
        ))}
      </div>
      <ul className="legenda-exemplo">
        {grupos.map((g) => (
          <li key={g.nome}>
            <i style={{ background: g.cor }} />
            {g.nome}
          </li>
        ))}
      </ul>
      <div className="papel-exemplo__linhas">
        {[
          ["T7 · Soja", "Plantado · 46 dias", "R$ 1.361/ha"],
          ["T12 · Soja", "Em desenvolvimento", "R$ 3.310/ha"],
          ["T3 · Milho", "Em preparo", "R$ 1.140/ha"],
        ].map(([nome, estagio, custo]) => (
          <div key={nome}>
            <strong>{nome}</strong>
            <span>{estagio}</span>
            <span>{custo}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Caderno do talhão: linha do tempo; feito com linha cheia, planejado tracejado. */
export function IlustracaoDoCaderno() {
  const itens = [
    { tipo: "preparo" as const, nome: "Preparo do solo", dia: "12 set.", nota: "Plano · 38 ha medidos", feito: true },
    { tipo: "plantio" as const, nome: "Plantio", dia: "28 out.", nota: "Plano · 45 ha medidos pelas máquinas", feito: true },
    { tipo: "observacao" as const, nome: "Anotação", dia: "9 nov.", nota: "Lançado à mão: falha na linha 14", feito: true },
    { tipo: "pulverizacao" as const, nome: "Pulverização", dia: "15 dez.", nota: "Planejado", feito: false },
  ];
  return (
    <div className="papel-exemplo" aria-hidden="true">
      <span className="papel-exemplo__rotulo">Caderno do T7 · exemplo</span>
      <ol className="linha-do-tempo-exemplo">
        {itens.map((i, n) => (
          <li key={i.nome} className={i.feito ? "" : "planejado"} style={{ ["--cor" as string]: COR_DO_MANEJO[i.tipo], animationDelay: `${n * 110}ms` }}>
            <span className="linha-do-tempo-exemplo__ponto" />
            <div>
              <strong>{i.nome}</strong>
              <span className="linha-do-tempo-exemplo__dia">{i.dia}</span>
              <p>{i.nota}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Baixa do estoque: dose do plano × área feita = baixa estimada, até alguém confirmar. */
export function IlustracaoDaBaixa() {
  return (
    <div className="papel-exemplo" aria-hidden="true">
      <span className="papel-exemplo__rotulo">Ureia no T7 · exemplo</span>
      <div className="conta-exemplo">
        <div className="conta-exemplo__peca">
          <strong>120 kg</strong>
          <small>por ha, no plano</small>
        </div>
        <span className="conta-exemplo__sinal">×</span>
        <div className="conta-exemplo__peca">
          <strong>45 ha</strong>
          <small>feitos pelas máquinas</small>
        </div>
        <span className="conta-exemplo__sinal">=</span>
        <div className="conta-exemplo__peca conta-exemplo__peca--resultado">
          <strong>≈ 5.400 kg</strong>
          <small>saem do estoque</small>
        </div>
      </div>
      <div className="confirmar-exemplo">
        <div className="confirmar-exemplo__antes">
          <span>Estimado pelo plano</span>
          <strong>≈ 5.400 kg</strong>
        </div>
        <span className="confirmar-exemplo__seta">→</span>
        <div className="confirmar-exemplo__depois">
          <span>Depois de “Confirmar o que foi feito”</span>
          <strong>5.280 kg</strong>
        </div>
      </div>
    </div>
  );
}

/** O que chega no grupo, numa conversa do WhatsApp. O texto segue o formato que o servidor manda. */
export function IlustracaoDoWhatsapp() {
  return (
    <div className="conversa-exemplo" aria-hidden="true">
      <div className="conversa-exemplo__topo">
        <span className="conversa-exemplo__foto">G</span>
        <div>
          <strong>Granja · Gestão</strong>
          <small>grupo da fazenda</small>
        </div>
      </div>
      <div className="conversa-exemplo__balao conversa-exemplo__balao--arquivo">
        <span className="conversa-exemplo__pdf">PDF</span>
        <div>
          <strong>Relatório da semana</strong>
          <small>área, horas e diesel de cada máquina</small>
        </div>
      </div>
      <div className="conversa-exemplo__balao">
        <p>
          📦 <b>Insumos</b>
        </p>
        <p>⚠️ 1 insumo vai faltar para o que está planejado.</p>
        <p>
          • <b>Ureia 45%</b>: usado no período: ≈ 5.400 kg · saldo: 4.200 kg · os planos ainda vão usar 6.000 kg ⚠️ faltam 1.800 kg
        </p>
        <p>
          • <b>Soja TMG 7063</b>: usado no período: nada · saldo: 180 sc
        </p>
        <p className="conversa-exemplo__nota">Só os insumos com compra lançada. “≈” é estimativa pela dose do plano e a área feita.</p>
        <span className="conversa-exemplo__hora">7:02</span>
      </div>
    </div>
  );
}

/** De onde sai o custo por hectare: o que foi usado vezes o preço, dividido pela área. */
export function IlustracaoDoCusto() {
  const linhas = [
    { cor: COR_DO_GRUPO.fertilizante, nome: "Ureia", conta: "5.400 kg × R$ 3,10", total: "R$ 16.740" },
    { cor: COR_DO_GRUPO.semente, nome: "Soja TMG 7063", conta: "90 sc × R$ 410", total: "R$ 36.900" },
    { cor: COR_DO_GRUPO.combustivel, nome: "Diesel das máquinas", conta: "1.230 L × R$ 6,20", total: "R$ 7.626" },
  ];
  return (
    <div className="papel-exemplo papel-exemplo--reto" aria-hidden="true">
      <span className="papel-exemplo__rotulo">Custo do T7 · exemplo</span>
      <ul className="custo-exemplo">
        {linhas.map((l, n) => (
          <li key={l.nome} style={{ animationDelay: `${n * 110}ms` }}>
            <i style={{ background: l.cor }} />
            <div>
              <strong>{l.nome}</strong>
              <small>{l.conta}</small>
            </div>
            <span>{l.total}</span>
          </li>
        ))}
      </ul>
      <div className="custo-exemplo__total">
        <small>R$ 61.266 ÷ 45 ha</small>
        <strong>R$ 1.361 por hectare</strong>
      </div>
    </div>
  );
}
