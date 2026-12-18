import { NOME_DO_GRUPO, type GrupoDeInsumo } from "@talhio/shared";

import { COR_DO_GRUPO, reais } from "../textos";

/** Para onde foi o dinheiro: uma barra dividida por grupo e, embaixo, cada grupo com o valor e a fatia. */
export function BarraDeCustos({ porGrupo }: { porGrupo: { grupo: GrupoDeInsumo; valor: number }[] }) {
  const total = porGrupo.reduce((s, g) => s + g.valor, 0);
  if (total <= 0) return <p className="apoio">Nenhum custo lançado ainda.</p>;
  const ordem = [...porGrupo].sort((a, b) => b.valor - a.valor);
  return (
    <div className="custos">
      <div className="custos__barra" aria-hidden>
        {ordem.map((g) => (
          <span key={g.grupo} style={{ flexGrow: g.valor, background: COR_DO_GRUPO[g.grupo] }} />
        ))}
      </div>
      <ul className="custos__lista">
        {ordem.map((g) => (
          <li key={g.grupo}>
            <span className="custos__ponto" style={{ background: COR_DO_GRUPO[g.grupo] }} aria-hidden />
            <span>{NOME_DO_GRUPO[g.grupo]}</span>
            <span className="apoio">{Math.round((g.valor / total) * 100)}%</span>
            <strong>{reais(g.valor)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
