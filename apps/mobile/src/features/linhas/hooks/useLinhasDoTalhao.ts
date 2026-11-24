import { centroDoPoligono, gerarPassadas, linhaPelaDirecao, type CoberturaDoTalhao, type Linha, type Posicao, type Talhao } from '@talhio/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useCoberturaDoTalhao } from '@/features/talhoes';

import { linhasApi } from '../api/linhasApi';
import { separarPorCobertura } from '../feitas';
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

/** `larguraM`: largura do implemento de quem vai andar nas passadas (a tela de uma máquina passa a dela). */
export function useLinhasDoTalhao(talhao: Talhao | null, larguraM: number | null = null): LinhasDoTalhao {
  const query = useQuery({ queryKey: linhasKeys.lista(), queryFn: linhasApi.listar, staleTime: 60 * 60 * 1000 });
  const todas = query.data;

  // As passadas só são recalculadas quando muda o talhão ou as linhas, não a cada desenho da tela.
  const cobertura = useCoberturaDoTalhao(talhao?.id ?? null);
  return useMemo(() => calcular(talhao, todas ?? [], larguraM && larguraM > 0 ? larguraM : LARGURA_SEM_MAQUINA_M, cobertura), [talhao, todas, larguraM, cobertura]);
}

const SEM_LINHAS: LinhasDoTalhao = { geo: { type: 'FeatureCollection', features: [] }, nome: null, direcaoGraus: null, tipo: null, propria: false, total: 0, feitas: 0, feitasPor: 'andamento' };

function calcular(talhao: Talhao | null, todas: Linha[], larguraM: number, cobertura: CoberturaDoTalhao | null): LinhasDoTalhao {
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
  const separadas = cobertura && cobertura.talhaoId === talhao.id ? separarPorCobertura(passadas, cobertura) : null;
  const feitas = separadas ? separadas.quantasFeitas : pelaOrdem;

  return {
    geo: {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { tipo: 'pendentes' }, geometry: { type: 'MultiLineString', coordinates: separadas ? separadas.pendentes : passadas.slice(pelaOrdem) } },
        { type: 'Feature', properties: { tipo: 'feitas', operacao: talhao.operacao ?? 'nenhuma' }, geometry: { type: 'MultiLineString', coordinates: separadas ? separadas.feitas : passadas.slice(0, pelaOrdem) } },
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
  };
}
