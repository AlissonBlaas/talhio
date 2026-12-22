import { ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { ExcluirConta } from '@talhio/shared';
import type { ProvedorMaquinas } from '@talhio/deere';
import { EquipeRepository } from '../auth/equipe.repository.js';
import { conferirSenha } from '../auth/senha.js';
import { TokenService } from '../auth/token.service.js';
import { CONFIG, type Config } from '../core/config.js';
import { DemonstracaoService } from '../demonstracao/demonstracao.service.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { RegistrosService } from '../registros/registros.service.js';
import { WhatsappService } from '../whatsapp/whatsapp.service.js';
import { ContaRepository } from './conta.repository.js';

/** Excluir a própria conta (exigência da App Store e do Google Play). Não tem volta. */
@Injectable()
export class ContaService {
  private readonly log = new Logger('Conta');

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(ContaRepository) private readonly contas: ContaRepository,
    @Inject(EquipeRepository) private readonly equipe: EquipeRepository,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(DemonstracaoService) private readonly demonstracao: DemonstracaoService,
    @Inject(WhatsappService) private readonly whatsapp: WhatsappService,
    @Inject(RegistrosService) private readonly registros: RegistrosService,
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
  ) {}

  async excluir(orgId: string, usuarioId: string, dados: ExcluirConta): Promise<void> {
    const pessoa = await this.equipe.pessoa(orgId, usuarioId);
    if (!pessoa) throw new NotFoundException({ codigo: 'PESSOA_NAO_ENCONTRADA', mensagem: 'Essa conta não existe mais.' });
    if (!(await conferirSenha(dados.senha, pessoa.senhaHash))) throw new ForbiddenException({ codigo: 'SENHA_INCORRETA', mensagem: 'Senha incorreta.' });
    if (!pessoa.dono) {
      await this.equipe.remover(orgId, usuarioId);
      this.tokens.cortar(usuarioId);
      return;
    }
    // A fazenda de exemplo é a que os revisores das lojas usam, e a do servidor é recriada a cada subida.
    if (this.demonstracao.ehDemo(orgId)) throw new ForbiddenException({ codigo: 'DEMONSTRACAO_NAO_SAI', mensagem: 'Esta é a conta de demonstração do Talhio e não pode ser excluída.' });
    if (orgId === this.config.orgId) throw new ForbiddenException({ codigo: 'CONTA_DO_SERVIDOR', mensagem: 'Esta conta administra o servidor do Talhio. Para excluí-la, escreva para o suporte.' });
    if (!dados.apagarFazenda) {
      throw new ConflictException({ codigo: 'DONO_LEVA_A_FAZENDA', mensagem: 'Você é o dono da fazenda: excluir a sua conta apaga a fazenda inteira. Para mantê-la, passe a fazenda para outra pessoa antes.' });
    }
    await this.apagarFazenda(orgId);
  }

  /** O banco vai por último: se algo antes falha, a conta ainda existe e a pessoa pode tentar de novo. */
  private async apagarFazenda(orgId: string): Promise<void> {
    try {
      if ((await this.whatsapp.estado(orgId)).estado !== 'indisponivel') await this.whatsapp.desconectar(orgId);
      await this.registros.apagarFotosDaFazenda(orgId);
    } catch (erro) {
      this.log.warn(`exclusão da fazenda ${orgId} parou antes do banco: ${erro instanceof Error ? erro.message : String(erro)}`);
      throw new ServiceUnavailableException({ codigo: 'EXCLUSAO_INCOMPLETA', mensagem: 'Não consegui excluir agora. Sua conta continua ativa. Tente de novo em alguns minutos.' });
    }
    const pessoas = await this.equipe.pessoas(orgId);
    await this.contas.apagarFazenda(orgId);
    for (const p of pessoas) this.tokens.cortar(p.id);
    this.provedor.esquecer?.(orgId);
    this.log.log(`fazenda ${orgId} excluída pelo dono, com ${pessoas.length} conta(s)`);
  }
}
