import { parentPort, workerData } from 'node:worker_threads';
import type { TrechoDoCaminho } from './caminho';
import { contasDoCaminhoGuardado } from './deere-provedor';
import type { TalhaoExterno } from './tipos';

/**
 * A outra ponta de `ContasForaDoProcesso` (`refazer-fila.ts`): roda numa thread à parte e faz as contas pesadas de um
 * dia por pedido (grade de cobertura, hectares, tempo por talhão). Os talhões e as larguras das passadas chegam uma
 * vez, ao abrir; cada pedido traz só o caminho do dia e a largura da máquina.
 */
const { talhoes, larguras } = workerData as { talhoes: TalhaoExterno[]; larguras: [string, number][] };
const largurasDasPassadas = new Map(larguras);

parentPort?.on('message', (pedido: { id: number; trechos: TrechoDoCaminho[]; largura: number | null | undefined }) => {
  try {
    parentPort?.postMessage({ id: pedido.id, contas: contasDoCaminhoGuardado(pedido.trechos, talhoes, largurasDasPassadas, pedido.largura) });
  } catch (e) {
    parentPort?.postMessage({ id: pedido.id, erro: e instanceof Error ? e.message : String(e) });
  }
});
