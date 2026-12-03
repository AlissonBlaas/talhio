import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { NOME_DA_CATEGORIA, type NovoRegistro, type RegistroDeCampo } from '@talhio/shared';
import { diaLocal } from '../shared/dia.js';
import { pontoNoPoligono } from '../shared/geo.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { RegistrosRepository, type RegistroGuardado } from './registros.repository.js';

/** Quantos registros a lista do aplicativo traz (os mais recentes). */
const LIMITE_DA_LISTA = 300;
/** Quantos a IA recebe por consulta: o bastante para um período, sem despejar o histórico inteiro no modelo. */
const LIMITE_DA_IA = 60;

/**
 * Registros de campo: o que alguém viu na lavoura, com o lugar. O talhão é descoberto AQUI, pelo ponto (o aplicativo
 * só manda onde a pessoa estava), e fica guardado com o nome que tinha na hora.
 */
@Injectable()
export class RegistrosService {
  constructor(
    @Inject(RegistrosRepository) private readonly registros: RegistrosRepository,
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
  ) {}

  private paraQuem(usuarioId: string) {
    return ({ usuarioId: autor, ...registro }: RegistroGuardado): RegistroDeCampo => ({ ...registro, meu: autor === usuarioId });
  }

  async listar(orgId: string, usuarioId: string): Promise<RegistroDeCampo[]> {
    return (await this.registros.listar(orgId, { limite: LIMITE_DA_LISTA })).map(this.paraQuem(usuarioId));
  }

  /** Qualquer pessoa da fazenda registra (quem está no campo costuma ter acesso só de leitura). */
  async criar(orgId: string, usuarioId: string, dados: NovoRegistro): Promise<RegistroDeCampo> {
    const posicao = { lat: dados.lat, lng: dados.lng };
    // Se a lista de talhões não abrir agora, o registro não se perde: fica sem talhão, com o lugar.
    const talhao = (await this.talhoes.listar(orgId).catch(() => [])).find((t) => pontoNoPoligono(posicao, t.contorno)) ?? null;
    const criado = await this.registros.criar(orgId, { usuarioId, categoria: dados.categoria, texto: dados.texto, lat: dados.lat, lng: dados.lng, precisaoM: dados.precisaoM ?? null, talhaoId: talhao?.id ?? null, talhaoNome: talhao?.nome ?? null });
    return this.paraQuem(usuarioId)(criado);
  }

  /** Quem registrou apaga o seu; o administrador apaga qualquer um. */
  async apagar(orgId: string, usuarioId: string, papel: 'admin' | 'leitura', id: string): Promise<void> {
    const registro = await this.registros.buscar(orgId, id);
    if (!registro) throw new NotFoundException({ codigo: 'REGISTRO_NAO_ENCONTRADO', mensagem: 'Registro não encontrado.' });
    if (registro.usuarioId !== usuarioId && papel !== 'admin') throw new ForbiddenException({ codigo: 'REGISTRO_DE_OUTRA_PESSOA', mensagem: 'Só quem fez o registro ou o administrador pode apagar.' });
    await this.registros.apagar(orgId, id);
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
        tipo: NOME_DA_CATEGORIA[r.categoria],
        ondeFoi: r.talhaoNome ?? 'fora dos talhões',
        quemRegistrou: r.autorNome,
        observacao: r.texto,
      })),
      ...(lidos.length > LIMITE_DA_IA ? { aviso: `Há mais registros neste período do que os ${LIMITE_DA_IA} mostrados (os mais recentes). Peça um período menor para ver os outros.` } : {}),
    };
  }
}
