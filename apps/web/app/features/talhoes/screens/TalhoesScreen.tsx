import type { Talhao } from "@talhio/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import { ImportarTalhoes } from "~/features/importacao";
import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Icone } from "~/shared/components/Icone";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { hectares, quantos, semAcento } from "~/shared/lib/formato";
import { useSessao } from "~/shared/lib/sessao";

import { useTalhoes } from "../hooks/useTalhoes";
import { useTalhoesEmLote, type AcaoEmLote, type AndamentoDoLote } from "../hooks/useTalhoesEmLote";
import { criadoLaPeloTalhio, porGrupoENome, situacao } from "../situacao";

const talhoesTexto = (n: number) => quantos(n, "talhão", "talhões");
type Filtro = "todos" | "so-no-talhio" | "criados-la";
type Janela = { tipo: "importar" } | { tipo: "agrupar" } | { tipo: "confirmar"; acao: AcaoEmLote } | null;

const FAZENDO: Record<AcaoEmLote, string> = { enviar: "Enviando para a John Deere", arquivar: "Arquivando", apagar: "Apagando" };
const FEITO: Record<AcaoEmLote, (n: number) => string> = {
  enviar: (n) => `${talhoesTexto(n)} na John Deere.`,
  arquivar: (n) => `${talhoesTexto(n)} ${n === 1 ? "arquivado" : "arquivados"}.`,
  apagar: (n) => `${talhoesTexto(n)} ${n === 1 ? "apagado" : "apagados"}.`,
};

/**
 * Todos os talhões da fazenda numa tabela: busca, filtros, seleção e, para o administrador, importar, enviar para a
 * John Deere, agrupar, arquivar e apagar vários de uma vez. É a mesma tela "Talhões" do aplicativo, com a largura do
 * computador.
 */
export function TalhoesScreen() {
  const sessao = useSessao();
  const admin = sessao.status === "logado" && sessao.usuario.papel === "admin";
  const { talhoes, carregando, erro, atualizar, deereLigada } = useTalhoes();
  const lote = useTalhoesEmLote();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  /** Nulo = qualquer grupo; "" = os talhões sem grupo. */
  const [grupoDoFiltro, setGrupoDoFiltro] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [janela, setJanela] = useState<Janela>(null);
  const [nomeDoGrupo, setNomeDoGrupo] = useState("");
  const [erroDoGrupo, setErroDoGrupo] = useState<string | null>(null);

  const ordenados = useMemo(() => [...talhoes].sort(porGrupoENome), [talhoes]);
  const grupos = useMemo(() => [...new Set(ordenados.flatMap((t) => (t.grupo ? [t.grupo] : [])))], [ordenados]);
  const quantosSoNoTalhio = useMemo(() => ordenados.filter((t) => situacao(t).soNoTalhio).length, [ordenados]);
  const quantosCriadosLa = useMemo(() => ordenados.filter(criadoLaPeloTalhio).length, [ordenados]);
  const visiveis = useMemo(() => {
    const termo = semAcento(busca.trim());
    return ordenados.filter(
      (t) =>
        (!termo || semAcento(`${t.nome} ${t.grupo ?? ""}`).includes(termo)) &&
        (filtro === "todos" || (filtro === "so-no-talhio" ? situacao(t).soNoTalhio : criadoLaPeloTalhio(t))) &&
        (grupoDoFiltro === null || (t.grupo ?? "") === grupoDoFiltro),
    );
  }, [ordenados, busca, filtro, grupoDoFiltro]);
  const escolhidos = useMemo(() => ordenados.filter((t) => marcados.has(t.id)), [ordenados, marcados]);
  const paraEnviar = escolhidos.filter((t) => situacao(t).soNoTalhio);
  // Os que existem na conta John Deere (criados pelo Talhio ou vindos de lá): arquivar e apagar mexem lá também.
  const naJohnDeere = escolhidos.length - paraEnviar.length;
  const todosMarcados = visiveis.length > 0 && visiveis.every((t) => marcados.has(t.id));
  const areaVisivel = visiveis.reduce((soma, t) => soma + t.areaHa, 0);

  const alternar = (id: string) =>
    setMarcados((antes) => {
      const novo = new Set(antes);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });
  const marcarTodos = () =>
    setMarcados((antes) => {
      const novo = new Set(antes);
      for (const t of visiveis) (todosMarcados ? novo.delete(t.id) : novo.add(t.id));
      return novo;
    });
  const fazer = (acao: AcaoEmLote) => {
    const lista: Talhao[] = acao === "enviar" ? paraEnviar : escolhidos;
    setJanela(null);
    setMarcados(new Set());
    void lote.rodar(acao, lista);
  };
  const agrupar = async (grupo: string | null) => {
    const falha = await lote.agrupar(escolhidos, grupo);
    if (falha) return setErroDoGrupo(falha);
    setJanela(null);
    setNomeDoGrupo("");
    setErroDoGrupo(null);
    setMarcados(new Set());
  };

  /** O que apagar faz com ESTES talhões: quantos saem também da John Deere e quantos só existem no Talhio. */
  const oQueApaga =
    naJohnDeere === 0
      ? `${escolhidos.length === 1 ? "Ele só existe" : "Eles só existem"} no Talhio: ${escolhidos.length === 1 ? "sai" : "saem"} daqui, com as linhas, e nada muda na John Deere.`
      : paraEnviar.length === 0
        ? `${escolhidos.length === 1 ? "Sai" : "Saem"} do Talhio e também da conta John Deere da fazenda, com as linhas.`
        : `${talhoesTexto(naJohnDeere)} ${naJohnDeere === 1 ? "sai" : "saem"} do Talhio e também da conta John Deere; ${talhoesTexto(paraEnviar.length)} ${paraEnviar.length === 1 ? "só existe" : "só existem"} no Talhio e ${paraEnviar.length === 1 ? "sai" : "saem"} só daqui.`;
  const CONFIRMAR: Record<AcaoEmLote, { titulo: string; texto: string; botao: string }> = {
    enviar: { titulo: `Enviar ${talhoesTexto(paraEnviar.length)} para a John Deere?`, texto: "Eles são criados na conta John Deere da fazenda, com o contorno. É o que permite mandar linha e plano ao trator. Leva alguns segundos por talhão.", botao: "Enviar" },
    arquivar: { titulo: `Arquivar ${talhoesTexto(escolhidos.length)}?`, texto: `Eles somem do mapa e das listas${naJohnDeere > 0 ? ", aqui e na John Deere" : ""}. Dá para restaurar depois, pelo aplicativo (Configurações > Talhões arquivados).`, botao: "Arquivar" },
    apagar: { titulo: `Apagar ${talhoesTexto(escolhidos.length)} de vez?`, texto: `${oQueApaga} Não tem volta.`, botao: "Apagar de vez" },
  };

  if (carregando) return <Carregando />;
  if (erro) return <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />;

  return (
    <section className="tela">
      <Cabecalho
        titulo="Talhões"
        subtitulo={`${talhoesTexto(talhoes.length)}${quantosSoNoTalhio > 0 ? ` · ${quantosSoNoTalhio} só no Talhio` : ""}`}
        direita={
          admin ? (
            <>
              <button type="button" className="botao botao--neutro" onClick={() => setJanela({ tipo: "importar" })}>
                <Icone nome="baixar" tamanho={18} /> Importar arquivos
              </button>
              <Link to="/talhoes/novo" className="botao botao--principal">
                <Icone nome="mais" tamanho={18} /> Desenhar talhão
              </Link>
            </>
          ) : null
        }
      />

      {lote.andamento ? <Andamento andamento={lote.andamento} aoFechar={lote.fechar} /> : null}

      {talhoes.length === 0 ? (
        <Vazio>Nenhum talhão ainda. Importe os talhões da fazenda (KML, DXF do CAD ou Shapefile) para começar.</Vazio>
      ) : (
        <>
          <div className="filtros" role="search">
            <input type="search" aria-label="Buscar talhão" placeholder="Buscar pelo nome ou grupo" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <label>
              <span className="so-leitor">Onde o talhão está</span>
              <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
                <option value="todos">Todos · {ordenados.length}</option>
                <option value="so-no-talhio">Só no Talhio · {quantosSoNoTalhio}</option>
                <option value="criados-la">Criados pelo Talhio na John Deere · {quantosCriadosLa}</option>
              </select>
            </label>
            {grupos.length > 0 ? (
              <label>
                <span className="so-leitor">Grupo</span>
                <select value={grupoDoFiltro ?? "*"} onChange={(e) => setGrupoDoFiltro(e.target.value === "*" ? null : e.target.value)}>
                  <option value="*">Todos os grupos</option>
                  {grupos.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                  <option value="">Sem grupo</option>
                </select>
              </label>
            ) : null}
            <span className="filtros__conta">
              {visiveis.length === talhoes.length ? talhoesTexto(talhoes.length) : `${visiveis.length} de ${talhoesTexto(talhoes.length)}`} · {hectares(areaVisivel)}
            </span>
          </div>

          {visiveis.length === 0 ? (
            <Vazio>Nenhum talhão com esse nome ou filtro.</Vazio>
          ) : (
            <div className="tabela-rolavel">
              <table className="tabela">
                <thead>
                  <tr>
                    {admin ? (
                      <th className="tabela__caixa">
                        <input type="checkbox" aria-label={todosMarcados ? "Desmarcar todos" : "Marcar todos"} checked={todosMarcados} disabled={lote.rodando} onChange={marcarTodos} />
                      </th>
                    ) : null}
                    <th>Talhão</th>
                    <th>Grupo</th>
                    <th className="tabela__numero">Área</th>
                    <th>Onde está</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((t) => {
                    const s = situacao(t);
                    const marcado = marcados.has(t.id);
                    return (
                      <tr key={t.id} className={marcado ? "tabela__linha--marcada" : undefined} onClick={admin && !lote.rodando ? () => alternar(t.id) : undefined}>
                        {admin ? (
                          <td className="tabela__caixa">
                            <input type="checkbox" aria-label={`Marcar ${t.nome}`} checked={marcado} disabled={lote.rodando} onChange={() => alternar(t.id)} onClick={(e) => e.stopPropagation()} />
                          </td>
                        ) : null}
                        <td className="tabela__nome">
                          {t.nome}
                          {admin && (t.doApp || t.deArquivo) ? (
                            <Link to={`/talhoes/${encodeURIComponent(t.id)}/editar`} className="elo elo--na-linha" onClick={(e) => e.stopPropagation()}>
                              Editar
                            </Link>
                          ) : null}
                        </td>
                        <td>{t.grupo ?? <span className="apagado">—</span>}</td>
                        <td className="tabela__numero">{hectares(t.areaHa)}</td>
                        <td>{s.soNoTalhio ? <strong>{s.texto}</strong> : s.texto}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {admin && marcados.size > 0 ? (
        <div className="selecao" role="region" aria-label="Talhões marcados">
          <strong>{marcados.size === 1 ? "1 marcado" : `${marcados.size} marcados`}</strong>
          <button type="button" className="elo" onClick={() => setMarcados(new Set())}>
            Desmarcar
          </button>
          <span className="selecao__espaco" />
          {deereLigada && paraEnviar.length > 0 ? (
            <button type="button" className="botao botao--principal" onClick={() => setJanela({ tipo: "confirmar", acao: "enviar" })}>
              Enviar {paraEnviar.length === escolhidos.length ? "" : `${paraEnviar.length} `}para a John Deere
            </button>
          ) : null}
          <button type="button" className="botao botao--neutro" onClick={() => setJanela({ tipo: "agrupar" })}>
            Agrupar
          </button>
          <button type="button" className="botao botao--neutro" onClick={() => setJanela({ tipo: "confirmar", acao: "arquivar" })}>
            Arquivar
          </button>
          <button type="button" className="botao botao--perigo" onClick={() => setJanela({ tipo: "confirmar", acao: "apagar" })}>
            Apagar de vez
          </button>
        </div>
      ) : null}

      <Dialogo aberto={janela?.tipo === "importar"} titulo="Importar talhões" aoFechar={() => setJanela(null)}>
        <ImportarTalhoes aoTerminar={() => setJanela(null)} />
      </Dialogo>

      <Dialogo aberto={janela?.tipo === "confirmar"} titulo={janela?.tipo === "confirmar" ? CONFIRMAR[janela.acao].titulo : ""} aoFechar={() => setJanela(null)}>
        {janela?.tipo === "confirmar" ? (
          <>
            <p>{CONFIRMAR[janela.acao].texto}</p>
            <div className="acoes">
              <button type="button" className="botao botao--neutro" onClick={() => setJanela(null)}>
                Cancelar
              </button>
              <button type="button" className={`botao ${janela.acao === "apagar" ? "botao--perigo-cheio" : "botao--principal"}`} onClick={() => fazer(janela.acao)}>
                {CONFIRMAR[janela.acao].botao}
              </button>
            </div>
          </>
        ) : null}
      </Dialogo>

      <Dialogo aberto={janela?.tipo === "agrupar"} titulo={`Agrupar ${talhoesTexto(escolhidos.length)}`} aoFechar={() => setJanela(null)}>
        <form
          className="pilha"
          onSubmit={(e) => {
            e.preventDefault();
            if (nomeDoGrupo.trim()) void agrupar(nomeDoGrupo.trim());
          }}>
          <p className="apoio">O grupo junta talhões sob um nome (quarteirão, fazenda) para organizar a lista e o mapa. Não muda nada na John Deere.</p>
          <label className="campo">
            <span>Nome do grupo</span>
            <input list="grupos-que-existem" maxLength={40} autoFocus placeholder="Ex.: Quarteirão 3" value={nomeDoGrupo} onChange={(e) => setNomeDoGrupo(e.target.value)} />
            <datalist id="grupos-que-existem">
              {grupos.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </label>
          {erroDoGrupo ? (
            <p className="erro" role="alert">
              {erroDoGrupo}
            </p>
          ) : null}
          <div className="acoes">
            {escolhidos.some((t) => t.grupo) ? (
              <button type="button" className="botao botao--neutro" onClick={() => void agrupar(null)}>
                Tirar do grupo
              </button>
            ) : null}
            <button type="submit" className="botao botao--principal" disabled={nomeDoGrupo.trim().length === 0}>
              Salvar grupo
            </button>
          </div>
        </form>
      </Dialogo>
    </section>
  );
}

/** O lote andando ("7 de 23") e, no fim, o que deu certo e o que não deu, com o motivo de cada um. */
function Andamento({ andamento, aoFechar }: { andamento: AndamentoDoLote; aoFechar: () => void }) {
  const certos = andamento.total - andamento.falhas.length;
  if (!andamento.terminou) {
    return (
      <p className="aviso" role="status">
        <span className="girando" aria-hidden /> {FAZENDO[andamento.acao]}: {andamento.feitos} de {andamento.total}. Deixe esta aba aberta até terminar.
      </p>
    );
  }
  return (
    <div className={`aviso ${andamento.falhas.length ? "aviso--atencao" : "aviso--bom"}`} role="alert">
      {certos > 0 ? <p>{FEITO[andamento.acao](certos)}</p> : null}
      {andamento.falhas.length > 0 ? (
        <>
          <strong>
            {talhoesTexto(andamento.falhas.length)} não {andamento.falhas.length === 1 ? "deu" : "deram"} certo:
          </strong>
          <ul>
            {andamento.falhas.map((f) => (
              <li key={f.nome}>
                {f.nome}: {f.motivo}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <button type="button" className="elo" onClick={aoFechar}>
        Entendi
      </button>
    </div>
  );
}
