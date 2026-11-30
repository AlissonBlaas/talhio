import type { ReactNode } from "react";

/** Os estados que toda tela trata: carregando, erro com "tentar de novo" e vazio. */
export function Carregando({ texto = "Carregando…" }: { texto?: string }) {
  return (
    <div className="estado" role="status">
      <span className="girando" aria-hidden />
      {texto}
    </div>
  );
}

export function ErroComTentarDeNovo({ mensagem, aoTentar }: { mensagem: string; aoTentar: () => void }) {
  return (
    <div className="estado" role="alert">
      <p>{mensagem}</p>
      <button type="button" className="botao botao--neutro" onClick={aoTentar}>
        Tentar de novo
      </button>
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="estado estado--vazio">{children}</div>;
}
