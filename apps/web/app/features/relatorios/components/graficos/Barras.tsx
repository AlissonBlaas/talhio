import { useState, type ReactNode } from "react";

export type ItemDeBarra = { id: string; nome: string; valor: number | null; texto: string; detalhe?: string };

/**
 * Ranking em barras horizontais: o nome, a barra e o valor. O maior fica em milho, os outros em folha. Valor nulo
 * (sem leitura) mostra "—" e barra vazia, nunca uma barra de zero. A escala é só o maior valor da lista.
 */
export function BarrasHorizontais({ titulo, itens, quantos = 6 }: { titulo: string; itens: ItemDeBarra[]; quantos?: number }) {
  const [todos, setTodos] = useState(false);
  const ordenados = [...itens].sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1));
  const maior = Math.max(...ordenados.map((i) => i.valor ?? 0), 0);
  const visiveis = todos ? ordenados : ordenados.slice(0, quantos);
  return (
    <div className="rank">
      <h3>{titulo}</h3>
      <ol>
        {visiveis.map((item, i) => (
          <li key={item.id}>
            <span className="rank__nome">{item.nome}</span>
            <span className="rank__trilho" aria-hidden>
              {item.valor !== null && maior > 0 ? <span className={i === 0 ? "rank__barra rank__barra--destaque" : "rank__barra"} style={{ width: `${Math.max(2, (item.valor / maior) * 100)}%` }} /> : null}
            </span>
            <strong>{item.texto}</strong>
            {item.detalhe ? <span className="rank__detalhe">{item.detalhe}</span> : null}
          </li>
        ))}
      </ol>
      {ordenados.length > quantos ? (
        <button type="button" className="elo" onClick={() => setTodos((v) => !v)}>
          {todos ? "Ver menos" : `Ver todas (${ordenados.length})`}
        </button>
      ) : null}
    </div>
  );
}

export type ParteDeBarra = { rotulo: string; valor: number; texto: string; tom: "folha" | "milho" | "neutro" };

/** Uma barra dividida em partes proporcionais ao valor de cada uma, com legenda. Parte zerada some da barra e fica na legenda. */
export function BarraDividida({ partes, descricao }: { partes: ParteDeBarra[]; descricao: string }) {
  const total = partes.reduce((soma, p) => soma + p.valor, 0);
  return (
    <div className="dividida">
      <div className="dividida__barra" role="img" aria-label={descricao}>
        {total > 0 ? partes.filter((p) => p.valor > 0).map((p) => <span key={p.rotulo} className={`dividida__parte dividida__parte--${p.tom}`} style={{ flexGrow: p.valor }} title={`${p.rotulo}: ${p.texto}`} />) : null}
      </div>
      <ul className="dividida__legenda">
        {partes.map((p) => (
          <li key={p.rotulo}>
            <i className={`dividida__cor dividida__parte--${p.tom}`} aria-hidden />
            {p.rotulo} <strong>{p.texto}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** O que já foi feito de um total, com o que falta escrito ao lado. `pct` e os textos vêm prontos do servidor. */
export function Progresso({ pct, feito, falta, children }: { pct: number | null; feito: string; falta: string | null; children?: ReactNode }) {
  const cheio = pct !== null && pct >= 100;
  return (
    <div className="progresso">
      <div className="progresso__linha">
        <span className="progresso__trilho" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct === null ? undefined : Math.round(pct)} aria-label={feito}>
          {pct !== null ? <span className={cheio ? "progresso__feito progresso__feito--cheio" : "progresso__feito"} style={{ width: `${Math.min(100, Math.max(pct > 0 ? 2 : 0, pct))}%` }} /> : null}
        </span>
        <strong>{pct === null ? "—" : `${Math.round(pct)}%`}</strong>
      </div>
      <span className="apoio">
        {feito}
        {falta ? ` · ${falta}` : ""}
      </span>
      {children}
    </div>
  );
}

/** Anel com a fatia de um total (a porcentagem chega calculada; o desenho só a transforma em arco). */
export function Anel({ pct, rotulo }: { pct: number | null; rotulo: string }) {
  const raio = 38;
  const volta = 2 * Math.PI * raio;
  const fatia = pct === null ? 0 : Math.min(100, Math.max(0, pct));
  return (
    <figure className="anel">
      <svg width="104" height="104" viewBox="0 0 104 104" role="img" aria-label={pct === null ? `${rotulo}: sem leitura` : `${rotulo}: ${Math.round(fatia)}%`}>
        <circle className="anel__trilho" cx="52" cy="52" r={raio} />
        {fatia > 0 ? <circle className="anel__fatia" cx="52" cy="52" r={raio} strokeDasharray={`${(fatia / 100) * volta} ${volta}`} transform="rotate(-90 52 52)" /> : null}
        <text x="52" y="52" textAnchor="middle" dominantBaseline="central" className="anel__numero">
          {pct === null ? "—" : `${Math.round(fatia)}%`}
        </text>
      </svg>
      <figcaption>{rotulo}</figcaption>
    </figure>
  );
}
