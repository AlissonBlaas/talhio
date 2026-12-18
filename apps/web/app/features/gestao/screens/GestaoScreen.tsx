import { NOME_DO_ESTAGIO, NOME_DO_MANEJO } from "@talhio/shared";
import { Link, useNavigate } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";

import { BarraDeCustos } from "../components/BarraDeCustos";
import { PortaDaGestao } from "../components/PortaDaGestao";
import { useResumoDaSafra } from "../hooks/useGestao";
import { useTalhoesDaSafra } from "../hooks/useTalhoesDaSafra";
import { diaCurto, ha, reais } from "../textos";

/** Gestão da safra: quanto custou até agora, em que pé está cada talhão e se o estoque dá para o que falta. */
export function GestaoScreen() {
  const navegar = useNavigate();
  const { resumo, carregando, erro, atualizar } = useResumoDaSafra();
  const talhoes = useTalhoesDaSafra(resumo?.talhoes ?? []);
  return (
    <section className="tela">
      <Cabecalho
        titulo="Gestão da safra"
        subtitulo={resumo ? `Safra ${resumo.safra} · ${ha(resumo.areaHa)}` : "Caderno de campo, estoque e custos"}
        direita={
          <>
            <Link to="/gestao/comecar" className="botao botao--neutro">
              Ver o passo a passo
            </Link>
            <Link to="/gestao/estoque" className="botao botao--principal">
              Estoque de insumos
            </Link>
          </>
        }
      />
      <PortaDaGestao />
      {carregando ? (
        <Carregando />
      ) : erro || !resumo ? (
        <ErroComTentarDeNovo mensagem="Não consegui abrir a safra agora." aoTentar={atualizar} />
      ) : (
        <>
          <div className="gestao__topo">
            <div className="cartao">
              <span className="rotulo">Custo da safra até hoje</span>
              <dl className="trio trio--grande">
                <div>
                  <dt>por hectare</dt>
                  <dd>{reais(resumo.custoPorHa)}</dd>
                </div>
                <div>
                  <dt>no total</dt>
                  <dd>{reais(resumo.custoTotal)}</dd>
                </div>
              </dl>
              <BarraDeCustos porGrupo={resumo.porGrupo} />
            </div>
            <div className="gestao__lado">
              <div className="cartao">
                <dl className="trio trio--grande">
                  <div>
                    <dt>plantados de {ha(resumo.areaHa)}</dt>
                    <dd>{ha(resumo.areaPlantadaHa)}</dd>
                  </div>
                  <div>
                    <dt>{resumo.areaColhidaHa ? `em ${ha(resumo.areaColhidaHa)} colhidos` : "nada colhido ainda"}</dt>
                    <dd>{resumo.produtividadeScHa !== null ? `${resumo.produtividadeScHa.toLocaleString("pt-BR")} sc/ha` : "—"}</dd>
                  </div>
                </dl>
              </div>
              <Link to="/gestao/estoque" className={`cartao cartao--elo${resumo.insumosEmFalta > 0 ? " insumo--falta" : ""}`}>
                <strong>Estoque de insumos</strong>
                <span className="apoio">
                  {resumo.insumosEmFalta > 0
                    ? `${resumo.insumosEmFalta} ${resumo.insumosEmFalta === 1 ? "insumo precisa" : "insumos precisam"} de compra para o que está planejado`
                    : "Tudo o que está planejado tem estoque"}
                </span>
              </Link>
            </div>
          </div>

          <p className="apoio">
            {resumo.manejosTotal === 0
              ? "Nenhum manejo nesta safra ainda. Os planos entram sozinhos no caderno de cada talhão, com a área que as máquinas cobriram."
              : `${resumo.manejosAutomaticos} de ${resumo.manejosTotal} manejos vieram sozinhos dos planos, com o consumo estimado pela área que as máquinas cobriram. O resto foi lançado à mão.`}
            {resumo.dieselLitros && resumo.precoDoDiesel === null ? " O diesel ficou fora do custo: informe o preço em Config." : ""}
          </p>

          <h2 className="secao">Talhões</h2>
          {resumo.talhoes.length === 0 ? (
            <Vazio>A fazenda ainda não tem talhões. Importe ou desenhe os talhões para começar o caderno.</Vazio>
          ) : (
            <>
              <div className="filtros" role="search">
                <input type="search" aria-label="Buscar talhão" placeholder="Buscar pelo nome, grupo ou cultura" value={talhoes.busca} onChange={(e) => talhoes.setBusca(e.target.value)} />
              </div>
              {talhoes.total === 0 ? (
                <Vazio>Nenhum talhão com “{talhoes.busca}”.</Vazio>
              ) : (
                <div className="cartao tabela-rolavel">
                  <table className="tabela">
                    <thead>
                      <tr>
                        <th>Talhão</th>
                        <th>Cultura</th>
                        <th>Estágio</th>
                        <th>Último manejo</th>
                        <th className="tabela__numero">Área</th>
                        <th className="tabela__numero">Custo/ha</th>
                        <th className="tabela__numero">sc/ha</th>
                      </tr>
                    </thead>
                    <tbody>
                      {talhoes.lista.map((t) => (
                        <tr key={t.id} className="tabela__linha--elo" onClick={() => navegar(`/gestao/talhoes/${encodeURIComponent(t.id)}`)}>
                          <td className="tabela__nome">
                            <Link to={`/gestao/talhoes/${encodeURIComponent(t.id)}`}>{t.nome}</Link>
                            {t.grupo ? <span className="apoio"> · {t.grupo}</span> : null}
                          </td>
                          <td>{t.cultura ? `${t.cultura}${t.variedade ? ` ${t.variedade}` : ""}` : "—"}</td>
                          <td>
                            {NOME_DO_ESTAGIO[t.estagio]}
                            {t.diasDesdePlantio !== null ? <span className="apoio"> · {t.diasDesdePlantio} dias</span> : null}
                          </td>
                          <td>{t.ultimoManejo ? `${NOME_DO_MANEJO[t.ultimoManejo.tipo]}, ${diaCurto(t.ultimoManejo.dia)}` : "—"}</td>
                          <td className="tabela__numero">{ha(t.areaHa)}</td>
                          <td className="tabela__numero">{reais(t.custo.porHa)}</td>
                          <td className="tabela__numero">{t.produtividadeScHa !== null ? t.produtividadeScHa.toLocaleString("pt-BR") : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {talhoes.paginas > 1 ? (
                <nav className="paginas" aria-label="Páginas de talhões">
                  <button type="button" className="botao botao--neutro botao--pequeno" disabled={!talhoes.anterior} onClick={talhoes.anterior}>
                    ‹ Anterior
                  </button>
                  <span className="apoio">{talhoes.faixa}</span>
                  <button type="button" className="botao botao--neutro botao--pequeno" disabled={!talhoes.proxima} onClick={talhoes.proxima}>
                    Próxima ›
                  </button>
                </nav>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  );
}
