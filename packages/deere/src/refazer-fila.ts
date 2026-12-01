import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { TrechoDoCaminho } from './caminho';
import type { ContasDoCaminhoGuardado } from './deere-provedor';
import type { TalhaoExterno } from './tipos';

/**
 * Fila ÚNICA do processo para refazer os dias passados: uma fazenda por vez, uma thread de contas por vez. Sem isto,
 * várias fazendas mudando juntas (ou todas ao subir a API) somavam as contas pesadas na mesma máquina de 2 núcleos.
 */
let fila: Promise<unknown> = Promise.resolve();

export function naFilaDoRefazer<T>(tarefa: () => Promise<T>): Promise<T> {
  const vez = fila.then(tarefa, tarefa);
  fila = vez.catch(() => undefined);
  return vez;
}

/** Quem faz as contas de um dia (ver `contasDoCaminhoGuardado`). */
export interface ContasDosDias {
  calcular(trechos: TrechoDoCaminho[], largura: number | null | undefined): Promise<ContasDoCaminhoGuardado>;
  fechar(): Promise<void>;
}

/** O arquivo compilado da thread, ao lado deste (`dist/refazer-trabalhador.js`). */
export const ARQUIVO_DA_THREAD = join(__dirname, 'refazer-trabalhador.js');

/**
 * As contas numa thread à parte (worker_threads): a grade de cobertura de um dia leva de décimos de segundo a
 * segundos de processador, e feita na thread da API ninguém era atendido enquanto isso. A thread nasce no primeiro
 * dia a calcular e morre em `fechar`; um pedido por vez, na ordem.
 */
export class ContasForaDoProcesso implements ContasDosDias {
  private thread: Worker | null = null;
  private proximo = 1;
  private readonly esperando = new Map<number, { resolve: (c: ContasDoCaminhoGuardado) => void; reject: (e: Error) => void }>();
  private quebrou: Error | null = null;

  constructor(
    private readonly talhoes: TalhaoExterno[],
    private readonly larguras: Map<string, number>,
    private readonly arquivo = ARQUIVO_DA_THREAD,
  ) {}

  private abrir(): Worker {
    if (this.thread) return this.thread;
    if (!existsSync(this.arquivo)) throw new Error(`arquivo da thread de contas não encontrado: ${this.arquivo}`);
    const thread = new Worker(this.arquivo, { workerData: { talhoes: this.talhoes, larguras: [...this.larguras] } });
    // Não segura o processo de pé: ao desligar a API, a conta em curso é abandonada (a marca não é gravada e a
    // próxima subida refaz).
    thread.unref();
    const falhar = (erro: Error) => {
      this.quebrou = erro;
      for (const { reject } of this.esperando.values()) reject(erro);
      this.esperando.clear();
    };
    thread.on('message', (resposta: { id: number; contas?: ContasDoCaminhoGuardado; erro?: string }) => {
      const pedido = this.esperando.get(resposta.id);
      if (!pedido) return;
      this.esperando.delete(resposta.id);
      if (resposta.contas) pedido.resolve(resposta.contas);
      else pedido.reject(new Error(resposta.erro ?? 'a thread de contas não respondeu'));
    });
    thread.on('error', (erro) => falhar(erro instanceof Error ? erro : new Error(String(erro))));
    thread.on('exit', (codigo) => {
      if (this.thread === thread) falhar(new Error(`a thread de contas terminou antes da hora (código ${codigo})`));
    });
    this.thread = thread;
    return thread;
  }

  calcular(trechos: TrechoDoCaminho[], largura: number | null | undefined): Promise<ContasDoCaminhoGuardado> {
    if (this.quebrou) return Promise.reject(this.quebrou);
    return new Promise((resolve, reject) => {
      try {
        const thread = this.abrir();
        const id = this.proximo++;
        this.esperando.set(id, { resolve, reject });
        thread.postMessage({ id, trechos, largura });
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  async fechar(): Promise<void> {
    const thread = this.thread;
    this.thread = null;
    if (thread) await thread.terminate();
  }
}

/**
 * As contas na própria thread da API, cedendo a vez entre um dia e outro. Só para testes e para comparar com a thread
 * à parte (`DeereConfig.contasNoProcesso`): em produção, cada dia prende a API pelo tempo da conta dele.
 */
export class ContasNoProcesso implements ContasDosDias {
  constructor(private readonly calcularAqui: (trechos: TrechoDoCaminho[], largura: number | null | undefined) => ContasDoCaminhoGuardado) {}

  async calcular(trechos: TrechoDoCaminho[], largura: number | null | undefined): Promise<ContasDoCaminhoGuardado> {
    await new Promise<void>((resolve) => setImmediate(resolve));
    return this.calcularAqui(trechos, largura);
  }

  async fechar(): Promise<void> {}
}
