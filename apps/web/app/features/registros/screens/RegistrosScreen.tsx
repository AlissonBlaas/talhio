import { tipoDoRegistro, type CategoriaDoRegistro, type RegistroDeCampo } from "@talhio/shared";
import { useState } from "react";
import { Link } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { useSouAdmin } from "~/shared/lib/sessao";

import { CartaoDoRegistro } from "../components/CartaoDoRegistro";
import { useApagarRegistro, useRegistros } from "../hooks/useRegistros";
import { CATEGORIAS } from "../textos";

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Os registros de campo da fazenda, do mais novo para o mais antigo: o que foi visto na lavoura, com fotos, quem e
 * onde. Registrar é no aplicativo (precisa do GPS do celular); aqui se lê, se vai ao ponto no mapa e se apaga.
 */
export function RegistrosScreen() {
  const admin = useSouAdmin();
  const { registros, carregando, erro, atualizar } = useRegistros();
  const { apagar, apagando } = useApagarRegistro();
  const [categoria, setCategoria] = useState<CategoriaDoRegistro | "todas">("todas");
  const [pessoa, setPessoa] = useState<string>("todas");
  const [busca, setBusca] = useState("");
  const [apagandoQual, setApagandoQual] = useState<RegistroDeCampo | null>(null);
  const [falha, setFalha] = useState<string | null>(null);

  // Quem da fazenda já registrou algo, em ordem alfabética.
  const pessoas = [...new Set(registros.map((r) => r.autorNome))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const termo = semAcento(busca.trim());
  const visiveis = registros.filter((r) => (categoria === "todas" || tipoDoRegistro(r) === categoria) && (pessoa === "todas" || r.autorNome === pessoa) && (!termo || semAcento(`${r.texto} ${r.autorNome} ${r.talhaoNome ?? ""}`).includes(termo)));

  return (
    <section className="tela tela--estreita">
      <Cabecalho titulo="Registros de campo" subtitulo="O que foi visto na lavoura, e onde">
        {registros.length > 0 ? (
          <div className="filtros">
            <input type="search" aria-label="Buscar nos registros" placeholder="Buscar no texto, pessoa ou talhão" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select aria-label="Tipo de registro" value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaDoRegistro | "todas")}>
              <option value="todas">Todos os tipos</option>
              {CATEGORIAS.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.rotulo}
                </option>
              ))}
            </select>
            {pessoas.length > 1 ? (
              <select aria-label="Quem registrou" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
                <option value="todas">Todas as pessoas</option>
                {pessoas.map((nome) => (
                  <option key={nome} value={nome}>
                    {nome}
                  </option>
                ))}
              </select>
            ) : null}
            {visiveis.length !== registros.length ? <span className="filtros__conta">{visiveis.length} de {registros.length}</span> : null}
          </div>
        ) : null}
      </Cabecalho>
      {carregando ? (
        <Carregando />
      ) : erro ? (
        <ErroComTentarDeNovo mensagem="Não consegui ver os registros agora." aoTentar={atualizar} />
      ) : registros.length === 0 ? (
        <Vazio>Nenhum registro ainda. Quando alguém vir planta daninha, inseto, doença ou outro problema na lavoura, registra pelo aplicativo, no lugar onde está. O ponto aparece aqui e no mapa para todos.</Vazio>
      ) : visiveis.length === 0 ? (
        <Vazio>Nenhum registro com esse filtro.</Vazio>
      ) : (
        <div className="lista-de-registros">
          {falha ? (
            <p className="aviso" role="alert">
              {falha}
            </p>
          ) : null}
          {visiveis.map((r) => (
            <CartaoDoRegistro key={r.id} registro={r}>
              <Link to={`/mapa?registro=${encodeURIComponent(r.id)}`} className="botao botao--neutro botao--pequeno">
                Ver no mapa
              </Link>
              {r.meu || admin ? (
                <button type="button" className="botao botao--perigo botao--pequeno" onClick={() => setApagandoQual(r)}>
                  Apagar
                </button>
              ) : null}
            </CartaoDoRegistro>
          ))}
        </div>
      )}
      <Dialogo aberto={apagandoQual !== null} titulo="Apagar este registro?" aoFechar={() => setApagandoQual(null)}>
        <p>Ele some do mapa e da lista para todos da fazenda, junto com as fotos. Não tem volta.</p>
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setApagandoQual(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="botao botao--perigo-cheio"
            disabled={apagando}
            onClick={() => {
              if (!apagandoQual) return;
              setFalha(null);
              apagar(apagandoQual.id, { onSuccess: () => setApagandoQual(null), onError: (e) => (setApagandoQual(null), setFalha(`Não consegui apagar: ${e.message}`)) });
            }}>
            Apagar
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
