import { Test } from '@nestjs/testing';
import { EquipeSchema, SessaoSchema } from '@talhio/shared';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { CONFIG } from '../core/config.js';
import { DemonstracaoService } from '../demonstracao/demonstracao.service.js';
import { ENVIADOR_DE_EMAIL, type Email } from '../email/enviador-de-email.js';
import { AuthService } from './auth.service.js';
import { BloqueioService } from './bloqueio.service.js';
import { EquipeRepository } from './equipe.repository.js';
import { EquipeService } from './equipe.service.js';
import { SessoesRepository } from './sessoes.repository.js';
import { TokenService } from './token.service.js';
import { UsuariosRepository } from './usuarios.repository.js';

// Cadastro fechado e com aprovação: o convite tem que passar por cima dos dois (foi o dono que chamou).
const CONFIG_TESTE = { orgId: 'org-demo', jwtSegredo: 'segredo-de-teste-com-mais-de-32-caracteres', adminEmail: 'dono@teste.com', adminSenha: 'senha-de-teste-1', adminNome: 'Dono', cadastroAberto: false, cadastroComAprovacao: true };
const DONO = 'u-admin';
const ORG = 'org-demo';

async function montar({ aceita = true, demo = false } = {}) {
  const emails: Email[] = [];
  const enviador = { enviar: async (email: Email) => (emails.push(email), aceita) };
  const modulo = await Test.createTestingModule({
    providers: [AuthService, EquipeService, EquipeRepository, TokenService, UsuariosRepository, SessoesRepository, BloqueioService, { provide: ENVIADOR_DE_EMAIL, useValue: enviador }, { provide: DemonstracaoService, useValue: { ehDemo: () => demo } }, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: CONFIG, useValue: CONFIG_TESTE }],
  }).compile();
  await modulo.init();
  const equipe = modulo.get(EquipeService);
  const auth = modulo.get(AuthService);
  /** Convida e aceita: devolve a sessão da pessoa nova. */
  const entrarPorConvite = async (email: string, papel: 'admin' | 'leitura', nome = 'Pessoa') => {
    const convite = await equipe.convidar(ORG, DONO, { email, papel });
    return equipe.aceitar({ codigo: convite.codigo.replace('-', ''), nome, senha: 'senha-do-convidado' });
  };
  return { equipe, auth, tokens: modulo.get(TokenService), entrarPorConvite, emails };
}

describe('EquipeService', () => {
  it('o convite vai por e-mail à pessoa, com o código; convidar de novo manda outro com o código novo', async () => {
    const { equipe, emails } = await montar();
    const primeiro = await equipe.convidar(ORG, DONO, { email: 'agro@teste.com', papel: 'admin' });
    const segundo = await equipe.convidar(ORG, DONO, { email: 'agro@teste.com', papel: 'leitura' });
    expect(primeiro.emailEnviado).toBe(true);
    expect(emails.map((e) => e.para)).toEqual(['agro@teste.com', 'agro@teste.com']);
    expect(emails[0].assunto).toBe('Dono convidou você para a Fazenda de teste no Talhio');
    for (const [i, convite] of [primeiro, segundo].entries()) {
      expect(emails[i].html).toContain(convite.codigo);
      expect(emails[i].texto).toContain(convite.codigo);
    }
  });

  it('e-mail que não sai não desfaz o convite; quem não é dono não manda nada; da demonstração nada sai', async () => {
    const falhou = await montar({ aceita: false });
    const convite = await falhou.equipe.convidar(ORG, DONO, { email: 'agro@teste.com', papel: 'admin' });
    expect(convite.emailEnviado).toBe(false);
    expect((await falhou.equipe.conviteAberto(convite.codigo.replace('-', ''))).email).toBe('agro@teste.com');

    const { equipe, entrarPorConvite, emails } = await montar();
    const ana = (await entrarPorConvite('agro@teste.com', 'admin')).usuario.id;
    emails.length = 0;
    await expect(equipe.convidar(ORG, ana, { email: 'x@teste.com', papel: 'leitura' })).rejects.toMatchObject({ response: { codigo: 'SO_O_DONO' } });
    expect(emails).toEqual([]);

    const demo = await montar({ demo: true });
    expect((await demo.equipe.convidar(ORG, DONO, { email: 'x@teste.com', papel: 'leitura' })).emailEnviado).toBe(false);
    expect(demo.emails).toEqual([]);
  });

  it('o dono convida, a pessoa cria a própria senha e entra na MESMA fazenda com o login dela', async () => {
    const { equipe, auth, tokens } = await montar();
    const convite = await equipe.convidar(ORG, DONO, { email: 'agro@teste.com', papel: 'admin' });
    expect(convite.codigo).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(convite.fazenda).toBe('Fazenda de teste');
    // O convidado digita como quiser (minúsculas, com traço): o contrato limpa antes de chegar aqui.
    const codigo = convite.codigo.replace('-', '');
    expect(await equipe.conviteAberto(codigo)).toEqual({ fazenda: 'Fazenda de teste', email: 'agro@teste.com', papel: 'admin' });

    const sessao = SessaoSchema.parse(await equipe.aceitar({ codigo, nome: 'Ana Agrônoma', senha: 'senha-da-ana-1' }));
    expect(sessao.usuario).toMatchObject({ nome: 'Ana Agrônoma', email: 'agro@teste.com', orgId: ORG, papel: 'admin', dono: false });
    expect(await tokens.ler(sessao.tokenAcesso)).toMatchObject({ orgId: ORG, papel: 'admin' });
    // Entra depois com e-mail e senha dela, sem esperar aprovação.
    expect((await auth.entrar('agro@teste.com', 'senha-da-ana-1')).usuario.id).toBe(sessao.usuario.id);
    // O convite é de uso único.
    await expect(equipe.aceitar({ codigo, nome: 'Outra', senha: 'senha-qualquer-1' })).rejects.toMatchObject({ response: { codigo: 'CONVITE_INVALIDO' } });

    const lista = EquipeSchema.parse(await equipe.listar(ORG, DONO));
    expect(lista.souDono).toBe(true);
    expect(lista.pessoas.map((p) => [p.email, p.papel, p.dono, p.voce])).toEqual([['dono@teste.com', 'admin', true, true], ['agro@teste.com', 'admin', false, false]]);
    expect(lista.convites).toEqual([]);
  });

  it('o agrônomo é administrador, mas não mexe nas pessoas: só o dono', async () => {
    const { equipe, entrarPorConvite } = await montar();
    const ana = (await entrarPorConvite('agro@teste.com', 'admin')).usuario.id;
    const so = { response: { codigo: 'SO_O_DONO' } };
    await expect(equipe.convidar(ORG, ana, { email: 'x@teste.com', papel: 'leitura' })).rejects.toMatchObject(so);
    await expect(equipe.remover(ORG, ana, DONO)).rejects.toMatchObject(so);
    await expect(equipe.mudarPapel(ORG, ana, DONO, 'leitura')).rejects.toMatchObject(so);
    await expect(equipe.passarFazenda(ORG, ana, { usuarioId: ana, senha: 'senha-do-convidado' })).rejects.toMatchObject(so);
    // Ela vê quem está na fazenda, mas não os convites.
    await equipe.convidar(ORG, DONO, { email: 'pendente@teste.com', papel: 'leitura' });
    const vista = await equipe.listar(ORG, ana);
    expect(vista.souDono).toBe(false);
    expect(vista.pessoas).toHaveLength(2);
    expect(vista.convites).toEqual([]);
    expect((await equipe.listar(ORG, DONO)).convites.map((c) => c.email)).toEqual(['pendente@teste.com']);
  });

  it('remover apaga a conta e derruba o login na hora; o dono não pode ser removido', async () => {
    const { equipe, auth, tokens, entrarPorConvite } = await montar();
    const sessao = await entrarPorConvite('agro@teste.com', 'admin');
    expect(await tokens.ler(sessao.tokenAcesso)).not.toBeNull();
    await equipe.remover(ORG, DONO, sessao.usuario.id);
    expect(await tokens.ler(sessao.tokenAcesso)).toBeNull();
    await expect(auth.renovar(sessao.tokenRenovacao)).rejects.toMatchObject({ response: { codigo: 'NAO_AUTENTICADO' } });
    await expect(auth.entrar('agro@teste.com', 'senha-do-convidado')).rejects.toMatchObject({ response: { codigo: 'NAO_AUTENTICADO' } });
    expect((await equipe.listar(ORG, DONO)).pessoas).toHaveLength(1);
    await expect(equipe.remover(ORG, DONO, DONO)).rejects.toMatchObject({ response: { codigo: 'DONO_NAO_SAI' } });
    // Pessoa de outra fazenda: não acha, não apaga.
    await expect(equipe.remover('org-outra', DONO, DONO)).rejects.toMatchObject({ response: { codigo: 'SO_O_DONO' } });
  });

  it('mudar o acesso vale na hora: o token antigo cai e a sessão renovada já vem com o acesso novo', async () => {
    const { equipe, auth, tokens, entrarPorConvite } = await montar();
    const sessao = await entrarPorConvite('gerente@teste.com', 'leitura');
    await equipe.mudarPapel(ORG, DONO, sessao.usuario.id, 'admin');
    expect(await tokens.ler(sessao.tokenAcesso)).toBeNull();
    const nova = await auth.renovar(sessao.tokenRenovacao);
    expect(nova.usuario.papel).toBe('admin');
    expect(await tokens.ler(nova.tokenAcesso)).toMatchObject({ papel: 'admin' });
    await expect(equipe.mudarPapel(ORG, DONO, DONO, 'leitura')).rejects.toMatchObject({ response: { codigo: 'DONO_E_ADMIN' } });
  });

  it('passar a fazenda pede a senha, troca o dono e o antigo continua administrador', async () => {
    const { equipe, entrarPorConvite } = await montar();
    const ana = (await entrarPorConvite('proprietario@teste.com', 'leitura')).usuario.id;
    await expect(equipe.passarFazenda(ORG, DONO, { usuarioId: ana, senha: 'errada' })).rejects.toMatchObject({ response: { codigo: 'SENHA_INCORRETA' } });
    await equipe.passarFazenda(ORG, DONO, { usuarioId: ana, senha: 'senha-de-teste-1' });
    const lista = await equipe.listar(ORG, ana);
    expect(lista.souDono).toBe(true);
    expect(lista.pessoas.map((p) => [p.email, p.papel, p.dono])).toEqual([['proprietario@teste.com', 'admin', true], ['dono@teste.com', 'admin', false]]);
    // Agora é a nova dona que manda: o antigo não convida mais, e pode ser removido.
    await expect(equipe.convidar(ORG, DONO, { email: 'x@teste.com', papel: 'leitura' })).rejects.toMatchObject({ response: { codigo: 'SO_O_DONO' } });
    await equipe.remover(ORG, ana, DONO);
    expect((await equipe.listar(ORG, ana)).pessoas).toHaveLength(1);
  });

  it('convite: e-mail que já tem conta é recusado, convidar de novo troca o código, cancelado e vencido não valem', async () => {
    const { equipe } = await montar();
    await expect(equipe.convidar(ORG, DONO, { email: 'dono@teste.com', papel: 'leitura' })).rejects.toMatchObject({ response: { codigo: 'JA_FAZ_PARTE' } });
    const primeiro = await equipe.convidar(ORG, DONO, { email: 'agro@teste.com', papel: 'leitura' });
    const segundo = await equipe.convidar(ORG, DONO, { email: 'agro@teste.com', papel: 'admin' });
    await expect(equipe.conviteAberto(primeiro.codigo.replace('-', ''))).rejects.toMatchObject({ response: { codigo: 'CONVITE_INVALIDO' } });
    expect((await equipe.conviteAberto(segundo.codigo.replace('-', ''))).papel).toBe('admin');
    expect((await equipe.listar(ORG, DONO)).convites).toHaveLength(1);
    await equipe.cancelarConvite(ORG, DONO, segundo.id);
    await expect(equipe.aceitar({ codigo: segundo.codigo.replace('-', ''), nome: 'Ana', senha: 'senha-da-ana-1' })).rejects.toMatchObject({ response: { codigo: 'CONVITE_INVALIDO' } });
    await expect(equipe.conviteAberto('ZZZZZZZZ')).rejects.toMatchObject({ response: { codigo: 'CONVITE_INVALIDO' } });
  });
});
