import type { OperacaoNoMapa } from '@talhio/shared';
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { sessao } from '@/shared/lib/sessao';

/** O que o mapa da fazenda mostra. Fica guardado neste aparelho, por usuário (a tela de filtros e o mapa leem daqui). */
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
/** De quem são os filtros em `atual`. Outro login neste aparelho lê os dele. */
let donoId: string | null = null;

const arquivoDe = (usuarioId: string) => new File(Paths.document, `filtros-do-mapa-${encodeURIComponent(usuarioId)}.json`);

/** Junta o guardado com o padrão: chave que não existia quando gravou fica ligada; valor estranho é ignorado. */
export function lerGuardado(guardado: unknown): FiltrosDoMapa {
  const g = (typeof guardado === 'object' && guardado !== null ? guardado : {}) as Partial<Record<keyof FiltrosDoMapa, unknown>>;
  const chaves = <T extends Record<string, boolean>>(padrao: T, valor: unknown): T =>
    Object.fromEntries(Object.keys(padrao).map((k) => [k, (valor as Record<string, unknown> | null | undefined)?.[k] !== false])) as T;
  return {
    operacoes: chaves(TUDO_LIGADO.operacoes, g.operacoes),
    maquinas: chaves(TUDO_LIGADO.maquinas, g.maquinas),
    caminhoDeHoje: g.caminhoDeHoje !== false,
    passadasQueFaltam: g.passadasQueFaltam !== false,
    gruposEscondidos: Array.isArray(g.gruposEscondidos) ? g.gruposEscondidos.filter((nome): nome is string => typeof nome === 'string') : [],
  };
}

/** Os filtros de quem está logado. Lê o arquivo uma vez por login; depois devolve sempre o mesmo objeto. */
function filtrosAtuais(): FiltrosDoMapa {
  const estado = sessao.atual();
  const id = estado.status === 'logado' ? estado.usuario.id : null;
  if (id === donoId) return atual;
  donoId = id;
  atual = TUDO_LIGADO;
  if (id === null) return atual;
  try {
    const arquivo = arquivoDe(id);
    if (arquivo.exists) atual = lerGuardado(JSON.parse(arquivo.textSync()));
  } catch {
    // Arquivo estragado: vale o padrão, tudo à mostra.
  }
  return atual;
}

const ouvintes = new Set<() => void>();
const assinar = (ouvinte: () => void) => {
  ouvintes.add(ouvinte);
  return () => void ouvintes.delete(ouvinte);
};

function mudar(novo: FiltrosDoMapa) {
  atual = novo;
  ouvintes.forEach((ouvinte) => ouvinte());
  if (donoId === null) return;
  try {
    arquivoDe(donoId).writeSync(JSON.stringify(novo));
  } catch {
    // Sem espaço no aparelho: o filtro vale até fechar o app.
  }
}

/** Quantas coisas estão escondidas: é o número que o botão "Filtros" do mapa mostra. */
export const quantosEscondidos = (f: FiltrosDoMapa) =>
  [...Object.values(f.operacoes), ...Object.values(f.maquinas), f.caminhoDeHoje, f.passadasQueFaltam].filter((ligado) => !ligado).length + f.gruposEscondidos.length;

/** Os filtros do mapa e como mudá-los. Cada mudança cria um objeto novo: quem depende de uma parte só refaz quando ela muda. */
export function useFiltrosDoMapa() {
  const filtros = useSyncExternalStore(assinar, filtrosAtuais);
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
