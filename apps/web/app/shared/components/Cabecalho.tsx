import type { ReactNode } from "react";
import { Link } from "react-router";

import { Icone } from "./Icone";

/**
 * Topo verde-lavoura de toda tela, igual ao do aplicativo: título, apoio, o que fica à direita (botões) e, embaixo,
 * o que a tela quiser (seletor, busca). `voltar` mostra o botão redondo de voltar para o endereço dado.
 */
export function Cabecalho({ titulo, subtitulo, direita, voltar, children }: { titulo: string; subtitulo?: string | null; direita?: ReactNode; voltar?: string; children?: ReactNode }) {
  return (
    <header className="tela__topo">
      <div className="tela__topo-linha">
        {voltar ? (
          <Link to={voltar} className="redondo" aria-label="Voltar">
            <Icone nome="voltar" tamanho={20} espessura={2.2} />
          </Link>
        ) : null}
        <div className="tela__topo-textos">
          <h1>{titulo}</h1>
          {subtitulo ? <p className="apoio">{subtitulo}</p> : null}
        </div>
        {direita ? <div className="acoes">{direita}</div> : null}
      </div>
      {children}
    </header>
  );
}
