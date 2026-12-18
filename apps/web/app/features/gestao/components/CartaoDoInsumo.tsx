import { emFalta, NOME_DO_GRUPO, type InsumoDoEstoque } from "@talhio/shared";
import { useState } from "react";
import { Link } from "react-router";

import { diaCurto, quantidade, reais, reaisComCentavos } from "../textos";

/** Um insumo do estoque: saldo, o que os planos ainda vão tirar e, ao abrir, as compras e as últimas saídas. Quem pode comprar também corrige. */
export function CartaoDoInsumo({ insumo, podeComprar }: { insumo: InsumoDoEstoque; podeComprar: boolean }) {
  const [aberto, setAberto] = useState(false);
  const falta = emFalta(insumo);
  const semCompra = insumo.saldo === null;
  const depois = insumo.saldo === null ? null : insumo.saldo - insumo.previsto;
  // Todas as compras (para corrigir qualquer uma) e as 12 saídas mais recentes.
  const movimentos = [...insumo.movimentos.filter((m) => m.tipo === "entrada"), ...insumo.movimentos.filter((m) => m.tipo === "saida").slice(0, 12)].sort((a, b) => b.dia.localeCompare(a.dia));
  return (
    <article className={`cartao insumo${falta ? " insumo--falta" : ""}`}>
      <div className="insumo__topo">
        <div>
          <strong>{insumo.nome}</strong>
          <p className="apoio">
            {NOME_DO_GRUPO[insumo.grupo]}
            {insumo.precoMedio !== null ? ` · preço médio ${reaisComCentavos(insumo.precoMedio)}/${insumo.unidade}` : ""}
          </p>
        </div>
        <div className="insumo__saldo">
          <strong>{insumo.saldo === null ? "—" : quantidade(insumo.saldo, insumo.unidade)}</strong>
          <span className="apoio">{semCompra ? "sem compra lançada" : "em estoque"}</span>
        </div>
      </div>
      <p>
        Usado na safra: {quantidade(insumo.usadoNaSafra, insumo.unidade)}
        {insumo.precoMedio !== null && insumo.usadoNaSafra ? ` (${reais(insumo.usadoNaSafra * insumo.precoMedio)})` : ""}
      </p>
      {insumo.estimadoNaSafra ? <p className="apoio">≈ {quantidade(insumo.estimadoNaSafra, insumo.unidade)} disso é estimado pelo plano (dose × área já feita)</p> : null}
      {insumo.previsto ? (
        <p className={depois !== null && depois < 0 ? "insumo__alerta" : undefined}>
          Ainda planejado: {quantidade(insumo.previsto, insumo.unidade)}
          {depois === null ? "" : depois < 0 ? ` · faltam ${quantidade(-depois, insumo.unidade)}` : ` · sobram ${quantidade(depois, insumo.unidade)}`}
        </p>
      ) : null}
      {insumo.grupo === "semente" && insumo.sementesPorUnidade === null ? <p className="apoio">O plano diz sementes por hectare. Informe quantas sementes vêm em cada {insumo.unidade} (na compra) para o Talhio dar baixa.</p> : null}
      {insumo.semConversao ? (
        <p className="insumo__alerta">
          O plano dá a dose em {insumo.unidadeDaDose ?? "outra unidade"} e o estoque está em {insumo.unidade}. Diga quantos {insumo.unidadeDaDose ?? ""} há em cada {insumo.unidade} (em Editar) para o plano dar baixa.
        </p>
      ) : null}
      {semCompra ? <p className="apoio">Sem compra lançada, o Talhio não calcula saldo nem avisa quando vai faltar. Registre a compra para acompanhar.</p> : null}
      {insumo.minimo !== null && insumo.saldo !== null && insumo.saldo < insumo.minimo ? <p className="insumo__alerta">Abaixo do mínimo ({quantidade(insumo.minimo, insumo.unidade)})</p> : null}
      {aberto ? (
        insumo.movimentos.length ? (
          <table className="tabela">
            <tbody>
              {movimentos.map((m) => (
                <tr key={m.id}>
                  <td>{diaCurto(m.dia)}</td>
                  <td>
                    {m.descricao}
                    {m.estimado ? <span className="apoio"> · estimado pelo plano</span> : m.automatica ? <span className="apoio"> · baixa automática</span> : null}
                    {m.tipo === "entrada" && podeComprar ? (
                      <>
                        {" · "}
                        <Link to={`/gestao/compra?insumoId=${encodeURIComponent(insumo.id)}&compraId=${encodeURIComponent(m.id)}`}>corrigir</Link>
                      </>
                    ) : null}
                  </td>
                  <td className="tabela__numero">
                    {m.tipo === "entrada" ? "+" : "−"}
                    {m.estimado ? "≈" : ""}
                    {quantidade(m.quantidade, insumo.unidade)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="apoio">Nenhuma entrada nem saída ainda.</p>
        )
      ) : null}
      <div className="insumo__acoes">
        <button type="button" className="botao botao--neutro botao--pequeno" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
          {aberto ? "Esconder movimentos" : "Ver movimentos"}
        </button>
        {podeComprar ? (
          <Link to={`/gestao/compra?insumoId=${encodeURIComponent(insumo.id)}`} className="botao botao--neutro botao--pequeno">
            Registrar compra
          </Link>
        ) : null}
        {podeComprar ? (
          <Link to={`/gestao/insumo?id=${encodeURIComponent(insumo.id)}`} className="botao botao--neutro botao--pequeno">
            Editar
          </Link>
        ) : null}
      </div>
    </article>
  );
}
