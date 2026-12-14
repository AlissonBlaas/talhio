import { EntrarSchema } from "@talhio/shared";
import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";

import { LinksLegais } from "~/features/legal";
import { Marca } from "~/shared/components/Marca";
import { useSessao } from "~/shared/lib/sessao";

import { useEntrar } from "../hooks/useEntrar";

/** Entrar com a mesma conta do aplicativo. Conta nova e convite continuam sendo criados pelo aplicativo. */
export function EntrarScreen() {
  const sessao = useSessao();
  const { entrar, entrando, erro, limparErro } = useEntrar();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [tentou, setTentou] = useState(false);
  const validacao = EntrarSchema.safeParse({ email, senha });

  if (sessao.status === "logado") return <Navigate to="/" replace />;

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    setTentou(true);
    if (validacao.success) entrar(validacao.data);
  };

  return (
    <main className="entrar">
      <form className="entrar__cartao" onSubmit={enviar} noValidate>
        <Marca />
        <h1>Entrar</h1>
        <p className="apoio">Use o mesmo e-mail e a mesma senha do aplicativo.</p>
        <label className="campo">
          <span>E-mail</span>
          <input
            type="email"
            name="email"
            autoComplete="username"
            autoFocus
            required
            value={email}
            disabled={entrando}
            aria-invalid={tentou && !validacao.success}
            onChange={(e) => {
              setEmail(e.target.value);
              if (erro) limparErro();
            }}
          />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input
            type="password"
            name="senha"
            autoComplete="current-password"
            required
            value={senha}
            disabled={entrando}
            onChange={(e) => {
              setSenha(e.target.value);
              if (erro) limparErro();
            }}
          />
        </label>
        {tentou && !validacao.success ? <p className="erro">Digite o e-mail e a senha.</p> : null}
        {erro ? (
          <p className="erro" role="alert">
            {erro.message}
          </p>
        ) : null}
        <button type="submit" className="botao botao--principal" disabled={entrando} aria-busy={entrando}>
          {entrando ? "Entrando…" : "Entrar"}
        </button>
        <p className="apoio">Ainda não tem conta ou recebeu um convite? Isso é feito pelo aplicativo no celular.</p>
        <LinksLegais />
      </form>
    </main>
  );
}
