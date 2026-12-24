import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ProvedorMaquinas } from '@talhio/deere';
import { LeituraDaBoxSchema, type Box, type BoxCriada, type DiaDaBox, type EnvioDaBox, type LeituraDaBox, type NovaBoxSchema, type ReciboDaBox } from '@talhio/shared';
import type { z } from 'zod';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { diaLocal } from '../shared/dia.js';
import { BoxRepository } from './box.repository.js';

const hashDa = (chave: string) => createHash('sha256').update(chave).digest('hex');
/** Relógio adiantado além disto é GPS sem hora certa; atrasado além disto, um cartão velho de outra vida. */
const ADIANTADO_S = 10 * 60;
const ATRASADO_S = 120 * 86_400;

@Injectable()
export class BoxService {
  private readonly log = new Logger('Box');

  constructor(
    @Inject(BoxRepository) private readonly boxes: BoxRepository,
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
  ) {}

  listar(orgId: string): Promise<Box[]> {
    return this.boxes.listar(orgId);
  }

  async criar(orgId: string, dados: z.output<typeof NovaBoxSchema>): Promise<BoxCriada> {
    if (dados.maquinaId && !(await this.provedor.listarMaquinas(orgId)).some((m) => m.id === dados.maquinaId)) {
      throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Máquina não encontrada.' });
    }
    const chave = randomBytes(24).toString('base64url');
    const box = await this.boxes.criar(orgId, { id: `box-${randomUUID()}`, nome: dados.nome, maquinaId: dados.maquinaId, chaveHash: hashDa(chave) });
    return { box, chave };
  }

  async apagar(orgId: string, id: string): Promise<void> {
    if (!(await this.boxes.apagar(orgId, id))) this.naoEncontrada();
  }

  async dia(orgId: string, id: string, dia?: string): Promise<DiaDaBox> {
    if (!(await this.boxes.listar(orgId)).some((b) => b.id === id)) this.naoEncontrada();
    return this.boxes.dia(orgId, id, dia ?? diaLocal(new Date()));
  }

  /** Recebe da própria Box. A fazenda vem da chave, nunca do que ela manda. */
  async receber(chave: string | undefined, envio: EnvioDaBox, agora = new Date()): Promise<ReciboDaBox> {
    const box = chave ? await this.boxes.pelaChave(hashDa(chave)) : null;
    if (!box) throw new UnauthorizedException({ codigo: 'CHAVE_DA_BOX_INVALIDA', mensagem: 'Chave da Box inválida.' });
    const segundos = agora.getTime() / 1000;
    const boas = new Map<number, LeituraDaBox>();
    let recusadas = 0;
    for (const crua of envio.leituras) {
      const lida = LeituraDaBoxSchema.safeParse(crua);
      if (lida.success && lida.data.t <= segundos + ADIANTADO_S && lida.data.t >= segundos - ATRASADO_S) boas.set(lida.data.t, lida.data);
      else recusadas++;
    }
    const gravadas = await this.boxes.gravar(box, envio.versao, [...boas.values()], agora);
    if (recusadas) this.log.warn(`${box.id}: ${recusadas} de ${envio.leituras.length} leituras recusadas (fora do formato ou com a hora errada)`);
    return { gravadas, repetidas: envio.leituras.length - recusadas - gravadas, recusadas };
  }

  private naoEncontrada(): never {
    throw new NotFoundException({ codigo: 'BOX_NAO_ENCONTRADA', mensagem: 'Box não encontrada.' });
  }
}
