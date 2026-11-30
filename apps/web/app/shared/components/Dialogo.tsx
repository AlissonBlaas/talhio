import { useEffect, useRef, type ReactNode } from "react";

/**
 * Janela por cima da tela, com o `<dialog>` do navegador (foco preso dentro, Esc fecha, leitor de tela entende).
 * Usada para confirmar ações e para formulários curtos.
 */
export function Dialogo({ aberto, titulo, aoFechar, children }: { aberto: boolean; titulo: string; aoFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) dialogo.showModal();
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      className="dialogo"
      aria-labelledby="dialogo-titulo"
      onClose={aoFechar}
      // Clique no fundo escuro (fora do conteúdo) fecha.
      onClick={(evento) => evento.target === ref.current && aoFechar()}>
      {aberto ? (
        <div className="dialogo__conteudo">
          <h2 id="dialogo-titulo">{titulo}</h2>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
