import type { ConviteCriado, PapelNaFazenda, PessoaDaEquipe } from "@talhio/shared";
import { useState, type FormEvent } from "react";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { diaPorExtenso } from "~/shared/lib/formato";

import { useEquipe } from "../hooks/useEquipe";

const PAPEL: Record<PapelNaFazenda, string> = { admin: "Administrador", leitura: "Só consulta" };

type Janela = { tipo: "convidar" } | { tipo: "remover"; pessoa: PessoaDaEquipe } | { tipo: "passar"; pessoa: PessoaDaEquipe } | null;

export function EquipeScreen() {
  const e = useEquipe();
  const [janela, setJanela] = useState<Janela>(null);
  const [criado, setCriado] = useState<ConviteCriado | null>(null);
  const fechar = () => {
    setJanela(null);
    setCriado(null);
    e.limparConvite();
    e.limparErro();
  };
  const equipe = e.equipe;
  return (
    <section className="tela tela--estreita">
      <Cabecalho
        titulo="Pessoas da fazenda"
        subtitulo={equipe?.fazenda ?? null}
        direita={
          equipe?.souDono ? (
            <button type="button" className="botao botao--principal" onClick={() => setJanela({ tipo: "convidar" })}>
              Convidar
            </button>
          ) : null
        }
      />
      {e.carregando ? (
        <Carregando />
      ) : e.erro || !equipe ? (
        <ErroComTentarDeNovo mensagem={e.erro?.message ?? "Não deu para ler as pessoas da fazenda."} aoTentar={e.atualizar} />
      ) : (
        <>
          {!equipe.souDono ? <p className="apoio">Só o dono da fazenda convida, muda o acesso ou remove pessoas.</p> : null}
          <div className="cartao">
            <h2>Quem tem acesso</h2>
            <ul className="lista-de-pessoas">
              {equipe.pessoas.map((pessoa) => (
                <li key={pessoa.id}>
                  <div>
                    <strong>
                      {pessoa.nome}
                      {pessoa.voce ? " (você)" : ""}
                    </strong>
                    <span className="apoio">{pessoa.email}</span>
                  </div>
                  {pessoa.dono ? (
                    <span className="selo selo--trabalhando">Dono</span>
                  ) : equipe.souDono ? (
                    <div className="acoes">
                      <select aria-label={`Acesso de ${pessoa.nome}`} value={pessoa.papel} disabled={e.ocupado} onChange={(ev) => e.mudarPapel({ id: pessoa.id, papel: ev.target.value as PapelNaFazenda })}>
                        <option value="admin">{PAPEL.admin}</option>
                        <option value="leitura">{PAPEL.leitura}</option>
                      </select>
                      <button type="button" className="botao botao--neutro" onClick={() => setJanela({ tipo: "passar", pessoa })}>
                        Passar a fazenda
                      </button>
                      <button type="button" className="botao botao--perigo" onClick={() => setJanela({ tipo: "remover", pessoa })}>
                        Remover
                      </button>
                    </div>
                  ) : (
                    <span className="selo">{PAPEL[pessoa.papel]}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {equipe.convites.length > 0 ? (
            <div className="cartao">
              <h2>Convites em aberto</h2>
              <ul className="lista-de-pessoas">
                {equipe.convites.map((convite) => (
                  <li key={convite.id}>
                    <div>
                      <strong>{convite.email}</strong>
                      <span className="apoio">
                        {PAPEL[convite.papel]} · vale até {diaPorExtenso(convite.expiraEm.slice(0, 10))}
                      </span>
                    </div>
                    {equipe.souDono ? (
                      <button type="button" className="botao botao--neutro" disabled={e.ocupado} onClick={() => e.cancelarConvite(convite.id)}>
                        Cancelar convite
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {e.erroDaAcao && !janela ? <p className="erro">{e.erroDaAcao.message}</p> : null}
        </>
      )}

      <Dialogo aberto={janela?.tipo === "convidar"} titulo={criado ? (criado.emailEnviado ? "Convite enviado" : "Convite criado") : "Convidar pessoa"} aoFechar={fechar}>
        {criado ? (
          <>
            <p>
              {criado.emailEnviado ? (
                <>
                  Mandamos este código por e-mail para <strong>{criado.email}</strong>. Se não chegar, peça para olhar o spam ou passe o código você mesmo.
                </>
              ) : (
                <>
                  O e-mail não saiu. Passe este código para <strong>{criado.email}</strong>.
                </>
              )}{" "}
              No aplicativo, ela toca em "Tenho um convite" na tela de entrar e cria a senha dela.
            </p>
            <p className="codigo">{criado.codigo}</p>
            <p className="nota">O código aparece só agora e vale 7 dias. Se perder, convide o mesmo e-mail de novo: sai outro código.</p>
            <div className="acoes">
              <button type="button" className="botao botao--principal" onClick={fechar}>
                Pronto
              </button>
            </div>
          </>
        ) : (
          <FormularioDeConvite convidando={e.convidando} erro={e.erroDoConvite?.message ?? null} aoCancelar={fechar} aoConvidar={(dados) => e.convidar(dados, { onSuccess: setCriado })} />
        )}
      </Dialogo>

      <Dialogo aberto={janela?.tipo === "remover"} titulo={janela?.tipo === "remover" ? `Remover ${janela.pessoa.nome}?` : ""} aoFechar={fechar}>
        <p>A conta dela é apagada e ela perde o acesso à fazenda na hora. As conversas dela com a IA também são apagadas. Não tem volta.</p>
        {e.erroDaAcao ? <p className="erro">{e.erroDaAcao.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={fechar}>
            Cancelar
          </button>
          <button type="button" className="botao botao--perigo-cheio" disabled={e.ocupado} onClick={() => janela?.tipo === "remover" && e.remover(janela.pessoa.id, { onSuccess: fechar })}>
            Remover
          </button>
        </div>
      </Dialogo>

      <Dialogo aberto={janela?.tipo === "passar"} titulo={janela?.tipo === "passar" ? `Passar a fazenda para ${janela.pessoa.nome}?` : ""} aoFechar={fechar}>
        {janela?.tipo === "passar" ? <PassarFazenda pessoa={janela.pessoa} ocupado={e.ocupado} erro={e.erroDaAcao?.message ?? null} aoCancelar={fechar} aoPassar={(senha) => e.passarFazenda({ usuarioId: janela.pessoa.id, senha }, { onSuccess: fechar })} /> : null}
      </Dialogo>
    </section>
  );
}

function FormularioDeConvite({ convidando, erro, aoCancelar, aoConvidar }: { convidando: boolean; erro: string | null; aoCancelar: () => void; aoConvidar: (dados: { email: string; papel: PapelNaFazenda }) => void }) {
  const [email, setEmail] = useState("");
  const [papel, setPapel] = useState<PapelNaFazenda>("admin");
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    aoConvidar({ email: email.trim(), papel });
  };
  return (
    <form className="pilha" onSubmit={enviar}>
      <label className="campo">
        E-mail da pessoa
        <input type="email" required value={email} onChange={(ev) => setEmail(ev.target.value)} autoFocus />
      </label>
      <label className="campo">
        O que ela pode fazer
        <select value={papel} onChange={(ev) => setPapel(ev.target.value as PapelNaFazenda)}>
          <option value="admin">Administrador: planeja, escala e muda dados</option>
          <option value="leitura">Só consulta: vê tudo, não muda nada</option>
        </select>
      </label>
      {erro ? <p className="erro">{erro}</p> : null}
      <div className="acoes">
        <button type="button" className="botao botao--neutro" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="submit" className="botao botao--principal" disabled={convidando}>
          {convidando ? "Convidando…" : "Convidar"}
        </button>
      </div>
    </form>
  );
}

function PassarFazenda({ pessoa, ocupado, erro, aoCancelar, aoPassar }: { pessoa: PessoaDaEquipe; ocupado: boolean; erro: string | null; aoCancelar: () => void; aoPassar: (senha: string) => void }) {
  const [senha, setSenha] = useState("");
  return (
    <form className="pilha" onSubmit={(ev) => { ev.preventDefault(); aoPassar(senha); }}>
      <p>
        {pessoa.nome} vira dona da fazenda e passa a decidir quem tem acesso. Você continua como administrador. Para confirmar, digite a sua senha.
      </p>
      <label className="campo">
        Sua senha
        <input type="password" required autoComplete="current-password" value={senha} onChange={(ev) => setSenha(ev.target.value)} />
      </label>
      {erro ? <p className="erro">{erro}</p> : null}
      <div className="acoes">
        <button type="button" className="botao botao--neutro" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="submit" className="botao botao--perigo-cheio" disabled={ocupado || senha === ""}>
          Passar a fazenda
        </button>
      </div>
    </form>
  );
}
