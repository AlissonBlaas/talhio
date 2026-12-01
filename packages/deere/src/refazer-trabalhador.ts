import { parentPort } from 'node:worker_threads';
import { fazerContas, type PedidoDeContas } from './deere-provedor';
import type { TalhaoExterno } from './tipos';

/**
 * A outra ponta de `ThreadDeContas` (`refazer-fila.ts`): roda numa thread à parte e faz uma conta pesada por pedido
 * (grade de cobertura, hectares, tempo por talhão). Os talhões e as larguras das passadas de cada conjunto chegam uma
 * vez (`novo`) e ficam guardados pelo número dele; cada pedido traz só o caminho e a largura da máquina.
 */
const conjuntos = new Map<number, { talhoes: TalhaoExterno[]; larguras: Map<string, number> }>();

interface Mensagem {
  id: number;
  conjunto: number;
  novo?: { talhoes: TalhaoExterno[]; larguras: [string, number][] };
  esquecer?: number[];
  pedido: PedidoDeContas;
}

parentPort?.on('message', (m: Mensagem) => {
  try {
    for (const id of m.esquecer ?? []) conjuntos.delete(id);
    if (m.novo) conjuntos.set(m.conjunto, { talhoes: m.novo.talhoes, larguras: new Map(m.novo.larguras) });
    const conjunto = conjuntos.get(m.conjunto);
    if (!conjunto) throw new Error('a thread de contas não recebeu os talhões deste pedido');
    parentPort?.postMessage({ id: m.id, resultado: fazerContas(m.pedido, conjunto.talhoes, conjunto.larguras) });
  } catch (e) {
    parentPort?.postMessage({ id: m.id, erro: e instanceof Error ? e.message : String(e) });
  }
});
