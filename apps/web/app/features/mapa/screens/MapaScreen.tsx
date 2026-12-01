import { Link } from "react-router";

import { MapaBase } from "~/mapa-motor";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { hectares, quantos } from "~/shared/lib/formato";

import { useMapaDaFazenda } from "../hooks/useMapaDaFazenda";

const ESTADO = { trabalhando: "Trabalhando", parada: "Parada", "sem-sinal": "Sem sinal" } as const;

/**
 * O mapa da fazenda na tela grande: talhões e máquinas sobre a foto de satélite, com um painel ao lado para ligar
 * e desligar grupos (quarteirões), ver as máquinas e os dados do talhão tocado.
 */
export function MapaScreen() {
  const mapa = useMapaDaFazenda();
  if (mapa.carregando) return <Carregando />;
  if (mapa.erro) return <ErroComTentarDeNovo mensagem={mapa.erro.message} aoTentar={mapa.atualizar} />;

  return (
    <section className="tela tela--mapa">
      <aside className="lateral" aria-label="O que aparece no mapa">
        <h1>Mapa</h1>
        <p className="apoio">{quantos(mapa.quantosTalhoes, "talhão no mapa", "talhões no mapa")}</p>

        {mapa.selecionado ? (
          <div className="cartao" aria-live="polite">
            <h2>{mapa.selecionado.nome}</h2>
            <dl className="dados">
              <dt>Área</dt>
              <dd>{hectares(mapa.selecionado.areaHa)}</dd>
              <dt>Grupo</dt>
              <dd>{mapa.selecionado.grupo ?? "—"}</dd>
              <dt>Onde está</dt>
              <dd>{mapa.selecionado.onde}</dd>
              <dt>Máquinas agora</dt>
              <dd>{mapa.selecionado.maquinas.length ? mapa.selecionado.maquinas.join(", ") : "Nenhuma"}</dd>
            </dl>
            {mapa.selecionado.doApp ? (
              <Link to={`/talhoes/${encodeURIComponent(mapa.selecionado.id)}/editar`} className="botao botao--neutro botao--pequeno">
                Editar este talhão
              </Link>
            ) : null}
            <button type="button" className="elo" onClick={() => mapa.selecionar(null)}>
              Fechar
            </button>
          </div>
        ) : (
          <p className="apoio">Clique num talhão para ver os dados dele.</p>
        )}

        {mapa.grupos.some((g) => g.nome !== "") ? (
          <fieldset className="grupo-de-opcoes">
            <legend>Grupos de talhões</legend>
            {mapa.grupos.map((g) => (
              <label key={g.nome || "sem-grupo"} className="opcao">
                <input type="checkbox" checked={!mapa.escondidos.has(g.nome)} onChange={() => mapa.alternarGrupo(g.nome)} />
                <span>
                  {g.nome || "Sem grupo"}
                  <small>
                    {quantos(g.quantos, "talhão", "talhões")} · {hectares(g.areaHa)}
                  </small>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="apoio">Para ligar e desligar partes da fazenda aqui, monte grupos na tela Talhões (marque os talhões e clique em "Agrupar").</p>
        )}

        <h2>Máquinas</h2>
        {mapa.maquinas.length === 0 ? (
          <p className="apoio">Nenhuma máquina.</p>
        ) : (
          <ul className="lista-de-maquinas">
            {mapa.maquinas.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => mapa.irParaMaquina(m.id)} disabled={!m.talhaoId}>
                  <span className={`ponto ponto--${m.status}`} aria-hidden />
                  <span>
                    {m.nome}
                    <small>{ESTADO[m.status]}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <MapaBase talhoes={mapa.talhoesGeo} maquinas={mapa.maquinasGeo} limites={mapa.limites} talhaoSelecionadoId={mapa.selecionado?.id ?? null} aoTocarTalhao={mapa.selecionar} aoTocarMaquina={mapa.irParaMaquina} />
    </section>
  );
}
