import { NOME_DO_ESTAGIO, type Manejo } from "@talhio/shared";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { useSouAdmin } from "~/shared/lib/sessao";

import { BarraDeCustos } from "../components/BarraDeCustos";
import { ItemDoManejo } from "../components/ItemDoManejo";
import { useApagarManejo, useCadernoDoTalhao } from "../hooks/useGestao";
import { ha, reais, reaisComCentavos } from "../textos";

/** Caderno de campo do talhão: o custo da safra e a linha do tempo de tudo que foi (e vai ser) feito nele. */
export function CadernoDoTalhaoScreen() {
  const id = useParams().id ?? "";
  const navegar = useNavigate();
  const { caderno, carregando, erro, atualizar } = useCadernoDoTalhao(id);
  const admin = useSouAdmin();
  const apagar = useApagarManejo();
  const [apagando, setApagando] = useState<Manejo | null>(null);
  const talhao = caderno?.talhao;
  const lancar = `/gestao/talhoes/${encodeURIComponent(id)}/lancar`;
  const subtitulo = talhao
    ? [talhao.cultura ? `${talhao.cultura}${talhao.variedade ? ` ${talhao.variedade}` : ""}` : "Sem cultura", ha(talhao.areaHa), talhao.diasDesdePlantio !== null ? `${talhao.diasDesdePlantio} dias do plantio` : NOME_DO_ESTAGIO[talhao.estagio]].join(" · ")
    : null;

  return (
    <section className="tela">
      <Cabecalho
        voltar="/gestao"
        titulo={talhao ? `Caderno do ${talhao.nome}` : "Caderno de campo"}
        subtitulo={subtitulo}
        direita={
          admin && talhao ? (
            <Link to={lancar} className="botao botao--principal">
              Lançar manejo à mão
            </Link>
          ) : null
        }
      />
      {carregando ? (
        <Carregando />
      ) : erro || !caderno || !talhao ? (
        <ErroComTentarDeNovo mensagem="Não consegui abrir o caderno deste talhão." aoTentar={atualizar} />
      ) : (
        <div className="gestao__caderno">
          <div className="cartao gestao__custo">
            <span className="rotulo">Custo neste talhão</span>
            <dl className="trio trio--grande">
              <div>
                <dt>por hectare</dt>
                <dd>{reais(talhao.custo.porHa)}</dd>
              </div>
              <div>
                <dt>{talhao.custo.porSaca !== null ? "por saca colhida" : "no total"}</dt>
                <dd>{talhao.custo.porSaca !== null ? reaisComCentavos(talhao.custo.porSaca) : reais(talhao.custo.total)}</dd>
              </div>
            </dl>
            <BarraDeCustos porGrupo={talhao.custo.porGrupo} />
          </div>
          <div>
            <h2 className="secao">Linha do tempo</h2>
            <p className="apoio">Linha cheia é o que já foi feito; tracejada, o que está planejado. Os planos entram sozinhos, com a área que as máquinas cobriram.</p>
            {caderno.manejos.length === 0 ? (
              <Vazio>Nenhum plano nem lançamento neste talhão nesta safra.</Vazio>
            ) : (
              <ol className="linha-do-tempo">
                {caderno.manejos.map((m) => (
                  <ItemDoManejo
                    key={m.id}
                    manejo={m}
                    aoConfirmar={admin && m.origem === "plano" && m.situacao !== "planejado" && m.planoId ? () => navegar(`${lancar}?planoId=${encodeURIComponent(m.planoId!)}`) : undefined}
                    aoCorrigir={admin && m.origem === "manual" ? () => navegar(`${lancar}?manejoId=${encodeURIComponent(m.id)}`) : undefined}
                    aoApagar={admin && m.origem === "manual" ? () => setApagando(m) : undefined}
                  />
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
      <Dialogo aberto={!!apagando} titulo="Apagar este lançamento?" aoFechar={() => setApagando(null)}>
        <p>{apagando?.titulo}. O que ele tirou do estoque volta, e o custo sai do talhão. Se ele confirmava um plano, volta a valer a estimativa do plano.</p>
        {apagar.erro ? <p className="aviso aviso--atencao">{apagar.erro.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setApagando(null)}>
            Cancelar
          </button>
          <button type="button" className="botao botao--perigo-cheio" disabled={apagar.salvando} onClick={() => apagando && apagar.fazer(apagando.id, { onSuccess: () => setApagando(null) })}>
            {apagar.salvando ? "Apagando…" : "Apagar"}
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
