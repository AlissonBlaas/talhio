import { randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ProvedorMaquinas } from '@talhio/deere';
import type { Implemento, NovoImplementoSchema } from '@talhio/shared';
import type { z } from 'zod';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { diaLocal } from '../shared/dia.js';
import { ImplementosRepository } from './implementos.repository.js';

type Dados = z.output<typeof NovoImplementoSchema>;

/**
 * Cadastro de implementos da fazenda e em qual máquina cada um está. Escolher o implemento da máquina diz duas
 * coisas de uma vez: a largura de trabalho (a mesma que antes era digitada na tela da máquina; entra nos hectares) e
 * a operação das passadas dela daquele dia em diante (o trator com a grade prepara o solo, não planta).
 */
@Injectable()
export class ImplementosService {
  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Inject(ImplementosRepository) private readonly repositorio: ImplementosRepository,
    @Inject(LarguraImplementoRepository) private readonly larguras: LarguraImplementoRepository,
  ) {}

  listar(orgId: string): Promise<Implemento[]> {
    return this.repositorio.listar(orgId);
  }

  async criar(orgId: string, dados: Dados): Promise<Implemento> {
    const implemento = { id: `imp-${randomUUID()}`, ...dados };
    await this.repositorio.salvar(orgId, implemento);
    return { ...implemento, maquinaIds: [] };
  }

  /** Muda nome, operação ou largura. As máquinas que estão com ele acompanham: a largura já, a operação de hoje em diante. */
  async editar(orgId: string, id: string, dados: Dados, agora: Date = new Date()): Promise<Implemento> {
    const antes = await this.buscar(orgId, id);
    await this.repositorio.salvar(orgId, { id, ...dados });
    if (antes.operacao !== dados.operacao) await this.repositorio.corrigirOperacao(orgId, id, dados.operacao, antes.maquinaIds, diaLocal(agora));
    if (antes.larguraM !== dados.larguraM && dados.larguraM !== null && antes.maquinaIds.length > 0) {
      for (const maquinaId of antes.maquinaIds) await this.larguras.definir(orgId, maquinaId, dados.larguraM);
      await this.provedor.larguraMudou?.(orgId);
    }
    return this.buscar(orgId, id);
  }

  /** Apaga do cadastro. As máquinas que estavam com ele ficam sem implemento de hoje em diante; o passado não muda. */
  async apagar(orgId: string, id: string, agora: Date = new Date()): Promise<void> {
    const implemento = await this.buscar(orgId, id);
    for (const maquinaId of implemento.maquinaIds) await this.repositorio.trocar(orgId, { maquinaId, desde: diaLocal(agora), implementoId: null, operacao: null });
    await this.repositorio.apagar(orgId, id);
  }

  /**
   * Põe o implemento na máquina (ou tira, com nulo), a partir de hoje. Um implemento só está numa máquina por vez:
   * se estava em outra, sai de lá. Com largura no cadastro, ela passa a ser a da máquina (e os hectares são refeitos,
   * como quando a largura era digitada); sem largura, a máquina segue com a que tinha.
   */
  async colocarNaMaquina(orgId: string, maquinaId: string, implementoId: string | null, agora: Date = new Date()): Promise<Implemento[]> {
    const maquinas = await this.provedor.listarMaquinas(orgId);
    if (!maquinas.some((m) => m.id === maquinaId)) throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Máquina não encontrada.' });
    const hoje = diaLocal(agora);
    if (implementoId === null) {
      await this.repositorio.trocar(orgId, { maquinaId, desde: hoje, implementoId: null, operacao: null });
      return this.listar(orgId);
    }
    const implemento = await this.buscar(orgId, implementoId);
    for (const outra of implemento.maquinaIds) if (outra !== maquinaId) await this.repositorio.trocar(orgId, { maquinaId: outra, desde: hoje, implementoId: null, operacao: null });
    await this.repositorio.trocar(orgId, { maquinaId, desde: hoje, implementoId, operacao: implemento.operacao });
    if (implemento.larguraM !== null && (await this.larguras.todas(orgId)).get(maquinaId) !== implemento.larguraM) {
      await this.larguras.definir(orgId, maquinaId, implemento.larguraM);
      await this.provedor.larguraMudou?.(orgId);
    }
    return this.listar(orgId);
  }

  private async buscar(orgId: string, id: string): Promise<Implemento> {
    const implemento = (await this.repositorio.listar(orgId)).find((i) => i.id === id);
    if (!implemento) throw new NotFoundException({ codigo: 'IMPLEMENTO_NAO_ENCONTRADO', mensagem: 'Implemento não encontrado.' });
    return implemento;
  }
}
