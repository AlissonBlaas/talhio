import type { Cultura } from '@talhio/shared';
import { useCallback, useMemo } from 'react';

import { Autocompletar, type OpcaoDeBusca } from '@/shared/components/Autocompletar';

import { useCulturas } from '../hooks/useCulturas';

type Props = {
  /** O nome mostrado da cultura escolhida; nulo = nenhuma. */
  valor: string | null;
  aoEscolher: (cultura: Cultura | null) => void;
  obrigatoria?: boolean;
  erro?: string | null;
};

const TEXTOS = { titulo: 'Cultura', buscar: 'Buscar cultura', escolher: 'Escolher a cultura' };

/** A cultura do plano, escolhida da lista da John Deere (ou da lista curta do Talhio, se a de lá não abrir). */
export function CampoDeCultura({ valor, aoEscolher, obrigatoria = false, erro }: Props) {
  const { culturas, carregando, tentarDeNovo } = useCulturas();
  // O MESMO objeto enquanto a lista não muda: a folha não refaz o filtro à toa.
  const opcoes = useMemo<OpcaoDeBusca[]>(
    () => culturas.map((c) => ({ chave: c.nome ?? c.rotulo, rotulo: c.rotulo, outrosNomes: c.nome ? [c.nome] : undefined, detalhe: c.ativa ? 'em uso na fazenda' : undefined })),
    [culturas],
  );
  const escolher = useCallback((opcao: OpcaoDeBusca | null) => aoEscolher(opcao ? (culturas.find((c) => (c.nome ?? c.rotulo) === opcao.chave) ?? null) : null), [aoEscolher, culturas]);
  return <Autocompletar rotulo={obrigatoria ? 'Cultura *' : 'Cultura'} valor={valor} opcoes={opcoes} aoEscolher={escolher} estado={carregando ? 'carregando' : 'pronto'} aoTentarDeNovo={tentarDeNovo} erro={erro} textos={TEXTOS} />;
}
