import { emFalta, NOME_DO_GRUPO, type GrupoDeInsumo } from "@talhio/shared";
import { useState } from "react";
import { Link } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { useSouAdmin } from "~/shared/lib/sessao";

import { CartaoDoInsumo } from "../components/CartaoDoInsumo";
import { useEstoque } from "../hooks/useGestao";

const FILTROS: { valor: GrupoDeInsumo | "todos"; rotulo: string }[] = [{ valor: "todos", rotulo: "Todos" }, ...(["semente", "fertilizante", "defensivo", "outro"] as const).map((valor) => ({ valor, rotulo: NOME_DO_GRUPO[valor] }))];

/** Estoque de insumos: quanto tem, quanto os planos ainda vão tirar e o que vai faltar. Os que faltam vêm primeiro. */
export function EstoqueScreen() {
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const admin = useSouAdmin();
  const [filtro, setFiltro] = useState<GrupoDeInsumo | "todos">("todos");
  const lista = insumos.filter((i) => filtro === "todos" || i.grupo === filtro).sort((a, b) => Number(emFalta(b)) - Number(emFalta(a)) || a.nome.localeCompare(b.nome));
  const faltando = insumos.filter(emFalta).length;
  return (
    <section className="tela">
      <Cabecalho
        voltar="/gestao"
        titulo="Estoque de insumos"
        subtitulo={carregando ? null : faltando ? `${faltando} ${faltando === 1 ? "insumo vai faltar" : "insumos vão faltar"} para o que está planejado` : "Saldo e aviso de falta só para insumos com compra lançada"}
        direita={
          admin ? (
            <Link to="/gestao/compra" className="botao botao--principal">
              Compra de um insumo novo
            </Link>
          ) : null
        }
      >
        <div className="segmentos" role="tablist" aria-label="Grupo">
          {FILTROS.map((f) => (
            <button key={f.valor} type="button" role="tab" aria-selected={filtro === f.valor} className={filtro === f.valor ? "segmento segmento--ativo" : "segmento"} onClick={() => setFiltro(f.valor)}>
              {f.rotulo}
            </button>
          ))}
        </div>
      </Cabecalho>
      {carregando ? (
        <Carregando />
      ) : erro ? (
        <ErroComTentarDeNovo mensagem="Não consegui abrir o estoque." aoTentar={atualizar} />
      ) : lista.length === 0 ? (
        <Vazio>{insumos.length ? "Nenhum insumo deste grupo." : "Nenhum insumo ainda. O que for escrito nos planos (produto e variedade) aparece aqui sozinho; as compras entram por \"Compra de um insumo novo\"."}</Vazio>
      ) : (
        <div className="grade-de-cartoes">
          {lista.map((i) => (
            <CartaoDoInsumo key={i.id} insumo={i} podeComprar={admin} />
          ))}
        </div>
      )}
    </section>
  );
}
