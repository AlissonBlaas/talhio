import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";

import { Icone } from "~/shared/components/Icone";
import { useSessao } from "~/shared/lib/sessao";

import { TratorAndando } from "../components/TratorAndando";
import { useImportacaoDaFazenda, type EtapaDaImportacao } from "../hooks/useImportacaoDaFazenda";
import { origem } from "../volta";

/** Depois de tudo chegar, o "Tudo pronto" fica na tela esse tempo antes de seguir. */
const PAUSA_NO_FIM_MS = 1400;

/**
 * Aberta logo depois de a fazenda conectar a John Deere (ou trocar de organização): o tratorzinho andando e, embaixo,
 * cada coisa que está sendo importada, marcada quando chega. Sai sozinha quando tudo chegou e volta para onde a pessoa
 * estava. `?previa=1` busca tudo de novo ao abrir, para ver a tela sem refazer o login.
 */
export function ImportandoScreen() {
  const sessao = useSessao();
  if (sessao.status === "carregando") return <div className="importando" />;
  if (sessao.status === "deslogado") return <Navigate to="/entrar" replace />;
  return <Importando />;
}

function Importando() {
  const navegar = useNavigate();
  const [busca] = useSearchParams();
  const queryClient = useQueryClient();
  // Uma vez, antes de as consultas montarem: assim elas abrem já buscando de novo.
  useState(() => busca.get("previa") === "1" && void queryClient.invalidateQueries());
  const { etapas, terminou, prontas, podeSeguirAntes } = useImportacaoDaFazenda();
  const sair = () => void navegar(origem(), { replace: true });

  useEffect(() => {
    if (!terminou) return;
    const t = setTimeout(sair, PAUSA_NO_FIM_MS);
    return () => clearTimeout(t);
    // `sair` muda a cada render; o que importa é só quando termina.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terminou]);

  return (
    <main className="importando">
      <div className="importando__centro">
        <TratorAndando />
        <h1 aria-live="polite">{terminou ? "Tudo pronto" : "Trazendo a sua fazenda"}</h1>
        <p className="importando__apoio">
          {terminou ? "Abrindo o Talhio com os dados da John Deere." : `Isso leva alguns instantes na primeira vez. ${prontas} de ${etapas.length} já chegaram.`}
        </p>
        <ul className="importando__lista">
          {etapas.map((e) => (
            <Linha key={e.id} etapa={e} />
          ))}
        </ul>
        <p className="importando__nota">Os meses anteriores (horas, combustível e área de cada máquina) continuam chegando por trás e aparecem nos relatórios aos poucos.</p>
        {podeSeguirAntes ? (
          <button type="button" className="importando__seguir" onClick={sair}>
            Entrar enquanto termina
          </button>
        ) : null}
      </div>
    </main>
  );
}

function Linha({ etapa }: { etapa: EtapaDaImportacao }) {
  const pronta = etapa.estado === "pronto";
  const falhou = etapa.estado === "falhou";
  return (
    <li className={`importando__linha${pronta ? " importando__linha--pronta" : ""}`}>
      <span className={`importando__marca${pronta ? " importando__marca--pronta" : ""}`} aria-hidden>
        {pronta ? <Icone nome="confere" tamanho={14} espessura={3} /> : falhou ? <Icone nome="atencao" tamanho={16} espessura={2.2} /> : <span className="importando__girando" />}
      </span>
      <span>{pronta ? etapa.pronto : falhou ? `${etapa.buscando}: não veio agora, tentamos de novo por trás` : `${etapa.buscando}…`}</span>
    </li>
  );
}
