import { useEffect, useRef, useState } from 'react';

import { useConexaoDeere } from '@/features/conexao';
import { useImplementos, useMaquinas } from '@/features/maquinas';
import { useRelatorio } from '@/features/relatorios';
import { useTalhoes } from '@/features/talhoes';

/** Uma linha da tela de importação: o que está sendo trazido, e o que veio quando terminou. */
export interface EtapaDaImportacao {
  id: string;
  /** Enquanto busca: "Importando as máquinas". */
  buscando: string;
  /** Quando chega: "12 máquinas". */
  pronto: string;
  estado: 'buscando' | 'pronto' | 'falhou';
}

/** Depois de tanto tempo sem tudo chegar, a pessoa pode entrar enquanto o resto termina. */
const ESPERA_PARA_SEGUIR_MS = 60_000;

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const ha = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 });

/**
 * O que o app abre logo de cara depois de conectar a John Deere, buscado de verdade: as mesmas consultas das telas
 * (máquinas com a posição, talhões com contorno, implementos e o relatório de hoje). A primeira busca de cada uma
 * espera a John Deere no servidor; quando todas chegam, o Início abre com tudo no lugar.
 *
 * Uma etapa só conta como pronta quando a busca feita DEPOIS da conexão termina (o que estava guardado de antes não
 * vale): quem conecta invalida tudo antes de abrir esta tela. Etapa que falha não segura a tela: o servidor continua
 * lendo por trás e a tela que precisar busca de novo.
 */
export function useImportacaoDaFazenda() {
  const { conexao } = useConexaoDeere();
  const maquinas = useMaquinas();
  const talhoes = useTalhoes();
  const implementos = useImplementos();
  const hoje = useRelatorio('dia', null);

  // Uma vez marcada, a etapa não volta a girar: máquinas e relatório se atualizam sozinhos de tempos em tempos.
  const chegou = useRef(new Map<string, EtapaDaImportacao['estado']>());
  const estadoDe = (id: string, q: { carregando: boolean; atualizando: boolean; erro: Error | null }): EtapaDaImportacao['estado'] => {
    const agora = q.carregando || q.atualizando ? 'buscando' : q.erro ? 'falhou' : 'pronto';
    if (agora !== 'buscando') chegou.current.set(id, agora);
    return chegou.current.get(id) ?? agora;
  };

  const nomeDaFazenda = conexao?.organizacaoNome;
  const quantasMaquinas = maquinas.todas.length;
  const comPosicao = maquinas.todas.filter((m) => m.posicao).length;
  const horasHoje = hoje.relatorio?.indicadores.horas.valor ?? 0;

  const etapas: EtapaDaImportacao[] = [
    {
      id: 'conta',
      buscando: 'Conectando à conta John Deere',
      pronto: nomeDaFazenda ? `Conta conectada: ${nomeDaFazenda}` : 'Conta John Deere conectada',
      estado: conexao?.estado === 'pronto' ? 'pronto' : 'buscando',
    },
    {
      id: 'maquinas',
      buscando: 'Importando as máquinas e onde cada uma está',
      pronto: quantasMaquinas ? `${plural(quantasMaquinas, 'máquina', 'máquinas')}, ${comPosicao} com posição` : 'Nenhuma máquina com telemetria ainda',
      estado: estadoDe('maquinas', maquinas),
    },
    {
      id: 'talhoes',
      buscando: 'Importando os talhões e os contornos',
      pronto: talhoes.talhoes.length ? `${plural(talhoes.talhoes.length, 'talhão', 'talhões')}, ${ha(talhoes.areaTotalHa)} ha` : 'Nenhum talhão com contorno na conta',
      estado: estadoDe('talhoes', talhoes),
    },
    {
      id: 'implementos',
      buscando: 'Trazendo os implementos',
      pronto: implementos.implementos.length ? plural(implementos.implementos.length, 'implemento', 'implementos') : 'Nenhum implemento cadastrado',
      estado: estadoDe('implementos', implementos),
    },
    {
      id: 'relatorio',
      buscando: 'Calculando as horas e os hectares de hoje',
      pronto: horasHoje > 0 ? `Relatório de hoje pronto: ${ha(horasHoje)} h de máquina` : 'Relatório de hoje pronto',
      estado: estadoDe('relatorio', hoje),
    },
  ];

  const terminou = etapas.every((e) => e.estado !== 'buscando');
  const [demorou, setDemorou] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDemorou(true), ESPERA_PARA_SEGUIR_MS);
    return () => clearTimeout(t);
  }, []);

  return {
    etapas,
    terminou,
    /** Quantas já chegaram, para a frase de cima e para quem usa leitor de tela. */
    prontas: etapas.filter((e) => e.estado !== 'buscando').length,
    /** Passou um minuto e ainda falta algo: a tela oferece entrar enquanto termina. */
    podeSeguirAntes: demorou && !terminou,
  };
}
