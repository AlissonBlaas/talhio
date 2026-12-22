import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { sessao } from '@/shared/lib/sessao';

/**
 * A permissão de cada pessoa para o Talhio mandar as perguntas dela a um fornecedor de IA de fora (a App Store exige
 * pedir antes do primeiro envio). Fica neste aparelho, por usuário. Mudou o fornecedor ou o que é enviado? Suba a
 * VERSAO: a permissão antiga deixa de valer e a tela pergunta de novo.
 */
const VERSAO = 1;

let permitida = false;
/** De quem é a resposta em `permitida`. Outro login neste aparelho lê a dele. */
let donoId: string | null = null;

const arquivoDe = (usuarioId: string) => new File(Paths.document, `permissao-da-ia-${encodeURIComponent(usuarioId)}.json`);

function atual(): boolean {
  const estado = sessao.atual();
  const id = estado.status === 'logado' ? estado.usuario.id : null;
  if (id === donoId) return permitida;
  donoId = id;
  permitida = false;
  if (id === null) return permitida;
  try {
    const arquivo = arquivoDe(id);
    if (arquivo.exists) permitida = (JSON.parse(arquivo.textSync()) as { versao?: unknown } | null)?.versao === VERSAO;
  } catch {
    // Arquivo estragado: pergunta de novo.
  }
  return permitida;
}

const ouvintes = new Set<() => void>();
const assinar = (ouvinte: () => void) => {
  ouvintes.add(ouvinte);
  return () => void ouvintes.delete(ouvinte);
};

function mudar(nova: boolean) {
  atual();
  permitida = nova;
  ouvintes.forEach((ouvinte) => ouvinte());
  if (donoId === null) return;
  try {
    const arquivo = arquivoDe(donoId);
    if (nova) arquivo.writeSync(JSON.stringify({ versao: VERSAO, em: new Date().toISOString() }));
    else if (arquivo.exists) arquivo.delete();
  } catch {
    // Sem espaço no aparelho: vale até fechar o app.
  }
}

/** Tira a permissão guardada de quem está logado (a conta foi excluída). */
export const esquecerPermissaoDaIa = () => mudar(false);

export function usePermissaoDaIa() {
  return {
    permitida: useSyncExternalStore(assinar, atual),
    permitir: () => mudar(true),
    retirar: () => mudar(false),
  };
}
