import { useEffect, useRef } from "react";
import { Link, Navigate, useSearchParams } from "react-router";

import { useSessao } from "~/shared/lib/sessao";

import { useConcluirConexao } from "../hooks/useConexaoDeere";
import { origem } from "../volta";

const MOTIVOS: Record<string, string> = {
  negado: "Você não autorizou o Talhio na John Deere. Para conectar, clique em Permitir.",
  "sessao-invalida": "O tempo para entrar na John Deere acabou. Tente de novo.",
  falhou: "A John Deere não confirmou o acesso. Tente de novo em instantes.",
};

/**
 * A John Deere manda o navegador de volta para cá (`/conexao-deere?codigo=&estado=`). A página entrega o código ao
 * servidor com o login de quem está usando; ficando pronta, segue para a importação; faltando escolher a organização,
 * volta para a Config, que mostra o próximo passo.
 */
export function VoltaDaDeereScreen() {
  const sessao = useSessao();
  if (sessao.status === "carregando") return <div className="importando" />;
  if (sessao.status === "deslogado") return <Navigate to="/entrar" replace />;
  return <Concluir />;
}

function Concluir() {
  const [busca] = useSearchParams();
  const { concluir, concluida, erro } = useConcluirConexao();
  const codigo = busca.get("codigo");
  const estado = busca.get("estado");
  const motivo = busca.get("erro");
  const pedido = useRef(false);
  useEffect(() => {
    // Uma vez só: o código da John Deere vale uma troca.
    if (pedido.current || !codigo || !estado || motivo) return;
    pedido.current = true;
    concluir({ codigo, estado });
  }, [codigo, estado, motivo, concluir]);

  // Pronta: a importação já foi aberta. Faltando um passo: volta para onde estava.
  if (concluida && concluida.estado !== "pronto") return <Navigate to={origem()} replace />;
  const falha = motivo ? (MOTIVOS[motivo] ?? MOTIVOS.falhou) : !codigo || !estado ? MOTIVOS["sessao-invalida"] : erro?.message;
  return (
    <main className="importando">
      <div className="importando__centro">
        {falha ? (
          <>
            <h1>Não deu para conectar</h1>
            <p className="importando__apoio">{falha}</p>
            <Link to={origem()} replace className="importando__seguir">
              Voltar
            </Link>
          </>
        ) : (
          <>
            <span className="importando__girando importando__girando--grande" aria-hidden />
            <h1 aria-live="polite">Conectando à John Deere…</h1>
          </>
        )}
      </div>
    </main>
  );
}
