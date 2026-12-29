import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { altitudeEm, fecharRegiao, type GradeDeAltitude, type Poligono, type Relevo, type RelevoDoTalhao } from '@talhio/shared';
import { pontoNoPoligono } from '../shared/geo.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { FONTE_DE_RELEVO, type FonteDeRelevo } from './fonte-de-relevo.js';

/** Um ponto a cada segundo de arco (uns 30 m), o que o Copernicus tem. */
const PONTOS_POR_GRAU = 3600;
/** Folga em volta dos talhões (uns 3 km): é nela que o relevo se desfaz, sem borda dura. */
const FOLGA_GRAUS = 0.03;
/** A grade começa e termina em múltiplos disto: um talhão novo no meio da fazenda não obriga a ler tudo de novo. */
const ENCAIXE_GRAUS = 0.02;
/** Pontos no lado maior de uma região: acima disso a grade fica mais espaçada, para a resposta não crescer. */
const LADO_MAXIMO = 750;
/** Região maior que isto não é uma fazenda (talhão de teste emendando outro): fica sem relevo. */
const GRAUS_MAXIMOS = 1.2;
const REGIOES_MAXIMAS = 6;
const GRADES_GUARDADAS = 40;

type Caixa = { oeste: number; sul: number; leste: number; norte: number };
type Entrada = { id: string; areaHa: number; contorno: Poligono };

const caixaDe = (contorno: Poligono): Caixa | null => {
  const anel = contorno.coordinates[0] ?? [];
  if (anel.length < 3) return null;
  const caixa = { oeste: Infinity, sul: Infinity, leste: -Infinity, norte: -Infinity };
  for (const [lng, lat] of anel) {
    caixa.oeste = Math.min(caixa.oeste, lng);
    caixa.leste = Math.max(caixa.leste, lng);
    caixa.sul = Math.min(caixa.sul, lat);
    caixa.norte = Math.max(caixa.norte, lat);
  }
  return caixa;
};

/** Junta os talhões vizinhos (cujas folgas se tocam) em regiões, das que têm mais área para as que têm menos. */
export function regioesDosTalhoes(talhoes: Entrada[]): Caixa[] {
  let regioes: (Caixa & { areaHa: number })[] = [];
  for (const t of talhoes) {
    const c = caixaDe(t.contorno);
    if (!c) continue;
    const abaixo = (v: number) => Math.floor((v - FOLGA_GRAUS) / ENCAIXE_GRAUS) * ENCAIXE_GRAUS;
    const acima = (v: number) => Math.ceil((v + FOLGA_GRAUS) / ENCAIXE_GRAUS) * ENCAIXE_GRAUS;
    let nova = { oeste: abaixo(c.oeste), sul: abaixo(c.sul), leste: acima(c.leste), norte: acima(c.norte), areaHa: t.areaHa };
    // Uma região que cresceu pode encostar em outra: repete até nenhuma mais tocar.
    for (;;) {
      const toca = regioes.find((r) => r.oeste <= nova.leste && r.leste >= nova.oeste && r.sul <= nova.norte && r.norte >= nova.sul);
      if (!toca) break;
      regioes = regioes.filter((r) => r !== toca);
      nova = { oeste: Math.min(toca.oeste, nova.oeste), sul: Math.min(toca.sul, nova.sul), leste: Math.max(toca.leste, nova.leste), norte: Math.max(toca.norte, nova.norte), areaHa: toca.areaHa + nova.areaHa };
    }
    regioes.push(nova);
  }
  return regioes
    .filter((r) => r.leste - r.oeste <= GRAUS_MAXIMOS && r.norte - r.sul <= GRAUS_MAXIMOS)
    .sort((a, b) => b.areaHa - a.areaHa)
    .slice(0, REGIOES_MAXIMAS);
}

/**
 * Média com os vizinhos (duas passadas de 1-2-1 nas duas direções). O modelo tem ruído de meio metro entre pontos
 * vizinhos, que aumentado 30 vezes no 3D viraria um chão cheio de espinhos. Só para o DESENHO: a altitude de cada
 * talhão sai do dado original.
 */
export function suavizar(alturas: Float32Array, colunas: number, linhas: number): Float32Array {
  let atual = alturas;
  for (let vez = 0; vez < 2; vez++)
    for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      const nova = new Float32Array(atual.length);
      for (let l = 0; l < linhas; l++)
        for (let c = 0; c < colunas; c++) {
          const antes = atual[Math.max(0, l - dy) * colunas + Math.max(0, c - dx)]!;
          const depois = atual[Math.min(linhas - 1, l + dy) * colunas + Math.min(colunas - 1, c + dx)]!;
          nova[l * colunas + c] = (antes + 2 * atual[l * colunas + c]! + depois) / 4;
        }
      atual = nova;
    }
  return atual;
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;

/** As altitudes dentro do contorno. Talhão menor que a distância entre pontos usa a altitude do meio dele. */
function altitudesNoTalhao(grade: GradeDeAltitude, contorno: Poligono): number[] {
  const caixa = caixaDe(contorno);
  if (!caixa) return [];
  const achadas: number[] = [];
  const c0 = Math.max(0, Math.ceil((caixa.oeste - grade.oeste) / grade.passoLng));
  const c1 = Math.min(grade.colunas - 1, Math.floor((caixa.leste - grade.oeste) / grade.passoLng));
  const l0 = Math.max(0, Math.ceil((grade.norte - caixa.norte) / grade.passoLat));
  const l1 = Math.min(grade.linhas - 1, Math.floor((grade.norte - caixa.sul) / grade.passoLat));
  for (let l = l0; l <= l1; l++)
    for (let c = c0; c <= c1; c++) if (pontoNoPoligono({ lng: grade.oeste + c * grade.passoLng, lat: grade.norte - l * grade.passoLat }, contorno)) achadas.push(grade.alturas[l * grade.colunas + c]!);
  if (achadas.length > 0) return achadas;
  const doMeio = altitudeEm(grade, (caixa.oeste + caixa.leste) / 2, (caixa.sul + caixa.norte) / 2);
  return doMeio === null ? [] : [doMeio];
}

@Injectable()
export class RelevoService {
  private readonly log = new Logger('Relevo');
  /** O terreno não muda: cada grade é lida uma vez e fica na memória desta cópia da API (as mais antigas saem). */
  private readonly grades = new Map<string, Promise<{ original: GradeDeAltitude; desenho: GradeDeAltitude }>>();

  constructor(
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(FONTE_DE_RELEVO) private readonly fonte: FonteDeRelevo,
  ) {}

  async daFazenda(orgId: string): Promise<Relevo> {
    const talhoes = await this.talhoes.listar(orgId);
    let grades: { original: GradeDeAltitude; desenho: GradeDeAltitude }[];
    try {
      grades = await Promise.all(regioesDosTalhoes(talhoes).map((r) => this.grade(r)));
    } catch (erro) {
      this.log.warn(`não deu para ler: ${erro instanceof Error ? erro.message : String(erro)}`);
      throw new ServiceUnavailableException({ codigo: 'RELEVO_INDISPONIVEL', mensagem: 'Não foi possível ler o relevo agora. Tente de novo em instantes.' });
    }
    const todas: number[] = [];
    const porTalhao = talhoes.flatMap((t): RelevoDoTalhao[] => {
      const primeiro = t.contorno.coordinates[0]?.[0];
      const grade = primeiro && grades.find((g) => altitudeEm(g.original, primeiro[0], primeiro[1]) !== null)?.original;
      const altitudes = grade ? altitudesNoTalhao(grade, t.contorno) : [];
      if (altitudes.length === 0) return [];
      let soma = 0;
      let menor = Infinity;
      let maior = -Infinity;
      for (const a of altitudes) {
        soma += a;
        menor = Math.min(menor, a);
        maior = Math.max(maior, a);
        todas.push(a);
      }
      return [{ talhaoId: t.id, mediaM: umaCasa(soma / altitudes.length), minM: umaCasa(menor), maxM: umaCasa(maior) }];
    });
    todas.sort((a, b) => a - b);
    const na = (parte: number) => todas[Math.min(todas.length - 1, Math.floor(todas.length * parte))] ?? 0;
    const baixoM = Math.floor(na(0.02));
    return { regioes: grades.map((g) => fecharRegiao(g.desenho)), talhoes: porTalhao, escala: { baixoM, altoM: Math.max(baixoM + 2, Math.ceil(na(0.98))) } };
  }

  private grade(regiao: Caixa): Promise<{ original: GradeDeAltitude; desenho: GradeDeAltitude }> {
    const chave = [regiao.oeste, regiao.sul, regiao.leste, regiao.norte].map((v) => v.toFixed(3)).join(',');
    const guardada = this.grades.get(chave);
    if (guardada) return guardada;
    const lida = this.lerGrade(regiao);
    // Leitura que falha não fica guardada: o próximo pedido tenta de novo.
    lida.catch(() => this.grades.delete(chave));
    if (this.grades.size >= GRADES_GUARDADAS) this.grades.delete(this.grades.keys().next().value!);
    this.grades.set(chave, lida);
    return lida;
  }

  private async lerGrade({ oeste, sul, leste, norte }: Caixa) {
    const inicio = Date.now();
    const pontos = Math.max(leste - oeste, norte - sul) * PONTOS_POR_GRAU;
    const passo = Math.max(1, Math.ceil(pontos / LADO_MAXIMO)) / PONTOS_POR_GRAU;
    // Meio passo para dentro: o ponto fica no centro da célula do modelo.
    const pedido = { oeste: oeste + passo / 2, norte: norte - passo / 2, passo, colunas: Math.max(2, Math.floor((leste - oeste) / passo + 1e-6)), linhas: Math.max(2, Math.floor((norte - sul) / passo + 1e-6)) };
    const alturas = await this.fonte.ler(pedido);
    const ordenadas = Float32Array.from(alturas).sort();
    const comum = { oeste: pedido.oeste, norte: pedido.norte, passoLng: passo, passoLat: passo, colunas: pedido.colunas, linhas: pedido.linhas, baseM: umaCasa(ordenadas[ordenadas.length >> 1]!) };
    this.log.log(`região de ${pedido.colunas} x ${pedido.linhas} pontos lida em ${Date.now() - inicio} ms`);
    return { original: { ...comum, alturas }, desenho: { ...comum, alturas: suavizar(alturas, pedido.colunas, pedido.linhas) } };
  }
}
