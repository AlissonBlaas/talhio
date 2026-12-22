import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { FOTO_BYTES_MAXIMOS, FOTOS_MAXIMAS_POR_REGISTRO, NOME_DA_CATEGORIA, type NovoRegistro, type RegistroDeCampo } from '@talhio/shared';
import { diaLocal } from '../shared/dia.js';
import { pontoNoPoligono } from '../shared/geo.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { ARMAZEM_DE_FOTOS, type ArmazemDeFotos } from './armazem-de-fotos.js';
import { RegistrosRepository, type RegistroGuardado } from './registros.repository.js';

/** Quantos registros a lista do aplicativo traz (os mais recentes). */
const LIMITE_DA_LISTA = 300;
/** Quantos a IA recebe por consulta: o bastante para um período, sem despejar o histórico inteiro no modelo. */
const LIMITE_DA_IA = 60;
/** Até quando para trás vale a hora que o celular mandou (registro que esperou sinal). */
const ESPERA_MAXIMA_MS = 60 * 24 * 60 * 60_000;
/** Folga para o relógio do celular adiantado. */
const RELOGIO_ADIANTADO_MS = 5 * 60_000;

/** A hora em que a pessoa registrou, se faz sentido; relógio do celular no futuro ou muito errado vale agora. */
function quandoFoi(criadoEm: string | undefined, agora = Date.now()): Date {
  const t = criadoEm ? Date.parse(criadoEm) : NaN;
  return Number.isFinite(t) && t <= agora + RELOGIO_ADIANTADO_MS && t >= agora - ESPERA_MAXIMA_MS ? new Date(Math.min(t, agora)) : new Date(agora);
}

/**
 * Registros de campo: o que alguém viu na lavoura, com o lugar. O talhão é descoberto AQUI, pelo ponto (o aplicativo
 * só manda onde a pessoa estava), e fica guardado com o nome que tinha na hora.
 */
@Injectable()
export class RegistrosService {
  private readonly log = new Logger('Registros');
  /** Registros sendo gravados agora: o reenvio do mesmo id espera o primeiro em vez de correr junto com ele. */
  private readonly gravando = new Map<string, Promise<RegistroDeCampo>>();

  constructor(
    @Inject(RegistrosRepository) private readonly registros: RegistrosRepository,
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(ARMAZEM_DE_FOTOS) private readonly fotos: ArmazemDeFotos,
  ) {}

  private paraQuem(usuarioId: string) {
    return ({ usuarioId: autor, fotoChave: _chave, fotosQtd, ...registro }: RegistroGuardado): RegistroDeCampo => ({ ...registro, meu: autor === usuarioId, temFoto: fotosQtd > 0, qtdFotos: fotosQtd });
  }

  /** Se este servidor tem onde guardar fotos (o aplicativo só oferece a foto com isto). */
  fotosDisponiveis(): boolean {
    return this.fotos.disponivel;
  }

  /** A chave da foto de índice n: a primeira mantém o nome de sempre (`<id>.jpg`), as outras levam o número. */
  private chaveDaFoto(orgId: string, id: string, n: number): string {
    return n === 0 ? `${orgId}/${id}.jpg` : `${orgId}/${id}-${n}.jpg`;
  }

  /** A foto que veio em base64: tem de ser um JPEG de verdade (pelos primeiros bytes) e caber no limite. */
  private lerFoto(base64: string): Uint8Array {
    if (!this.fotos.disponivel) throw new ServiceUnavailableException({ codigo: 'FOTOS_INDISPONIVEIS', mensagem: 'Este servidor ainda não guarda fotos. Salve o registro sem a foto.' });
    const bytes = Buffer.from(base64, 'base64');
    const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!jpeg) throw new BadRequestException({ codigo: 'FOTO_INVALIDA', mensagem: 'A foto não chegou inteira. Tire de novo.' });
    if (bytes.length > FOTO_BYTES_MAXIMOS) throw new BadRequestException({ codigo: 'FOTO_GRANDE_DEMAIS', mensagem: 'A foto ficou grande demais. Tire de novo.' });
    return bytes;
  }

  async listar(orgId: string, usuarioId: string): Promise<RegistroDeCampo[]> {
    return (await this.registros.listar(orgId, { limite: LIMITE_DA_LISTA })).map(this.paraQuem(usuarioId));
  }

  /**
   * Qualquer pessoa da fazenda registra (quem está no campo costuma ter acesso só de leitura). O aplicativo reenvia
   * quando a resposta não chegou (sinal ruim): o mesmo `id` devolve o registro que já existe, sem duplicar.
   */
  criar(orgId: string, usuarioId: string, dados: NovoRegistro): Promise<RegistroDeCampo> {
    if (!dados.id) return this.gravar(orgId, usuarioId, dados);
    const chave = `${orgId}/${usuarioId}/${dados.id}`;
    const emAndamento = this.gravando.get(chave);
    if (emAndamento) return emAndamento;
    const gravacao = this.gravar(orgId, usuarioId, dados).finally(() => this.gravando.delete(chave));
    this.gravando.set(chave, gravacao);
    return gravacao;
  }

  private async gravar(orgId: string, usuarioId: string, dados: NovoRegistro): Promise<RegistroDeCampo> {
    // Foto ruim é recusada ANTES de gravar: a pessoa tira de novo e não fica um registro pela metade.
    const recebidas = [...(dados.fotos ?? (dados.foto ? [dados.foto] : []))].slice(0, FOTOS_MAXIMAS_POR_REGISTRO);
    const fotos = recebidas.map((f) => this.lerFoto(f));
    const posicao = { lat: dados.lat, lng: dados.lng };
    // Se a lista de talhões não abrir agora, o registro não se perde: fica sem talhão, com o lugar.
    const talhao = (await this.talhoes.listar(orgId).catch(() => [])).find((t) => pontoNoPoligono(posicao, t.contorno)) ?? null;
    const novo = await this.registros.criar(orgId, { id: dados.id, usuarioId, categoria: dados.categoria, texto: dados.texto, lat: dados.lat, lng: dados.lng, precisaoM: dados.precisaoM ?? null, talhaoId: talhao?.id ?? null, talhaoNome: talhao?.nome ?? null }, quandoFoi(dados.criadoEm));
    const criado = novo ?? (dados.id ? await this.registros.buscar(orgId, dados.id) : null);
    // O id já é de outra pessoa ou de outra fazenda: não devolve nada do registro dela.
    if (!criado || criado.usuarioId !== usuarioId) throw new ConflictException({ codigo: 'REGISTRO_JA_EXISTE', mensagem: 'Já existe um registro com esta identificação.' });
    // Sem foto para guardar, ou reenvio de um registro que já ficou completo.
    if (fotos.length === 0 || criado.fotosQtd > 0) return this.paraQuem(usuarioId)(criado);
    // O armazém falhou (bucket fora do ar, permissão): o registro NÃO pode ficar sem a foto que a pessoa mandou sem ela
    // saber. Desfaz e devolve o erro; o aplicativo mantém o texto e a foto na tela para tentar de novo.
    const chaves = fotos.map((_, n) => this.chaveDaFoto(orgId, criado.id, n));
    try {
      for (const [n, bytes] of fotos.entries()) await this.fotos.guardar(chaves[n]!, bytes);
      await this.registros.guardarFotos(orgId, criado.id, chaves[0]!, fotos.length);
    } catch (erro) {
      this.log.error(`não guardou as fotos do registro ${criado.id}: ${erro instanceof Error ? erro.message : String(erro)}`);
      if (novo) await this.registros.apagar(orgId, criado.id).catch(() => undefined);
      await Promise.all(chaves.map((c) => this.fotos.apagar(c).catch(() => undefined)));
      throw new ServiceUnavailableException({ codigo: 'FOTO_NAO_GUARDADA', mensagem: 'Não consegui guardar a foto agora. Tente de novo, ou salve sem a foto.' });
    }
    return this.paraQuem(usuarioId)({ ...criado, fotoChave: chaves[0]!, fotosQtd: fotos.length });
  }

  /** O JPEG da foto de um registro DESTA fazenda (a chave nunca vem de fora: sai do registro). */
  async foto(orgId: string, id: string, n = 0): Promise<Uint8Array> {
    const registro = await this.registros.buscar(orgId, id);
    const bytes = registro && n >= 0 && n < registro.fotosQtd ? await this.fotos.ler(this.chaveDaFoto(orgId, id, n)) : null;
    if (!bytes) throw new NotFoundException({ codigo: 'FOTO_NAO_ENCONTRADA', mensagem: 'Este registro não tem foto.' });
    return bytes;
  }

  /** Quem registrou apaga o seu; o administrador apaga qualquer um. */
  async apagar(orgId: string, usuarioId: string, papel: 'admin' | 'leitura', id: string): Promise<void> {
    const registro = await this.registros.buscar(orgId, id);
    if (!registro) throw new NotFoundException({ codigo: 'REGISTRO_NAO_ENCONTRADO', mensagem: 'Registro não encontrado.' });
    if (registro.usuarioId !== usuarioId && papel !== 'admin') throw new ForbiddenException({ codigo: 'REGISTRO_DE_OUTRA_PESSOA', mensagem: 'Só quem fez o registro ou o administrador pode apagar.' });
    await this.registros.apagar(orgId, id);
    // A foto vai junto. Se o armazém falhar aqui, sobra um arquivo sem dono (fica no log), mas o registro some.
    for (let n = 0; n < registro.fotosQtd; n++) {
      const chave = this.chaveDaFoto(orgId, id, n);
      await this.fotos.apagar(chave).catch((erro) => this.log.warn(`foto ${chave} não foi apagada: ${erro instanceof Error ? erro.message : String(erro)}`));
    }
  }

  /** Para excluir a fazenda: apaga todas as fotos dela. Falha do armazém sobe, para dar para tentar de novo. */
  async apagarFotosDaFazenda(orgId: string): Promise<void> {
    for (const r of await this.registros.listar(orgId, { limite: 1_000_000 })) {
      for (let n = 0; n < r.fotosQtd; n++) await this.fotos.apagar(this.chaveDaFoto(orgId, r.id, n));
    }
  }

  /**
   * Os registros de um período, do jeito que a IA lê: texto como foi escrito, quem, quando (dia e hora de Brasília) e
   * o talhão. Sem coordenadas (a IA não precisa delas e o retrato da fazenda também não as leva).
   */
  async paraAIa(orgId: string, de: string, ate: string, talhao?: string) {
    const lidos = await this.registros.listar(orgId, { de: new Date(`${de}T00:00:00-03:00`), ate: new Date(`${ate}T23:59:59.999-03:00`), limite: LIMITE_DA_IA + 1 });
    const procurado = talhao?.trim().toLowerCase();
    const doTalhao = procurado ? lidos.filter((r) => r.talhaoNome?.toLowerCase().includes(procurado)) : lidos;
    return {
      de,
      ate,
      ...(procurado ? { talhao } : {}),
      registros: doTalhao.slice(0, LIMITE_DA_IA).map((r) => ({
        dia: diaLocal(new Date(r.criadoEm)),
        hora: new Date(r.criadoEm).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }),
        tipo: NOME_DA_CATEGORIA[r.tipo],
        ondeFoi: r.talhaoNome ?? 'fora dos talhões',
        quemRegistrou: r.autorNome,
        observacao: r.texto,
        ...(r.fotosQtd > 0 ? { foto: r.fotosQtd === 1 ? 'tem foto no aplicativo' : `tem ${r.fotosQtd} fotos no aplicativo` } : {}),
      })),
      ...(lidos.length > LIMITE_DA_IA ? { aviso: `Há mais registros neste período do que os ${LIMITE_DA_IA} mostrados (os mais recentes). Peça um período menor para ver os outros.` } : {}),
    };
  }
}
