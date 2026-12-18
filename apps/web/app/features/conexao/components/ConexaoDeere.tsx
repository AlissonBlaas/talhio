import { useState } from "react";

import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { useSouAdmin } from "~/shared/lib/sessao";

import { useConectarDeere, useConexaoDeere, useMudarConexao, useOrganizacoesDeere } from "../hooks/useConexaoDeere";

/**
 * A ligação com a John Deere na Config: conectar (login no site da John Deere, neste navegador), escolher as
 * organizações e liberar o acesso. Ficando pronta, abre a tela de importação; terminada, ela volta para cá.
 */
export function ConexaoDeere() {
  const admin = useSouAdmin();
  const { conexao, carregando, erro, atualizar } = useConexaoDeere();
  if (carregando) return <Carregando />;
  if (erro || !conexao) return <ErroComTentarDeNovo mensagem={erro?.message ?? "Não consegui ver a conexão."} aoTentar={atualizar} />;
  if (conexao.modo === "demonstracao") return <div className="cartao"><h2>Modo demonstração</h2><p className="apoio">Esta fazenda usa dados de exemplo. Não há conta John Deere para conectar.</p></div>;
  if (!admin && conexao.estado !== "pronto") return <div className="cartao"><h2>John Deere</h2><p className="apoio">Ainda não conectada. Só o administrador da fazenda conecta.</p></div>;

  switch (conexao.estado) {
    case "desconectado":
      return <Conectar />;
    case "escolher-organizacao":
      return <EscolherOrganizacoes marcadasAntes={conexao.organizacaoIds} />;
    case "liberar-acesso":
      return <LiberarAcesso nome={conexao.organizacaoNome} />;
    default:
      return <Conectada nome={conexao.organizacaoNome} ids={conexao.organizacaoIds} admin={admin} />;
  }
}

function Conectar() {
  const { conectar, conectando, erro } = useConectarDeere();
  return (
    <div className="cartao">
      <h2>Conecte a conta John Deere</h2>
      <p className="apoio">
        Você entra no site da John Deere e clica em Permitir. O Talhio nunca vê a sua senha. Com a permissão, lemos as máquinas, os talhões e as operações.
      </p>
      {erro ? <p className="erro">{erro.message}</p> : null}
      <div className="acoes acoes--inicio">
        <button type="button" className="botao botao--principal" disabled={conectando} onClick={conectar}>
          {conectando ? "Abrindo a John Deere…" : "Conectar com a John Deere"}
        </button>
      </div>
    </div>
  );
}

function Conectada({ nome, ids, admin }: { nome: string | null; ids: string[]; admin: boolean }) {
  const [trocando, setTrocando] = useState(false);
  return (
    <div className="cartao">
      <h2>John Deere conectada</h2>
      <p className="apoio">Em uso: {nome ?? "—"}. As máquinas e os talhões já são lidos.</p>
      {trocando ? (
        <EscolherOrganizacoes marcadasAntes={ids} aoCancelar={() => setTrocando(false)} />
      ) : admin ? (
        <div className="acoes acoes--inicio">
          <button type="button" className="botao botao--neutro" onClick={() => setTrocando(true)}>
            Escolher organizações
          </button>
        </div>
      ) : null}
    </div>
  );
}

function EscolherOrganizacoes({ marcadasAntes, aoCancelar }: { marcadasAntes: string[]; aoCancelar?: () => void }) {
  const { organizacoes, carregando, erro, atualizar } = useOrganizacoesDeere(true);
  const { escolher, escolhendo, erro: erroAoEscolher } = useMudarConexao();
  const [marcadas, setMarcadas] = useState<string[]>(marcadasAntes);
  const alternar = (id: string) => setMarcadas((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]));
  const corpo = (
    <>
      <p className="apoio">A conta pode ter mais de uma organização, e as máquinas e os talhões podem estar em organizações diferentes. Marque todas que quer ver juntas.</p>
      {carregando ? (
        <Carregando />
      ) : erro ? (
        <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />
      ) : organizacoes.length === 0 ? (
        <p className="apoio">Nenhuma organização encontrada nesta conta John Deere.</p>
      ) : (
        <div className="pilha">
          {organizacoes.map((o) => (
            <label key={o.id} className="interruptor">
              <input type="checkbox" checked={marcadas.includes(o.id)} disabled={escolhendo} onChange={() => alternar(o.id)} />
              <span>
                <strong>{o.nome}</strong>
                {o.precisaLiberar ? <span className="apoio">Falta liberar o acesso</span> : null}
              </span>
            </label>
          ))}
        </div>
      )}
      {erroAoEscolher ? <p className="erro">{erroAoEscolher.message}</p> : null}
      <div className="acoes acoes--inicio">
        <button type="button" className="botao botao--principal" disabled={escolhendo || marcadas.length === 0} onClick={() => escolher(marcadas)}>
          {escolhendo ? "Salvando…" : "Salvar"}
        </button>
        {aoCancelar ? (
          <button type="button" className="botao botao--neutro" onClick={aoCancelar}>
            Cancelar
          </button>
        ) : null}
      </div>
    </>
  );
  if (aoCancelar) return corpo;
  return (
    <div className="cartao">
      <h2>Quais organizações da fazenda?</h2>
      {corpo}
    </div>
  );
}

function LiberarAcesso({ nome }: { nome: string | null }) {
  const { organizacoes } = useOrganizacoesDeere(true);
  const { conferir, conferindo, erro } = useMudarConexao();
  const url = organizacoes.find((o) => o.nome === nome)?.urlLiberar ?? null;
  return (
    <div className="cartao">
      <h2>Libere o Talhio na John Deere</h2>
      <p className="apoio">A organização {nome ?? ""} ainda precisa liberar o acesso do Talhio. Abra o site da John Deere, marque a organização e confirme. Depois volte aqui e clique em "Já liberei".</p>
      {erro ? <p className="erro">{erro.message}</p> : null}
      <div className="acoes acoes--inicio">
        {url ? (
          <a className="botao botao--principal" href={url} target="_blank" rel="noopener noreferrer">
            Abrir o site da John Deere
          </a>
        ) : null}
        <button type="button" className="botao botao--neutro" disabled={conferindo} onClick={conferir}>
          {conferindo ? "Conferindo…" : "Já liberei"}
        </button>
      </div>
    </div>
  );
}
