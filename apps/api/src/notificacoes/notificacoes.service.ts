import { Inject, Injectable } from '@nestjs/common';
import { categoriaDoAviso, type FalhasDaMaquina, type ListaNotificacoes, type PreferenciasDeNotificacao, type RegistrarDispositivo } from '@talhio/shared';
import { DispositivosRepository } from './dispositivos.repository.js';
import { ExpoPushService } from './expo-push.service.js';
import { NotificacoesRepository, type NovaNotificacao } from './notificacoes.repository.js';

/** Quantas notificações a aba mostra. */
const LIMITE_DA_ABA = 60;

/** A aba de notificações do app e o push dos alertas. A regra do que vira alerta mora em `MotorDeAlertasService`. */
@Injectable()
export class NotificacoesService {
  constructor(
    @Inject(NotificacoesRepository) private readonly notificacoes: NotificacoesRepository,
    @Inject(DispositivosRepository) private readonly dispositivos: DispositivosRepository,
    @Inject(ExpoPushService) private readonly push: ExpoPushService,
  ) {}

  async listar(orgId: string, usuarioId: string): Promise<ListaNotificacoes> {
    const [limpoAte, desligadas] = await Promise.all([this.notificacoes.limpoAte(usuarioId), this.notificacoes.desligadas(usuarioId)]);
    // O que a pessoa desligou não aparece na aba dela nem conta como não lido.
    const [itens, naoLidas] = await Promise.all([this.notificacoes.listar(orgId, LIMITE_DA_ABA, limpoAte, desligadas), this.notificacoes.naoLidas(orgId, usuarioId, new Date(), desligadas)]);
    return { itens, naoLidas };
  }

  /** Os avisos que este usuário desligou para si. */
  async preferencias(usuarioId: string): Promise<PreferenciasDeNotificacao> {
    return { desligadas: await this.notificacoes.desligadas(usuarioId) };
  }

  async mudarPreferencias(usuarioId: string, dados: PreferenciasDeNotificacao): Promise<PreferenciasDeNotificacao> {
    await this.notificacoes.gravarDesligadas(usuarioId, dados.desligadas);
    return this.preferencias(usuarioId);
  }

  /** Limpa a aba só para este usuário. */
  async limpar(usuarioId: string): Promise<void> {
    await this.notificacoes.limpar(usuarioId);
  }

  async marcarLidas(usuarioId: string): Promise<void> {
    await this.notificacoes.marcarLidas(usuarioId);
  }

  /** As falhas que a máquina registrou nos últimos 30 dias, agrupadas: é onde se vê o que se repete. */
  async falhasDaMaquina(orgId: string, maquinaId: string, agora: Date = new Date()): Promise<FalhasDaMaquina> {
    const dias = 30;
    return { dias, falhas: await this.notificacoes.falhasDaMaquina(orgId, maquinaId, new Date(agora.getTime() - dias * 86_400_000)) };
  }

  registrarDispositivo(usuarioId: string, orgId: string, dados: RegistrarDispositivo): Promise<void> {
    return this.dispositivos.registrar(usuarioId, orgId, dados.token, dados.plataforma);
  }

  removerDispositivo(usuarioId: string, token: string): Promise<void> {
    return this.dispositivos.remover(usuarioId, token);
  }

  /**
   * Guarda a notificação (vai para a aba) e, se for nova, manda o push para os aparelhos da fazenda, menos os de quem
   * desligou esse tipo de aviso. O mesmo alerta visto duas vezes (mesmo id) não repete o push. Devolve se era nova.
   */
  async emitir(orgId: string, nova: NovaNotificacao): Promise<boolean> {
    const criada = await this.notificacoes.criar(orgId, nova);
    if (!criada) return false;
    const tokens = await this.dispositivos.tokensDaFazenda(orgId, await this.notificacoes.quemDesligou(orgId, categoriaDoAviso(nova.tipo, nova.chave)));
    const { invalidos } = await this.push.enviar(tokens, {
      titulo: nova.titulo,
      texto: nova.texto,
      dados: { notificacaoId: nova.id, tipo: nova.tipo, ...(nova.maquinaId ? { maquinaId: nova.maquinaId } : {}), ...(nova.destino ? { destino: nova.destino } : {}) },
    });
    await this.dispositivos.removerInvalidos(invalidos);
    return true;
  }
}
