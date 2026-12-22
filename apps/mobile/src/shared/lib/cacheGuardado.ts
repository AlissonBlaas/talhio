import type { Query, QueryKey } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import { AppState } from 'react-native';

import { queryClient } from './queryClient';
import { sessao } from './sessao';

/**
 * Os últimos dados da fazenda, guardados no aparelho para o app abrir sem internet. É só uma cópia do cache do React
 * Query: ao abrir ela volta para o cache com a hora em que foi lida e cada tela atualiza por cima quando há sinal.
 *
 * Um arquivo por usuário, na pasta de cache do app (fora de backup). Sair da conta apaga tudo.
 */
type Guardado = { versao: string; consultas: { chave: QueryKey; dados: unknown; em: number }[] };

/** O que vale guardar, por começo de chave. Fora: conversa da IA, conexões, caminhos e mapas pesados. */
const GUARDAR: readonly QueryKey[] = [
  ['inicio', 'painel'],
  ['maquinas', 'lista'],
  ['maquinas', 'implementos'],
  ['talhoes', 'lista'],
  ['talhoes', 'andamento'],
  ['escala'],
  ['relatorios', 'dia'],
  ['relatorios', 'semana'],
  ['relatorios', 'mes'],
  ['registros', 'lista'],
  ['registros', 'fotos'],
  ['planos', 'lista'],
  ['planos', 'culturas'],
  ['planos', 'opcoes'],
  ['notificacoes', 'lista'],
  ['gestao', 'resumo'],
  ['gestao', 'estoque'],
];
/** A tela diz "hoje": o que foi lido em outro dia não volta, senão o número de ontem apareceria como o de hoje. */
const SO_DO_DIA: readonly unknown[] = ['inicio', 'escala', 'relatorios'];
const IDADE_MAXIMA_MS = 7 * 24 * 60 * 60_000;
/** Com o app aberto, grava no máximo uma vez neste intervalo; ao sair da tela, grava na hora. */
const INTERVALO_MS = 60_000;
/** Quanto o dado fica na memória sem nenhuma tela usando: o bastante para um dia de campo. */
const NA_MEMORIA_MS = 12 * 60 * 60_000;

// Aplicativo novo pode ler os dados de outro jeito: a cópia só vale para a mesma versão que a gravou.
const VERSAO = [Constants.expoConfig?.version, Constants.expoConfig?.ios?.buildNumber, Constants.expoConfig?.android?.versionCode].join('/');

const entra = (chave: QueryKey) => GUARDAR.some((comeco) => comeco.every((parte, i) => chave[i] === parte));
const mesmoDia = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const pasta = () => new Directory(Paths.cache, 'dados-da-fazenda');
const arquivoDe = (usuarioId: string) => new File(pasta(), `${encodeURIComponent(usuarioId)}.json`);

let usuarioId: string | null = null;
let mudou = false;

function restaurar(id: string) {
  try {
    const arquivo = arquivoDe(id);
    if (!arquivo.exists) return;
    const guardado = JSON.parse(arquivo.textSync()) as Guardado;
    if (guardado.versao !== VERSAO) return;
    const agora = Date.now();
    for (const { chave, dados, em } of guardado.consultas) {
      if (!entra(chave) || agora - em > IDADE_MAXIMA_MS || (SO_DO_DIA.includes(chave[0]) && !mesmoDia(em, agora))) continue;
      // Dado que já chegou do servidor nesta abertura é mais novo.
      if (queryClient.getQueryData(chave) === undefined) queryClient.setQueryData(chave, dados, { updatedAt: em });
    }
  } catch {
    // Arquivo estragado ou pela metade: abre sem ele.
  }
}

function gravar() {
  if (!usuarioId || !mudou) return;
  mudou = false;
  const agora = Date.now();
  const consultas = queryClient
    .getQueryCache()
    .getAll()
    .filter((q: Query) => q.state.data !== undefined && entra(q.queryKey) && agora - q.state.dataUpdatedAt < IDADE_MAXIMA_MS)
    .map((q: Query) => ({ chave: q.queryKey, dados: q.state.data, em: q.state.dataUpdatedAt }));
  try {
    pasta().create({ intermediates: true, idempotent: true });
    arquivoDe(usuarioId).writeSync(JSON.stringify({ versao: VERSAO, consultas } satisfies Guardado));
  } catch {
    // Sem espaço no aparelho: o app segue, só não abre sem internet.
  }
}

function apagar() {
  try {
    if (pasta().exists) pasta().delete();
  } catch {
    // Nada guardado.
  }
}

/** Entrou: devolve ao cache o que estava guardado. Saiu: apaga. Renovar o token não muda nada. */
function aoMudarSessao() {
  const atual = sessao.atual();
  if (atual.status === 'logado' && atual.usuario.id !== usuarioId) {
    usuarioId = atual.usuario.id;
    restaurar(usuarioId);
  } else if (atual.status === 'deslogado') {
    usuarioId = null;
    mudou = false;
    apagar();
  }
}

/** Chamado uma vez, no layout raiz, ANTES de a sessão ser lida: os dados voltam antes de a primeira tela desenhar. */
export function ligarCacheGuardado(): () => void {
  for (const comeco of GUARDAR) queryClient.setQueryDefaults(comeco, { gcTime: NA_MEMORIA_MS });
  aoMudarSessao();
  const pararSessao = sessao.assinar(aoMudarSessao);
  const pararCache = queryClient.getQueryCache().subscribe((evento) => {
    if (evento.type === 'updated' && evento.action.type === 'success' && entra(evento.query.queryKey)) mudou = true;
  });
  const relogio = setInterval(gravar, INTERVALO_MS);
  const app = AppState.addEventListener('change', (estado) => {
    if (estado !== 'active') gravar();
  });
  return () => {
    pararSessao();
    pararCache();
    clearInterval(relogio);
    app.remove();
  };
}
