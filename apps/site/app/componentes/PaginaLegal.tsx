import type { ReactNode } from "react";

import { site } from "../site";
import { Marca } from "./Icone";

/** Data da versão em vigor da política e dos termos. Mudou o texto, mude a data. */
export const ATUALIZADO_EM = "22 de dezembro de 2026";

/** Quem responde pelo Talhio (empresário individual; ver a memória do projeto). */
export const RESPONSAVEL = "empresário individual inscrito no CNPJ 34.563.971/0001-61";

/** Metas comuns das páginas legais: título, descrição e endereço canônico. */
export function metaLegal(titulo: string, descricao: string, caminho: string) {
  return [
    { title: `${titulo} · Talhio` },
    { name: "description", content: descricao },
    ...(site.url ? [{ tagName: "link", rel: "canonical", href: `${site.url}${caminho}` }] : []),
  ];
}

/** Moldura das páginas de texto (privacidade e termos): topo simples, texto em papel, rodapé com os outros links. */
export function PaginaLegal({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <>
      <header className="legal-topo">
        <div className="largura legal-topo-linha">
          <a className="marca" href="/" aria-label="Talhio, início">
            <Marca tamanho={26} />
            Talhio
          </a>
          <a className="legal-voltar" href="/">
            Voltar ao site
          </a>
        </div>
      </header>
      <main className="largura legal">
        <article className="legal-papel">
          <h1>{titulo}</h1>
          <p className="legal-data">Última atualização: {ATUALIZADO_EM}</p>
          {children}
        </article>
      </main>
      <footer className="rodape">
        <div className="largura rodape-linha">
          <a className="marca" href="/" aria-label="Talhio, início">
            <Marca tamanho={30} sobre="escuro" />
            Talhio
          </a>
          <nav aria-label="Páginas legais">
            <a href="/privacidade">Privacidade</a>
            <a href="/termos">Termos de uso</a>
            <a href="/excluir-conta">Excluir conta</a>
            <a href={`mailto:${site.email}`}>{site.email}</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
