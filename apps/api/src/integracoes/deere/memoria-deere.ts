import { deserialize, serialize } from 'node:v8';
import type { MemoriaDoProvedor } from '@talhio/deere';
import { Redis } from 'ioredis';

/** De quanto em quanto tempo o que mudou vai para o Redis, tudo de uma vez. */
const GRAVA_A_CADA_MS = 10_000;
/** Fazenda que ninguém atualiza há 3 dias (desconectada) some sozinha. */
const VALE_POR_S = 3 * 86_400;
/** Lido ao subir a API: se o Redis não responde nisto, a API sobe sem o último estado (como era antes). */
const PRAZO_DA_LEITURA_MS = 4_000;

const chaveDa = (orgId: string) => `deere:mem:${orgId}`;

/**
 * O último estado que o provedor da John Deere leu de cada fazenda (talhões, máquinas, posição, operações, caminho de
 * hoje), guardado no Redis para a API recém-subida responder na hora (ver `DeereProvedor.restaurar`). Um hash por
 * fazenda (`deere:mem:{orgId}`), um campo por dado, o valor no formato do `v8.serialize` (guarda Map e Float64Array)
 * em base64. Nada aqui é a verdade: é só o que se mostra nos primeiros segundos, até a leitura nova chegar.
 *
 * Gravar nunca espera nem falha para quem chama: junta o que mudou e manda de 10 em 10 s. Redis fora do ar = a API
 * funciona como antes, só sem o atalho da partida.
 */
export class MemoriaDeereRedis implements MemoriaDoProvedor {
  private readonly pendentes = new Map<string, Map<string, unknown>>();
  private relogio: NodeJS.Timeout | null = null;
  private avisou = false;
  /** Depois de uma leitura que falhou, as seguintes nem tentam por um tempo: com dez fazendas, a API não espera dez prazos para subir. */
  private semLerAte = 0;

  constructor(
    private readonly redis: Redis,
    private readonly registrar: (linha: string) => void = () => undefined,
    private readonly gravaACadaMs = GRAVA_A_CADA_MS,
  ) {
    // Sem isto, um Redis fora do ar derruba o processo ("Unhandled error event").
    this.redis.on('error', (e: unknown) => this.falhou(e));
  }

  static daUrl(url: string, registrar?: (linha: string) => void): MemoriaDeereRedis {
    return new MemoriaDeereRedis(new Redis(url, { maxRetriesPerRequest: 2 }), registrar);
  }

  private falhou(e: unknown): void {
    if (this.avisou) return;
    this.avisou = true;
    this.registrar(`memória da John Deere no Redis indisponível (a API segue sem o atalho da partida): ${e instanceof Error ? e.message : String(e)}`);
  }

  async ler(orgId: string): Promise<Map<string, unknown>> {
    const saida = new Map<string, unknown>();
    if (Date.now() < this.semLerAte) return saida;
    try {
      const prazo = new Promise<never>((_, falha) => setTimeout(() => falha(new Error('o Redis não respondeu a tempo')), PRAZO_DA_LEITURA_MS).unref());
      const campos = await Promise.race([this.redis.hgetall(chaveDa(orgId)), prazo]);
      for (const [campo, texto] of Object.entries(campos)) {
        try {
          saida.set(campo, deserialize(Buffer.from(texto, 'base64')));
        } catch {
          // valor de outra versão do Node ou estragado: fica sem ele, a leitura nova o repõe
        }
      }
    } catch (e) {
      this.semLerAte = Date.now() + 30_000;
      this.falhou(e);
    }
    return saida;
  }

  gravar(orgId: string, chave: string, valor: unknown): void {
    let daFazenda = this.pendentes.get(orgId);
    if (!daFazenda) this.pendentes.set(orgId, (daFazenda = new Map()));
    daFazenda.set(chave, valor);
    if (this.relogio) return;
    this.relogio = setTimeout(() => void this.descarregar(), this.gravaACadaMs);
    this.relogio.unref();
  }

  apagar(orgId: string, comecos?: string[]): void {
    const pendentes = this.pendentes.get(orgId);
    if (!comecos) {
      this.pendentes.delete(orgId);
      void this.redis.del(chaveDa(orgId)).catch((e: unknown) => this.falhou(e));
      return;
    }
    const sai = (campo: string) => comecos.some((c) => campo.startsWith(c));
    if (pendentes) for (const campo of pendentes.keys()) if (sai(campo)) pendentes.delete(campo);
    void this.redis
      .hkeys(chaveDa(orgId))
      .then((campos) => {
        const apagar = campos.filter(sai);
        return apagar.length ? this.redis.hdel(chaveDa(orgId), ...apagar) : 0;
      })
      .catch((e: unknown) => this.falhou(e));
  }

  /** Manda ao Redis tudo o que está esperando. Chamado pelo relógio e ao desligar a API. */
  async descarregar(): Promise<void> {
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = null;
    const lote = [...this.pendentes];
    this.pendentes.clear();
    for (const [orgId, campos] of lote) {
      if (campos.size === 0) continue;
      try {
        const pares: string[] = [];
        for (const [campo, valor] of campos) {
          try {
            pares.push(campo, serialize(valor).toString('base64'));
          } catch {
            // valor que não dá para guardar (função, por exemplo): fica só na memória do processo
          }
        }
        if (pares.length) await this.redis.multi().hset(chaveDa(orgId), ...pares).expire(chaveDa(orgId), VALE_POR_S).exec();
        this.avisou = false;
      } catch (e) {
        this.falhou(e);
      }
    }
  }

  async fechar(): Promise<void> {
    await this.descarregar().catch(() => undefined);
    await this.redis.quit().catch(() => undefined);
  }
}
