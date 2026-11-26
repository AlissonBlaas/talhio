import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { ProvedorMaquinas } from '@talhio/deere';
import { DIAS_MAXIMOS_DO_FECHAMENTO, type FechamentoDeDiesel, type NumerosDoDiesel } from '@talhio/shared';
import { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { ConsumoDeereRepository } from '../integracoes/deere/consumo-deere.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { diaLocal } from '../shared/dia.js';
import { diasEntre } from './periodos.js';
import { leituraPossivel } from './relatorios.service.js';

const arredondar = (valor: number, casas = 1) => Math.round(valor * 10 ** casas) / 10 ** casas;

/**
 * `horasComLitros` e `areaComLitros` são as horas e a área só dos dias que TÊM litros lidos: é sobre elas que saem o
 * L/h e o L/ha. Dividir os litros de dois dias pelas horas de três daria um consumo mais baixo que o real.
 */
type Linha = { horas: number; litros: number | null; litrosParada: number | null; paradoMin: number; areaHa: number; horasComLitros: number; areaComLitros: number };

/**
 * Fechamento de diesel por máquina, dia a dia: a conta que o agrônomo da granja fazia na mão. Usa as MESMAS leituras do
 * relatório (`atividadeNoDia` + a trava de leitura impossível), então o total de uma máquina aqui é o que o relatório
 * do mesmo período mostra para ela. Nada é estimado: dia sem leitura fica sem litros e é contado em `diasSemLeitura`.
 */
@Injectable()
export class FechamentoDeDieselService {
  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Optional() @Inject(ConsumoDeereRepository) private readonly consumo?: ConsumoDeereRepository,
    @Optional() @Inject(AjustesRepository) private readonly ajustes?: AjustesRepository,
  ) {}

  /** De `de` a `ate` (AAAA-MM-DD, até 62 dias; sem datas, do dia 1 do mês até hoje). `maquinaIds`: só essas máquinas. */
  async montar(orgId: string, de?: string, ate?: string, maquinaIds?: string[], agora: Date = new Date()): Promise<FechamentoDeDiesel> {
    const hoje = diaLocal(agora);
    const fim = ate ?? hoje;
    const inicio = de ?? `${fim.slice(0, 8)}01`;
    if (inicio > fim) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'A data inicial é depois da final.' });
    if (fim > hoje) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'Não há dados de dias que ainda não aconteceram.' });
    const dias = diasEntre(inicio, fim);
    if (dias.length > DIAS_MAXIMOS_DO_FECHAMENTO) throw new BadRequestException({ codigo: 'PERIODO_LONGO', mensagem: `Escolha um período de até ${DIAS_MAXIMOS_DO_FECHAMENTO} dias.` });

    const maquinas = (await this.provedor.listarMaquinas(orgId)).filter((m) => !maquinaIds || maquinaIds.includes(m.id));
    if (maquinaIds && maquinas.length === 0) throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Máquina não encontrada' });

    const [preco, paradas] = await Promise.all([
      this.ajustes ? this.ajustes.ler(orgId).then((a) => a.precoDoDiesel) : null,
      this.consumo ? this.consumo.marchaLentaPorDia(orgId, inicio, fim) : [],
    ]);
    const litrosParada = new Map(paradas.map((p) => [`${p.maquinaId}|${p.dia}`, p.litrosOciosos]));

    const numeros = (l: Linha): NumerosDoDiesel => ({
      horas: arredondar(l.horas, 2),
      litros: l.litros === null ? null : arredondar(l.litros),
      lPorHora: l.litros !== null && l.horasComLitros > 0 ? arredondar(l.litros / l.horasComLitros) : null,
      litrosParada: l.litrosParada === null ? null : arredondar(l.litrosParada),
      paradoMin: Math.round(l.paradoMin),
      areaHa: arredondar(l.areaHa),
      lPorHa: l.litros !== null && l.areaComLitros > 0 ? arredondar(l.litros / l.areaComLitros) : null,
      custo: l.litros !== null && preco !== null ? arredondar(l.litros * preco, 2) : null,
    });
    // Soma que respeita a falta de leitura: nulo + nulo continua nulo, e um número não vira zero por causa de um nulo.
    const mais = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : a + b);
    const somar = (linhas: Linha[]): Linha =>
      linhas.reduce<Linha>(
        (t, l) => ({ horas: t.horas + l.horas, litros: mais(t.litros, l.litros), litrosParada: mais(t.litrosParada, l.litrosParada), paradoMin: t.paradoMin + l.paradoMin, areaHa: t.areaHa + l.areaHa, horasComLitros: t.horasComLitros + l.horasComLitros, areaComLitros: t.areaComLitros + l.areaComLitros }),
        { horas: 0, litros: null, litrosParada: null, paradoMin: 0, areaHa: 0, horasComLitros: 0, areaComLitros: 0 },
      );

    const porMaquina = await Promise.all(
      maquinas.map(async (m) => {
        const linhas: (Linha & { dia: string })[] = [];
        for (const dia of dias) {
          const t = leituraPossivel(await this.provedor.atividadeNoDia(orgId, m.id, dia));
          if (t.horas <= 0 && t.combustivelL <= 0) continue;
          // Litro estimado pelo tanque não entra no fechamento: aqui só vale o que o motor informou.
          const litros = t.combustivelL > 0 && !t.combustivelEstimado ? t.combustivelL : null;
          linhas.push({ dia, horas: t.horas, litros, litrosParada: litros === null ? null : (litrosParada.get(`${m.id}|${dia}`) ?? null), paradoMin: t.paradoMin, areaHa: t.areaHa, horasComLitros: litros === null ? 0 : t.horas, areaComLitros: litros === null ? 0 : t.areaHa });
        }
        return { id: m.id, nome: m.nome, linhas, soma: somar(linhas) };
      }),
    );
    const comUso = porMaquina.filter((m) => m.linhas.length > 0).sort((a, b) => (b.soma.litros ?? -1) - (a.soma.litros ?? -1) || a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));

    return {
      de: inicio,
      ate: fim,
      precoDoDiesel: preco,
      maquinas: comUso.map((m) => ({
        id: m.id,
        nome: m.nome,
        total: numeros(m.soma),
        diasSemLeitura: m.linhas.filter((l) => l.litros === null && l.horas > 0).length,
        dias: m.linhas.map((l) => ({ dia: l.dia, ...numeros(l) })),
      })),
      total: numeros(somar(comUso.map((m) => m.soma))),
    };
  }
}

const SEPARADOR = ';';
const numero = (valor: number | null, casas = 1) => (valor === null ? '' : valor.toFixed(casas).replace('.', ','));
const texto = (valor: string) => (/[";\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor);
const diaBr = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

export const nomeDaPlanilhaDeDiesel = (f: FechamentoDeDiesel) => `diesel-talhio-${f.de}-a-${f.ate}.csv`;

/**
 * O fechamento em planilha (CSV com ponto e vírgula e vírgula decimal, que o Excel em português abre direto; o BOM no
 * começo é para os acentos). Uma linha por máquina e dia, uma de total por máquina e uma do total geral. Célula vazia
 * = sem leitura.
 */
export function planilhaDeDiesel(f: FechamentoDeDiesel): string {
  const cabecalho = ['Máquina', 'Dia', 'Horas de motor', 'Litros', 'L/h', 'Litros com a máquina parada', 'Parada com motor ligado (min)', 'Hectares', 'L/ha', 'Custo do diesel (R$)'];
  const linha = (maquina: string, dia: string, n: NumerosDoDiesel) =>
    [texto(maquina), dia, numero(n.horas, 2), numero(n.litros), numero(n.lPorHora), numero(n.litrosParada), String(n.paradoMin), numero(n.areaHa), numero(n.lPorHa), numero(n.custo, 2)].join(SEPARADOR);
  const linhas = [cabecalho.join(SEPARADOR)];
  for (const m of f.maquinas) {
    for (const d of m.dias) linhas.push(linha(m.nome, diaBr(d.dia), d));
    linhas.push(linha(m.nome, 'Total', m.total));
  }
  linhas.push(linha('Todas as máquinas', 'Total', f.total));
  linhas.push('');
  linhas.push(texto(`Período: ${diaBr(f.de)} a ${diaBr(f.ate)}. Preço do diesel: ${f.precoDoDiesel === null ? 'não informado' : `R$ ${numero(f.precoDoDiesel, 2)} por litro`}. Célula vazia = sem leitura do motor nesse dia.`));
  return `﻿${linhas.join('\r\n')}\r\n`;
}
