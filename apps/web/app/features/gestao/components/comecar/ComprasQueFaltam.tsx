import { NOME_DO_GRUPO } from "@talhio/shared";
import { Link } from "react-router";

import { Icone } from "~/shared/components/Icone";
import { useSouAdmin } from "~/shared/lib/sessao";

import { useEstoque } from "../../hooks/useGestao";
import { enderecoDoPasso } from "../../hooks/useApresentacao";
import { quantidade } from "../../textos";

const MOSTRAR = 6;

/**
 * O passo prático da apresentação, com os dados da fazenda: os insumos que os planos já usam e ainda não têm compra
 * lançada, cada um com o atalho para lançar. Quem lança volta para este mesmo passo (`volta`).
 */
export function ComprasQueFaltam({ passo }: { passo: number }) {
  const admin = useSouAdmin();
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const volta = encodeURIComponent(enderecoDoPasso(passo));
  const semCompra = insumos.filter((i) => i.saldo === null).sort((a, b) => b.previsto - a.previsto || a.nome.localeCompare(b.nome));
  const lancados = insumos.filter((i) => i.saldo !== null);
  const comCompra = lancados.length;
  // Os já lançados ficam embaixo, riscados de feito, para a pessoa ver o avanço ao voltar de uma compra.
  const feitos = lancados.slice(0, Math.max(0, MOSTRAR - Math.min(semCompra.length, MOSTRAR)));

  if (carregando) return <p className="apoio compras-que-faltam__carregando">Procurando os insumos dos seus planos…</p>;
  if (erro)
    return (
      <p className="apoio">
        Não consegui abrir o estoque agora.{" "}
        <button type="button" className="elo" onClick={atualizar}>
          Tentar de novo
        </button>
      </p>
    );

  return (
    <div className="compras-que-faltam">
      {insumos.length ? (
        <div className="compras-que-faltam__placar">
          <div className="compras-que-faltam__tracos" aria-hidden="true">
            {insumos.slice(0, 24).map((i, n) => (
              <span key={i.id} className={n < comCompra ? "cheio" : ""} />
            ))}
          </div>
          <span>
            <strong>{comCompra}</strong> de {insumos.length} {insumos.length === 1 ? "insumo tem" : "insumos têm"} compra lançada
          </span>
        </div>
      ) : null}

      {semCompra.length ? (
        <ul className="compras-que-faltam__lista">
          {semCompra.slice(0, MOSTRAR).map((i) => (
            <li key={i.id}>
              <div>
                <strong>{i.nome}</strong>
                <span className="apoio">
                  {NOME_DO_GRUPO[i.grupo]}
                  {i.previsto ? (
                    <>
                      {" · os planos ainda vão usar "}
                      <span className="sem-quebra">{quantidade(i.previsto, i.unidade)}</span>
                    </>
                  ) : null}
                </span>
              </div>
              {admin ? (
                <Link to={`/gestao/compra?insumoId=${encodeURIComponent(i.id)}&volta=${volta}`} className="botao botao--neutro botao--pequeno">
                  Lançar compra
                </Link>
              ) : null}
            </li>
          ))}
          {feitos.map((i) => (
            <li key={i.id} className="compras-que-faltam__feito">
              <div>
                <strong>{i.nome}</strong>
                <span className="apoio">
                  Em estoque: <span className="sem-quebra">{quantidade(i.saldo ?? 0, i.unidade)}</span>
                </span>
              </div>
              <span className="compras-que-faltam__selo">
                <Icone nome="confere" tamanho={16} espessura={2.6} /> Lançada
              </span>
            </li>
          ))}
          {semCompra.length > MOSTRAR ? (
            <li className="compras-que-faltam__mais">
              <Link to="/gestao/estoque" className="elo">
                E mais {semCompra.length - MOSTRAR} no estoque
              </Link>
            </li>
          ) : null}
        </ul>
      ) : insumos.length ? (
        <p className="compras-que-faltam__pronto">
          <Icone nome="confere" tamanho={18} espessura={2.4} /> Todos os insumos dos planos já têm compra lançada.
        </p>
      ) : (
        <p className="apoio">Seus planos ainda não citam nenhum produto nem variedade. Quando citarem, eles aparecem aqui. Já dá para lançar o que está no galpão.</p>
      )}

      {admin ? (
        <Link to={`/gestao/compra?volta=${volta}`} className="botao botao--principal">
          <Icone nome="mais" tamanho={18} espessura={2.4} /> Compra de um insumo novo
        </Link>
      ) : (
        <p className="apoio">Quem lança as compras é o administrador da fazenda.</p>
      )}
    </div>
  );
}
