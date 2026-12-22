import NetInfo from '@react-native-community/netinfo';
import type { CategoriaDoRegistro } from '@talhio/shared';
import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { ApiErro } from '@/shared/lib/apiClient';
import { queryClient } from '@/shared/lib/queryClient';
import { sessao } from '@/shared/lib/sessao';

import { registrosApi } from './api/registrosApi';
import { registrosKeys } from './registros.keys';

/**
 * Registros feitos no campo e ainda não entregues ao servidor. Todo registro passa por aqui: é gravado no celular
 * PRIMEIRO e enviado em seguida; sem sinal, espera e vai sozinho quando a conexão volta, mesmo que o app tenha sido
 * fechado no meio. O `id` nasce aqui e o servidor o reconhece: reenviar não duplica.
 *
 * Um arquivo por registro (mais um por foto) na pasta de documentos do app, separados por usuário. Sair da conta não
 * apaga: o que a pessoa anotou vai quando ela entrar de novo.
 */
export type RegistroNaFila = {
  id: string;
  categoria: CategoriaDoRegistro;
  texto: string;
  lat: number;
  lng: number;
  precisaoM: number;
  criadoEm: string;
  qtdFotos: number;
  /** O servidor recusou (não é falta de sinal): não tenta mais sozinho, a pessoa decide. */
  recusa: string | null;
};
type Estado = { itens: readonly RegistroNaFila[]; enviandoId: string | null };

/** Enquanto houver o que enviar, tenta de novo neste intervalo, além de tentar quando a conexão volta. */
const INTERVALO_MS = 60_000;
/** Cinco fotos num sinal fraco demoram; passou disto, a conexão está pendurada. */
const PRAZO_DO_ENVIO_MS = 3 * 60_000;

let estado: Estado = { itens: [], enviandoId: null };
let usuarioId: string | null = null;
let rodando = false;
const ouvintes = new Set<() => void>();

function mudar(novo: Partial<Estado>) {
  estado = { ...estado, ...novo };
  for (const ouvinte of ouvintes) ouvinte();
}

const pastaDe = (usuario: string) => new Directory(Paths.document, 'registros-na-fila', encodeURIComponent(usuario));
const arquivoDe = (pasta: Directory, id: string) => new File(pasta, `${id}.json`);
const fotoDe = (pasta: Directory, id: string, n: number) => new File(pasta, `${id}-${n}.jpg`);

/** UUID v4. Não é segredo: só precisa não repetir. */
const novoId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letra) => {
    const n = Math.floor(Math.random() * 16);
    return (letra === 'x' ? n : (n % 4) + 8).toString(16);
  });

function ler(usuario: string): RegistroNaFila[] {
  try {
    const pasta = pastaDe(usuario);
    if (!pasta.exists) return [];
    const itens = pasta.list().flatMap((item) => {
      if (!(item instanceof File) || !item.name.endsWith('.json')) return [];
      try {
        return [JSON.parse(item.textSync()) as RegistroNaFila];
      } catch {
        return []; // gravado pela metade
      }
    });
    return itens.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  } catch {
    return [];
  }
}

function apagarDoCelular(pasta: Directory, item: RegistroNaFila) {
  // O registro sai primeiro: se parar no meio, sobra uma foto solta e não um registro sem as fotos.
  for (const arquivo of [arquivoDe(pasta, item.id), ...Array.from({ length: item.qtdFotos }, (_, n) => fotoDe(pasta, item.id, n))]) {
    try {
      if (arquivo.exists) arquivo.delete();
    } catch {
      // Segue: o resto ainda sai.
    }
  }
}

/** Sem conexão, servidor fora do ar, limite de pedidos ou login para renovar: vale tentar de novo depois. */
const passageiro = (erro: unknown) => erro instanceof ApiErro && (erro.status === 0 || erro.status >= 500 || [401, 408, 429].includes(erro.status));

async function enviarUm(pasta: Directory, item: RegistroNaFila) {
  const fotos: string[] = [];
  for (let n = 0; n < item.qtdFotos; n++) fotos.push(await fotoDe(pasta, item.id, n).base64());
  const { id, categoria, texto, lat, lng, precisaoM, criadoEm } = item;
  await registrosApi.criar({ id, categoria, texto, lat, lng, precisaoM, criadoEm, ...(fotos.length > 0 ? { fotos } : {}) }, PRAZO_DO_ENVIO_MS);
}

/** Envia o que está esperando, um por vez, do mais antigo para o mais novo. Para na primeira falta de sinal. */
async function enviarFila() {
  if (rodando || !usuarioId) return;
  rodando = true;
  const dono = usuarioId;
  const pasta = pastaDe(dono);
  try {
    // Relê a lista a cada volta: um registro novo pode ter entrado enquanto o anterior ia. Trocou de conta: para.
    for (;;) {
      const item = usuarioId === dono ? estado.itens.find((i) => i.recusa === null) : undefined;
      if (!item) break;
      mudar({ enviandoId: item.id });
      try {
        await enviarUm(pasta, item);
      } catch (erro) {
        if (passageiro(erro) || usuarioId !== dono) break;
        const recusado = { ...item, recusa: erro instanceof ApiErro ? erro.message : 'Não consegui preparar este registro para enviar.' };
        mudar({ itens: estado.itens.map((i) => (i.id === item.id ? recusado : i)) });
        try {
          arquivoDe(pasta, item.id).writeSync(JSON.stringify(recusado));
        } catch {
          // Fica só na memória: ao reabrir, tenta enviar de novo.
        }
        continue;
      }
      apagarDoCelular(pasta, item);
      if (usuarioId === dono) mudar({ itens: estado.itens.filter((i) => i.id !== item.id) });
      void queryClient.invalidateQueries({ queryKey: registrosKeys.lista() });
    }
  } finally {
    rodando = false;
    mudar({ enviandoId: null });
    // Entrou outra conta enquanto o envio terminava: é a vez da fila dela.
    if (usuarioId && usuarioId !== dono) void enviarFila();
  }
}

export const filaDeRegistros = {
  /** Grava no celular e começa a enviar. Lança erro se o celular não conseguiu guardar (sem espaço). */
  guardar(novo: Pick<RegistroNaFila, 'categoria' | 'texto' | 'lat' | 'lng' | 'precisaoM'>, fotos: readonly string[]) {
    if (!usuarioId) throw new Error('sem login');
    const item: RegistroNaFila = { ...novo, id: novoId(), criadoEm: new Date().toISOString(), qtdFotos: fotos.length, recusa: null };
    const pasta = pastaDe(usuarioId);
    try {
      pasta.create({ intermediates: true, idempotent: true });
      fotos.forEach((uri, n) => new File(uri).copySync(fotoDe(pasta, item.id, n)));
      // Por último: o registro só existe na fila com as fotos já no lugar.
      arquivoDe(pasta, item.id).writeSync(JSON.stringify(item));
    } catch (erro) {
      apagarDoCelular(pasta, item);
      throw erro;
    }
    mudar({ itens: [...estado.itens, item] });
    void enviarFila();
  },
  /** Tenta agora; os recusados pelo servidor voltam para a fila. */
  tentarDeNovo() {
    mudar({ itens: estado.itens.map((i) => (i.recusa === null ? i : { ...i, recusa: null })) });
    void enviarFila();
  },
  /** A pessoa desistiu deste registro. O que está sendo enviado agora não sai. */
  descartar(id: string) {
    const item = estado.itens.find((i) => i.id === id);
    if (!item || !usuarioId || estado.enviandoId === id) return;
    apagarDoCelular(pastaDe(usuarioId), item);
    mudar({ itens: estado.itens.filter((i) => i.id !== id) });
  },
};

/** A conta de quem está logado foi excluída: o que esperava envio neste celular sai, com as fotos. */
export function apagarFilaDeRegistros() {
  if (!usuarioId) return;
  try {
    const pasta = pastaDe(usuarioId);
    if (pasta.exists) pasta.delete();
  } catch {
    // Segue: sem a conta, nada disto é enviado.
  }
  mudar({ itens: [] });
}

/** Chamado uma vez, no layout raiz: lê a fila de quem entrou e a envia sempre que houver chance. */
export function ligarFilaDeRegistros(): () => void {
  const aoMudarSessao = () => {
    const atual = sessao.atual();
    const novo = atual.status === 'logado' ? atual.usuario.id : null;
    if (novo === usuarioId) return;
    usuarioId = novo;
    mudar({ itens: novo ? ler(novo) : [] });
    void enviarFila();
  };
  aoMudarSessao();
  const pararSessao = sessao.assinar(aoMudarSessao);
  const pararRede = NetInfo.addEventListener((rede) => {
    if (rede.isConnected) void enviarFila();
  });
  const app = AppState.addEventListener('change', (e) => {
    if (e === 'active') void enviarFila();
  });
  const relogio = setInterval(() => void enviarFila(), INTERVALO_MS);
  return () => {
    pararSessao();
    pararRede();
    app.remove();
    clearInterval(relogio);
  };
}

/** Os registros que ainda estão só neste celular, e qual está sendo enviado agora. */
export function useFilaDeRegistros(): Estado {
  return useSyncExternalStore(
    (ouvinte) => {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
    () => estado,
  );
}
