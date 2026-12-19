import { useState } from "react";

import { Dialogo } from "~/shared/components/Dialogo";

import { useFotoDoRegistro } from "../hooks/useRegistros";

/** As fotos de um registro: miniaturas lado a lado; clicar abre a foto grande, passando de uma em uma. Cada foto busca a si mesma. */
export function FotosDoRegistro({ registroId, qtd = 1 }: { registroId: string; qtd?: number }) {
  const total = Math.max(1, qtd);
  const [aberta, setAberta] = useState<number | null>(null);
  return (
    <>
      <div className="registro__fotos">
        {Array.from({ length: total }, (_, n) => (
          <Miniatura key={n} registroId={registroId} n={n} aoAbrir={() => setAberta(n)} />
        ))}
      </div>
      <Dialogo aberto={aberta !== null} titulo={total > 1 ? `Foto ${(aberta ?? 0) + 1} de ${total}` : "Foto do registro"} aoFechar={() => setAberta(null)}>
        {aberta !== null ? <FotoGrande registroId={registroId} n={aberta} /> : null}
        <div className="acoes">
          {total > 1 ? (
            <>
              <button type="button" className="botao botao--neutro" disabled={aberta === 0} onClick={() => setAberta((n) => Math.max(0, (n ?? 0) - 1))}>
                Anterior
              </button>
              <button type="button" className="botao botao--neutro" disabled={aberta === total - 1} onClick={() => setAberta((n) => Math.min(total - 1, (n ?? 0) + 1))}>
                Próxima
              </button>
            </>
          ) : null}
          <button type="button" className="botao botao--principal" onClick={() => setAberta(null)}>
            Fechar
          </button>
        </div>
      </Dialogo>
    </>
  );
}

function Miniatura({ registroId, n, aoAbrir }: { registroId: string; n: number; aoAbrir: () => void }) {
  const foto = useFotoDoRegistro(registroId, n);
  if (foto.carregando) return <span className="registro__foto registro__foto--vazia" role="status" aria-label="Carregando a foto" />;
  if (!foto.url)
    return (
      <button type="button" className="registro__foto registro__foto--vazia" onClick={foto.tentarDeNovo}>
        Tentar de novo
      </button>
    );
  return (
    <button type="button" className="registro__foto" aria-label={`Ampliar a foto ${n + 1}`} onClick={aoAbrir}>
      <img src={foto.url} alt="" />
    </button>
  );
}

function FotoGrande({ registroId, n }: { registroId: string; n: number }) {
  const foto = useFotoDoRegistro(registroId, n);
  if (!foto.url) return <p className="apoio">{foto.carregando ? "Carregando a foto…" : "Não consegui abrir a foto."}</p>;
  return <img className="registro__foto-grande" src={foto.url} alt={`Foto ${n + 1} do registro`} />;
}
