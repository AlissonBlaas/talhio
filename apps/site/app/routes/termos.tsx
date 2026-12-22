import { PaginaLegal, RESPONSAVEL, metaLegal } from "../componentes/PaginaLegal";
import { site } from "../site";

/*
 * Termos de uso. Só descrevem o que o Talhio faz HOJE (conferido no código em 14/12/2026).
 * Mudou o texto? Atualize a data em PaginaLegal.
 */

export function meta() {
  return metaLegal("Termos de uso", "As regras de uso do aplicativo, do painel e do site do Talhio.", "/termos");
}

export default function Termos() {
  const email = <a href={`mailto:${site.email}`}>{site.email}</a>;
  return (
    <PaginaLegal titulo="Termos de uso">
      <p>
        Estes termos valem para o aplicativo do Talhio, o painel no navegador e este site. O Talhio é mantido por{" "}
        {RESPONSAVEL}. Ao criar uma conta, aceitar um convite ou usar o Talhio, você concorda com estes termos e com a{" "}
        <a href="/privacidade">política de privacidade</a>.
      </p>

      <h2>1. O que é o Talhio</h2>
      <p>
        O Talhio é um aplicativo de gestão de máquinas agrícolas. Ele lê a telemetria das máquinas na conta John Deere
        da fazenda, organiza talhões, calcula horas, hectares e combustível, monta relatórios e a escala, manda avisos e,
        quando a fazenda pede, envia talhões, linhas de guia e planos de trabalho para a conta John Deere e mensagens
        para o grupo da fazenda no WhatsApp.
      </p>
      <p>
        O Talhio é compatível com o John Deere Operations Center. É um produto independente: não é feito, patrocinado
        nem endossado pela Deere &amp; Company. John Deere e Operations Center são marcas da Deere &amp; Company.
      </p>

      <h2>2. Conta e acesso</h2>
      <ul>
        <li>Cada pessoa tem o próprio login. Não compartilhe a senha.</li>
        <li>
          O dono da fazenda convida as pessoas, define quem é administrador e quem só consulta, e pode remover qualquer
          pessoa da fazenda.
        </li>
        <li>Novas contas podem passar por aprovação antes de serem liberadas.</li>
        <li>Você é responsável pelo que for feito com o seu login.</li>
      </ul>

      <h2>3. A conta John Deere e o WhatsApp da fazenda</h2>
      <ul>
        <li>
          Para ler as máquinas, um administrador conecta a conta John Deere da fazenda e autoriza o acesso na página da
          própria John Deere. A fazenda precisa ter direito de usar essa conta e essas máquinas.
        </li>
        <li>
          O Talhio só escreve na conta John Deere quando alguém da fazenda pede: ao criar ou editar um talhão, criar um
          implemento, enviar uma linha de guia ou enviar um plano. Os planos ficam no Work Planner e chegam ao monitor do
          trator conforme a configuração de envio da própria conta John Deere. O que o Talhio escreve na conta John Deere fica sob
          responsabilidade da fazenda.
        </li>
        <li>
          A conexão com o WhatsApp usa uma biblioteca que não é oficial do WhatsApp. O WhatsApp pode bloquear o número
          conectado. Recomendamos usar um número dedicado da fazenda, e não o número pessoal de alguém.
        </li>
      </ul>

      <h2>4. Os dados são da fazenda</h2>
      <p>
        Os dados que a fazenda traz ou que o Talhio lê da conta dela continuam sendo da fazenda. O Talhio usa esses
        dados só para prestar o serviço a ela, como explica a <a href="/privacidade">política de privacidade</a>. A
        fazenda pode pedir uma cópia pelo e-mail {email} e <a href="/excluir-conta">excluir a conta</a> a qualquer
        momento.
      </p>
      <p>
        A fazenda é responsável pelos dados de pessoas que coloca no Talhio (por exemplo, o nome dos operadores na
        escala) e por informá-las do uso.
      </p>

      <h2>5. Os números e a IA</h2>
      <ul>
        <li>
          Os números do Talhio são calculados a partir do que as máquinas e a John Deere informam. Quando falta leitura,
          o Talhio mostra um traço em vez de inventar um número. Ainda assim, a telemetria pode ter atrasos e falhas, e
          os números devem ser conferidos antes de decisões importantes.
        </li>
        <li>
          O assistente de IA escreve respostas a partir desses números. Ele não substitui a avaliação de um agrônomo e
          não faz recomendação de produto nem diagnóstico.
        </li>
      </ul>

      <h2>6. Uso aceitável</h2>
      <p>
        Não use o Talhio para acessar dados de outra fazenda, tentar burlar a segurança, sobrecarregar o servidor,
        copiar o aplicativo ou enviar ao grupo do WhatsApp conteúdo ilegal ou que não seja da fazenda.
      </p>

      <h2>7. Preço</h2>
      <p>
        O preço e a forma de pagamento são combinados diretamente com cada fazenda, fora do aplicativo. Não há
        cobrança dentro do aplicativo.
      </p>

      <h2>8. Disponibilidade e responsabilidade</h2>
      <p>
        Trabalhamos para o Talhio ficar no ar e correto, mas ele depende de serviços de terceiros (John Deere, WhatsApp,
        AWS, operadoras de internet) e pode ficar fora do ar ou atrasado. O Talhio não responde por decisões tomadas só
        com base nos números ou nas respostas da IA, nem por falhas desses serviços de terceiros, dentro do que a lei
        permite.
      </p>

      <h2>9. Encerramento</h2>
      <p>
        A fazenda pode parar de usar o Talhio quando quiser e pedir a exclusão dos dados. Podemos suspender uma conta
        que descumpra estes termos. Ao encerrar, desconectamos a John Deere e o WhatsApp e apagamos os dados, como
        descreve a política de privacidade.
      </p>

      <h2>10. Mudanças e lei aplicável</h2>
      <p>
        Quando estes termos mudarem, a data no topo muda junto, e mudanças importantes são avisadas antes de valer.
        Estes termos seguem a lei brasileira. Dúvidas: {email}.
      </p>
    </PaginaLegal>
  );
}
