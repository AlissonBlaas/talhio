import { emailDoConvite } from '../auth/convite-email.js';
import { ResendEmail } from './resend.js';

const EMAIL = { para: 'ana@teste.com', assunto: 'Oi', html: '<p>Oi</p>', texto: 'Oi' };

describe('ResendEmail', () => {
  afterEach(() => vi.unstubAllGlobals());
  const enviador = () => new ResendEmail('re_chave', 'Talhio <convites@talhio.com.br>', 'suporte@talhio.com.br');

  it('manda no formato do Resend', async () => {
    const buscar = vi.fn(async (_url: string, _pedido: RequestInit) => new Response('{"id":"1"}', { status: 200 }));
    vi.stubGlobal('fetch', buscar);
    expect(await enviador().enviar(EMAIL)).toBe(true);
    const [url, pedido] = buscar.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(pedido.headers).toMatchObject({ Authorization: 'Bearer re_chave' });
    expect(JSON.parse(String(pedido.body))).toEqual({ from: 'Talhio <convites@talhio.com.br>', to: ['ana@teste.com'], reply_to: 'suporte@talhio.com.br', subject: 'Oi', html: '<p>Oi</p>', text: 'Oi' });
  });

  it('recusa do Resend e queda da rede viram falso, sem lançar', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"name":"validation_error"}', { status: 403 }));
    expect(await enviador().enviar(EMAIL)).toBe(false);
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('fetch failed')));
    expect(await enviador().enviar(EMAIL)).toBe(false);
  });
});

describe('emailDoConvite', () => {
  it('nome da fazenda e de quem convidou não viram HTML nem quebram o assunto', () => {
    const email = emailDoConvite({ para: 'a@b.com', codigo: 'ABCD-EFGH', fazenda: '<b>Granja</b>\nX', quemConvidou: 'Zé & Cia', papel: 'admin', expiraEm: new Date('2026-12-30T12:00:00Z') });
    expect(email.html).not.toContain('<b>Granja');
    expect(email.assunto).toBe('Zé & Cia convidou você para a <b>Granja</b> X no Talhio');
    expect(email.texto).toContain('30/12/2026');
  });
});
