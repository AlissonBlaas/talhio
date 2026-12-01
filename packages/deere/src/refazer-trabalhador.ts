import { parentPort } from 'node:worker_threads';
import { CoberturasEmConstrucao, GuardaDeMascaras } from './cobertura';
import { fazerContas, type PedidoDeContas } from './deere-provedor';
import type { TalhaoExterno } from './tipos';

/**
 * A outra ponta de `ThreadDeContas` (`refazer-fila.ts`): roda numa thread à parte e faz uma conta pesada por pedido
 * (grade de cobertura, hectares, tempo por talhão). Os talhões e as larguras das passadas de cada conjunto chegam uma
 * vez (`novo`) e ficam guardados pelo número dele; cada pedido traz só o caminho e a largura da máquina.
 */
const conjuntos = new Map<number, { talhoes: TalhaoExterno[]; larguras: Map<string, number> }>();
// O que fica de uma conta para a outra, com teto de memória (96 MB de máscaras, 64 MB de coberturas): a máscara de cada talhão (montá-la é mais de
// 90% do custo de uma cobertura) e a cobertura de HOJE de cada máquina, que só recebe os pontos novos.
const mascaras = new GuardaDeMascaras(96 * 1024 * 1024);
const emConstrucao = new CoberturasEmConstrucao(64 * 1024 * 1024);

interface Mensagem {
  id: number;
  conjunto: number;
  novo?: { talhoes: TalhaoExterno[]; larguras: [string, number][] };
  esquecer?: number[];
  pedido: PedidoDeContas;
  /** Os pontos de um pedido de cobertura, quatro números por ponto (hora, lng, lat, km/h). */
  compacto?: Float64Array;
}

parentPort?.on('message', (m: Mensagem) => {
  try {
    for (const id of m.esquecer ?? []) conjuntos.delete(id);
    if (m.novo) conjuntos.set(m.conjunto, { talhoes: m.novo.talhoes, larguras: new Map(m.novo.larguras) });
    const conjunto = conjuntos.get(m.conjunto);
    if (!conjunto) throw new Error('a thread de contas não recebeu os talhões deste pedido');
    if (m.compacto && m.pedido.tipo === 'cobertura') {
      const n = m.compacto;
      m.pedido.pontos = Array.from({ length: n.length / 4 }, (_, i) => ({ t: n[i * 4]!, lng: n[i * 4 + 1]!, lat: n[i * 4 + 2]!, kmh: n[i * 4 + 3]! }));
    }
    parentPort?.postMessage({ id: m.id, resultado: fazerContas(m.pedido, conjunto.talhoes, conjunto.larguras, { mascaras: mascaras.de(m.conjunto), emConstrucao, conjunto: m.conjunto }) });
  } catch (e) {
    parentPort?.postMessage({ id: m.id, erro: e instanceof Error ? e.message : String(e) });
  }
});
