import { useEffect, useRef, useState } from "react";

import { useMaquinas } from "~/features/maquinas";
import { useRelatorio } from "~/features/relatorios";
import { useTalhoes } from "~/features/talhoes";

import { useConexaoDeere } from "./useConexaoDeere";

/** Uma linha da tela de importação: o que está sendo trazido, e o que veio quando terminou. */
export interface EtapaDaImportacao {
  id: string;
  buscando: string;
  pronto: string;
  estado: "buscando" | "pronto" | "falhou";
}

/** Depois de tanto tempo sem tudo chegar, a pessoa pode entrar enquanto o resto termina. */
const ESPERA_PARA_SEGUIR_MS = 60_000;

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
const numero = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: n < 10 ? 1 : 0 });

/**
 * O que o painel abre logo de cara depois de conectar a John Deere, buscado de verdade (as mesmas consultas das
 * telas: máquinas com a posição, talhões com contorno e o relatório de hoje). A primeira busca de cada uma espera a
 * John Deere no servidor. Etapa conta como pronta quando a busca feita DEPOIS da conexão termina; uma vez marcada, não
 * volta a girar (as máquinas se atualizam sozinhas). Etapa que falha não segura a tela.
 */
export function useImportacaoDaFazenda() {
  const { conexao } = useConexaoDeere();
  const maquinas = useMaquinas();
  const talhoes = useTalhoes();
  const hoje = useRelatorio("dia", null);

  const chegou = useRef(new Map<string, EtapaDaImportacao["estado"]>());
  const estadoDe = (id: string, q: { carregando: boolean; atualizando: boolean; erro: Error | null }): EtapaDaImportacao["estado"] => {
    const agora = q.carregando || q.atualizando ? "buscando" : q.erro ? "falhou" : "pronto";
    if (agora !== "buscando") chegou.current.set(id, agora);
    return chegou.current.get(id) ?? agora;
  };

  const quantas = maquinas.maquinas.length;
  const comPosicao = maquinas.maquinas.filter((m) => m.posicao).length;
  const areaHa = talhoes.talhoes.reduce((soma, t) => soma + t.areaHa, 0);
  const horasHoje = hoje.relatorio?.indicadores.horas.valor ?? 0;

  const etapas: EtapaDaImportacao[] = [
    {
      id: "conta",
      buscando: "Conectando à conta John Deere",
      pronto: conexao?.organizacaoNome ? `Conta conectada: ${conexao.organizacaoNome}` : "Conta John Deere conectada",
      estado: conexao?.estado === "pronto" ? "pronto" : "buscando",
    },
    {
      id: "maquinas",
      buscando: "Importando as máquinas e onde cada uma está",
      pronto: quantas ? `${plural(quantas, "máquina", "máquinas")}, ${comPosicao} com posição` : "Nenhuma máquina com telemetria ainda",
      estado: estadoDe("maquinas", maquinas),
    },
    {
      id: "talhoes",
      buscando: "Importando os talhões e os contornos",
      pronto: talhoes.talhoes.length ? `${plural(talhoes.talhoes.length, "talhão", "talhões")}, ${numero(areaHa)} ha` : "Nenhum talhão com contorno na conta",
      estado: estadoDe("talhoes", talhoes),
    },
    {
      id: "relatorio",
      buscando: "Calculando as horas e os hectares de hoje",
      pronto: horasHoje > 0 ? `Relatório de hoje pronto: ${numero(horasHoje)} h de máquina` : "Relatório de hoje pronto",
      estado: estadoDe("relatorio", { carregando: hoje.carregando, atualizando: hoje.atualizando, erro: hoje.erro }),
    },
  ];

  const terminou = etapas.every((e) => e.estado !== "buscando");
  const [demorou, setDemorou] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDemorou(true), ESPERA_PARA_SEGUIR_MS);
    return () => clearTimeout(t);
  }, []);

  return { etapas, terminou, prontas: etapas.filter((e) => e.estado !== "buscando").length, podeSeguirAntes: demorou && !terminou };
}
