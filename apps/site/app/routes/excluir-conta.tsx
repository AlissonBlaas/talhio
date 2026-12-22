import { PaginaLegal, metaLegal } from "../componentes/PaginaLegal";
import { site } from "../site";

/*
 * Como excluir a conta e os dados. O Google Play exige esta página (o endereço vai na ficha do aplicativo), aberta e
 * com os passos à vista. Mudou o que a exclusão apaga (apps/api/src/conta)? Atualize aqui.
 */

export function meta() {
  return metaLegal("Excluir a conta", "Como excluir a sua conta do Talhio, o que é apagado e o que continua guardado.", "/excluir-conta");
}

export default function ExcluirConta() {
  const pedido = `mailto:${site.email}?subject=${encodeURIComponent("Excluir minha conta do Talhio")}`;
  return (
    <PaginaLegal titulo="Excluir a sua conta do Talhio">
      <p>Você pode excluir a sua conta do Talhio e os dados dela a qualquer momento, no próprio aplicativo ou por e-mail.</p>

      <h2>No aplicativo</h2>
      <ol>
        <li>Abra o Talhio e entre na sua conta.</li>
        <li>No Início, toque no menu ao lado do seu nome e em Configurações.</li>
        <li>Toque em Minha conta e em Excluir minha conta.</li>
        <li>Leia o que será apagado, digite a sua senha e confirme.</li>
      </ol>
      <p>A exclusão acontece na hora e não tem volta.</p>

      <h2>Por e-mail</h2>
      <p>
        Se você não consegue entrar ou já apagou o aplicativo, escreva para <a href={pedido}>{site.email}</a>, do e-mail da
        sua conta, com o assunto "Excluir minha conta do Talhio". Respondemos em até 15 dias.
      </p>

      <h2>O que é apagado</h2>
      <ul>
        <li>
          <strong>Se você foi convidado para uma fazenda:</strong> o seu nome, e-mail e senha, as suas sessões, os avisos
          no seu celular e as suas conversas com a IA.
        </li>
        <li>
          <strong>Se você é o dono da fazenda:</strong> a fazenda inteira. Saem as contas de todas as pessoas dela,
          talhões, planos, escalas, histórico das máquinas, relatórios, estoque, registros de campo e fotos. A John Deere
          e o WhatsApp são desconectados. Para manter a fazenda, passe-a antes para outra pessoa em Configurações, Pessoas
          da fazenda.
        </li>
      </ul>

      <h2>O que continua guardado</h2>
      <ul>
        <li>
          Se você não é o dono, o que você fez pela fazenda continua com ela. Os registros de campo que você enviou ficam
          com o seu nome, e o seu nome também fica na escala, se estava nela.
        </li>
        <li>As cópias de segurança do banco são apagadas sozinhas em até 37 dias. Os seus dados somem delas nesse prazo.</li>
        <li>O que já foi enviado à conta John Deere da fazenda ou ao grupo do WhatsApp fica lá e é apagado pela própria fazenda.</li>
      </ul>
      <p>
        Para saber que dados usamos e por quê, leia a <a href="/privacidade">política de privacidade</a>.
      </p>
    </PaginaLegal>
  );
}
