import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useWindowDimensions } from 'react-native';

import type { MapaControle, RotuloDeTalhao } from '@/mapa-motor';

import { cabeNoTalhao, ESCALA_DOS_GRUPOS, larguraDoRotulo, rotulosQueCabem } from '../rotulos';

/** Até aqui a fazenda é pequena e todos os nomes cabem: nada é escondido. */
const POUCOS = 12;
const NENHUM: RotuloDeTalhao[] = [];

/**
 * Com muitos talhões, os nomes de todos ao mesmo tempo cobrem o mapa. Este hook devolve só os que cabem na tela sem
 * se sobrepor (os maiores primeiro; o selecionado sempre) e refaz a conta quando a câmera PARA: de longe ficam
 * poucos nomes, aproximando aparecem os outros. `rotulos` deve vir na ordem de prioridade.
 * O lugar de cada nome na tela sai de TRÊS perguntas ao mapa (uma transformação afim, que vale com o mapa girado),
 * não de uma por talhão.
 */
export function useRotulosQueCabem(controle: RefObject<MapaControle | null>, rotulos: RotuloDeTalhao[], selecionadoId: string | null, grupos: RotuloDeTalhao[] = NENHUM) {
  const tela = useWindowDimensions();
  const [visiveis, setVisiveis] = useState<RotuloDeTalhao[]>(NENHUM);
  const rodada = useRef(0);
  const dados = useRef({ rotulos, selecionadoId, tela, grupos });
  dados.current = { rotulos, selecionadoId, tela, grupos };

  const recalcular = useCallback(() => {
    const minha = (rodada.current += 1);
    void (async () => {
      const atual = dados.current;
      if (atual.rotulos.length <= POUCOS && atual.grupos.length === 0) return;
      const [lng0, lat0] = atual.rotulos[0]!.centro;
      const D = 0.01;
      const projetar = (p: [number, number]) => controle.current?.projetar(p).catch(() => null) ?? null;
      const [o, a, b] = await Promise.all([projetar([lng0, lat0]), projetar([lng0 + D, lat0]), projetar([lng0, lat0 + D])]);
      // O mapa recusa a pergunta enquanto abre ou fecha: fica como está e a próxima parada confere de novo.
      if (minha !== rodada.current || !o || !a || !b) return;
      const naTela = (r: RotuloDeTalhao) => {
        const u = (r.centro[0] - lng0) / D;
        const v = (r.centro[1] - lat0) / D;
        return { rotulo: r, x: o[0] + u * (a[0] - o[0]) + v * (b[0] - o[0]), y: o[1] + u * (a[1] - o[1]) + v * (b[1] - o[1]), largura: larguraDoRotulo(r.texto) };
      };
      // Mapa afastado (poucos pontos por 0,01°) e talhões em grupos: um nome por grupo; o selecionado continua aparecendo.
      const escala = Math.hypot(a[0] - o[0], a[1] - o[1]);
      const longe = atual.grupos.length > 0 && escala < ESCALA_DOS_GRUPOS;
      const selecionado = atual.rotulos.find((r) => r.id === atual.selecionadoId);
      const base = longe ? atual.grupos : atual.rotulos;
      const emOrdem = longe ? (selecionado ? [selecionado, ...base] : base) : selecionado ? [selecionado, ...base.filter((r) => r !== selecionado)] : base;
      // Tamanho do talhão na tela: graus x pontos por grau (a escala de cada eixo sai das mesmas três perguntas).
      const porGrauX = Math.hypot(a[0] - o[0], a[1] - o[1]) / D;
      const porGrauY = Math.hypot(b[0] - o[0], b[1] - o[1]) / D;
      // O selecionado sempre aparece; os outros só se o nome cabe dentro do talhão.
      const cabem = emOrdem.filter((r) => r.id === atual.selecionadoId || !r.tamanho || cabeNoTalhao(larguraDoRotulo(r.texto), { largura: r.tamanho[0] * porGrauX, altura: r.tamanho[1] * porGrauY }));
      const novos = rotulosQueCabem(cabem.map(naTela), { largura: atual.tela.width, altura: atual.tela.height });
      setVisiveis((antes) => (antes.length === novos.length && antes.every((r, i) => r === novos[i]) ? antes : novos));
    })();
  }, [controle]);

  // Lista nova (talhão criado, porcentagem mudou) ou seleção nova: confere sem esperar a câmera.
  useEffect(recalcular, [recalcular, rotulos, selecionadoId, tela.width, tela.height]);

  if (rotulos.length <= POUCOS && grupos.length === 0) return { rotulos, recalcular };
  // Enquanto a primeira conta não chega (ou se o mapa ainda não respondeu), só o nome do talhão selecionado.
  if (visiveis === NENHUM) return { rotulos: rotulos.filter((r) => r.id === selecionadoId), recalcular };
  return { rotulos: visiveis, recalcular };
}
