import { centroDoPoligono, gerarPassadas, linhaPelaDirecao, type CoberturaDoTalhao, type Linha, type OperacaoNoMapa, type Posicao, type Talhao } from '@talhio/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useCoberturaDoTalhao } from '@/features/talhoes';

import { linhasApi } from '../api/linhasApi';
import { areaFeita, juntar, SEM_AREA, separarPorCobertura, type AreaFeita } from '../feitas';
import { linhasKeys } from '../linhas.keys';

export type LinhasDoTalhao = {
  /** Linha, passadas feitas e passadas que faltam, prontas para o mapa. */
  geo: GeoJSON.FeatureCollection;
  nome: string | null;
  direcaoGraus: number | null;
  /**
   * De onde vêm as passadas feitas: `caminho` = por onde as máquinas passaram de verdade (cada passada cortada no
   * ponto em que a máquina parou); `andamento` = só o percentual da operação, marcado na ordem das passadas.
   */
  feitasPor: 'caminho' | 'andamento';
  /**
   * Quanto do talhão cada operação já cobriu (do servidor, pelo caminho real), para a legenda do painel. `ligada` =
   * a operação está aparecendo no mapa (filtro); `medido` falso = só há o rastro (falta a largura do implemento), sem
   * porcentagem. Vazio sem cobertura do talhão.
   */
  feitoPorOperacao: { operacao: OperacaoNoMapa; cobertaPct: number; ligada: boolean; medido: boolean }[];
  /**
   * O chão por onde as máquinas passaram, pintado (um conjunto de retângulos por operação ligada no filtro). Existe
   * mesmo sem linha AB no talhão e sem largura de implemento (aí é só o rastro, mais fino). Vazio sem cobertura.
   */
  areaFeitaGeo: AreaFeita;
  /** reta = linha AB com passadas calculadas; curva = passadas prontas vindas da John Deere. */
  tipo: 'reta' | 'curva' | null;
  /** true quando a linha foi criada para este talhão; false quando é a padrão da fazenda. */
  propria: boolean;
  total: number;
  feitas: number;
};

const trechos = (passadas: [Posicao, Posicao][]) => passadas.map(([p, q]) => [[p.lng, p.lat], [q.lng, q.lat]]);

/**
 * Linhas do trator dentro de um talhão: a linha AB do talhão (ou, se não houver, a padrão da
 * fazenda) e as passadas, separadas em feitas e por fazer.
 *
 * As passadas feitas saem do caminho real das máquinas (mapa de cobertura do servidor, últimos 45 dias, hoje
 * incluído): por isso continuam no mapa de um dia para o outro. Só quando o servidor não tem cobertura do talhão
 * (sem largura de implemento, ou API antiga) vale o jeito antigo: o percentual da operação, na ordem das passadas.
 */
/** Sem a largura de uma máquina em particular, as passadas da linha reta são desenhadas com esta. */
const LARGURA_SEM_MAQUINA_M = 12;

/** O que desenhar das passadas. Sem isto, tudo: todas as operações e as que faltam. */
export type OQueMostrarDasPassadas = { operacoes: Record<OperacaoNoMapa, boolean>; passadasQueFaltam: boolean };

/**
 * `larguraM`: largura do implemento de quem vai andar nas passadas (a tela de uma máquina passa a dela).
 * `mostrar`: o filtro do mapa (quais operações pintar e se as que faltam aparecem). Passe o MESMO objeto enquanto a
 * escolha não mudar, para as passadas não serem refeitas a cada desenho.
 */
export function useLinhasDoTalhao(talhao: Talhao | null, larguraM: number | null = null, mostrar: OQueMostrarDasPassadas | null = null): LinhasDoTalhao {
  const query = useQuery({ queryKey: linhasKeys.lista(), queryFn: linhasApi.listar, staleTime: 60 * 60 * 1000 });
  const todas = query.data;

  // As passadas só são recalculadas quando muda o talhão ou as linhas, não a cada desenho da tela.
  const cobertura = useCoberturaDoTalhao(talhao?.id ?? null);
  const doTalhao = cobertura && talhao && cobertura.talhaoId === talhao.id ? cobertura : null;
  const passadas = useMemo(() => calcular(talhao, todas ?? [], larguraM && larguraM > 0 ? larguraM : LARGURA_SEM_MAQUINA_M, doTalhao, mostrar), [talhao, todas, larguraM, doTalhao, mostrar]);
  // A área feita e a legenda não dependem de o talhão ter linha: saem direto da cobertura.
  return useMemo(
    () => ({
      ...passadas,
      areaFeitaGeo: doTalhao ? areaFeita(doTalhao, (operacao) => mostrar?.operacoes[operacao] ?? true) : SEM_AREA,
      feitoPorOperacao: (doTalhao?.porOperacao ?? []).map((p) => ({ operacao: p.operacao, cobertaPct: p.cobertaPct, ligada: mostrar?.operacoes[p.operacao] ?? true, medido: p.medido })),
    }),
    [passadas, doTalhao, mostrar],
  );
}

const SEM_LINHAS: LinhasDoTalhao = { geo: { type: 'FeatureCollection', features: [] }, nome: null, direcaoGraus: null, tipo: null, propria: false, total: 0, feitas: 0, feitasPor: 'andamento', feitoPorOperacao: [], areaFeitaGeo: SEM_AREA };

function calcular(talhao: Talhao | null, todas: Linha[], larguraM: number, cobertura: CoberturaDoTalhao | null, mostrar: OQueMostrarDasPassadas | null): LinhasDoTalhao {
  const propria = talhao ? (todas.filter((l) => l.talhaoId === talhao.id).at(-1) ?? null) : null;
  const padrao = todas.find((l) => l.padraoDaFazenda) ?? null;
  const linha = propria ?? padrao;

  if (!talhao || !linha) return SEM_LINHAS;

  const { a, b } = propria ?? linhaPelaDirecao(centroDoPoligono(talhao.contorno), linha.direcaoGraus);
  // Curva: as passadas já vêm prontas, ponto a ponto. Reta: são calculadas a partir de A-B.
  const curvas = propria?.tipo === 'curva' ? (propria.passadas ?? []) : null;
  const passadas: number[][][] = curvas ?? trechos(gerarPassadas(talhao.contorno, a, b, larguraM));
  // Com o caminho real, cada passada é cortada onde a máquina já passou; sem ele, o percentual da operação, na ordem.
  const pelaOrdem = Math.round((passadas.length * (talhao.percentualFeito ?? 0)) / 100);
  // Só a cobertura com ÁREA corta as passadas: o rastro sozinho (sem largura) não diz que a passada inteira foi feita.
  const doTalhao = cobertura && cobertura.medido ? cobertura : null;
  // Por operação (cada uma na sua cor) quando o servidor separa; senão, tudo junto na cor da operação do talhão.
  const partes = doTalhao ? partesFeitas(passadas, doTalhao, talhao.operacao ?? 'nenhuma', mostrar) : null;
  const separadas = partes?.geral ?? null;
  const feitas = separadas ? separadas.quantasFeitas : pelaOrdem;
  const mostrarAsQueFaltam = mostrar?.passadasQueFaltam ?? true;

  return {
    geo: {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { tipo: 'pendentes' }, geometry: { type: 'MultiLineString', coordinates: !mostrarAsQueFaltam ? [] : separadas ? separadas.pendentes : passadas.slice(pelaOrdem) } },
        ...(partes
          ? partes.porOperacao.map((p) => ({ type: 'Feature' as const, properties: { tipo: 'feitas', operacao: p.operacao }, geometry: { type: 'MultiLineString' as const, coordinates: p.feitas } }))
          : [{ type: 'Feature' as const, properties: { tipo: 'feitas', operacao: talhao.operacao ?? 'nenhuma' }, geometry: { type: 'MultiLineString' as const, coordinates: passadas.slice(0, pelaOrdem) } }]),
        ...(propria && !curvas ? [{ type: 'Feature' as const, properties: { tipo: 'linha' }, geometry: { type: 'LineString' as const, coordinates: [[a.lng, a.lat], [b.lng, b.lat]] } }] : []),
      ],
    },
    nome: linha.nome,
    direcaoGraus: linha.direcaoGraus,
    tipo: curvas ? 'curva' : 'reta',
    propria: propria !== null,
    total: passadas.length,
    feitas,
    feitasPor: separadas ? 'caminho' : 'andamento',
    feitoPorOperacao: [],
    areaFeitaGeo: SEM_AREA,
  };
}

const ORDEM: OperacaoNoMapa[] = ['plantio', 'pulverizacao', 'colheita'];

/**
 * As passadas cortadas pelo caminho real. `geral` diz o que falta e quantas estão feitas, contando só as operações
 * ligadas no filtro; `porOperacao` traz os trechos feitos de cada operação ligada, para cada uma sair na sua cor.
 * Servidor que não separa por operação: um grupo só, na cor da operação do talhão.
 */
function partesFeitas(passadas: number[][][], cobertura: CoberturaDoTalhao, operacaoDoTalhao: string, mostrar: OQueMostrarDasPassadas | null) {
  if (cobertura.porOperacao.every((p) => !p.medido)) {
    const geral = separarPorCobertura(passadas, cobertura);
    return { geral, porOperacao: [{ operacao: operacaoDoTalhao, feitas: geral.feitas }] };
  }
  const ligadas = cobertura.porOperacao.filter((p) => p.medido && (mostrar?.operacoes[p.operacao] ?? true)).sort((a, b) => ORDEM.indexOf(a.operacao) - ORDEM.indexOf(b.operacao));
  const geral = separarPorCobertura(passadas, { ...cobertura, mapa: juntar(ligadas.map((p) => p.mapa)) });
  // Uma operação só: os trechos feitos são os do geral (não refaz a conta).
  const porOperacao = ligadas.length === 1 ? [{ operacao: ligadas[0]!.operacao as string, feitas: geral.feitas }] : ligadas.map((p) => ({ operacao: p.operacao as string, feitas: separarPorCobertura(passadas, { ...cobertura, mapa: p.mapa }).feitas }));
  return { geral, porOperacao };
}
