# Ficha do Talhio nas lojas (português do Brasil)

Rascunho de 22/12/2026. O `infra/fichas-das-lojas.mjs` lê os textos recuados daqui: mudou aqui, rode de novo. Só afirma o que o aplicativo faz hoje. A John Deere aparece só como "compatível com o John Deere
Operations Center" (cláusula 6.2 do contrato de API) e fica FORA das palavras-chave: a Apple recusa marca de terceiros ali.

## As duas lojas

- **Nome** (30): Talhio
- **Site**: https://www.talhio.com.br
- **Suporte**: https://www.talhio.com.br (e-mail suporte@talhio.com.br)
- **Privacidade**: https://www.talhio.com.br/privacidade
- **Excluir a conta** (Google Play > Segurança dos dados): https://www.talhio.com.br/excluir-conta
- **Preço**: gratuito, sem compra dentro do aplicativo

## App Store

**Subtítulo** (30)

    Máquinas, talhões e relatórios

**Texto promocional** (170)

    Veja o que cada máquina fez no dia, quanto andou o serviço em cada talhão e quanto diesel gastou. O relatório fica pronto e vai para o grupo da equipe no WhatsApp.

**Palavras-chave** (100)

    agricultura,fazenda,agro,trator,colheita,plantio,lavoura,safra,agrônomo,diesel,frota,gestão rural

**Categoria**: Negócios (principal), Produtividade (secundária)

**Direitos autorais**: 2026 Talhio

## Google Play

**Descrição curta** (80)

    Máquinas no mapa, hectares, diesel e relatório pronto para a equipe da fazenda.

**Categoria**: Empresas

## Descrição completa (as duas lojas, 4000)

    O Talhio mostra o que as máquinas da fazenda estão fazendo e entrega o relatório do dia pronto.

    Ele lê os dados que as máquinas já enviam, cruza o caminho de cada uma com os talhões e calcula hectares, horas, diesel e tempo parado. Não precisa instalar nenhum aparelho no trator.

    NO MAPA
    • Onde cada máquina está e se está trabalhando, parada ou sem sinal
    • O que já foi feito em cada talhão
    • O caminho que a máquina fez no dia

    RELATÓRIOS
    • Do dia, da semana, do mês ou do período que você escolher
    • Por máquina, por operador, por turno e por talhão
    • Custo do diesel por hectare e quanto se gastou com a máquina parada
    • Em PDF, com envio para o grupo da equipe no WhatsApp

    TALHÕES E PLANOS
    • Desenhe no mapa ou importe de KML, Shapefile ou CAD
    • Monte o plano do serviço e a linha de cada talhão
    • Defina quem opera cada máquina, em cada turno

    NO CAMPO
    • Registre planta daninha, praga ou doença com foto e lugar
    • Sem sinal, o registro fica no celular e é enviado quando a internet volta
    • Receba aviso de máquina parada, combustível baixo e manutenção

    PERGUNTE À IA
    • Pergunte por texto ou por voz: "Qual máquina ficou mais tempo parada?"
    • Os números são calculados pelo Talhio, e a IA escreve a resposta com eles

    PARA QUEM É
    Produtores, agrônomos e equipes de fazendas que usam máquinas conectadas. O Talhio é compatível com o John Deere Operations Center: a fazenda autoriza o acesso na página da própria John Deere e pode cancelar quando quiser.

    CONTA
    O uso é liberado por fazenda. Crie a conta no aplicativo e a nossa equipe entra em contato para ativar.

    O Talhio é um produto independente. Não é feito, patrocinado nem endossado pela Deere & Company. John Deere e Operations Center são marcas da Deere & Company.

## Notas para os revisores (em inglês; as senhas entram só no console, nunca aqui)

    Talhio is a B2B farm management app. Farms are customers under a direct contract, so there are no in-app purchases and nothing is sold in the app. New sign-ups are activated by our team, so please use the demo account.

    Demo account (farm owner, full access, sample data): use it to review the whole app. The sample farm replaces a real machine account, so connecting a real account and WhatsApp is turned off there. Its owner account cannot be deleted because the sample farm depends on it.

    Account deletion: an invited member can delete their own account at any time. To test it, signed in as the demo owner: menu next to the farm name on Início (Home) > Configurações > Pessoas da fazenda > invite any e-mail address (no e-mail is sent; a code is shown on screen). Sign out, tap "Tenho um convite" on the sign-in screen, enter the code and create a password. Then: Configurações > Minha conta > Excluir minha conta. It is deleted immediately.

    AI: before the first question, the IA tab asks for permission to send the question and the farm data to Anthropic. The permission can be removed in Configurações > Minha conta.

    Location is used only while the app is open, to show the user on the map and to place field notes. Microphone and speech recognition are used only while holding the microphone button in the IA tab.
