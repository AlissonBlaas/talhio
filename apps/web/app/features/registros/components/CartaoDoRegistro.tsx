import type { RegistroDeCampo } from "@talhio/shared";
import type { ReactNode } from "react";

import { assinatura, nomeDoRegistro } from "../textos";
import { FotosDoRegistro } from "./FotosDoRegistro";

/** Um registro de campo: o que foi, a observação como a pessoa escreveu, as fotos e quem, quando e onde. `children` = as ações. */
export function CartaoDoRegistro({ registro, children }: { registro: RegistroDeCampo; children?: ReactNode }) {
  return (
    <article className="cartao registro">
      <h3 className="registro__categoria">{nomeDoRegistro(registro)}</h3>
      <p className="registro__texto">{registro.texto}</p>
      {registro.temFoto ? <FotosDoRegistro registroId={registro.id} qtd={registro.qtdFotos ?? 1} /> : null}
      <p className="nota">{assinatura(registro)}</p>
      {children ? <div className="acoes acoes--inicio">{children}</div> : null}
    </article>
  );
}
