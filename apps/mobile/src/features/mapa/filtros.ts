import type { OperacaoNoMapa } from '@talhio/shared';
import { useSyncExternalStore } from 'react';

/** O que o mapa da fazenda mostra. Vale enquanto o app está aberto (a tela de filtros e o mapa leem daqui). */
export type FiltrosDoMapa = {
  /** Passadas feitas de quais operações aparecem pintadas. */
  operacoes: Record<OperacaoNoMapa, boolean>;
  /** Máquinas de quais estados aparecem. */
  maquinas: { trabalhando: boolean; parada: boolean; 'sem-sinal': boolean };
  /** O caminho que cada máquina fez hoje (a linha amarela) e as paradas dele. */
  caminhoDeHoje: boolean;
  /** As passadas que ainda faltam (tracejadas em branco). */
  passadasQueFaltam: boolean;
  /** Grupos de talhões (quarteirões) escondidos do mapa, pelo nome; '' = os talhões sem grupo. */
  gruposEscondidos: readonly string[];
};

export const TUDO_LIGADO: FiltrosDoMapa = {
  operacoes: { plantio: true, pulverizacao: true, colheita: true },
  maquinas: { trabalhando: true, parada: true, 'sem-sinal': true },
  caminhoDeHoje: true,
  passadasQueFaltam: true,
  gruposEscondidos: [],
};

let atual: FiltrosDoMapa = TUDO_LIGADO;
const ouvintes = new Set<() => void>();
const assinar = (ouvinte: () => void) => {
  ouvintes.add(ouvinte);
  return () => void ouvintes.delete(ouvinte);
};

function mudar(novo: FiltrosDoMapa) {
  atual = novo;
  ouvintes.forEach((ouvinte) => ouvinte());
}

/** Quantas coisas estão escondidas: é o número que o botão "Filtros" do mapa mostra. */
export const quantosEscondidos = (f: FiltrosDoMapa) =>
  [...Object.values(f.operacoes), ...Object.values(f.maquinas), f.caminhoDeHoje, f.passadasQueFaltam].filter((ligado) => !ligado).length + f.gruposEscondidos.length;

/** Os filtros do mapa e como mudá-los. Cada mudança cria um objeto novo: quem depende de uma parte só refaz quando ela muda. */
export function useFiltrosDoMapa() {
  const filtros = useSyncExternalStore(assinar, () => atual);
  return {
    filtros,
    escondidos: quantosEscondidos(filtros),
    alternarOperacao: (operacao: OperacaoNoMapa) => mudar({ ...atual, operacoes: { ...atual.operacoes, [operacao]: !atual.operacoes[operacao] } }),
    alternarMaquinas: (estado: keyof FiltrosDoMapa['maquinas']) => mudar({ ...atual, maquinas: { ...atual.maquinas, [estado]: !atual.maquinas[estado] } }),
    alternarCaminhoDeHoje: () => mudar({ ...atual, caminhoDeHoje: !atual.caminhoDeHoje }),
    alternarPassadasQueFaltam: () => mudar({ ...atual, passadasQueFaltam: !atual.passadasQueFaltam }),
    alternarGrupo: (grupo: string) => mudar({ ...atual, gruposEscondidos: atual.gruposEscondidos.includes(grupo) ? atual.gruposEscondidos.filter((g) => g !== grupo) : [...atual.gruposEscondidos, grupo] }),
    mostrarTudo: () => mudar(TUDO_LIGADO),
  };
}
