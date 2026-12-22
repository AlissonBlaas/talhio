import type { Relatorio } from '@talhio/shared';
import { somarDias } from '../relatorios/periodos.js';
import { consultasPrevias, type ConsultaAntecipada } from './consulta-previa.js';

/**
 * O começo da resposta, escrito pelo SERVIDOR: a frase com os números principais e a tabela das máquinas. Vai para a tela
 * assim que os dados são lidos (1 a 2 s), enquanto o modelo escreve só a análise, que continua logo abaixo. O dado já
 * estava pronto antes de o modelo começar; quem demorava era o modelo, redigindo os mesmos números.
 *
 * Só vale para pergunta clara: toda palavra dela tem que ser conhecida (`PALAVRAS`). Uma palavra de fora (o nome de uma
 * máquina, "plantio", "por que") e quem responde inteiro é o modelo, como sempre. Tudo aqui é puro.
 */
export type TipoDaAbertura =
  | { tipo: 'visao' }
  | { tipo: 'ranking'; medida: Medida }
  | { tipo: 'tabela'; terceira: 'litros' | 'consumoLPorHora' | 'consumoLPorHa' }
  | { tipo: 'melhorar'; semDiesel: boolean };
type Medida = 'litros' | 'horas' | 'areaHa' | 'paradoMin';

export type PedidoDeAbertura = TipoDaAbertura & {
  /** De onde saem os números: o relatório de hoje ou da semana (já lidos no retrato) ou consultas a fazer. */
  fonte: 'hoje' | 'semana' | ConsultaAntecipada[];
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const semAcento = (texto: string) => texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const DO_PERIODO = ['hoje', 'ontem', 'dia', 'dias', 'semana', 'mes', 'ultimos', 'ultima', 'passado', 'anterior', 'sete', '7', ...MESES.map(semAcento)];
const DE_LIGACAO = ['a', 'o', 'as', 'os', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'este', 'esse', 'esta', 'essa', 'neste', 'nesse', 'nesta', 'nessa', 'deste', 'desse', 'que', 'foi', 'foram', 'por', 'para', 'me', 'favor'];
const PALAVRAS = {
  visao: ['como', 'esta', 'estao', 'anda', 'vai', 'resumo', 'balanco', 'geral', 'fazenda', 'granja', 'trabalho', 'faca', 'mostre', 'mostra'],
  ranking: ['qual', 'quais', 'quem', 'maquina', 'maquinas', 'mais', 'quanto', 'quantos', 'quantas', 'gastou', 'gastaram', 'gasta', 'consumiu', 'consumiram', 'usou', 'diesel', 'combustivel', 'litros', 'parada', 'parado', 'ficou', 'trabalhou', 'horas', 'fez', 'area', 'hectares', 'tempo'],
  tabela: ['compare', 'compara', 'comparar', 'comparacao', 'tabela', 'maquina', 'maquinas', 'cada', 'entre', 'mostre', 'mostra', 'faca', 'monte', 'area', 'hectares', 'hectare', 'ha', 'horas', 'hora', 'consumo', 'diesel', 'combustivel', 'litros', 'com', 'l', 'h'],
};

const soTem = (palavras: string[], proprias: string[]) => palavras.every((p) => proprias.includes(p) || DO_PERIODO.includes(p) || DE_LIGACAO.includes(p));

/** O período da pergunta, se ela cita UM só. */
function fonteDa(texto: string, hoje: string): PedidoDeAbertura['fonte'] | null {
  const passado = /\b(passad[oa]|anterior)\b/.test(texto);
  const semana = /\bsemana\b|\b(7|sete) dias\b/.test(texto);
  const outros = /\b(ontem|mes)\b/.test(texto) || MESES.some((m) => new RegExp(`\\b${semAcento(m)}\\b`).test(texto));
  const deHoje = /\bhoje\b/.test(texto) || (/\bdia\b/.test(texto) && !outros);
  if (Number(semana) + Number(outros) + Number(deHoje) !== 1) return null;
  if (semana) return passado ? null : 'semana';
  if (deHoje) return passado ? null : 'hoje';
  // O mês ou ontem: a mesma leitura da consulta prévia ("compare" e "entre" ali querem dizer vários períodos; aqui já se sabe que é um).
  const consultas = consultasPrevias(texto.replace(/\b(compar\w*|entre)\b/g, ' '), hoje);
  return consultas.length === 1 && consultas[0]!.ferramenta === 'consultar_relatorio' ? consultas : null;
}

export function pedidoDeAbertura(pergunta: string, hoje: string): PedidoDeAbertura | null {
  const texto = semAcento(pergunta);
  const palavras = texto.match(/[a-z0-9]+/g) ?? [];
  if (palavras.length === 0 || palavras.length > 24) return null;

  const visao = /\bcomo (foi|esta|anda|vai|foram|estao)\b|\b(resumo|balanco)\b/.test(texto) && soTem(palavras, PALAVRAS.visao);
  const ranking = /\b(qual|quais|quem|que)\b/.test(texto) && /\bmais\b/.test(texto) && soTem(palavras, PALAVRAS.ranking);
  const tabela = /\bmaquinas?\b/.test(texto) && /\b(compar\w*|tabela|cada)\b/.test(texto) && soTem(palavras, PALAVRAS.tabela);
  if (visao || ranking || tabela) {
    const fonte = fonteDa(texto, hoje);
    if (!fonte) return null;
    if (visao) return { tipo: 'visao', fonte };
    if (ranking) {
      const medidas: Medida[] = [];
      if (/\b(gast\w+|consumi\w+|usou|diesel|combustivel|litros)\b/.test(texto)) medidas.push('litros');
      if (/\bparad[oa]\b/.test(texto)) medidas.push('paradoMin');
      else if (/\b(trabalhou|horas|tempo)\b/.test(texto)) medidas.push('horas');
      if (/\b(area|hectares)\b/.test(texto)) medidas.push('areaHa');
      return medidas.length === 1 ? { tipo: 'ranking', medida: medidas[0]!, fonte } : null;
    }
    return { tipo: 'tabela', terceira: /\b(por|l) ?(hectare|ha)\b/.test(texto) ? 'consumoLPorHa' : /\bpor hora\b|\bl h\b|\bl\/h\b/.test(texto) ? 'consumoLPorHora' : 'litros', fonte };
  }
  // "O que podemos ajustar para o próximo ano?": o mês atual e o histórico do ano já são lidos antes do modelo.
  const consultas = consultasPrevias(pergunta, hoje);
  return consultas.length === 2 ? { tipo: 'melhorar', semDiesel: /\b(alem|fora|sem contar|tirando) d?[oe]? ?(combustivel|diesel)\b/.test(texto), fonte: consultas } : null;
}

const numero = (valor: number, casas = 1) => valor.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const horas = (valor: number) => `${numero(valor, valor < 100 ? 1 : 0)} h`;
const dataCurta = (dia: string) => `${Number(dia.slice(8))} de ${MESES[Number(dia.slice(5, 7)) - 1]}`;

type DoRelatorio = Pick<Relatorio, 'periodo' | 'inicio' | 'fim' | 'anteriorInicio' | 'anteriorFim' | 'indicadores' | 'porMaquina' | 'combustivelEstimado' | 'combustivelDesde'>;

/** "Hoje, até agora,", "Ontem", "Nos últimos 7 dias", "Em novembro", "Em dezembro, até hoje,". */
function quando(r: DoRelatorio, hoje: string): string {
  if (r.periodo === 'dia') return r.fim === hoje ? 'Hoje, até agora,' : 'Ontem';
  if (r.periodo === 'semana') return 'Nos últimos 7 dias';
  return `Em ${MESES[Number(r.inicio.slice(5, 7)) - 1]}${r.fim === hoje ? ', até hoje,' : ''}`;
}

/** Do dia 1 ao último dia do mesmo mês? */
const mesInteiro = (inicio: string, fim: string) => inicio.slice(0, 7) === fim.slice(0, 7) && inicio.endsWith('-01') && somarDias(fim, 1).endsWith('-01');

/** A área contra o período anterior, dito com as datas: "outubro" seria mentira quando a conta só vai de 1 a 30. */
function comparacao(r: DoRelatorio, hoje: string): string {
  const { valor, anterior } = r.indicadores.areaHa;
  if (anterior <= 0) return '';
  // Dia pela metade contra dia inteiro: a porcentagem enganaria, vai só o número.
  if (r.periodo === 'dia' && r.fim === hoje) return ` Ontem, no dia inteiro, foram ${numero(anterior)} ha.`;
  const antes = r.periodo === 'dia' ? 'do dia anterior' : r.periodo === 'semana' ? 'dos 7 dias anteriores' : mesInteiro(r.anteriorInicio, r.anteriorFim) ? `de ${MESES[Number(r.anteriorInicio.slice(5, 7)) - 1]}` : `do período de ${Number(r.anteriorInicio.slice(8))} a ${dataCurta(r.anteriorFim)}`;
  const pct = Math.round(((valor - anterior) / anterior) * 100);
  return ` A área ficou ${pct === 0 ? 'praticamente igual à' : `${Math.abs(pct)}% ${pct > 0 ? 'acima' : 'abaixo'} da`} ${antes} (${numero(anterior)} ha).`;
}

function tabela(colunas: string[], linhas: string[][]): string {
  return [`| ${colunas.join(' | ')} |`, `|${colunas.map(() => '---').join('|')}|`, ...linhas.map((l) => `| ${l.join(' | ')} |`)].join('\n');
}

const LINHAS_DA_TABELA = 8;
const ou = (valor: number | null | undefined, casas = 1) => (valor === null || valor === undefined ? '—' : numero(valor, casas));
/** De onde vêm os litros, quando não são o dia inteiro lido do motor. */
const ressalva = (r: DoRelatorio) => (r.combustivelEstimado ? ', estimados pelo tanque (podem diferir do monitor)' : r.combustivelDesde ? `, contados a partir das ${r.combustivelDesde}` : '');
const trabalharam = (r: DoRelatorio) => r.porMaquina.filter((m) => m.horas > 0 || m.areaHa > 0);
const sobraram = (total: number) => (total > LINHAS_DA_TABELA ? `\n\nMais ${total - LINHAS_DA_TABELA} máquinas estão no relatório.` : '');
const vazio = (r: DoRelatorio, hoje: string) => `${quando(r, hoje)} não há trabalho de máquina registrado.`;

const TITULO_DA_COLUNA = { litros: 'Litros', consumoLPorHora: 'L/h', consumoLPorHa: 'L/ha' } as const;

function porMaquina(r: DoRelatorio, terceira: 'litros' | 'consumoLPorHora' | 'consumoLPorHa'): string {
  const lista = trabalharam(r).sort((a, b) => b.areaHa - a.areaHa || b.horas - a.horas);
  return tabela(['Máquina', 'Área (ha)', 'Horas', TITULO_DA_COLUNA[terceira]], lista.slice(0, LINHAS_DA_TABELA).map((m) => [m.nome, numero(m.areaHa), numero(m.horas), ou(m[terceira], terceira === 'litros' ? 0 : 1)])) + sobraram(lista.length);
}

function totais(r: DoRelatorio, hoje: string): string {
  const { areaHa, horas: h, litros, consumoLPorHora, paradoMin } = r.indicadores;
  const diesel = litros.valor === null ? '' : `, com ${numero(litros.valor, 0)} L de diesel${consumoLPorHora.valor === null ? '' : ` (${numero(consumoLPorHora.valor)} L/h)`}${ressalva(r)}`;
  const parado = paradoMin.valor > 0 ? ` As máquinas ficaram ${horas(paradoMin.valor / 60)} paradas com o motor ligado.` : '';
  return `${quando(r, hoje)} a fazenda fez **${numero(areaHa.valor)} ha** em ${horas(h.valor)} de motor ligado${diesel}.${litros.valor === null ? ' Não há leitura de diesel nesse período.' : ''}${parado}`;
}

function visao(r: DoRelatorio, hoje: string): string {
  if (trabalharam(r).length === 0) return vazio(r, hoje);
  return `${totais(r, hoje)}${comparacao(r, hoje)}${trabalharam(r).length > 1 ? `\n\n${porMaquina(r, 'litros')}` : ''}`;
}

const DO_RANKING: Record<Medida, { fez: string; coluna: string; valor: (n: number) => string; celula: (n: number) => string }> = {
  litros: { fez: 'mais gastou diesel', coluna: 'Litros', valor: (n) => `${numero(n, 0)} L`, celula: (n) => numero(n, 0) },
  horas: { fez: 'mais ficou com o motor ligado', coluna: 'Horas', valor: horas, celula: (n) => numero(n) },
  areaHa: { fez: 'mais fez área', coluna: 'Área (ha)', valor: (n) => `${numero(n)} ha`, celula: (n) => numero(n) },
  paradoMin: { fez: 'mais ficou parada com o motor ligado', coluna: 'Horas parada', valor: (n) => horas(n / 60), celula: (n) => numero(n / 60) },
};

/** Quem foi o primeiro sai da ordem dos dados, e não da leitura do modelo (que errava justamente aqui). */
function ranking(r: DoRelatorio, medida: Medida, hoje: string): string | null {
  const lista = r.porMaquina.flatMap((m) => (m[medida] ? [{ nome: m.nome, n: m[medida]! }] : [])).sort((a, b) => b.n - a.n);
  const primeiro = lista[0];
  if (!primeiro) return null;
  const { fez, coluna, valor, celula } = DO_RANKING[medida];
  const semLeitura = medida === 'litros' ? trabalharam(r).filter((m) => m.litros === null).map((m) => m.nome) : [];
  const fora = semLeitura.length === 0 ? '' : ` Sem leitura de diesel e fora da conta: ${semLeitura.slice(0, 5).join(', ')}${semLeitura.length > 5 ? ` e mais ${semLeitura.length - 5}` : ''}.`;
  const frase = `${quando(r, hoje)} a máquina que ${fez} foi ${primeiro.nome}: **${valor(primeiro.n)}**${medida === 'litros' ? ressalva(r) : ''}.${fora}`;
  return lista.length < 2 ? frase : `${frase}\n\n${tabela(['Máquina', coluna], lista.slice(0, LINHAS_DA_TABELA).map((m) => [m.nome, celula(m.n)]))}${sobraram(lista.length)}`;
}

type DoHistorico = { total: { areaHa: number; horas: number; paradoMin: number; litros: number | null; mesesSemLeituraDeCombustivel: string[] } };

function doAno(h: DoHistorico, semDiesel: boolean): string | null {
  const { areaHa, horas: ligadas, paradoMin, litros, mesesSemLeituraDeCombustivel: sem } = h.total;
  if (ligadas <= 0) return null;
  const diesel = litros === null || semDiesel ? '' : ` e ${numero(litros, 0)} L de diesel${sem.length > 0 ? ` (sem leitura em ${sem.length} ${sem.length === 1 ? 'mês' : 'meses'})` : ''}`;
  return `De janeiro até hoje a fazenda fez **${numero(areaHa)} ha**, com ${horas(ligadas)} de motor ligado${diesel}.${paradoMin > 0 ? ` As máquinas ficaram ${horas(paradoMin / 60)} paradas com o motor ligado.` : ''}`;
}

/** O começo pronto, ou null se faltou dado (aí o modelo responde inteiro). */
export function escreverAbertura(pedido: PedidoDeAbertura, dados: { hoje: unknown; semana: unknown; consultas: unknown[] }, hoje: string): string | null {
  if (pedido.tipo === 'melhorar') {
    const historico = dados.consultas.find((c): c is DoHistorico => typeof (c as DoHistorico | null)?.total?.horas === 'number');
    return historico ? doAno(historico, pedido.semDiesel) : null;
  }
  const r = (pedido.fonte === 'hoje' ? dados.hoje : pedido.fonte === 'semana' ? dados.semana : dados.consultas[0]) as DoRelatorio | undefined;
  if (!r?.indicadores || !r.porMaquina) return null;
  if (pedido.tipo === 'visao') return visao(r, hoje);
  if (trabalharam(r).length === 0) return vazio(r, hoje);
  if (pedido.tipo === 'ranking') return ranking(r, pedido.medida, hoje);
  // Coluna pedida sem nenhuma leitura: diz isso e mostra os litros, em vez de uma coluna inteira de "—".
  const temColuna = trabalharam(r).some((m) => m[pedido.terceira] !== null);
  const falta = temColuna || pedido.terceira === 'litros' ? '' : ` Não há leitura de consumo por ${pedido.terceira === 'consumoLPorHora' ? 'hora' : 'hectare'} nesse período; a tabela traz os litros.`;
  return `${totais(r, hoje)}${falta}\n\n${porMaquina(r, temColuna ? pedido.terceira : 'litros')}`;
}

/** O que o modelo recebe quando o começo já está na tela: escreve só o que falta. */
export function continuacaoDa(abertura: string, tipo: TipoDaAbertura['tipo']): string {
  const oQueFalta =
    tipo === 'melhorar'
      ? 'a tabela das máquinas que mais pesam, "## O que fazer" com 3 ou 4 passos concretos tirados dos DADOS e, se ajudar, uma simulação curta (dita como simulação)'
      : tipo === 'ranking'
        ? 'uma ou duas frases com o que ajuda a entender esse resultado (por exemplo, as horas ou a área dessa máquina)'
        : 'de 2 a 4 tópicos com "- ", uma linha cada, com o que chama atenção e ainda não está escrito ali (uma máquina que merece ser olhada, o tempo parado de uma máquina, uma mudança)';
  return `\n\nA RESPOSTA JÁ COMEÇOU. O servidor já escreveu este começo, com os números certos, e a pessoa já o está vendo na tela:\n<<<\n${abertura}\n>>>\nEscreva SÓ a continuação, que aparece logo abaixo desse começo: ${oQueFalta}. Aqui não vale a regra de começar pela frase com o número principal: ela já está escrita. Não repita a frase nem a tabela do começo${tipo === 'melhorar' ? '' : ' e não faça outra tabela'}, não cumprimente, não anuncie o que vai dizer e não cite nomes de campos dos DADOS. Os números de que você precisa já estão nos DADOS ou na consulta acima: só chame ferramenta se faltar algum. Em cada linha com número, escreva o nome da máquina (ou "a fazenda") e o período.`;
}
