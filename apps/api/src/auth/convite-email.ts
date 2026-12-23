import type { PapelNaFazenda } from '@talhio/shared';
import type { Email } from '../email/enviador-de-email.js';

const GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=com.talhio.app';
const ACESSO: Record<PapelNaFazenda, string> = {
  admin: 'Você vai entrar como administrador: pode mudar planos, talhões e ajustes da fazenda.',
  leitura: 'Você vai entrar para consultar: vê o mapa, as máquinas e os relatórios.',
};

const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Nome vindo de gente vai no assunto: uma linha só. */
const umaLinha = (texto: string) => texto.replace(/\s+/g, ' ').trim();

interface Convite {
  para: string;
  /** Já no formato ABCD-EFGH. */
  codigo: string;
  fazenda: string;
  quemConvidou: string;
  papel: PapelNaFazenda;
  expiraEm: Date;
}

/** O e-mail que a pessoa convidada recebe. O convite só é aceito pelo aplicativo, então ele explica o caminho até lá. */
export function emailDoConvite(c: Convite): Email {
  const fazenda = umaLinha(c.fazenda);
  const quem = umaLinha(c.quemConvidou);
  const ate = c.expiraEm.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' });
  const abertura = `${quem} convidou você para acompanhar a ${fazenda} no Talhio, o aplicativo de gestão das máquinas e dos talhões.`;
  const rodape = `O código só serve para ${c.para} e vale até ${ate}. Se você não esperava este convite, ignore este e-mail: nada é criado sem o código.`;

  const texto = [
    abertura,
    ACESSO[c.papel],
    `Seu código: ${c.codigo}`,
    `1. Instale o Talhio. No Android: ${GOOGLE_PLAY}. No iPhone: procure por Talhio na App Store.\n2. Na tela de entrar, toque em "Tenho um convite".\n3. Digite o código e crie a sua senha.`,
    rodape,
  ].join('\n\n');

  const p = 'margin:0 0 16px;font-size:16px;line-height:24px;color:#15321F';
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Convite para o Talhio</title></head>
<body style="margin:0;padding:0;background:#F1F2EC;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F2EC"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FBFAF4;border-radius:24px;overflow:hidden">
<tr><td style="background:#15321F;padding:22px 28px;font-size:22px;font-weight:bold;color:#FBFAF4">Talhio</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:30px;color:#15321F">Convite para a ${escapar(fazenda)}</h1>
<p style="${p}">${escapar(abertura)}</p>
<p style="${p}">${ACESSO[c.papel]}</p>
<p style="margin:0 0 6px;font-size:14px;color:#15321F">Seu código</p>
<p style="margin:0 0 20px;padding:16px;background:#E7B31F;border-radius:18px;text-align:center;font-size:30px;font-weight:bold;letter-spacing:3px;color:#15321F">${c.codigo}</p>
<ol style="margin:0 0 20px;padding-left:22px;font-size:16px;line-height:26px;color:#15321F">
<li>Instale o Talhio: no Android, pelo <a href="${GOOGLE_PLAY}" style="color:#2E6A39">Google Play</a>; no iPhone, procure por Talhio na App Store.</li>
<li>Na tela de entrar, toque em <strong>Tenho um convite</strong>.</li>
<li>Digite o código e crie a sua senha.</li>
</ol>
<p style="margin:0;font-size:13px;line-height:20px;color:#55624F">${escapar(rodape)}</p>
</td></tr></table>
</td></tr></table>
</body>
</html>`;

  return { para: c.para, assunto: `${quem} convidou você para a ${fazenda} no Talhio`, html, texto };
}
