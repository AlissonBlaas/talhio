import { centroDoPoligono, NovoPlanoSchema, ordemComMenosDeslocamento, type Cultura, type Maquina, type NovoPlano, type OperacaoDoPlano, type Plano, type Talhao } from '@talhio/shared';
import { useState } from 'react';

import { conexaoDe, lerNumero, MAQUINA_DA_OPERACAO, proximosDias } from '../textos';

type Textos = { variedade: string; sementesPorHa: string; espacamentoCm: string; produto: string; doseProduto: string; profundidadeCm: string; recado: string };
const VAZIO: Textos = { variedade: '', sementesPorHa: '', espacamentoCm: '', produto: '', doseProduto: '', profundidadeCm: '', recado: '' };
const comoTexto = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));
/** Os campos de texto do formulário preenchidos com o que o plano salvo tem (voltar e editar). */
const textosDoPlano = (p: Plano): Textos => ({ variedade: p.variedade ?? '', sementesPorHa: comoTexto(p.sementesPorHa), espacamentoCm: comoTexto(p.espacamentoCm), produto: p.produto ?? '', doseProduto: comoTexto(p.doseProduto), profundidadeCm: comoTexto(p.profundidadeCm ?? null), recado: p.recado ?? '' });

/**
 * Tudo que o formulário do plano decide: quais máquinas servem para a operação, quais já vêm
 * marcadas, o que falta preencher e os dados prontos para salvar.
 */
export function useFormularioDoPlano(talhaoId: string, maquinas: Maquina[], talhoes: Talhao[] = [], inicial: Plano | null = null) {
  const [operacao, setOperacao] = useState<OperacaoDoPlano>(inicial?.operacao ?? 'plantio');
  /** A cultura escolhida da lista: o nome mostrado e, se veio do cadastro da John Deere, o nome técnico de lá. */
  const [cultura, setCultura] = useState<Cultura | null>(inicial?.cultura ? { rotulo: inicial.cultura, nome: inicial.culturaDeere ?? null, ativa: false } : null);
  const [textos, setTextos] = useState<Textos>(() => (inicial ? textosDoPlano(inicial) : VAZIO));
  const [dataInicio, setDataInicio] = useState(() => inicial?.dataInicio ?? proximosDias(1)[0]!.valor);
  const [outrosTalhoes, setOutrosTalhoes] = useState<string[]>(() => inicial?.talhoes.map((t) => t.id).filter((id) => id !== talhaoId) ?? []);
  /** Nulo = a pessoa ainda não mexeu: valem as sugeridas. */
  const [escolhidas, setEscolhidas] = useState<string[] | null>(() => inicial?.maquinas.map((m) => m.id) ?? null);
  const [tentou, setTentou] = useState(false);

  const servem = maquinas.filter((m) => m.tipo === MAQUINA_DA_OPERACAO[operacao]);
  // Sugerida: serve para a operação e está online agora. Sem internet não recebe plano.
  const sugeridas = servem.filter((m) => conexaoDe(m) === 'online').map((m) => m.id);
  const marcadas = (escolhidas ?? sugeridas).filter((id) => servem.some((m) => m.id === id && conexaoDe(m) !== 'sem-internet'));

  // Os talhões do plano na ordem que soma menos deslocamento em linha reta, saindo do principal. Só quando são 3 ou
  // mais (com 2 não há o que ordenar) e todos têm contorno.
  const doPlano = [talhaoId, ...outrosTalhoes].map((id) => talhoes.find((t) => t.id === id));
  const rota = doPlano.length >= 3 && doPlano.every((t) => t !== undefined) ? ordemComMenosDeslocamento(doPlano.map((t) => ({ talhao: t!, posicao: centroDoPoligono(t!.contorno) }))) : null;

  const dados: NovoPlano = {
    talhaoIds: rota ? rota.ordem.map((p) => p.talhao.id) : [talhaoId, ...outrosTalhoes],
    operacao,
    cultura: cultura?.rotulo ?? null,
    culturaDeere: cultura?.nome ?? null,
    variedade: textos.variedade.trim() || null,
    sementesPorHa: lerNumero(textos.sementesPorHa),
    espacamentoCm: lerNumero(textos.espacamentoCm),
    produto: textos.produto.trim() || null,
    doseProduto: lerNumero(textos.doseProduto),
    // Só o preparo do solo tem profundidade; o que ficou digitado de outra operação não vai.
    profundidadeCm: operacao === 'preparo' ? lerNumero(textos.profundidadeCm) : null,
    dataInicio,
    recado: textos.recado.trim() || null,
    maquinaIds: marcadas,
  };
  const validacao = NovoPlanoSchema.safeParse(dados);
  const faltando = validacao.success ? [] : validacao.error.issues.map((i) => String(i.path[0]));
  const alternar = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);

  return {
    operacao,
    trocarOperacao: (nova: OperacaoDoPlano) => {
      setOperacao(nova);
      // Outra operação, outras máquinas: voltam as sugeridas.
      setEscolhidas(null);
    },
    cultura: cultura?.rotulo ?? null,
    setCultura,
    textos,
    escrever: (campo: keyof Textos, valor: string) => setTextos((atual) => ({ ...atual, [campo]: valor })),
    dataInicio,
    setDataInicio,
    outrosTalhoes,
    /** Ordem dos talhões do plano com menos deslocamento (nulo com menos de 3 talhões). */
    rota: rota ? { nomes: rota.ordem.map((p) => p.talhao.nome), metros: rota.metros } : null,
    alternarTalhao: (id: string) => setOutrosTalhoes((atual) => alternar(atual, id)),
    maquinasQueServem: servem,
    maquinasOcultas: maquinas.length - servem.length,
    sugeridas,
    marcadas,
    alternarMaquina: (id: string) => setEscolhidas(alternar(marcadas, id)),
    /** true quando o campo é obrigatório, está vazio e a pessoa já tentou salvar. */
    falta: (campo: string) => tentou && faltando.includes(campo),
    temErro: tentou && faltando.length > 0,
    /** Devolve os dados prontos, ou nulo (e passa a mostrar o que falta). */
    conferir: () => {
      setTentou(true);
      return validacao.success ? dados : null;
    },
  };
}
