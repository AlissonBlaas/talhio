import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { DeereErro, type LinhaExterna, type PlanoExterno, type ProvedorMaquinas } from '@talhio/deere';
import { centroDoPoligono, CULTURAS_PADRAO, linhaPelaDirecao, NOME_DA_OPERACAO_DO_PLANO as NOME_DA_OPERACAO, ORDEM_DOS_TURNOS, type Culturas, type OpcoesDoPlano, type Linha, type Maquina, type Plano, type PlanoApagado, type Talhao } from '@talhio/shared';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { ImplementosService } from '../implementos/implementos.service.js';
import { LinhasRepository } from '../linhas/linhas.repository.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';
import { diaLocal } from '../shared/dia.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { PlanosRepository, type DadosDoPlano, type EnvioGravado, type PlanoGravado } from './planos.repository.js';


/** "Plantio de soja", "Pulverização"... É o que aparece na escala como tarefa. */
export function tarefaDoPlano(plano: Pick<DadosDoPlano, 'operacao' | 'cultura'>): string {
  return plano.cultura ? `${NOME_DA_OPERACAO[plano.operacao]} de ${plano.cultura.toLowerCase()}` : NOME_DA_OPERACAO[plano.operacao];
}

const numero = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * O recado que o operador lê no monitor (até 255 caracteres): a tarefa e, por extenso, variedade, taxa de sementes,
 * produto e dose (nem tudo vai como dado do plano, e o que vai pode ser recusado), quem está escalado nas máquinas
 * no dia em que o plano começa e o recado de quem planejou.
 */
export function instrucoesDoPlano(
  plano: Pick<DadosDoPlano, 'operacao' | 'cultura' | 'variedade' | 'sementesPorHa' | 'espacamentoCm' | 'produto' | 'doseProduto' | 'recado'> & { profundidadeCm?: number | null },
  operadores: string | null = null,
): string {
  const partes = [
    tarefaDoPlano(plano),
    plano.variedade ? `Variedade ${plano.variedade}` : null,
    plano.sementesPorHa ? `${numero(plano.sementesPorHa)} sementes/ha` : null,
    plano.espacamentoCm ? `Espaçamento ${numero(plano.espacamentoCm)} cm` : null,
    plano.profundidadeCm ? `Profundidade ${numero(plano.profundidadeCm)} cm` : null,
    plano.produto ? `${plano.produto}${plano.doseProduto ? ` ${numero(plano.doseProduto)} ${plano.operacao === 'pulverizacao' ? 'L/ha' : 'kg/ha'}` : ''}` : null,
    operadores,
    plano.recado,
  ].filter(Boolean);
  const texto = partes.join('. ');
  return texto.length > 255 ? `${texto.slice(0, 254)}…` : texto;
}

/**
 * "Operador: João" ou "Operadores: João (Trator 24), Pedro e Ana (Trator 29)": só quem está GRAVADO na escala do dia
 * para as máquinas do plano (sugestão não confirmada não entra). Nulo = ninguém escalado.
 */
export function operadoresDoPlano(maquinaIds: string[], escala: { maquinaId: string; operador: string }[], maquinas: Pick<Maquina, 'id' | 'nome'>[]): string | null {
  const porMaquina = maquinaIds.flatMap((id) => {
    const nomes = [...new Set(escala.filter((e) => e.maquinaId === id).map((e) => e.operador.trim()).filter(Boolean))];
    return nomes.length > 0 ? [{ nomes: nomes.join(' e '), quantos: nomes.length, maquina: maquinas.find((m) => m.id === id)?.nome ?? null }] : [];
  });
  if (porMaquina.length === 0) return null;
  if (maquinaIds.length === 1) return `${porMaquina[0]!.quantos > 1 ? 'Operadores' : 'Operador'}: ${porMaquina[0]!.nomes}`;
  const lista = porMaquina.map((p) => (p.maquina ? `${p.nomes} (${p.maquina})` : p.nomes)).join(', ');
  return `${porMaquina.length > 1 || porMaquina[0]!.quantos > 1 ? 'Operadores' : 'Operador'}: ${lista}`;
}

/**
 * A linha de guia que vai no plano de um talhão: a MESMA que o aplicativo mostra no talhão. Pela ordem: a linha AB
 * criada no Talhio para ele (a mais nova); a que o talhão já tem na John Deere ou veio de arquivo; a padrão da
 * fazenda, com a direção dela passando pelo centro do talhão. Linha reta vai com os pontos, para ser criada no talhão
 * de lá se ainda não existir (linha feita quando o talhão só estava no Talhio nunca foi enviada); curva só pelo nome.
 */
export function linhaDoPlano(talhao: Pick<Talhao, 'id' | 'contorno'>, idNaDeere: string, doTalhio: Linha[], externas: LinhaExterna[]): Pick<PlanoExterno, 'linha' | 'linhaNome'> {
  const propria = doTalhio.filter((l) => l.talhaoId === talhao.id).at(-1);
  if (propria) return { linha: { nome: propria.nome, a: [propria.a.lng, propria.a.lat], b: [propria.b.lng, propria.b.lat] } };
  const deLa = externas.filter((l) => l.talhaoId === idNaDeere || l.talhaoId === talhao.id).at(-1);
  if (deLa) return deLa.passadas ? { linhaNome: deLa.nome } : { linha: { nome: deLa.nome, a: deLa.a, b: deLa.b } };
  const padrao = doTalhio.find((l) => l.padraoDaFazenda);
  if (!padrao) return { linhaNome: null };
  const { a, b } = linhaPelaDirecao(centroDoPoligono(talhao.contorno), padrao.direcaoGraus);
  return { linha: { nome: padrao.nome, a: [a.lng, a.lat], b: [b.lng, b.lat] } };
}

/** O que dizer a quem enviou quando a John Deere recusa o plano de um talhão. O motivo técnico fica só no log. */
function avisoDaRecusa(erro: unknown): string {
  if (erro instanceof DeereErro) {
    if (erro.codigo === 'DEERE_SEM_ACESSO') return 'A John Deere negou o acesso. Desconecte e conecte a John Deere de novo em Configurações (o envio de planos pede uma permissão nova) e confira se a conta tem permissão de Trabalho nível 2 na organização.';
    if (erro.codigo === 'DEERE_TERMOS') return erro.message;
    if (erro.codigo === 'DEERE_LIMITE') return 'A John Deere está limitando os pedidos. Tente de novo em instantes.';
    if (erro.status === 404) return 'A John Deere não encontrou este talhão na organização.';
    return `A John Deere não aceitou o plano deste talhão (resposta ${erro.status}).`;
  }
  return 'Não foi possível falar com a John Deere agora. Tente de novo.';
}

@Injectable()
export class PlanosService {
  private readonly log = new Logger('Planos');

  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Inject(LinhasRepository) private readonly linhas: LinhasRepository,
    @Inject(PlanosRepository) private readonly planos: PlanosRepository,
    @Inject(EscalaRepository) private readonly escalas: EscalaRepository,
    @Inject(MaquinasService) private readonly maquinas: MaquinasService,
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(ImplementosService) private readonly implementos: ImplementosService,
  ) {}

  /**
   * As culturas que o plano pode levar: as do cadastro da John Deere (as ativas na fazenda primeiro) ou, sem acesso a
   * ele (demonstração, API de culturas não liberada, John Deere fora do ar), a lista curta do Talhio. Nunca falha.
   */
  async culturas(orgId: string): Promise<Culturas> {
    const doFornecedor = await Promise.resolve(this.provedor.culturas?.(orgId) ?? null).catch(() => null);
    return doFornecedor && doFornecedor.length > 0 ? { origem: 'fornecedor', culturas: doFornecedor } : { origem: 'padrao', culturas: CULTURAS_PADRAO };
  }

  /**
   * O que o formulário do plano oferece para escolher em vez de digitar: variedades e produtos do cadastro da John
   * Deere em uso na fazenda (primeiro; é o nome que vai como dado no plano) e os que a fazenda já usou nos últimos
   * planos, mais os números já usados (do mais recente para o mais antigo, até 6 de cada). Nunca falha: sem o
   * cadastro de lá, fica só o histórico da fazenda.
   */
  async opcoes(orgId: string): Promise<OpcoesDoPlano> {
    const [anteriores, cadastro] = await Promise.all([this.planos.listar(orgId, 200), Promise.resolve(this.provedor.insumos?.(orgId) ?? null).catch(() => null)]);
    const nomes = (doCadastro: string[], usados: (string | null)[]) => {
      const vistos = new Set<string>();
      const chave = (nome: string) => nome.trim().toLowerCase();
      return [...doCadastro.map((nome) => ({ nome: nome.trim(), doCadastro: true })), ...usados.flatMap((nome) => (nome?.trim() ? [{ nome: nome.trim(), doCadastro: false }] : []))].filter((item) => item.nome && !vistos.has(chave(item.nome)) && vistos.add(chave(item.nome)));
    };
    const numeros = (usados: (number | null)[]) => [...new Set(usados.filter((n): n is number => n !== null && n > 0))].slice(0, 6);
    const de = (...operacoes: string[]) => anteriores.filter((p) => operacoes.includes(p.operacao));
    // O adubo entra no plano de adubação e também no de plantio (adubo de base).
    const comAdubo = de('adubacao', 'plantio');
    return {
      variedades: nomes(cadastro?.variedades ?? [], anteriores.map((p) => p.variedade)),
      defensivos: nomes(cadastro?.defensivos ?? [], de('pulverizacao').map((p) => p.produto)),
      fertilizantes: nomes(cadastro?.fertilizantes ?? [], comAdubo.map((p) => p.produto)),
      valores: {
        sementesPorHa: numeros(anteriores.map((p) => p.sementesPorHa)),
        espacamentoCm: numeros(anteriores.map((p) => p.espacamentoCm)),
        doseDefensivo: numeros(de('pulverizacao').map((p) => p.doseProduto)),
        doseFertilizante: numeros(comAdubo.map((p) => p.doseProduto)),
        profundidadeCm: numeros(anteriores.map((p) => p.profundidadeCm)),
      },
    };
  }

  /** `comPreparo`: falso para app antigo, que valida a operação com a lista fechada e quebraria com um plano de preparo. */
  async listar(orgId: string, comPreparo = true): Promise<Plano[]> {
    const [todos, maquinas, talhoes] = await Promise.all([this.planos.listar(orgId), this.maquinas.listar(orgId), this.talhoes.listar(orgId)]);
    const gravados = comPreparo ? todos : todos.filter((p) => p.operacao !== 'preparo');
    const envios = await this.planos.envios(orgId, gravados.map((p) => p.id));
    return gravados.map((p) => this.montar(p, maquinas, talhoes, envios.filter((e) => e.planoId === p.id)));
  }

  async buscar(orgId: string, id: string): Promise<Plano> {
    const [gravado, maquinas, talhoes] = await Promise.all([this.planos.buscar(orgId, id), this.maquinas.listar(orgId), this.talhoes.listar(orgId)]);
    if (!gravado) throw new NotFoundException({ codigo: 'PLANO_NAO_ENCONTRADO', mensagem: 'Plano não encontrado' });
    return this.montar(gravado, maquinas, talhoes, await this.conferirSituacao(orgId, await this.planos.envios(orgId, [id])));
  }

  /**
   * Manda o plano para a John Deere: um plano no Work Planner para CADA talhão (lá é assim). Só é chamado depois de o
   * administrador confirmar no aplicativo. Pode ser repetido à vontade: o talhão já enviado não é criado de novo (o
   * `erid` de cada um é guardado antes do primeiro envio), e o que foi recusado é tentado outra vez. Um talhão
   * recusado não impede os outros.
   */
  async enviar(orgId: string, id: string): Promise<Plano> {
    const [gravado, maquinas, talhoes, linhas, externas] = await Promise.all([
      this.planos.buscar(orgId, id),
      this.maquinas.listar(orgId),
      this.talhoes.listar(orgId),
      this.linhas.listar(orgId),
      // As linhas que já estão na John Deere (ou vieram de arquivo): se não abrirem, o plano segue com as do Talhio.
      this.provedor.listarLinhas(orgId).catch(() => [] as LinhaExterna[]),
    ]);
    if (!gravado) throw new NotFoundException({ codigo: 'PLANO_NAO_ENCONTRADO', mensagem: 'Plano não encontrado' });
    const anteriores = await this.planos.envios(orgId, [id]);
    const ordemDeServico = `Talhio · ${tarefaDoPlano(gravado)} · ${gravado.dataInicio.split('-').reverse().join('/')}`;
    // Na ordem dos turnos, para o texto e o operador do plano saírem sempre iguais.
    const escalaDoDia = (await this.escalas.doDia(orgId, gravado.dataInicio)).sort((x, y) => ORDEM_DOS_TURNOS.indexOf(x.turno) - ORDEM_DOS_TURNOS.indexOf(y.turno));
    const operadores = operadoresDoPlano(gravado.maquinaIds, escalaDoDia, maquinas);
    // No plano da John Deere cabe UM operador por máquina: o do dia todo ou, com turnos, o do primeiro turno.
    const operadorDaMaquina = Object.fromEntries(
      gravado.maquinaIds.flatMap((id) => {
        const primeira = escalaDoDia.find((e) => e.maquinaId === id && e.operador.trim());
        return primeira ? [[id, primeira.operador.trim()] as const] : [];
      }),
    );

    for (const talhaoId of gravado.talhaoIds) {
      const talhao = talhoes.find((t) => t.id === talhaoId);
      if (!talhao) continue; // talhão apagado depois de planejado
      const anterior = anteriores.find((e) => e.talhaoId === talhaoId);
      if (anterior?.estado === 'enviado') continue;
      const erid = anterior?.erid ?? randomUUID();
      const base = { planoId: id, talhaoId, erid, situacao: null, enviadoEm: null };
      // Talhão que ainda está só no Talhio vai para a John Deere AGORA: mandar o plano ao trator é o pedido de quem
      // decidiu que a área está certa (os talhões importados não vão mais sozinhos).
      let naDeere = await this.talhoes.idNaDeere(orgId, talhaoId);
      if (!naDeere) {
        await this.talhoes.criarNaDeere(orgId, talhaoId).catch((e: unknown) => this.log.warn(`plano ${id}: o talhão ${talhaoId} não foi criado na John Deere: ${e instanceof Error ? e.message : String(e)}`));
        naDeere = await this.talhoes.idNaDeere(orgId, talhaoId);
      }
      if (!naDeere) {
        await this.planos.gravarEnvio(orgId, { ...base, estado: 'sem-talhao-na-deere', aviso: 'A John Deere não aceitou criar este talhão, então o plano dele não foi. Abra "Talhões" no menu, envie o talhão para a John Deere e mande o plano de novo.' });
        continue;
      }
      // Guarda o erid ANTES de enviar: se a resposta se perder, a nova tentativa usa o mesmo e não cria outro plano.
      await this.planos.gravarEnvio(orgId, { ...base, estado: 'recusado', aviso: 'O envio não terminou. Toque em enviar de novo.' });
      try {
        // O implemento que está em cada máquina vai no plano; o que não está na John Deere é criado lá agora. Nunca trava o envio.
        const implementosDoPlano = await this.implementos.paraOPlano(orgId, gravado.maquinaIds).catch((e: unknown) => {
          this.log.warn(`plano ${id}: não foi possível ler os implementos das máquinas: ${e instanceof Error ? e.message : String(e)}`);
          return {};
        });
        const enviado = await this.provedor.enviarPlano(
          orgId,
          {
            talhaoId: naDeere,
            maquinaIds: gravado.maquinaIds,
            operacao: gravado.operacao,
            cultura: gravado.cultura ?? '',
            culturaDeere: gravado.culturaDeere,
            variedade: gravado.variedade ?? '',
            ...(gravado.sementesPorHa ? { sementesPorHa: gravado.sementesPorHa } : {}),
            ...(gravado.produto ? { produto: gravado.produto } : {}),
            ...(gravado.doseProduto ? { doseProduto: gravado.doseProduto } : {}),
            ...(gravado.profundidadeCm ? { profundidadeCm: gravado.profundidadeCm } : {}),
            operadores: operadorDaMaquina,
            ...(Object.keys(implementosDoPlano).length > 0 ? { implementos: implementosDoPlano } : {}),
            ano: Number(gravado.dataInicio.slice(0, 4)),
            instrucoes: instrucoesDoPlano(gravado, operadores),
            ordemDeServico,
            ...linhaDoPlano(talhao, naDeere, linhas, externas),
          },
          erid,
        );
        await this.planos.gravarEnvio(orgId, { ...base, estado: 'enviado', situacao: 'PLANNED', aviso: enviado.aviso, enviadoEm: new Date() });
      } catch (erro) {
        this.log.warn(`plano ${id}, talhão ${talhaoId}: a John Deere recusou (${erro instanceof DeereErro ? `${erro.status} ${erro.rota ?? ''} ${erro.detalhe ?? ''}` : erro instanceof Error ? erro.message : 'erro'})`);
        await this.planos.gravarEnvio(orgId, { ...base, estado: 'recusado', aviso: avisoDaRecusa(erro) });
      }
    }
    return this.montar(gravado, maquinas, talhoes, await this.planos.envios(orgId, [id]));
  }

  /**
   * Apaga o plano do Talhio. Com `naDeere`, apaga também do Work Planner os planos que o próprio Talhio criou lá (o
   * `erid` de cada um está guardado) e que ainda estão só PLANEJADOS: o que já está em execução ou concluído fica,
   * porque é histórico da fazenda. A escala já montada com a tarefa do plano não é mexida.
   */
  async apagar(orgId: string, id: string, naDeere: boolean): Promise<PlanoApagado> {
    if (!(await this.planos.buscar(orgId, id))) throw new NotFoundException({ codigo: 'PLANO_NAO_ENCONTRADO', mensagem: 'Plano não encontrado' });
    const enviados = (await this.conferirSituacao(orgId, await this.planos.envios(orgId, [id]))).filter((e) => e.estado === 'enviado' && e.situacao !== null);
    let ficaram = 0;
    if (naDeere) {
      for (const envio of enviados) {
        try {
          if (envio.situacao !== 'PLANNED' || !this.provedor.apagarPlano) throw new Error(`situação ${envio.situacao}`);
          await this.provedor.apagarPlano(orgId, (await this.talhoes.idNaDeere(orgId, envio.talhaoId)) ?? envio.talhaoId, envio.erid);
        } catch (erro) {
          ficaram++;
          this.log.warn(`plano ${id}, talhão ${envio.talhaoId}: ficou no Work Planner (${erro instanceof Error ? erro.message : 'erro'})`);
        }
      }
    }
    await this.planos.apagar(orgId, id);
    return { naDeere: enviados.length === 0 ? 'nao-tinha' : !naDeere ? 'mantido' : ficaram > 0 ? 'parcial' : 'apagado' };
  }

  /** Relê do Work Planner a situação dos talhões já enviados (planejado, em execução, concluído) e guarda o que mudou. */
  private async conferirSituacao(orgId: string, envios: EnvioGravado[]): Promise<EnvioGravado[]> {
    if (!this.provedor.situacaoDoPlano) return envios;
    return Promise.all(
      envios.map(async (envio) => {
        if (envio.estado !== 'enviado') return envio;
        try {
          const naDeere = (await this.talhoes.idNaDeere(orgId, envio.talhaoId)) ?? envio.talhaoId;
          const situacao = await this.provedor.situacaoDoPlano!(orgId, naDeere, envio.erid);
          if (situacao === envio.situacao) return envio;
          const novo = { ...envio, situacao, aviso: situacao === null ? 'Este plano não está mais no Work Planner da John Deere (foi apagado lá).' : envio.aviso };
          await this.planos.gravarEnvio(orgId, { planoId: novo.planoId, talhaoId: novo.talhaoId, erid: novo.erid, estado: novo.estado, situacao: novo.situacao, aviso: novo.aviso, enviadoEm: novo.enviadoEm });
          return novo;
        } catch {
          return envio; // sem resposta agora: vale o que estava guardado
        }
      }),
    );
  }

  /**
   * Salva o plano. O envio à John Deere é um passo à parte (`enviar`), que só acontece com a confirmação do
   * administrador. Se o plano começa hoje, ele entra na escala das máquinas que já têm operador (tarefa e talhão),
   * e segue para a equipe pela mensagem da escala.
   */
  async criar(orgId: string, dados: DadosDoPlano, agora = new Date()): Promise<Plano> {
    const { maquinas, talhoes, unicos } = await this.conferir(orgId, dados, agora);
    const gravado = await this.planos.salvar(orgId, unicos);
    await this.escalarNoDia(orgId, unicos, maquinas, agora);
    return this.montar(gravado, maquinas, talhoes);
  }

  /**
   * Muda um plano já salvo (o "voltar e editar" dos passos do plano). Só enquanto ele NÃO foi enviado à John Deere:
   * depois de enviado, o que está no Work Planner não muda por aqui (apague o plano e crie outro). O que foi recusado
   * antes some e o envio recomeça. A escala do dia de início é refeita com os dados novos.
   */
  async editar(orgId: string, id: string, dados: DadosDoPlano, agora = new Date()): Promise<Plano> {
    if (!(await this.planos.buscar(orgId, id))) throw new NotFoundException({ codigo: 'PLANO_NAO_ENCONTRADO', mensagem: 'Plano não encontrado' });
    if ((await this.planos.envios(orgId, [id])).some((e) => e.estado === 'enviado')) {
      throw new ConflictException({ codigo: 'PLANO_JA_ENVIADO', mensagem: 'Este plano já foi enviado à John Deere e não muda mais por aqui. Apague e crie outro.' });
    }
    const { maquinas, talhoes, unicos } = await this.conferir(orgId, dados, agora);
    const gravado = await this.planos.atualizar(orgId, id, unicos);
    await this.escalarNoDia(orgId, unicos, maquinas, agora);
    return this.montar(gravado, maquinas, talhoes);
  }

  /** Os talhões e as máquinas do plano existem? Devolve os dados sem repetição, junto com as listas lidas. */
  private async conferir(orgId: string, dados: DadosDoPlano, agora: Date) {
    const [maquinas, talhoes] = await Promise.all([this.maquinas.listar(orgId, agora), this.talhoes.listar(orgId)]);
    if (dados.talhaoIds.some((id) => !talhoes.some((t) => t.id === id))) {
      throw new UnprocessableEntityException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Um dos talhões não existe mais. Abra o plano de novo pelo mapa.' });
    }
    if (dados.maquinaIds.some((id) => !maquinas.some((m) => m.id === id))) {
      throw new UnprocessableEntityException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Uma das máquinas escolhidas não existe mais. Confira a lista.' });
    }
    return { maquinas, talhoes, unicos: { ...dados, talhaoIds: [...new Set(dados.talhaoIds)], maquinaIds: [...new Set(dados.maquinaIds)] } };
  }

  /** Plano que começa hoje entra na escala das máquinas que já têm operador (tarefa e talhão). */
  private async escalarNoDia(orgId: string, unicos: DadosDoPlano, maquinas: Maquina[], agora: Date): Promise<void> {
    const hoje = diaLocal(agora);
    if (unicos.dataInicio === hoje) {
      const escala = await this.escalas.doDia(orgId, hoje);
      for (const id of unicos.maquinaIds) {
        const atual = escala.find((e) => e.maquinaId === id);
        const operador = atual?.operador ?? maquinas.find((m) => m.id === id)?.operador;
        // Sem operador não há o que escalar: quem monta a escala escolhe depois.
        if (operador) await this.escalas.definir(orgId, hoje, id, { operador, tarefa: tarefaDoPlano(unicos), talhaoId: unicos.talhaoIds[0]!, turno: atual?.turno ?? 'dia-todo' });
      }
    }
  }

  private montar(p: PlanoGravado, maquinas: Maquina[], talhoes: Talhao[], envios: EnvioGravado[] = []): Plano {
    const doPlano = envios.filter((e) => p.talhaoIds.includes(e.talhaoId) && talhoes.some((t) => t.id === e.talhaoId));
    const enviados = doPlano.filter((e) => e.estado === 'enviado' && e.situacao !== null);
    // Para cada máquina: nada enviado = como antes; criado no Work Planner = na fila; a máquina começou ou concluiu = recebido.
    const envio = enviados.some((e) => e.situacao === 'IN_PROGRESS' || e.situacao === 'COMPLETED') ? ('recebido' as const) : enviados.length > 0 ? ('na-fila' as const) : ('aguardando-liberacao' as const);
    const situacaoDe = (s: string | null) => (s === 'PLANNED' || s === 'IN_PROGRESS' || s === 'COMPLETED' ? s : null);
    return {
      id: p.id,
      // Talhão ou máquina que deixou de existir sai do plano mostrado.
      talhoes: p.talhaoIds.flatMap((id) => talhoes.filter((t) => t.id === id).map((t) => ({ id, nome: t.nome }))),
      operacao: p.operacao,
      cultura: p.cultura,
      culturaDeere: p.culturaDeere,
      variedade: p.variedade,
      sementesPorHa: p.sementesPorHa,
      espacamentoCm: p.espacamentoCm,
      produto: p.produto,
      doseProduto: p.doseProduto,
      profundidadeCm: p.profundidadeCm,
      dataInicio: p.dataInicio,
      recado: p.recado,
      maquinas: p.maquinaIds.flatMap((id) => maquinas.filter((m) => m.id === id).map((m) => ({ id, nome: m.nome, envio }))),
      envioDeere:
        doPlano.length === 0
          ? null
          : {
              talhoes: p.talhaoIds.flatMap((id) => doPlano.filter((e) => e.talhaoId === id).map((e) => ({ talhaoId: id, nome: talhoes.find((t) => t.id === id)!.nome, estado: e.estado, situacao: e.estado === 'enviado' ? situacaoDe(e.situacao) : null, aviso: e.aviso }))),
              enviadoEm: doPlano.map((e) => e.enviadoEm).filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime())[0]?.toISOString() ?? null,
            },
      criadoEm: p.criadoEm.toISOString(),
    };
  }
}
