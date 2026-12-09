import { randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ProvedorMaquinas } from '@talhio/deere';
import { larguraDoModeloDaPlataforma, operacaoDoTipoDeImplemento, type Implemento, type ImplementosTrazidos, type NovoImplementoSchema } from '@talhio/shared';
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

  /** Quando cada fazenda trouxe os implementos da John Deere pela última vez (na memória do processo). */
  private readonly trazidoEm = new Map<string, number>();

  /**
   * A lista que o app abre. Antes de responder, traz sozinha o que a fazenda tem na John Deere (no máximo uma vez a
   * cada 12 h por fazenda): quem entra no app já acha os implementos de lá, sem apertar nada. Espera até 4 s pela
   * John Deere; se ela demorar ou falhar, responde com o que há no cadastro (o que chegar depois aparece na próxima
   * abertura) e a falha tenta de novo em 5 min.
   */
  async listarTrazendo(orgId: string, agora: number = Date.now()): Promise<Implemento[]> {
    const trazendo = this.trazerSeForHora(orgId, agora);
    if (trazendo) {
      let relogio: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([trazendo, new Promise<void>((pronto) => (relogio = setTimeout(pronto, 4_000)))]);
      clearTimeout(relogio);
    }
    return this.repositorio.listar(orgId);
  }

  /**
   * Traz os implementos da John Deere se já passou o prazo desta fazenda (12 h; 5 min depois de uma falha). Devolve
   * a leitura em andamento, ou nulo se não era hora. Quem lista as máquinas chama isto sem esperar: é a primeira
   * coisa que o app pede ao entrar (e logo depois de conectar a John Deere no início de uso), então os implementos
   * já estão no cadastro quando a pessoa chega na aba ou na tela da máquina. Nunca rejeita.
   */
  trazerSeForHora(orgId: string, agora: number = Date.now()): Promise<void> | null {
    if ((this.trazidoEm.get(orgId) ?? 0) > agora) return null;
    this.trazidoEm.set(orgId, agora + 12 * 3_600_000);
    return this.trazerDoFornecedor(orgId).then(
      () => undefined,
      () => void this.trazidoEm.set(orgId, agora + 5 * 60_000),
    );
  }

  /**
   * Cria no Talhio e tenta criar também no cadastro de equipamentos da John Deere, para o plano levar o implemento ao
   * monitor. Se lá não der (sem implemento parecido para copiar marca e modelo, sem permissão), fica só no Talhio e
   * a próxima tentativa é no envio do plano. O cadastro do Talhio nunca falha por causa da John Deere.
   */
  async criar(orgId: string, dados: Dados): Promise<Implemento> {
    const implemento = { id: `imp-${randomUUID()}`, ...dados };
    await this.repositorio.salvar(orgId, implemento);
    await this.criarNaDeere(orgId, implemento.id, dados);
    return { ...implemento, maquinaIds: [] };
  }

  /** Cria o implemento na John Deere (se ainda não está lá) e guarda o id de lá. Devolve o id, ou nulo se não deu. */
  private async criarNaDeere(orgId: string, id: string, dados: Dados): Promise<string | null> {
    const existente = await this.repositorio.externoId(orgId, id);
    if (existente) return existente;
    const externo = await this.provedor.criarImplemento?.(orgId, { nome: dados.nome, operacao: dados.operacao }).catch(() => null);
    if (!externo) return null;
    await this.repositorio.definirExterno(orgId, id, externo);
    return externo;
  }

  /**
   * O implemento de cada máquina de um plano (id da máquina -> implemento) com o id dele na John Deere. O que ainda não
   * está lá é criado agora; se não der, vai com `id` nulo e o plano diz que o operador escolhe no monitor.
   */
  async paraOPlano(orgId: string, maquinaIds: string[]): Promise<Record<string, { id: string | null; nome: string }>> {
    const [atuais, todos] = await Promise.all([this.repositorio.atuais(orgId), this.repositorio.listar(orgId)]);
    const resultado: Record<string, { id: string | null; nome: string }> = {};
    for (const maquinaId of maquinaIds) {
      const implementoId = atuais.get(maquinaId)?.implementoId;
      const implemento = implementoId ? todos.find((i) => i.id === implementoId) : undefined;
      if (!implemento) continue;
      resultado[maquinaId] = { id: await this.criarNaDeere(orgId, implemento.id, implemento), nome: implemento.nome };
    }
    return resultado;
  }

  /** Muda nome, operação ou largura. As máquinas que estão com ele acompanham: a largura já, a operação de hoje em diante. */
  async editar(orgId: string, id: string, dados: Dados, agora: Date = new Date()): Promise<Implemento> {
    const antes = await this.buscar(orgId, id);
    await this.repositorio.salvar(orgId, { id, ...dados });
    if (antes.operacao !== dados.operacao) await this.repositorio.corrigirOperacao(orgId, id, dados.operacao, antes.maquinaIds, diaLocal(agora));
    if (antes.larguraM !== dados.larguraM && dados.larguraM !== null && antes.maquinaIds.length > 0) {
      for (const maquinaId of antes.maquinaIds) await this.larguras.definir(orgId, maquinaId, dados.larguraM);
      // Refazer os fechamentos do passado é pesado: roda por trás, a resposta não espera.
      void Promise.resolve(this.provedor.larguraMudou?.(orgId)).catch(() => undefined);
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
      // Refazer os fechamentos do passado é pesado: roda por trás, a resposta da troca não espera.
      void Promise.resolve(this.provedor.larguraMudou?.(orgId)).catch(() => undefined);
    }
    return this.listar(orgId);
  }

  /**
   * Traz para o cadastro os implementos que a fazenda tem na John Deere. Cada um entra uma vez só: o id do cadastro
   * sai do id de lá, então trazer de novo não duplica nem desfaz o que foi mudado aqui (nome, operação, largura).
   * Fica de fora o que já existe com o mesmo nome (cadastrado à mão) e o que o Talhio não sabe dizer o que faz.
   * A largura não vem de lá: nas plataformas sai do modelo (`larguraDoModeloDaPlataforma`); nos outros entra em branco.
   */
  async trazerDoFornecedor(orgId: string): Promise<ImplementosTrazidos> {
    const [externos, atuais] = await Promise.all([this.provedor.implementosExternos?.(orgId) ?? [], this.repositorio.listar(orgId)]);
    const ids = new Set(atuais.map((i) => i.id));
    const nomes = new Set(atuais.map((i) => i.nome.trim().toLowerCase()));
    let trazidos = 0;
    let jaExistiam = 0;
    const semOperacao: string[] = [];
    for (const externo of externos) {
      const id = `imp-deere-${externo.id}`;
      const nome = externo.nome.slice(0, 60);
      const largura = larguraDoModeloDaPlataforma(externo.tipo, externo.modelo);
      if (ids.has(id) || nomes.has(nome.toLowerCase())) {
        jaExistiam += 1;
        // Veio de lá antes, sem largura, e o modelo diz qual é: preenche (a máquina que está com ele acompanha).
        const gravado = atuais.find((i) => i.id === id);
        if (gravado && gravado.larguraM === null && largura !== null) await this.editar(orgId, id, { nome: gravado.nome, operacao: gravado.operacao, larguraM: largura });
        continue;
      }
      const operacao = operacaoDoTipoDeImplemento(externo.tipo, `${externo.nome} ${externo.modelo ?? ''}`);
      if (!operacao) {
        semOperacao.push(nome);
        continue;
      }
      await this.repositorio.salvar(orgId, { id, nome, operacao, larguraM: largura });
      nomes.add(nome.toLowerCase());
      trazidos += 1;
    }
    return { implementos: await this.repositorio.listar(orgId), trazidos, jaExistiam, semOperacao };
  }

  private async buscar(orgId: string, id: string): Promise<Implemento> {
    const implemento = (await this.repositorio.listar(orgId)).find((i) => i.id === id);
    if (!implemento) throw new NotFoundException({ codigo: 'IMPLEMENTO_NAO_ENCONTRADO', mensagem: 'Implemento não encontrado.' });
    return implemento;
  }
}
