import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { MaquinaExterna, PosicaoExterna, ProvedorMaquinas } from '@talhio/deere';
import { DIAS_MAXIMOS_DO_CAMINHO, turnoDaHora, type AnaliseDaMaquina, type CaminhoDaMaquina, type Maquina, type StatusMaquina, type Talhao, type RastroDaMaquina } from '@talhio/shared';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { paraTipoMaquina } from '../integracoes/deere/mapeadores.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { diaLocal, FUSO } from '../shared/dia.js';
import { pontoNoPoligono } from '../shared/geo.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { ImplementosRepository } from '../implementos/implementos.repository.js';
import { ImplementosService } from '../implementos/implementos.service.js';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { ManutencaoRepository, type ManutencaoGravada } from './manutencao.repository.js';

type PontoDoDia = { t: number; lng: number; lat: number; kmh: number };
type TempoNoTalhao = { talhaoId: string | null; nome: string; andandoH: number; paradoH: number };

/**
 * Reparte o dia da máquina pelos talhões: para cada ponto do caminho, vê em qual talhão ele cai (ou fora de todos)
 * e soma o tempo até o ponto seguinte, separando andando de parado. Buraco de sinal maior que 5 min não conta.
 */
export function tempoPorTalhao(pontos: PontoDoDia[], talhoes: Pick<Talhao, 'id' | 'nome' | 'contorno'>[]): TempoNoTalhao[] {
  const soma = new Map<string, { talhaoId: string | null; nome: string; andando: number; parado: number }>();
  // Retângulo em volta de cada talhão: descarta de cara o ponto que está longe, sem testar o contorno inteiro.
  const caixas = talhoes.map((t) => {
    const anel = t.contorno.coordinates[0] ?? [];
    const lngs = anel.map((p) => p[0]!);
    const lats = anel.map((p) => p[1]!);
    return { t, minLng: Math.min(...lngs), maxLng: Math.max(...lngs), minLat: Math.min(...lats), maxLat: Math.max(...lats) };
  });
  let ultimo: (typeof caixas)[number] | undefined;
  for (let i = 0; i + 1 < pontos.length; i++) {
    const p = pontos[i]!;
    const ms = pontos[i + 1]!.t - p.t;
    if (ms <= 0 || ms > 5 * 60_000) continue;
    const dentro = (c: (typeof caixas)[number]) => p.lng >= c.minLng && p.lng <= c.maxLng && p.lat >= c.minLat && p.lat <= c.maxLat && pontoNoPoligono({ lat: p.lat, lng: p.lng }, c.t.contorno);
    // O ponto quase sempre está no mesmo talhão do anterior: testa esse primeiro.
    const achado = ultimo && dentro(ultimo) ? ultimo : caixas.find(dentro);
    ultimo = achado;
    const chave = achado?.t.id ?? '';
    const item = soma.get(chave) ?? { talhaoId: achado?.t.id ?? null, nome: achado?.t.nome ?? 'Fora dos talhões', andando: 0, parado: 0 };
    if (p.kmh < 0.5) item.parado += ms;
    else item.andando += ms;
    soma.set(chave, item);
  }
  const h = (ms: number) => Math.round((ms / 3_600_000) * 10) / 10;
  return [...soma.values()]
    .filter((x) => x.andando + x.parado >= 3 * 60_000)
    .sort((a, b) => b.andando + b.parado - (a.andando + a.parado))
    .map((x) => ({ talhaoId: x.talhaoId, nome: x.nome, andandoH: h(x.andando), paradoH: h(x.parado) }));
}

/** Sem dado novo há mais que isso, a máquina é considerada sem sinal. */
export const LIMITE_SEM_SINAL_MS = 15 * 60 * 1000;

export function calcularStatus(
  maquina: Pick<MaquinaExterna, 'telemetriaAtiva'>,
  posicao: PosicaoExterna | null,
  agora: Date,
): StatusMaquina {
  if (!maquina.telemetriaAtiva || !posicao) return 'sem-sinal';
  const idade = agora.getTime() - new Date(posicao.registradaEm).getTime();
  if (idade > LIMITE_SEM_SINAL_MS) return 'sem-sinal';
  return posicao.motorLigado && posicao.velocidadeKmH > 0.5 ? 'trabalhando' : 'parada';
}

@Injectable()
export class MaquinasService {
  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(EscalaRepository) private readonly escalas: EscalaRepository,
    @Inject(LarguraImplementoRepository) private readonly larguras: LarguraImplementoRepository,
    // Opcional: sem ele as máquinas saem sem manutenção cadastrada.
    @Optional() @Inject(ManutencaoRepository) private readonly manutencoes?: ManutencaoRepository,
    // Opcional: sem ele as máquinas saem sem o implemento do cadastro.
    @Optional() @Inject(ImplementosRepository) private readonly implementos?: ImplementosRepository,
    // Opcional: traz os implementos da John Deere em segundo plano quando as máquinas são listadas.
    @Optional() @Inject(ImplementosService) private readonly cadastroDeImplementos?: ImplementosService,
  ) {}

  async listar(orgId: string, agora: Date = new Date()): Promise<Maquina[]> {
    // Sem esperar: as máquinas não atrasam por causa disso.
    void this.cadastroDeImplementos?.trazerSeForHora(orgId, agora.getTime());
    const [externas, talhoes, escala, larguras, manutencoes] = await Promise.all([
      this.provedor.listarMaquinas(orgId),
      this.talhoes.listar(orgId),
      this.escalas.doDia(orgId, diaLocal(agora)),
      this.larguras.todas(orgId).catch(() => new Map<string, number>()),
      this.manutencoes ? this.manutencoes.todas(orgId).catch(() => new Map<string, ManutencaoGravada>()) : new Map<string, ManutencaoGravada>(),
    ]);
    // Quem foi escalado no app vale mais que o operador que a máquina informa.
    // Com a escala por turno, vale quem está no turno de AGORA (ou no dia todo); fora de qualquer turno escalado, o primeiro do dia.
    const turnoAgora = turnoDaHora(Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' }).format(agora)));
    const escalado = new Map<string, string>();
    for (const e of escala) if (!escalado.has(e.maquinaId)) escalado.set(e.maquinaId, e.operador);
    for (const e of escala) if (e.turno === 'dia-todo' || e.turno === turnoAgora) escalado.set(e.maquinaId, e.operador);
    const maquinas = await Promise.all(externas.map((externa) => this.montar(orgId, externa, talhoes, agora, escalado.get(externa.id) ?? null, larguras.get(externa.id) ?? null)));
    // O implemento do cadastro que está em cada máquina agora: o nome dele e o que ele faz.
    const cadastrados = this.implementos ? await this.implementos.listar(orgId).catch(() => []) : [];
    const implementoDe = new Map(cadastrados.flatMap((i) => i.maquinaIds.map((maquinaId) => [maquinaId, i] as const)));
    return maquinas.map((maquina) => {
      const implemento = implementoDe.get(maquina.id);
      const m = implemento ? { ...maquina, implemento: implemento.nome, implementoId: implemento.id, operacaoDoImplemento: implemento.operacao } : maquina;
      const cadastro = manutencoes.get(m.id);
      if (!cadastro) return m;
      const proximaComH = cadastro.feitaComH + cadastro.intervaloH;
      return { ...m, manutencao: { ...cadastro, proximaComH, faltamH: m.horimetro === null ? null : Math.round((proximaComH - m.horimetro) * 10) / 10 } };
    });
  }

  /**
   * Cadastra a manutenção por horas de motor (ou apaga, com intervalo nulo). Sem `feitaComH`, a última vale como feita
   * agora: o horímetro atual da máquina. Sem horímetro e sem `feitaComH`, não há de onde contar.
   */
  async definirManutencao(orgId: string, id: string, dados: { intervaloH: number | null; feitaComH?: number }): Promise<Maquina> {
    const maquina = await this.buscar(orgId, id); // 404 se a máquina não é desta fazenda
    if (!this.manutencoes) throw new BadRequestException({ codigo: 'MANUTENCAO_INDISPONIVEL', mensagem: 'A manutenção não está disponível neste servidor.' });
    if (dados.intervaloH === null) {
      await this.manutencoes.definir(orgId, id, null);
      return this.buscar(orgId, id);
    }
    const feitaComH = dados.feitaComH ?? maquina.horimetro;
    if (feitaComH === null || feitaComH === undefined) {
      throw new BadRequestException({ codigo: 'SEM_HORIMETRO', mensagem: 'Esta máquina não informa o horímetro. Digite com quantas horas a última manutenção foi feita.' });
    }
    await this.manutencoes.definir(orgId, id, { intervaloH: dados.intervaloH, feitaComH });
    return this.buscar(orgId, id);
  }

  /** Caminho de hoje das máquinas que deram sinal hoje (as paradas há dias ficam de fora: não há o que desenhar). */
  async rastros(orgId: string, agora: Date = new Date()): Promise<RastroDaMaquina[]> {
    const ler = this.provedor.rastroDeHoje?.bind(this.provedor);
    if (!ler) return [];
    const ativas = (await this.listar(orgId, agora)).filter((m) => agora.getTime() - Date.parse(m.ultimoSinal) < 24 * 3_600_000);
    const lista = await Promise.all(
      ativas.map(async (m) => {
        const trechos = await ler(orgId, m.id).catch(() => []);
        const paradas = (await this.provedor.paradasDeHoje?.(orgId, m.id).catch(() => [])) ?? [];
        return { maquinaId: m.id, trechos, paradas };
      }),
    );
    return lista.filter((r) => r.trechos.length > 0);
  }

  /** Grava a largura do implemento da máquina (nula apaga) e manda refazer os hectares calculados com a largura antiga. */
  async definirLargura(orgId: string, id: string, larguraM: number | null): Promise<Maquina> {
    await this.buscar(orgId, id); // 404 se a máquina não é desta fazenda
    await this.larguras.definir(orgId, id, larguraM);
    await this.provedor.larguraMudou?.(orgId);
    return this.buscar(orgId, id);
  }

  /** Conta por talhão já feita, por máquina: só refaz quando o caminho ganhou pontos ou a lista de talhões mudou. */
  private readonly contasPorTalhao = new Map<string, { pontos: number; talhoes: Talhao[]; resultado: TempoNoTalhao[] }>();

  private porTalhao(orgId: string, maquinaId: string, talhoes: Talhao[]): TempoNoTalhao[] {
    const pontos = this.provedor.caminhoDeHoje?.(orgId, maquinaId) ?? [];
    const chave = `${orgId}/${maquinaId}`;
    const feita = this.contasPorTalhao.get(chave);
    // A lista de pontos cresce a cada 2 s com o trator andando; refazer a conta a cada 30 pontos novos é o bastante.
    if (feita && feita.talhoes === talhoes && pontos.length >= feita.pontos && pontos.length - feita.pontos < 30) return feita.resultado;
    const resultado = tempoPorTalhao(pontos, talhoes);
    this.contasPorTalhao.set(chave, { pontos: pontos.length, talhoes, resultado });
    return resultado;
  }

  /**
   * "Todos os dados" da máquina: as medições do Analisador da Máquina da Deere no período (de a ate; sem datas, hoje).
   * Só de máquina da própria fazenda. Provedor sem essa leitura (demonstração) devolve a lista vazia.
   */
  async analise(orgId: string, id: string, de?: string, ate?: string, agora: Date = new Date()): Promise<AnaliseDaMaquina> {
    // Só de máquina da própria fazenda (a lista do provedor já é a da organização).
    if (!(await this.provedor.listarMaquinas(orgId)).some((m) => m.id === id)) throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Máquina não encontrada' });
    const hoje = diaLocal(agora);
    const fim = ate ?? hoje;
    const inicio = de ?? fim;
    if (inicio > fim) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'A data inicial é depois da final.' });
    if (fim > hoje) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'Não há dados de dias que ainda não aconteceram.' });
    const dias = Math.round((Date.parse(`${fim}T12:00:00Z`) - Date.parse(`${inicio}T12:00:00Z`)) / 86_400_000) + 1;
    if (dias > 30) throw new BadRequestException({ codigo: 'PERIODO_LONGO', mensagem: 'Escolha um período de até 30 dias.' });
    if (!this.provedor.analiseDaMaquina) return { maquinaId: id, de: inicio, ate: fim, grupos: [] };
    return this.provedor.analiseDaMaquina(orgId, id, inicio, fim);
  }

  /** Por onde a máquina andou de `de` a `ate` (AAAA-MM-DD; sem datas, os últimos 7 dias). Até 62 dias por pedido. */
  async caminho(orgId: string, id: string, de?: string, ate?: string, agora: Date = new Date()): Promise<CaminhoDaMaquina> {
    if (!(await this.provedor.listarMaquinas(orgId)).some((m) => m.id === id)) throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Máquina não encontrada' });
    const hoje = diaLocal(agora);
    const fim = ate ?? hoje;
    const inicio = de ?? new Date(Date.parse(`${fim}T12:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
    if (inicio > fim) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'A data inicial é depois da final.' });
    if (fim > hoje) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'Não há dados de dias que ainda não aconteceram.' });
    const dias = Math.round((Date.parse(`${fim}T12:00:00Z`) - Date.parse(`${inicio}T12:00:00Z`)) / 86_400_000) + 1;
    if (dias > DIAS_MAXIMOS_DO_CAMINHO) throw new BadRequestException({ codigo: 'PERIODO_LONGO', mensagem: `Escolha um período de até ${DIAS_MAXIMOS_DO_CAMINHO} dias.` });
    return { maquinaId: id, de: inicio, ate: fim, dias: (await this.provedor.caminhoNoPeriodo?.(orgId, id, inicio, fim)) ?? [] };
  }

  /**
   * Em que talhões cada máquina esteve, dia a dia, de `de` a `ate` (até 45 dias): horas andando dentro do talhão e
   * minutos parada nele. Vem do caminho da máquina (o fechamento de cada dia; hoje, do caminho em memória). Só entra
   * quem ficou 3 min ou mais. "Fora dos talhões" é o tempo fora de qualquer contorno cadastrado. É a resposta para
   * "que dia o trator passou no talhão tal" e "onde o trator esteve no dia tal".
   */
  async passagensNosTalhoes(orgId: string, de: string, ate: string, filtro: { maquinaIds?: string[]; talhao?: string } = {}, agora: Date = new Date()) {
    const hoje = diaLocal(agora);
    if (de > ate) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'A data inicial é depois da final.' });
    if (ate > hoje) throw new BadRequestException({ codigo: 'PERIODO_INVALIDO', mensagem: 'Não há dados de dias que ainda não aconteceram.' });
    const total = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000) + 1;
    if (total > 45) throw new BadRequestException({ codigo: 'PERIODO_LONGO', mensagem: 'Escolha um período de até 45 dias.' });
    const maquinas = (await this.provedor.listarMaquinas(orgId)).filter((m) => !filtro.maquinaIds || filtro.maquinaIds.includes(m.id));
    if (filtro.maquinaIds && maquinas.length === 0) throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Máquina não encontrada' });
    const simples = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const procurado = filtro.talhao ? simples(filtro.talhao) : null;
    const ler = this.provedor.tempoPorTalhaoNoDia?.bind(this.provedor);
    const dias: { dia: string; passagens: { maquina: string; talhao: string; horas: number; paradoMin: number }[] }[] = [];
    let diasDeMaquinaSemLeitura = 0;
    for (let i = 0; i < total; i++) {
      const dia = new Date(Date.parse(`${de}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
      const passagens: { maquina: string; talhao: string; horas: number; paradoMin: number }[] = [];
      for (const m of maquinas) {
        const lido = ler ? await ler(orgId, m.id, dia).catch(() => null) : null;
        if (!lido) {
          diasDeMaquinaSemLeitura++;
          continue;
        }
        for (const t of lido) {
          if (t.andandoH + t.paradoH < 0.05) continue;
          if (procurado && !simples(t.nome).includes(procurado)) continue;
          passagens.push({ maquina: m.nome, talhao: t.talhaoId === null ? 'Fora dos talhões' : t.nome, horas: Math.round(t.andandoH * 100) / 100, paradoMin: Math.round(t.paradoH * 60) });
        }
      }
      if (passagens.length) dias.push({ dia, passagens });
    }
    return { de, ate, dias, diasDeMaquinaSemLeitura };
  }

  async buscar(orgId: string, id: string): Promise<Maquina> {
    const maquina = (await this.listar(orgId)).find((m) => m.id === id);
    if (!maquina) throw new NotFoundException({ codigo: 'MAQUINA_NAO_ENCONTRADA', mensagem: 'Máquina não encontrada' });
    return maquina;
  }

  private async montar(orgId: string, externa: MaquinaExterna, talhoes: Talhao[], agora: Date, escalado: string | null, larguraImplementoM: number | null): Promise<Maquina> {
    const [posicao, atividade, medicoes] = await Promise.all([
      this.provedor.ultimaPosicao(orgId, externa.id),
      this.provedor.atividadeDoDia(orgId, externa.id),
      this.provedor.medicoes(orgId, externa.id),
    ]);
    // Depois da posição: o uso do dia só é lido para quem deu sinal hoje.
    const uso = (await this.provedor.usoDeHoje?.(orgId, externa.id).catch(() => null)) ?? null;
    // As horas por estado (pelo caminho) e as horas de motor ligado vêm de leituras diferentes. Aqui a conta fecha:
    // o total nunca é menor que a soma dos estados, e o que sobra do total aparece como "sem posição".
    const vistoH = uso ? Math.round((uso.trabalhandoH + uso.ociosoH + uso.transporteH) * 10) / 10 : 0;
    const horasHoje = Math.max(atividade.horas, vistoH);
    const usoHoje = uso ? { ...uso, semPosicaoH: Math.round((horasHoje - vistoH) * 10) / 10, porTalhao: this.porTalhao(orgId, externa.id, talhoes) } : null;
    const status = calcularStatus(externa, posicao, agora);
    const ponto = posicao ? { lat: posicao.lat, lng: posicao.lng } : null;
    const talhao = ponto ? talhoes.find((t) => pontoNoPoligono(ponto, t.contorno)) : undefined;
    return {
      id: externa.id,
      nome: externa.nome,
      tipo: paraTipoMaquina(externa.categoria),
      implemento: externa.implemento,
      operador: escalado ?? atividade.operador,
      status,
      talhaoId: talhao?.id ?? null,
      talhaoNome: talhao?.nome ?? null,
      ultimoSinal: posicao?.registradaEm ?? new Date(0).toISOString(),
      paradaDesde: status === 'parada' ? (posicao?.paradaDesde ?? null) : null,
      posicao: ponto,
      horasHoje,
      areaHojeHa: atividade.areaHa,
      velocidadeKmH: posicao ? posicao.velocidadeKmH : null,
      motorLigado: status !== 'sem-sinal' && (posicao?.motorLigado ?? false),
      combustivelPct: medicoes.combustivelPct,
      combustivelSuspeito: medicoes.combustivelSuspeito ?? false,
      horimetro: medicoes.horimetro,
      modelo: externa.modelo,
      numeroSerie: externa.numeroSerie,
      ano: externa.ano,
      telemetriaAtiva: externa.telemetriaAtiva,
      larguraImplementoM,
      implementoId: null,
      operacaoDoImplemento: null,
      manutencao: null,
      usoHoje,
    };
  }
}
