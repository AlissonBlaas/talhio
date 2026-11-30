import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useWindowDimensions } from 'react-native';

import type { MapaControle, RotuloDeTalhao } from '@/mapa-motor';

import { larguraDoRotulo, rotulosQueCabem } from '../rotulos';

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
export function useRotulosQueCabem(controle: RefObject<MapaControle | null>, rotulos: RotuloDeTalhao[], selecionadoId: string | null) {
  const tela = useWindowDimensions();
  const [visiveis, setVisiveis] = useState<RotuloDeTalhao[]>(NENHUM);
  const rodada = useRef(0);
  const dados = useRef({ rotulos, selecionadoId, tela });
  dados.current = { rotulos, selecionadoId, tela };

  const recalcular = useCallback(() => {
    const minha = (rodada.current += 1);
    void (async () => {
      const atual = dados.current;
      if (atual.rotulos.length <= POUCOS) return;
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
      const selecionado = atual.rotulos.find((r) => r.id === atual.selecionadoId);
      const emOrdem = selecionado ? [selecionado, ...atual.rotulos.filter((r) => r !== selecionado)] : atual.rotulos;
      const novos = rotulosQueCabem(emOrdem.map(naTela), { largura: atual.tela.width, altura: atual.tela.height });
      setVisiveis((antes) => (antes.length === novos.length && antes.every((r, i) => r === novos[i]) ? antes : novos));
    })();
  }, [controle]);

  // Lista nova (talhão criado, porcentagem mudou) ou seleção nova: confere sem esperar a câmera.
  useEffect(recalcular, [recalcular, rotulos, selecionadoId, tela.width, tela.height]);

  if (rotulos.length <= POUCOS) return { rotulos, recalcular };
  // Enquanto a primeira conta não chega (ou se o mapa ainda não respondeu), só o nome do talhão selecionado.
  if (visiveis === NENHUM) return { rotulos: rotulos.filter((r) => r.id === selecionadoId), recalcular };
  return { rotulos: visiveis, recalcular };
}
