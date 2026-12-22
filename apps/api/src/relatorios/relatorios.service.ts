import { BadRequestException, Inject, Injectable, NotFoundException, Optional, Logger } from '@nestjs/common';
import { metrosPorGrauDeLngDaGrade, miniaturaDaCobertura, somarCoberturas, temArea, unirCoberturas, type AtividadeDiariaExterna, type CoberturaDoTalhao as MapaDeCobertura, type ProvedorMaquinas, type TalhaoExterno } from '@talhio/deere';
import { DIAS_MAXIMOS_DO_INTERVALO, type OperacaoDoPlano, type Periodo, type Relatorio } from '@talhio/shared';
import { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { ConsumoDeereRepository } from '../integracoes/deere/consumo-deere.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';
import { PlanosRepository } from '../planos/planos.repository.js';
import { escolherDestaques } from './destaques.js';
import { escreverResumo } from './resumo.js';
import { diasEntre, intervalosDo, somarDias } from './periodos.js';
import { diaLocal } from '../shared/dia.js';

const ZERO: AtividadeDiariaExterna = { horas: 0, areaHa: 0, combustivelL: 0, paradoMin: 0 };
const somar = (a: AtividadeDiariaExterna, b: AtividadeDiariaExterna): AtividadeDiariaExterna => ({
  horas: a.horas + b.horas,
  areaHa: a.areaHa + b.areaHa,
  combustivelL: a.combustivelL + b.combustivelL,
  paradoMin: a.paradoMin + b.paradoMin,
  areaForaDosTalhoesHa: (a.areaForaDosTalhoesHa ?? 0) + (b.areaForaDosTalhoesHa ?? 0),
  combustivelEstimado: !!a.combustivelEstimado || !!b.combustivelEstimado,
  // Vale a partir da leitura mais tardia: é dela em diante que todas as máquinas somadas têm litros.
  combustivelComHorasL: (a.combustivelComHorasL ?? 0) + (b.combustivelComHorasL ?? 0),
  horasMotorLeitura: (a.horasMotorLeitura ?? 0) + (b.horasMotorLeitura ?? 0),
  combustivelDesde: [a.combustivelDesde, b.combustivelDesde].filter((h): h is string => !!h).sort().at(-1),
});
const arredondar = (valor: number, casas = 1) => Math.round(valor * 10 ** casas) / 10 ** casas;
/**
 * Litros por hectare. Nulo quando não há leitura de combustível (zero litros com máquina trabalhando é falta de
 * dado, não economia) ou quando não houve área.
 */
const litrosPorHa = (t: AtividadeDiariaExterna) => (t.combustivelL > 0 && t.areaHa > 0 && !t.combustivelDesde ? arredondar(t.combustivelL / t.areaHa) : null);
/** Litros por hora de máquina. Nulo sem leitura de combustível. */
export const litrosPorHora = (t: AtividadeDiariaExterna) =>
  (t.combustivelComHorasL ?? 0) > 0 && (t.horasMotorLeitura ?? 0) > 0 && !t.combustivelDesde ? arredondar((t.combustivelComHorasL ?? 0) / (t.horasMotorLeitura ?? 0)) : null;

/**
 * Maior consumo médio possível de uma máquina num dia (L por hora de motor). Acima disso o litro ou a hora estão errados
 * (hora e litro vindos de fontes diferentes, boia do tanque, coluna do export lida errado): o combustível daquela
 * máquina e dia vira "sem leitura" ("—"), nunca um número impossível. Combustível sem nenhuma hora de motor também cai.
 */
export const LIMITE_L_POR_HORA = 90;
export const leituraPossivel = (t: AtividadeDiariaExterna): AtividadeDiariaExterna => {
  if (t.combustivelL <= 0) return t;
  // Com as horas da mesma leitura da ISO, o teste usa elas; sem, usa as horas do rastro, como antes.
  const impossivel = (t.horasMotorLeitura ?? 0) > 0 ? (t.combustivelComHorasL ?? 0) / (t.horasMotorLeitura ?? 1) > LIMITE_L_POR_HORA : t.horas <= 0 || t.combustivelL / t.horas > LIMITE_L_POR_HORA;
  return impossivel ? { ...t, combustivelL: 0, combustivelEstimado: false, combustivelDesde: undefined, combustivelComHorasL: 0, horasMotorLeitura: 0 } : t;
};

/** Hectares por hora de máquina. Nulo sem área ou sem horas (não é rendimento zero: é falta de dado). */
const haPorHora = (t: AtividadeDiariaExterna) => (t.areaHa > 0 && t.horas > 0 ? arredondar(t.areaHa / t.horas) : null);
/** Reais, com centavos. Nulo se falta o preço ou a quantidade. */
const emReais = (quantidade: number | null, preco: number | null) => (quantidade !== null && preco !== null ? arredondar(quantidade * preco, 2) : null);
type MarchaLenta = { litrosOciosos: number; horasOciosas: number; litrosComEstado: number };
const SEM_MARCHA_LENTA: MarchaLenta = { litrosOciosos: 0, horasOciosas: 0, litrosComEstado: 0 };
const parteOciosa = (m: MarchaLenta) => (m.litrosComEstado > 0 ? Math.round((m.litrosOciosos / m.litrosComEstado) * 100) : null);

/** Máquina sem sinal só entra no texto se deu sinal há pouco: colheitadeira guardada há semanas não é notícia. */
const SEM_SINAL_QUE_IMPORTA_MS = 48 * 3_600_000;
/** Plano começado há mais tempo que isso não entra no planejado contra realizado. */
const PLANO_QUE_IMPORTA_DIAS = 90;

@Injectable()
export class RelatoriosService {
  private readonly log = new Logger('Relatorio');

  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Inject(MaquinasService) private readonly maquinas: MaquinasService,
    @Inject(PlanosRepository) private readonly planos: PlanosRepository,
    // Opcionais: sem eles o relatório sai igual, só sem a marcha lenta e sem os custos.
    @Optional() @Inject(ConsumoDeereRepository) private readonly consumo?: ConsumoDeereRepository,
    @Optional() @Inject(AjustesRepository) private readonly ajustes?: AjustesRepository,
    @Optional() @Inject(EscalaRepository) private readonly escala?: EscalaRepository,
  ) {}

  /**
   * Relatório de um dia, de 7 dias ou de um mês, sempre comparado com o período anterior.
   * `data` (AAAA-MM-DD) é o dia pedido, o último dos 7 dias ou um dia do mês; sem ela vale hoje.
   * Toda conta é feita aqui; o texto do resumo só descreve estes números.
   */
  /** Pedidos iguais ao mesmo tempo (ou em até 10 s) dividem a mesma conta: trocar de dia de ida e volta não refaz nada. */
  private readonly recentes = new Map<string, { ate: number; relatorio: Promise<Relatorio> }>();

  /** `maquinaIds`: só essas máquinas entram na conta (totais, comparação, gráficos e resumo); sem ele, a fazenda inteira. */
  /**
   * `leve`: sem os desenhos dos talhões (contorno e miniatura), que só a tela e o PDF usam. Todo número sai igual; é o
   * que a IA pede, para o período longo não esperar uma conta que ela joga fora.
   * `leve: 'totais'`: só os totais do período e de cada máquina (área, horas, litros, parado). Não lê o período anterior,
   * a cobertura, os turnos nem os talhões, que voltam vazios. É o que o histórico de vários meses usa: ele aproveita só
   * esses números, e ler o resto de doze meses era o que mais demorava.
   */
  montar(orgId: string, periodo: Periodo, data?: string, agora = new Date(), maquinaIds?: string[], de?: string, leve: boolean | 'totais' = false): Promise<Relatorio> {
    if (periodo === 'intervalo') {
      const fim = data ?? diaLocal(agora);
      if (!de) throw new BadRequestException({ codigo: 'PERIODO_SEM_INICIO', mensagem: 'Informe o primeiro dia do período.' });
      if (de > fim) throw new BadRequestException({ codigo: 'PERIODO_INVERTIDO', mensagem: 'O primeiro dia do período vem depois do último.' });
      if (diasEntre(de, fim).length > DIAS_MAXIMOS_DO_INTERVALO) throw new BadRequestException({ codigo: 'PERIODO_LONGO_DEMAIS', mensagem: `O período pode ter até ${DIAS_MAXIMOS_DO_INTERVALO} dias.` });
    }
    // A versão dos ajustes entra na chave: mudar o preço do diesel refaz o relatório na hora, sem esperar os 10 s.
    const chave = `${orgId}|${periodo}|${de ?? ''}|${data ?? diaLocal(agora)}|${maquinaIds ? [...maquinaIds].sort().join(',') : ''}|${this.ajustes?.versao(orgId) ?? 0}|${leve === 'totais' ? 'totais' : leve ? 'leve' : ''}`;
    const guardado = this.recentes.get(chave);
    if (guardado && guardado.ate > Date.now()) return guardado.relatorio;
    for (const [k, v] of this.recentes) if (v.ate <= Date.now()) this.recentes.delete(k);
    const relatorio = this.calcular(orgId, periodo, data, agora, maquinaIds, de, leve).catch((e) => {
      this.recentes.delete(chave);
      throw e;
    });
    this.recentes.set(chave, { ate: Date.now() + 10_000, relatorio });
    return relatorio;
  }

  private async calcular(orgId: string, periodo: Periodo, data: string | undefined, agora: Date, maquinaIds?: string[], de?: string, leve: boolean | 'totais' = false): Promise<Relatorio> {
    const hoje = diaLocal(agora);
    const { atuais, anteriores, emAndamento } = intervalosDo(periodo, data ?? hoje, hoje, de);
    const soTotais = leve === 'totais';
    // Quanto cada parte demora, para o log dizer onde o relatório gasta o tempo (o Alisson: "tem que ser rápido").
    const partes: string[] = [];
    let marca = Date.now();
    const comeco = marca;
    const medir = (nome: string) => {
      const agoraMs = Date.now();
      partes.push(`${nome} ${agoraMs - marca}`);
      marca = agoraMs;
    };
    const todas = await this.maquinas.listar(orgId, agora);
    const maquinas = maquinaIds ? todas.filter((m) => maquinaIds.includes(m.id)) : todas;
    if (maquinaIds && maquinas.length === 0) throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Nenhuma das máquinas escolhidas existe nesta fazenda.' });
    const nomeDaFazenda = this.provedor.nomeDaFazenda ? await this.provedor.nomeDaFazenda(orgId) : (await this.provedor.resumoDaFazenda(orgId)).nome;

    medir('máquinas');
    const diasDe = (maquinaId: string, lista: string[]) => Promise.all(lista.map(async (dia) => leituraPossivel(await this.provedor.atividadeNoDia(orgId, maquinaId, dia))));
    const semLeitura = new Map<string, MarchaLenta>();
    const [porMaquina, planos, ociosoAtual, ociosoAnterior, ajustes, escalados, ociosoPorDia] = await Promise.all([
      Promise.all(
        maquinas.map(async (maquina) => {
          const dias = await diasDe(maquina.id, atuais);
          return { maquina, dias, atual: dias.reduce(somar, ZERO), anterior: soTotais ? ZERO : (await diasDe(maquina.id, anteriores)).reduce(somar, ZERO) };
        }),
      ),
      this.planos.operacoes(orgId),
      this.consumo ? this.consumo.marchaLenta(orgId, atuais[0]!, atuais.at(-1)!) : semLeitura,
      this.consumo && !soTotais ? this.consumo.marchaLenta(orgId, anteriores[0]!, anteriores.at(-1)!) : semLeitura,
      this.ajustes ? this.ajustes.ler(orgId) : { precoDoDiesel: null },
      this.escala ? this.escala.noPeriodo(orgId, atuais[0]!, atuais.at(-1)!) : [],
      this.consumo ? this.consumo.marchaLentaPorDia(orgId, atuais[0]!, atuais.at(-1)!) : [],
    ]);
    const preco = ajustes.precoDoDiesel;
    // Marcha lenta só das máquinas do relatório (o filtro de máquinas vale aqui também).
    const ociosoDe = (leituras: Map<string, MarchaLenta>) =>
      maquinas.reduce((soma, m) => {
        const l = leituras.get(m.id);
        return l ? { litrosOciosos: soma.litrosOciosos + l.litrosOciosos, horasOciosas: soma.horasOciosas + l.horasOciosas, litrosComEstado: soma.litrosComEstado + l.litrosComEstado } : soma;
      }, SEM_MARCHA_LENTA);
    const temLeitura = (leituras: Map<string, MarchaLenta>) => maquinas.some((m) => leituras.has(m.id));
    const ocioso = ociosoDe(ociosoAtual);

    // Hectares por operação: a área de cada máquina em cada dia vai para a operação do plano que valia naquele dia.
    const areaPorOperacao = new Map<OperacaoDoPlano | null, number>();
    // Diesel dos mesmos dias de máquina. `completo` cai quando algum dia com área ficou sem leitura: aí o L/ha não sai.
    const dieselPorOperacao = new Map<OperacaoDoPlano | null, { litros: number; completo: boolean }>();
    if (planos.length > 0) {
      for (const { maquina, dias } of porMaquina) {
        dias.forEach((atividade, i) => {
          if (atividade.areaHa <= 0) return;
          // `planos` vem do início mais recente para o mais antigo: o primeiro que já tinha começado é o que valia.
          const plano = planos.find((p) => p.dataInicio <= atuais[i]! && p.maquinaIds.includes(maquina.id));
          const operacao = plano?.operacao ?? null;
          areaPorOperacao.set(operacao, (areaPorOperacao.get(operacao) ?? 0) + atividade.areaHa);
          const diesel = dieselPorOperacao.get(operacao) ?? { litros: 0, completo: true };
          const lido = atividade.combustivelL > 0 && !atividade.combustivelDesde;
          dieselPorOperacao.set(operacao, { litros: diesel.litros + (lido ? atividade.combustivelL : 0), completo: diesel.completo && lido });
        });
      }
    }
    const porOperacao = [...areaPorOperacao]
      .map(([tipo, areaHa]) => {
        const diesel = dieselPorOperacao.get(tipo);
        // App antigo valida `operacao` com a lista fechada: o preparo do solo vai só em `tipo`.
        const operacao = tipo === 'preparo' ? null : tipo;
        const litros = diesel?.completo && diesel.litros > 0 ? Math.round(diesel.litros) : null;
        const consumoLPorHa = litros !== null && areaHa > 0 ? arredondar(diesel!.litros / areaHa) : null;
        return { operacao, tipo, areaHa: arredondar(areaHa), litros, consumoLPorHa, custoPorHectare: emReais(consumoLPorHa, preco) };
      })
      .filter((o) => o.areaHa > 0)
      // Operações com plano primeiro (da maior para a menor); "sem plano" por último.
      .sort((a, b) => Number(a.tipo === null) - Number(b.tipo === null) || b.areaHa - a.areaHa);

    // Por operador: cada dia de máquina com trabalho vai para quem estava escalado nela, se foi uma pessoa só no dia.
    const deQuem = new Map<string, Set<string>>();
    for (const e of escalados) {
      const chave = `${e.maquinaId}|${e.dia}`;
      deQuem.set(chave, (deQuem.get(chave) ?? new Set()).add(e.operador.trim()));
    }
    const ociosoDoDia = new Map(ociosoPorDia.map((o) => [`${o.maquinaId}|${o.dia}`, o]));
    const operadores = new Map<string, { nome: string; dias: number; maquinas: Set<string>; total: AtividadeDiariaExterna; ocioso: MarchaLenta; comEstado: boolean }>();
    const foraDosOperadores = { diasSemEscala: 0, diasDivididos: 0 };
    if (escalados.length > 0) {
      for (const { maquina, dias } of porMaquina) {
        dias.forEach((atividade, i) => {
          if (atividade.horas <= 0 && atividade.areaHa <= 0) return;
          const chave = `${maquina.id}|${atuais[i]!}`;
          // O mesmo nome com maiúsculas diferentes é a mesma pessoa.
          const nomes = [...new Map([...(deQuem.get(chave) ?? [])].map((n) => [n.toLowerCase(), n])).values()];
          if (nomes.length === 0) return void foraDosOperadores.diasSemEscala++;
          if (nomes.length > 1) return void foraDosOperadores.diasDivididos++;
          const id = nomes[0]!.toLowerCase();
          const o = operadores.get(id) ?? { nome: nomes[0]!, dias: 0, maquinas: new Set<string>(), total: ZERO, ocioso: SEM_MARCHA_LENTA, comEstado: false };
          const parado = ociosoDoDia.get(chave);
          operadores.set(id, {
            nome: o.nome,
            dias: o.dias + 1,
            maquinas: o.maquinas.add(maquina.nome),
            total: somar(o.total, atividade),
            ocioso: parado ? { litrosOciosos: o.ocioso.litrosOciosos + parado.litrosOciosos, horasOciosas: 0, litrosComEstado: o.ocioso.litrosComEstado + parado.litrosComEstado } : o.ocioso,
            comEstado: o.comEstado || !!parado,
          });
        });
      }
    }
    const porOperador = [...operadores.values()]
      .map((o) => ({
        operador: o.nome,
        dias: o.dias,
        maquinas: [...o.maquinas].sort(),
        areaHa: arredondar(o.total.areaHa),
        horas: arredondar(o.total.horas),
        litros: o.total.combustivelL > 0 ? Math.round(o.total.combustivelL) : null,
        consumoLPorHa: litrosPorHa(o.total),
        consumoLPorHora: litrosPorHora(o.total),
        paradoMin: Math.round(o.total.paradoMin),
        rendimento: haPorHora(o.total),
        litrosOciosos: o.comEstado ? Math.round(o.ocioso.litrosOciosos) : null,
        parteOciosaPct: o.comEstado ? parteOciosa(o.ocioso) : null,
      }))
      .sort((a, b) => b.horas - a.horas || b.areaHa - a.areaHa || a.operador.localeCompare(b.operador));

    medir('atividade, diesel e escala');
    // Cobertura dos talhões (união do chão coberto no período) e planejado contra realizado, só das máquinas do relatório.
    let coberturaDosTalhoes: Relatorio['coberturaDosTalhoes'] = [];
    let andamentoDosPlanos: Relatorio['andamentoDosPlanos'] = [];
    let andamentoDoPreparo: Relatorio['andamentoDoPreparo'] = [];
    // Para o desenho dos talhões trabalhados: a cobertura do período (só das máquinas do relatório) e os contornos.
    let coberturasDoPeriodo: (MapaDeCobertura & { maquinaId: string; dia: string })[] = [];
    let talhoesDoProvedor: TalhaoExterno[] | null = null;
    // Começa já, sem esperar os turnos: as duas leituras não dependem uma da outra.
    const lendoCobertura = (async () => {
      if (!soTotais && this.provedor.coberturaNoPeriodo && atuais.length > 0) {
        const inicio = atuais[0]!;
        const fim = atuais[atuais.length - 1]!;
        const doRelatorio = new Set(maquinas.map((m) => m.id));
        const planosRecentes = (await this.planos.comecadosEntre(orgId, somarDias(fim, -PLANO_QUE_IMPORTA_DIAS), fim)).filter((p) => p.maquinaIds.some((id) => doRelatorio.has(id)));
        const desde = planosRecentes.reduce((menor, p) => (p.dataInicio < menor ? p.dataInicio : menor), inicio);
        const [coberturas, talhoes] = await Promise.all([this.provedor.coberturaNoPeriodo(orgId, desde, fim, undefined, !leve).catch(() => []), this.provedor.listarTalhoes(orgId).catch(() => [])]);
        // O rastro (talhão sem largura de implemento) só entra no DESENHO dos talhões trabalhados; área e planos somam só o que tem largura.
        coberturasDoPeriodo = coberturas.filter((c) => doRelatorio.has(c.maquinaId) && c.dia >= inicio);
        const doFiltro = coberturas.filter((c) => doRelatorio.has(c.maquinaId) && temArea(c));
        talhoesDoProvedor = talhoes;
        const areaDe = new Map(talhoes.map((t) => [t.id, t.areaHa]));
        const nomeDe = new Map(talhoes.map((t) => [t.id, t.nome]));
        coberturaDosTalhoes = somarCoberturas(doFiltro.filter((c) => c.dia >= inicio))
          .filter((c) => (areaDe.get(c.talhaoId) ?? 0) > 0)
          .map((c) => {
            const areaHa = areaDe.get(c.talhaoId)!;
            return {
              talhaoId: c.talhaoId,
              nome: c.nome,
              areaHa: arredondar(areaHa),
              cobertaHa: arredondar(areaHa * c.parteCoberta),
              cobertaPct: Math.round(c.parteCoberta * 100),
              semPassadaHa: arredondar(Math.max(0, areaHa - areaHa * c.parteCoberta)),
              repassadaHa: arredondar(areaHa * c.parteRepassada),
              repassadaPct: c.parteCoberta > 0 ? Math.round((c.parteRepassada / c.parteCoberta) * 100) : null,
              diasDeMaquina: c.diasDeMaquina,
            };
          })
          .sort((a, b) => b.cobertaHa - a.cobertaHa || a.nome.localeCompare(b.nome));

        // Cada passada vai para o plano mais novo já começado que inclui a máquina e o talhão (`planosRecentes` vem do mais novo ao mais antigo).
        const doPlano = new Map<string, typeof doFiltro>();
        for (const c of doFiltro) {
          const plano = planosRecentes.find((p) => p.dataInicio <= c.dia && p.maquinaIds.includes(c.maquinaId) && p.talhaoIds.includes(c.talhaoId));
          if (plano) doPlano.set(plano.id, [...(doPlano.get(plano.id) ?? []), c]);
        }
        const andamento = planosRecentes
          .map((p) => {
            const comArea = p.talhaoIds.filter((id) => (areaDe.get(id) ?? 0) > 0);
            const planejada = comArea.reduce((s, id) => s + areaDe.get(id)!, 0);
            const passadas = doPlano.get(p.id) ?? [];
            const dias = [...new Set(passadas.map((c) => c.dia))].sort();
            const feita = passadas.length ? somarCoberturas(passadas).reduce((s, c) => s + (areaDe.get(c.talhaoId) ?? 0) * c.parteCoberta, 0) : null;
            const faltam = feita === null ? null : Math.max(0, planejada - feita);
            const ritmo = feita !== null && dias.length > 0 ? feita / dias.length : null;
            // Previsão só no período que inclui hoje, com ritmo e com mais de 1% do plano por fazer.
            const diasQueFaltam = emAndamento && faltam !== null && ritmo !== null && ritmo > 0 && faltam > planejada * 0.01 ? Math.ceil(faltam / ritmo) : null;
            return {
              planoId: p.id,
              operacao: p.operacao,
              cultura: p.cultura,
              talhoes: comArea.map((id) => nomeDe.get(id)!),
              dataInicio: p.dataInicio,
              planejadaHa: arredondar(planejada),
              feitaHa: feita === null ? null : arredondar(feita),
              feitoPct: feita === null || planejada <= 0 ? null : Math.round((feita / planejada) * 100),
              faltamHa: faltam === null ? null : arredondar(faltam),
              diasTrabalhados: dias.length,
              primeiroDia: dias[0] ?? null,
              ultimoDia: dias[dias.length - 1] ?? null,
              ritmoDiarioHa: ritmo === null ? null : arredondar(ritmo),
              previsaoDeTermino: diasQueFaltam === null ? null : somarDias(hoje, diasQueFaltam),
            };
          })
          .filter((p) => p.planejadaHa > 0);
        // O preparo do solo vai em campo à parte: app antigo valida a operação de `andamentoDosPlanos` com a lista fechada.
        andamentoDosPlanos = andamento.flatMap((p) => (p.operacao === 'preparo' ? [] : [{ ...p, operacao: p.operacao }]));
        andamentoDoPreparo = andamento.flatMap((p) => (p.operacao === 'preparo' ? [{ ...p, operacao: p.operacao }] : []));
      }
    })();
    // Erro aqui não pode ficar solto enquanto os turnos são lidos: é tratado quando a leitura é esperada, mais abaixo.
    lendoCobertura.catch(() => undefined);

    // Por turno: soma, de todas as máquinas, os dias que têm o caminho separado por turno.
    const turnos = new Map<'manha' | 'tarde' | 'noite', { dias: number; trabalhandoH: number; ociosoH: number; transporteH: number; areaHa: number }>();
    if (!soTotais && this.provedor.usoPorTurnoNoDia) {
      const lerTurnos = this.provedor.usoPorTurnoNoDia.bind(this.provedor);
      await Promise.all(
        porMaquina.flatMap(({ maquina, dias }) =>
          dias.map(async (atividade, i) => {
            if (atividade.horas <= 0 && atividade.areaHa <= 0) return;
            for (const t of (await lerTurnos(orgId, maquina.id, atuais[i]!).catch(() => null)) ?? []) {
              if (t.trabalhandoH + t.ociosoH + t.transporteH <= 0) continue;
              const soma = turnos.get(t.turno) ?? { dias: 0, trabalhandoH: 0, ociosoH: 0, transporteH: 0, areaHa: 0 };
              turnos.set(t.turno, { dias: soma.dias + 1, trabalhandoH: soma.trabalhandoH + t.trabalhandoH, ociosoH: soma.ociosoH + t.ociosoH, transporteH: soma.transporteH + t.transporteH, areaHa: soma.areaHa + t.areaHa });
            }
          }),
        ),
      );
    }
    // Talhões trabalhados: o tempo de cada máquina dentro de cada talhão, dia a dia, e o desenho do que foi coberto.
    let talhoesTrabalhados: Relatorio['talhoesTrabalhados'] = [];
    if (!soTotais && this.provedor.tempoPorTalhaoNoDia) {
      const lerTempo = this.provedor.tempoPorTalhaoNoDia.bind(this.provedor);
      const tempos = new Map<string, { nome: string; andandoH: number; paradoH: number; maquinas: Set<string> }>();
      await Promise.all(
        porMaquina.flatMap(({ maquina, dias }) =>
          dias.map(async (atividade, i) => {
            if (atividade.horas <= 0 && atividade.areaHa <= 0) return;
            for (const t of (await lerTempo(orgId, maquina.id, atuais[i]!).catch(() => null)) ?? []) {
              if (!t.talhaoId || t.andandoH <= 0) continue;
              const soma = tempos.get(t.talhaoId) ?? { nome: t.nome, andandoH: 0, paradoH: 0, maquinas: new Set<string>() };
              soma.andandoH += t.andandoH;
              soma.paradoH += t.paradoH;
              soma.maquinas.add(maquina.nome);
              tempos.set(t.talhaoId, soma);
            }
          }),
        ),
      );
      await lendoCobertura.catch(() => undefined);
      const contornos = talhoesDoProvedor ?? (tempos.size > 0 ? await this.provedor.listarTalhoes(orgId).catch(() => [] as TalhaoExterno[]) : []);
      talhoesTrabalhados = [...tempos]
        // Passagem de menos de 3 minutos é atravessar o talhão, não trabalhar nele.
        .filter(([, t]) => t.andandoH >= 0.05)
        .flatMap(([talhaoId, t]) => {
          const talhao = contornos.find((c) => c.id === talhaoId);
          if (!talhao || talhao.contorno.length < 3) return [];
          const doTalhao = coberturasDoPeriodo.filter((c) => c.talhaoId === talhaoId).sort((a, b) => a.dia.localeCompare(b.dia));
          // O desenho mostra por onde passaram (rastro incluído); a área só existe com largura conhecida.
          const desenho = leve ? null : unirCoberturas(doTalhao);
          const uniao = unirCoberturas(doTalhao.filter(temArea));
          const mini = desenho ? miniaturaDaCobertura(desenho) : null;
          // No máximo 80 pontos no contorno: é um desenho pequeno.
          const passo = Math.max(1, Math.ceil(talhao.contorno.length / 80));
          return [
            {
              talhaoId,
              nome: talhao.nome,
              areaHa: arredondar(talhao.areaHa),
              horas: arredondar(t.andandoH),
              paradoMin: Math.round(t.paradoH * 60),
              maquinas: [...t.maquinas].sort(),
              cobertaHa: uniao ? arredondar(talhao.areaHa * uniao.parteCoberta) : null,
              cobertaPct: uniao ? Math.round(uniao.parteCoberta * 100) : null,
              contorno: talhao.contorno.filter((_, i) => i % passo === 0),
              miniatura: desenho && mini ? { lng0: desenho.lng0, lat0: desenho.lat0, lngPorCelula: mini.celM / metrosPorGrauDeLngDaGrade(talhao.contorno), latPorCelula: mini.celM / 111_320, colunas: mini.colunas, linhas: mini.linhas, mapa: mini.mapa } : null,
            },
          ];
        })
        .sort((a, b) => b.horas - a.horas || a.nome.localeCompare(b.nome))
        .slice(0, 40);
    }
    medir('talhões trabalhados');

    const porTurno = (['manha', 'tarde', 'noite'] as const)
      .filter((turno) => turnos.has(turno))
      .map((turno) => {
        const t = turnos.get(turno)!;
        const ligada = t.trabalhandoH + t.ociosoH + t.transporteH;
        return {
          turno,
          diasDeMaquina: t.dias,
          trabalhandoH: arredondar(t.trabalhandoH),
          ociosoH: arredondar(t.ociosoH),
          transporteH: arredondar(t.transporteH),
          areaHa: arredondar(t.areaHa),
          rendimento: t.areaHa > 0 && t.trabalhandoH > 0 ? arredondar(t.areaHa / t.trabalhandoH) : null,
          parteOciosaPct: ligada > 0 ? Math.round((t.ociosoH / ligada) * 100) : null,
        };
      });

    medir('turnos');
    await lendoCobertura;
    medir('cobertura e planos');
    // Dia a dia: a soma, por dia, do que já foi lido de cada máquina logo acima (antes era lido tudo de novo).
    const porDia = atuais.map((dia, i) => {
      const total = porMaquina.map((m) => m.dias[i] ?? ZERO).reduce(somar, ZERO);
      return { dia, areaHa: arredondar(total.areaHa), horas: arredondar(total.horas), paradoMin: Math.round(total.paradoMin), litros: total.combustivelL > 0 ? Math.round(total.combustivelL) : null };
    });
    medir('dia a dia');
    this.log.log(`${periodo} até ${atuais.at(-1)}${maquinaIds ? `, ${maquinas.length} máquina(s)` : ''}: ${Date.now() - comeco} ms (${partes.join(', ')})`);
    const atual = porMaquina.map((m) => m.atual).reduce(somar, ZERO);
    const anterior = porMaquina.map((m) => m.anterior).reduce(somar, ZERO);
    const maisParada = [...porMaquina].sort((a, b) => b.atual.paradoMin - a.atual.paradoMin)[0];
    const maiorParada =
      maisParada && maisParada.atual.paradoMin > 0
        ? { maquinaId: maisParada.maquina.id, maquinaNome: maisParada.maquina.nome, minutos: Math.round(maisParada.atual.paradoMin), // O talhão é onde a máquina está AGORA: só vale no relatório de hoje e com ela parada ali. Antes aparecia o
            // talhão de agora como lugar da parada de um mês inteiro.
            talhaoNome: periodo === 'dia' && emAndamento && maisParada.maquina.status === 'parada' ? maisParada.maquina.talhaoNome : null }
        : null;

    const dados = {
      periodo,
      indicadores: {
        areaHa: { valor: arredondar(atual.areaHa), anterior: arredondar(anterior.areaHa) },
        areaForaDosTalhoesHa: arredondar(Math.min(atual.areaHa, atual.areaForaDosTalhoesHa ?? 0)),
        horas: { valor: arredondar(atual.horas), anterior: arredondar(anterior.horas) },
        consumoLPorHa: { valor: litrosPorHa(atual), anterior: litrosPorHa(anterior) },
        consumoLPorHora: { valor: litrosPorHora(atual), anterior: litrosPorHora(anterior) },
        paradoMin: { valor: Math.round(atual.paradoMin), anterior: Math.round(anterior.paradoMin) },
        litros: { valor: atual.combustivelL > 0 ? Math.round(atual.combustivelL) : null, anterior: anterior.combustivelL > 0 ? Math.round(anterior.combustivelL) : null },
        marchaLenta: temLeitura(ociosoAtual)
          ? { litrosOciosos: Math.round(ocioso.litrosOciosos), horasOciosas: arredondar(ocioso.horasOciosas), parteDoConsumoPct: parteOciosa(ocioso), litrosOciososAnterior: temLeitura(ociosoAnterior) ? Math.round(ociosoDe(ociosoAnterior).litrosOciosos) : null }
          : { litrosOciosos: null, horasOciosas: null, parteDoConsumoPct: null, litrosOciososAnterior: null },
        rendimento: { valor: haPorHora(atual), anterior: haPorHora(anterior) },
        custo: {
          diesel: emReais(atual.combustivelL > 0 ? Math.round(atual.combustivelL) : null, preco),
          porHectare: emReais(litrosPorHa(atual), preco),
          marchaLenta: emReais(temLeitura(ociosoAtual) ? Math.round(ocioso.litrosOciosos) : null, preco),
        },
      },
      precoDoDiesel: preco,
      combustivelEstimado: atual.combustivelL > 0 && !!atual.combustivelEstimado,
      combustivelDesde: atual.combustivelL > 0 ? (atual.combustivelDesde ?? null) : null,
      maiorParada,
      porDia,
      porOperacao,
      porOperador,
      porTurno,
      coberturaDosTalhoes,
      talhoesTrabalhados,
      andamentoDosPlanos,
      andamentoDoPreparo,
      foraDosOperadores,
      // Só os tratores operantes: com atividade no período ou trabalhando agora. Parado na garagem não entra.
      porMaquina: porMaquina
        .filter(({ maquina, atual: t }) => t.areaHa > 0 || t.horas > 0 || t.paradoMin > 0 || maquina.status === 'trabalhando')
        .map(({ maquina, atual: total }) => {
          const parado = ociosoAtual.get(maquina.id);
          return {
            maquinaId: maquina.id,
            nome: maquina.nome,
            areaHa: arredondar(total.areaHa),
            horas: arredondar(total.horas),
            litros: total.combustivelL > 0 ? Math.round(total.combustivelL) : null,
            consumoLPorHa: litrosPorHa(total),
            consumoLPorHora: litrosPorHora(total),
            litrosEstimados: total.combustivelL > 0 && !!total.combustivelEstimado,
            paradoMin: Math.round(total.paradoMin),
            litrosOciosos: parado ? Math.round(parado.litrosOciosos) : null,
            horasOciosas: parado ? arredondar(parado.horasOciosas) : null,
            parteOciosaPct: parado ? parteOciosa(parado) : null,
            rendimento: haPorHora(total),
            custoPorHectare: emReais(litrosPorHa(total), preco),
            destaque: maquina.id === maiorParada?.maquinaId,
          };
        })
        // Quem mais trabalhou primeiro: por horas (sempre existem); a área desempata.
        .sort((a, b) => b.horas - a.horas || b.areaHa - a.areaHa),
    };

    const destaques = escolherDestaques(dados);
    return {
      ...dados,
      fazendaNome: nomeDaFazenda,
      soMaquinas: maquinaIds ? maquinas.map((m) => ({ maquinaId: m.id, nome: m.nome })) : null,
      inicio: atuais[0]!,
      fim: atuais.at(-1)!,
      anteriorInicio: anteriores[0]!,
      anteriorFim: anteriores.at(-1)!,
      // Máquina sem sinal só importa para quem olha o período em andamento.
      destaques,
      // A marcha lenta que já está nos destaques não se repete no texto do resumo.
      resumo: escreverResumo({ ...dados, indicadores: destaques.some((d) => d.tipo === 'marcha-lenta') ? { ...dados.indicadores, marchaLenta: undefined } : dados.indicadores, inicio: atuais[0]!, fim: atuais.at(-1)!, emAndamento, dias: atuais.length, semSinal: emAndamento ? maquinas.filter((m) => m.status === 'sem-sinal' && agora.getTime() - Date.parse(m.ultimoSinal) < SEM_SINAL_QUE_IMPORTA_MS).map((m) => m.nome) : [] }),
    };
  }
}
