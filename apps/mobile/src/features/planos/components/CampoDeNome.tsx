import type { OpcoesDoPlano } from '@talhio/shared';
import { useCallback, useMemo } from 'react';

import { Autocompletar, type OpcaoDeBusca } from '@/shared/components/Autocompletar';

type Props = {
  rotulo: string;
  /** O nome escolhido; vazio = nenhum. */
  valor: string;
  aoMudar: (nome: string) => void;
  /** Os nomes para escolher: o cadastro da John Deere primeiro, depois o que a fazenda já usou. */
  nomes: OpcoesDoPlano['variedades'];
  carregando: boolean;
  erro?: string | null;
  textos: { titulo: string; buscar: string; escolher: string };
};

/**
 * Variedade ou produto do plano, ESCOLHIDO de uma lista (cadastro da John Deere + o que a fazenda já usou) em vez de
 * digitado a cada plano: o nome sai sempre escrito igual, e igual ao do cadastro é o que vai como dado ao monitor.
 * Nome que ainda não existe é digitado uma vez na busca ("Usar …") e passa a aparecer na lista.
 */
export function CampoDeNome({ rotulo, valor, aoMudar, nomes, carregando, erro, textos }: Props) {
  // O MESMO objeto enquanto a lista não muda: a folha não refaz o filtro à toa.
  const opcoes = useMemo<OpcaoDeBusca[]>(() => nomes.map((n) => ({ chave: n.nome, rotulo: n.nome, detalhe: n.doCadastro ? 'cadastro John Deere' : 'já usado' })), [nomes]);
  const escolher = useCallback((opcao: OpcaoDeBusca | null) => aoMudar(opcao?.rotulo ?? ''), [aoMudar]);
  return <Autocompletar rotulo={rotulo} valor={valor.trim() || null} opcoes={opcoes} aoEscolher={escolher} aoCriar={aoMudar} estado={carregando ? 'carregando' : 'pronto'} erro={erro} textos={textos} />;
}
