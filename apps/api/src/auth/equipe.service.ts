import { randomInt } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { TAMANHO_DO_CODIGO_DE_CONVITE, type ConviteAberto, type ConviteCriado, type Equipe, type PapelNaFazenda, type Sessao } from '@talhio/shared';
import { DemonstracaoService } from '../demonstracao/demonstracao.service.js';
import { ENVIADOR_DE_EMAIL, type EnviadorDeEmail } from '../email/enviador-de-email.js';
import { AuthService } from './auth.service.js';
import { emailDoConvite } from './convite-email.js';
import { EquipeRepository } from './equipe.repository.js';
import { conferirSenha, gerarHash } from './senha.js';
import { TokenService } from './token.service.js';
import { UsuariosRepository } from './usuarios.repository.js';

const VALIDADE_DO_CONVITE_MS = 7 * 24 * 60 * 60 * 1000;
/** Pessoas mais convites pendentes. Folgado para uma fazenda; só existe para ninguém encher a tabela. */
export const MAXIMO_DE_PESSOAS = 50;
/** Sem 0/O, 1/I/L: o código é ditado e digitado. */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const gerarCodigo = () => Array.from({ length: TAMANHO_DO_CODIGO_DE_CONVITE }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
/** Como o código é mostrado: ABCD-EFGH. */
export const formatarCodigo = (codigo: string) => `${codigo.slice(0, 4)}-${codigo.slice(4)}`;

const soODono = () => new ForbiddenException({ codigo: 'SO_O_DONO', mensagem: 'Só o dono da fazenda pode convidar, remover ou mudar o acesso das pessoas.' });
const pessoaNaoEncontrada = () => new NotFoundException({ codigo: 'PESSOA_NAO_ENCONTRADA', mensagem: 'Essa pessoa não faz mais parte da fazenda.' });
const conviteInvalido = () => new NotFoundException({ codigo: 'CONVITE_INVALIDO', mensagem: 'Convite não encontrado ou vencido. Peça outro ao dono da fazenda.' });

@Injectable()
export class EquipeService {
  constructor(
    @Inject(EquipeRepository) private readonly equipe: EquipeRepository,
    @Inject(UsuariosRepository) private readonly usuarios: UsuariosRepository,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Optional() @Inject(ENVIADOR_DE_EMAIL) private readonly email?: EnviadorDeEmail,
    @Optional() @Inject(DemonstracaoService) private readonly demonstracao?: DemonstracaoService,
  ) {}

  async listar(orgId: string, usuarioId: string): Promise<Equipe> {
    const [fazenda, pessoas, convites] = await Promise.all([this.equipe.nomeDaFazenda(orgId), this.equipe.pessoas(orgId), this.equipe.convitesPendentes(orgId)]);
    const souDono = pessoas.some((p) => p.id === usuarioId && p.dono);
    return {
      fazenda,
      souDono,
      pessoas: pessoas.map((p) => ({ id: p.id, nome: p.nome, email: p.email, papel: p.papel, dono: p.dono, voce: p.id === usuarioId })),
      // Só o dono mexe em convite; os outros administradores não precisam ver para quem foi.
      convites: souDono ? convites.map((c) => ({ id: c.id, email: c.email, papel: c.papel, expiraEm: c.expiraEm.toISOString() })) : [],
    };
  }

  async convidar(orgId: string, usuarioId: string, dados: { email: string; papel: PapelNaFazenda }): Promise<ConviteCriado> {
    const dono = await this.exigirDono(orgId, usuarioId);
    const existente = await this.usuarios.buscarPorEmail(dados.email);
    if (existente) {
      throw new ConflictException(
        existente.orgId === orgId
          ? { codigo: 'JA_FAZ_PARTE', mensagem: 'Essa pessoa já faz parte da fazenda.' }
          : { codigo: 'EMAIL_EM_USO', mensagem: 'Esse e-mail já tem conta no Talhio em outra fazenda. Peça à pessoa um e-mail diferente para esta fazenda.' },
      );
    }
    const [pessoas, pendentes] = await Promise.all([this.equipe.pessoas(orgId), this.equipe.convitesPendentes(orgId)]);
    if (pessoas.length + pendentes.filter((c) => c.email !== dados.email).length >= MAXIMO_DE_PESSOAS) {
      throw new BadRequestException({ codigo: 'EQUIPE_CHEIA', mensagem: `A fazenda já tem ${MAXIMO_DE_PESSOAS} pessoas e convites. Remova alguém ou cancele um convite antes.` });
    }
    const codigo = gerarCodigo();
    const convite = await this.equipe.criarConvite(orgId, { ...dados, codigo, expiraEm: new Date(Date.now() + VALIDADE_DO_CONVITE_MS) });
    const fazenda = await this.equipe.nomeDaFazenda(orgId);
    const mostrado = formatarCodigo(codigo);
    // O convite já vale: se o e-mail não sair, o dono manda o código que aparece na tela. Da demonstração nada sai.
    const emailEnviado =
      !this.demonstracao?.ehDemo(orgId) &&
      ((await this.email?.enviar(emailDoConvite({ para: convite.email, codigo: mostrado, fazenda, quemConvidou: dono.nome, papel: convite.papel, expiraEm: convite.expiraEm }))) ?? false);
    return { id: convite.id, email: convite.email, papel: convite.papel, expiraEm: convite.expiraEm.toISOString(), codigo: mostrado, fazenda, emailEnviado };
  }

  async cancelarConvite(orgId: string, usuarioId: string, conviteId: string): Promise<void> {
    await this.exigirDono(orgId, usuarioId);
    await this.equipe.cancelarConvite(orgId, conviteId);
  }

  async mudarPapel(orgId: string, usuarioId: string, alvoId: string, papel: PapelNaFazenda): Promise<void> {
    await this.exigirDono(orgId, usuarioId);
    const alvo = await this.equipe.pessoa(orgId, alvoId);
    if (!alvo) throw pessoaNaoEncontrada();
    if (alvo.dono) throw new BadRequestException({ codigo: 'DONO_E_ADMIN', mensagem: 'O dono da fazenda é sempre administrador. Para mudar isso, passe a fazenda para outra pessoa antes.' });
    if (alvo.papel === papel) return;
    await this.equipe.mudarPapel(orgId, alvoId, papel);
    // O token que ela tem diz o acesso antigo: deixa de valer e o app pega um novo sozinho.
    this.tokens.cortar(alvoId);
  }

  async remover(orgId: string, usuarioId: string, alvoId: string): Promise<void> {
    await this.exigirDono(orgId, usuarioId);
    const alvo = await this.equipe.pessoa(orgId, alvoId);
    if (!alvo) return;
    if (alvo.dono) throw new BadRequestException({ codigo: 'DONO_NAO_SAI', mensagem: 'O dono não pode ser removido. Passe a fazenda para outra pessoa antes.' });
    await this.equipe.remover(orgId, alvoId);
    this.tokens.cortar(alvoId);
  }

  /** O dono entrega a fazenda a outra pessoa dela e continua como administrador. Pede a senha de quem entrega. */
  async passarFazenda(orgId: string, usuarioId: string, dados: { usuarioId: string; senha: string }): Promise<void> {
    const dono = await this.exigirDono(orgId, usuarioId);
    if (!(await conferirSenha(dados.senha, dono.senhaHash))) throw new ForbiddenException({ codigo: 'SENHA_INCORRETA', mensagem: 'Senha incorreta.' });
    const alvo = await this.equipe.pessoa(orgId, dados.usuarioId);
    if (!alvo || !alvo.ativo) throw pessoaNaoEncontrada();
    if (alvo.id === dono.id) return;
    await this.equipe.passarFazenda(orgId, dono.id, alvo.id);
    if (alvo.papel !== 'admin') this.tokens.cortar(alvo.id);
  }

  /** O que o convidado vê antes de criar a senha. Sem login: quem tem o código é o convidado. */
  async conviteAberto(codigo: string): Promise<ConviteAberto> {
    const convite = await this.equipe.convitePorCodigo(codigo);
    if (!convite) throw conviteInvalido();
    return { fazenda: await this.equipe.nomeDaFazenda(convite.orgId), email: convite.email, papel: convite.papel };
  }

  /**
   * Cria a conta do convidado, já ativa (foi o dono que chamou: não passa pela nossa aprovação nem depende do
   * cadastro estar aberto), e abre a sessão.
   */
  async aceitar(dados: { codigo: string; nome: string; senha: string }): Promise<Sessao> {
    const resultado = await this.equipe.aceitar(dados.codigo, { nome: dados.nome, senhaHash: await gerarHash(dados.senha) });
    if (resultado === 'email-em-uso') throw new ConflictException({ codigo: 'EMAIL_EM_USO', mensagem: 'Já existe uma conta com o e-mail deste convite. Entre com ela, ou peça ao dono um convite para outro e-mail.' });
    if (!resultado) throw conviteInvalido();
    return this.auth.abrirSessao(resultado);
  }

  private async exigirDono(orgId: string, usuarioId: string) {
    const usuario = await this.equipe.pessoa(orgId, usuarioId);
    if (!usuario?.dono) throw soODono();
    return usuario;
  }
}
