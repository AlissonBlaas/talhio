import { PaginaLegal, RESPONSAVEL, metaLegal } from "../componentes/PaginaLegal";
import { site } from "../site";

/*
 * Política de privacidade. Só afirma o que o Talhio faz HOJE (conferido no código em 14/12/2026).
 * Mudou o que o Talhio coleta, guarda ou para quem manda? Atualize aqui e a data em PaginaLegal.
 */

export function meta() {
  return metaLegal(
    "Política de privacidade",
    "Que dados o Talhio lê da John Deere e do aplicativo, onde guarda, com quem compartilha, por quanto tempo e como pedir para apagar.",
    "/privacidade",
  );
}

export default function Privacidade() {
  const email = <a href={`mailto:${site.email}`}>{site.email}</a>;
  return (
    <PaginaLegal titulo="Política de privacidade">
      <p>
        Esta política explica que dados o Talhio usa, para quê, onde ficam e o que você pode pedir. Ela vale para o
        aplicativo do celular, o painel no navegador e este site. O Talhio é mantido por {RESPONSAVEL}, que é o
        responsável pelo tratamento dos dados descritos aqui, nos termos da Lei Geral de Proteção de Dados (Lei
        13.709/2018, a LGPD). Dúvidas e pedidos: {email}.
      </p>

      <h2>1. Os dados que vêm da John Deere</h2>
      <p>
        O Talhio só lê a conta John Deere de uma fazenda depois que um administrador da fazenda conecta essa conta no
        aplicativo e autoriza o acesso na própria página de login da John Deere. A partir daí, o Talhio lê do John Deere
        Operations Center:
      </p>
      <ul>
        <li>as máquinas da organização (nome, modelo, tipo e número de série);</li>
        <li>a posição das máquinas e o caminho que fizeram, com a velocidade;</li>
        <li>horas de motor, horímetro, estado (trabalhando, parado, em transporte), nível de combustível e consumo de combustível;</li>
        <li>códigos de falha que a máquina informa;</li>
        <li>talhões, contornos e linhas de guia;</li>
        <li>operações de campo (plantio, aplicação, colheita), com área, operador e andamento;</li>
        <li>cadastros da fazenda usados para montar um plano: culturas, variedades, produtos, operadores e implementos.</li>
      </ul>
      <p>
        O Talhio também escreve na conta John Deere quando alguém da fazenda pede no aplicativo: cria ou edita talhões e
        contornos, envia linhas de guia, cria implementos e envia planos de trabalho ao Work Planner. Desconectar a John
        Deere na tela Configurações apaga do Talhio as chaves de acesso a essa conta.
      </p>

      <h2>2. O que guardamos no nosso banco de dados</h2>
      <ul>
        <li>
          <strong>Conta:</strong> nome, e-mail, papel na fazenda (administrador ou só leitura) e a senha guardada como
          resumo criptográfico (scrypt). A senha em si nunca é guardada.
        </li>
        <li>
          <strong>Sessões:</strong> o resumo dos códigos de acesso do aplicativo, que vencem em até 30 dias.
        </li>
        <li>
          <strong>Dados da fazenda:</strong> talhões desenhados ou importados, linhas AB, planos, escala (com o nome dos
          operadores), implementos, preço do diesel, notificações e ajustes.
        </li>
        <li>
          <strong>Dados das máquinas:</strong> o resumo de cada dia por máquina (horas, área, combustível, paradas,
          tempo por talhão), o caminho de cada dia simplificado e o mapa de onde a máquina passou nos talhões. Esses
          dados vêm da John Deere e são guardados para montar relatórios e o histórico.
        </li>
        <li>
          <strong>Conversas com a IA:</strong> as perguntas e respostas. Cada conversa só é vista por quem a fez.
        </li>
        <li>
          <strong>Registros de campo:</strong> o tipo, o texto, o lugar (latitude e longitude), o talhão, a data, o nome
          de quem registrou e as fotos, se houver.
        </li>
        <li>
          <strong>Conexão com a John Deere:</strong> as chaves de acesso, cifradas (AES-256-GCM).
        </li>
        <li>
          <strong>Conexão com o WhatsApp:</strong> o número conectado, o grupo escolhido e as credenciais da conexão,
          cifradas.
        </li>
        <li>
          <strong>Avisos no celular:</strong> o identificador de notificação do aparelho (para mandar os avisos) e os
          tipos de aviso que cada pessoa desligou.
        </li>
      </ul>
      <p>
        Os dados de uma fazenda só são vistos por pessoas dessa fazenda. Toda consulta do servidor é filtrada pela
        fazenda de quem está logado.
      </p>

      <h2>3. Fotos, localização do celular e voz</h2>
      <ul>
        <li>
          <strong>Fotos:</strong> só quando você tira ou escolhe uma foto num registro de campo. A foto é reduzida no
          celular e guardada num armazenamento privado da AWS em São Paulo. Só pessoas da mesma fazenda conseguem vê-la.
          Apagar o registro apaga as fotos dele.
        </li>
        <li>
          <strong>Localização do celular:</strong> usada para mostrar onde você está no mapa. Essa posição fica no
          aparelho e não é enviada ao Talhio. Ela só vai ao servidor quando você mesmo a usa: ao salvar um registro de
          campo (o lugar do registro) ou ao pôr um canto de talhão onde você está.
        </li>
        <li>
          <strong>Voz:</strong> ao segurar o microfone na conversa com a IA, a fala vira texto pelo reconhecimento de voz
          do próprio sistema do celular (Apple no iPhone, Google no Android), que pode processar no aparelho ou nos
          servidores deles, conforme a configuração do celular. O áudio não é enviado ao Talhio nem guardado por nós: só
          o texto da pergunta é enviado.
        </li>
        <li>
          <strong>Cópia no celular:</strong> o aplicativo guarda no aparelho os últimos dados da fazenda, para abrir sem
          internet, e os registros de campo que ainda não foram enviados. Sair da conta apaga os dados da fazenda; os
          registros não enviados ficam no aparelho até você entrar de novo ou descartá-los.
        </li>
      </ul>

      <h2>4. Com quem compartilhamos</h2>
      <p>Não vendemos dados e não usamos dados para publicidade. Usamos estes fornecedores para o Talhio funcionar:</p>
      <ul>
        <li>
          <strong>Amazon Web Services (AWS), região de São Paulo:</strong> servidor, banco de dados, cópias de segurança,
          fotos, site e painel.
        </li>
        <li>
          <strong>Anthropic (Estados Unidos):</strong> o modelo de IA que escreve as respostas do assistente e traduz os
          textos de falha das máquinas. Enviamos a pergunta, a conversa e os números da fazenda já calculados pelo
          servidor (máquinas, talhões, relatórios, escala e registros de campo, com os nomes que aparecem neles), sem
          coordenadas, contornos nem números de série. O aplicativo pede a sua permissão antes da primeira pergunta, e você
          pode retirá-la em Configurações, Minha conta. Pelos termos comerciais da Anthropic, esses dados não são usados
          para treinar os modelos dela.
        </li>
        <li>
          <strong>WhatsApp (Meta):</strong> quando a fazenda conecta um número de WhatsApp no Talhio, o servidor se
          conecta como um aparelho desse número, usando a biblioteca Baileys (que não é oficial do WhatsApp), e manda ao
          grupo escolhido os relatórios, a escala e os avisos que a fazenda pedir. Essas mensagens passam pelos
          servidores do WhatsApp, como qualquer mensagem.
        </li>
        <li>
          <strong>Expo, Apple e Google:</strong> os avisos no celular (push) saem pelo serviço da Expo e chegam pelo
          serviço da Apple ou do Google. Vão o título e o texto do aviso.
        </li>
        <li>
          <strong>Resend (Estados Unidos):</strong> manda o e-mail de convite quando o dono da fazenda convida uma pessoa.
          Vão o e-mail da pessoa convidada, o nome de quem convidou, o nome da fazenda e o código do convite.
        </li>
        <li>
          <strong>Esri:</strong> as fotos de satélite do mapa são baixadas dos servidores da Esri, que recebem o endereço
          de internet do aparelho e a região do mapa que está sendo vista.
        </li>
        <li>
          <strong>John Deere:</strong> como descrito no item 1, só para a conta que a fazenda conectou.
        </li>
      </ul>
      <p>
        Alguns desses fornecedores ficam fora do Brasil, o que é uma transferência internacional de dados. Ela é feita
        para cumprir o contrato com a fazenda e com fornecedores que adotam medidas de segurança, como a LGPD exige.
        Também podemos entregar dados se uma lei ou ordem judicial obrigar.
      </p>

      <h2>5. Para que usamos os dados</h2>
      <p>
        Só para prestar o serviço à fazenda que os trouxe: mostrar o mapa, calcular horas, hectares e diesel, montar
        relatórios e a escala, mandar avisos, responder perguntas e enviar o que a fazenda pedir à John Deere e ao
        WhatsApp. As bases legais são a execução do contrato com a fazenda e o legítimo interesse em manter o serviço
        seguro e funcionando. Os dados de uma fazenda não são usados para atender outra.
      </p>

      <h2>6. Site e painel no navegador</h2>
      <p>
        Este site não usa cookies, não tem ferramentas de análise de visitas nem anúncios, e as fontes são servidas
        por ele mesmo. O painel no navegador guarda a sessão de login no próprio navegador, só para você continuar
        conectado.
      </p>

      <h2>7. Por quanto tempo guardamos</h2>
      <ul>
        <li>Os dados da fazenda ficam guardados enquanto a fazenda usar o Talhio.</li>
        <li>Sessões de login vencem em até 30 dias. Convites não aceitos vencem em 7 dias.</li>
        <li>
          Quando uma pessoa é removida da fazenda ou exclui a própria conta, a conta dela, as sessões e as conversas com a IA são apagadas na hora.
        </li>
        <li>
          Fazemos uma cópia de segurança do banco por dia, guardada na AWS em São Paulo. As cópias são apagadas
          sozinhas depois de no máximo 37 dias. Dado apagado do Talhio some das cópias quando elas vencem.
        </li>
        <li>
          Registros técnicos do servidor (que endereço foi chamado, a resposta e o tempo) não guardam senha nem conteúdo
          dos pedidos.
        </li>
      </ul>

      <h2>8. Seus direitos e como pedir para apagar</h2>
      <p>
        Pela LGPD, você pode pedir para confirmar se tratamos seus dados, ver os dados, corrigir, apagar, levar a outro
        serviço, saber com quem compartilhamos e revogar uma autorização. Para isso, escreva para {email} do e-mail da
        sua conta. Respondemos em até 15 dias.
      </p>
      <ul>
        <li>
          Cada pessoa exclui a própria conta no aplicativo, em Configurações, Minha conta. O dono da fazenda também pode
          remover uma pessoa em Pessoas da fazenda.
        </li>
        <li>
          Quando o dono da fazenda exclui a conta dele, a fazenda inteira e todos os dados dela são apagados na hora, e a
          John Deere e o WhatsApp são desconectados. Quem não consegue entrar pede por e-mail. Os passos estão em{" "}
          <a href="/excluir-conta">excluir a conta</a>.
        </li>
        <li>
          O que já está na conta John Deere ou no grupo do WhatsApp fica lá: é apagado pela própria fazenda, no
          Operations Center ou no WhatsApp.
        </li>
      </ul>
      <p>
        Se a dúvida não for resolvida, você também pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).
      </p>

      <h2>9. Segurança</h2>
      <p>
        O aplicativo e o painel só falam com o servidor por conexão cifrada (HTTPS). Senhas são guardadas como resumo
        criptográfico, as chaves da John Deere e do WhatsApp são cifradas, o acesso expira em 15 minutos e cada pessoa
        tem o próprio login. Se acontecer um incidente de segurança que possa trazer risco às pessoas, avisamos as
        fazendas afetadas e a ANPD.
      </p>

      <h2>10. Crianças</h2>
      <p>O Talhio é feito para uso profissional em fazendas e não se destina a menores de 18 anos.</p>

      <h2>11. Mudanças nesta política</h2>
      <p>
        Quando esta política mudar, a data no topo muda junto. Se a mudança for importante, avisamos no aplicativo ou
        por e-mail antes de ela valer.
      </p>

      <h2>12. Contato</h2>
      <p>
        Responsável e encarregado de dados: {RESPONSAVEL}. E-mail: {email}.
      </p>
    </PaginaLegal>
  );
}
