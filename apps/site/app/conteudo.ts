/** Todo o texto da página. O que está aqui também alimenta os dados estruturados (SEO). */

/**
 * O caminho do dado, na ordem em que acontece: é o centro da página (pedido do Alisson em 04/12: deixar explícito que
 * lemos a telemetria e criamos os talhões e, com isso, entregamos tudo pronto no WhatsApp). São passos de verdade, por
 * isso vão numerados. O que cada passo cita tem de existir no aplicativo.
 */
export const recursos = [
  { titulo: "Lemos as máquinas", texto: "Posição, horas e diesel de cada máquina, direto da conta da fazenda. Os talhões vêm do monitor, de um arquivo ou do desenho no mapa." },
  { titulo: "Calculamos o trabalho", texto: "Hectares, horas, diesel e tempo parado, por máquina, operador, turno e talhão. Você monta a escala e envia o plano ao monitor (em teste)." },
  { titulo: "Entregamos no WhatsApp", texto: "O relatório em PDF e a escala chegam no grupo da fazenda. O resumo da semana vai sozinho, toda segunda." },
] as const;

export const sobreORelatorio = [
  "Do dia, da semana, do mês ou de um período, comparado com o anterior",
  "Com o custo do diesel por hectare",
  "Em PDF, pronto para o grupo da equipe",
] as const;

/** Relatório de exemplo. É demonstração: os números não são de uma fazenda real. */
export const relatorio = {
  periodo: "Hoje, 10 de novembro",
  numeros: [
    { valor: "112 ha", rotulo: "Área trabalhada", variacao: "14% a mais que ontem" },
    { valor: "31h", rotulo: "Horas de máquina", variacao: "2h a mais que ontem" },
    { valor: "2h10", rotulo: "Tempo parado", variacao: "40 min a menos" },
  ],
  maquinas: [
    { nome: "Trator 8R 410", area: "44 ha", parte: 100 },
    { nome: "Trator 8R 370", area: "41 ha", parte: 93 },
    { nome: "Trator 7R 330", area: "27 ha", parte: 61 },
  ],
  resumo: "O plantio avançou 112 ha, 14% acima de ontem. A maior parada foi do Trator 6M 195, com 1h20.",
} as const;

/** Conversa de exemplo da IA. É demonstração: os números não são de uma fazenda real. */
export const conversa = [
  { de: "voce", texto: "Qual foi a maior parada de hoje?" },
  { de: "ia", texto: "Foi do Trator 6M 195: 1h20, com o motor desligado desde as 11h33. Vale conferir com o operador o que houve." },
] as const;

export const perguntas = [
  { pergunta: "O Talhio funciona com quais marcas de máquina?", resposta: "Por enquanto, as máquinas conectadas ao John Deere Operations Center. Começamos por uma plataforma para fazer bem feito; outras entram depois." },
  { pergunta: "Preciso trocar o monitor ou instalar algum aparelho na máquina?", resposta: "Não. O Talhio usa o que a máquina já envia para o John Deere Operations Center e os arquivos do próprio monitor." },
  { pergunta: "O Talhio fica com a minha senha da John Deere?", resposta: "Não. A fazenda autoriza o acesso na página da própria John Deere e pode cancelar essa autorização quando quiser. O Talhio nunca vê a senha." },
  { pergunta: "Tem para iPhone, Android e computador?", resposta: "Sim. O aplicativo é para iPhone e Android, e o painel abre no navegador com o mesmo login. A IA, a conexão do WhatsApp e o envio do plano ficam no aplicativo." },
  { pergunta: "Quanto custa?", resposta: "Ainda estamos definindo os planos. Fale com a gente e conte o tamanho da sua operação." },
] as const;
