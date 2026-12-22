import type { Maquina, Plano, Talhao } from '@talhio/shared';
import { useMemo } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLinhasDoTalhao } from '@/features/linhas';
import { useMaquinas } from '@/features/maquinas';
import { MapaDoTalhao, useTalhoes } from '@/features/talhoes';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { AutocompletarVarios, type OpcaoDeBusca } from '@/shared/components/Autocompletar';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { CampoDeData } from '@/shared/components/CampoDeData';
import { Icone } from '@/shared/components/Icone';
import { Opcoes } from '@/shared/components/Opcoes';
import { diaIso, somarDias } from '@/shared/lib/calendario';
import { hectares, siglaTalhao } from '@/shared/lib/format';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { Campo, Grupo } from '../components/Campo';
import { CampoDeCultura } from '../components/CampoDeCultura';
import { CampoDeNome } from '../components/CampoDeNome';
import { MaquinasDoPlano } from '../components/MaquinasDoPlano';
import { PlanoSalvo } from '../components/PlanoSalvo';
import { SeletorDeOperacao } from '../components/SeletorDeOperacao';
import { ValoresUsados } from '../components/ValoresUsados';
import { useCriarPlano } from '../hooks/useCriarPlano';
import { useFormularioDoPlano } from '../hooks/useFormularioDoPlano';
import { useOpcoesDoPlano } from '../hooks/useOpcoesDoPlano';
import { usePlano } from '../hooks/usePlano';
import { paraRepetir } from '../repetir';
import { nomeDaOperacao, PRODUTO } from '../textos';

/** Até quantos talhões a escolha é um botão por talhão; acima disso vira uma linha que abre a lista com busca. */
const TALHOES_EM_BOTOES = 6;
const TEXTOS_DOS_TALHOES = { titulo: 'Outros talhões do plano', buscar: 'Buscar talhão', escolher: 'Só neste talhão', varios: 'talhões' };
/** O plano pode começar até 90 dias atrás (o que o relatório acompanha) e até um ano à frente. */
const LIMITES_DA_DATA = (() => {
  const hoje = diaIso(new Date());
  return { hoje, minimo: somarDias(hoje, -90), maximo: somarDias(hoje, 365) };
})();
const TEXTOS_DA_VARIEDADE = { titulo: 'Variedade / híbrido', buscar: 'Buscar ou digitar a variedade', escolher: 'Escolher a variedade' };
const TEXTOS_DO_PRODUTO = { titulo: 'Produto', buscar: 'Buscar ou digitar o produto', escolher: 'Escolher o produto' };

export function PlanejarScreen() {
  // Com `planoId` a tela EDITA o plano já salvo (voltar do passo da escala), com tudo preenchido.
  // Com `repetirId` ela cria um plano NOVO, preenchido com os dados do outro.
  const { talhaoId, planoId, repetirId } = useLocalSearchParams<{ talhaoId: string; planoId?: string; repetirId?: string }>();
  const talhoes = useTalhoes();
  const maquinas = useMaquinas();
  const base = usePlano(planoId ?? repetirId ?? '');
  const talhao = talhoes.talhoes.find((t) => t.id === talhaoId);

  if (talhoes.carregando || maquinas.carregando || base.carregando) return <View style={styles.espera}><Carregando /></View>;
  const erro = talhoes.erro ?? maquinas.erro ?? base.erro;
  if (erro || !talhao) {
    const tentar = () => {
      talhoes.atualizar();
      maquinas.atualizar();
      if (planoId || repetirId) base.atualizar();
    };
    return (
      <View style={styles.espera}>
        <ErroComTentarDeNovo mensagem={erro?.message ?? 'Talhão não encontrado.'} aoTentar={erro ? tentar : () => router.back()} />
      </View>
    );
  }
  const modelo = !planoId && base.plano ? paraRepetir(base.plano, talhao.id, talhoes.talhoes, LIMITES_DA_DATA.hoje) : null;
  return <Formulario key={planoId ?? repetirId ?? 'novo'} talhao={talhao} outros={talhoes.talhoes.filter((t) => t.id !== talhao.id)} maquinas={maquinas.maquinas} plano={planoId ? base.plano : null} modelo={modelo} />;
}

/** `plano` = o plano salvo que está sendo editado; `modelo` = o que só preenche um plano novo. */
function Formulario({ talhao, outros, maquinas, plano, modelo }: { talhao: Talhao; outros: Talhao[]; maquinas: Maquina[]; plano: Plano | null; modelo: Plano | null }) {
  const { top, bottom } = useSafeAreaInsets();
  const form = useFormularioDoPlano(talhao.id, maquinas, [talhao, ...outros], plano ?? modelo);
  // O MESMO objeto enquanto a lista não muda: a folha de busca não refaz o filtro à toa.
  const opcoesDeTalhao = useMemo<OpcaoDeBusca[]>(() => outros.map((t) => ({ chave: t.id, rotulo: t.nome, outrosNomes: t.grupo ? [t.grupo] : undefined, detalhe: hectares(t.areaHa) })), [outros]);
  const linhas = useLinhasDoTalhao(talhao);
  const { criar, salvando, salvo, erro, recomecar } = useCriarPlano(plano?.id);
  const { opcoes, carregando: opcoesCarregando } = useOpcoesDoPlano();
  const produto = PRODUTO[form.operacao];
  const plantio = form.operacao === 'plantio';
  // Pulverização escolhe entre os defensivos; plantio e adubação, entre os adubos.
  const defensivo = form.operacao === 'pulverizacao';
  const pedeCultura = plantio || form.operacao === 'colheita';

  const salvar = () => {
    const dados = form.conferir();
    if (dados) criar(dados);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.tela}>
      <CabecalhoTela voltar titulo={`${talhao.nome} · ${hectares(talhao.areaHa)}`} subtitulo={plano ? 'Passo 2 de 4 · Editando o plano salvo' : modelo ? 'Passo 2 de 4 · Confira o plano repetido' : 'Passo 2 de 4 · Planejar e enviar ao trator'} progresso={[true, true, false, false]} />
      <ScrollView contentContainerStyle={[styles.conteudo, { paddingTop: 16, paddingBottom: Math.max(bottom, 16) + 20 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

        <MapaDoTalhao talhao={talhao} altura={150} />

        {salvo ? (
          <>
            <PlanoSalvo plano={salvo} />
            <Pressable accessibilityRole="button" onPress={() => router.navigate({ pathname: '/escala-do-plano', params: { planoId: salvo.id } })} style={styles.botao}>
              <Text style={styles.botaoTexto}>Próximo: enviar a escala</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.setParams({ planoId: salvo.id })} style={styles.botaoSecundario}>
              <Text style={styles.botaoSecundarioTexto}>Editar este plano</Text>
            </Pressable>
            {plano ? null : (
              <Pressable accessibilityRole="button" onPress={recomecar} style={styles.botaoSecundario}>
                <Text style={styles.botaoSecundarioTexto}>Fazer outro plano para este talhão</Text>
              </Pressable>
            )}
          </>
        ) : (
          <>
            <View style={styles.secao}>
              <Text style={styles.tituloSecao}>1. Operação</Text>
              <SeletorDeOperacao valor={form.operacao} aoMudar={form.trocarOperacao} />
            </View>

            <View style={styles.cartao}>
              <Text style={styles.tituloSecao}>2. Dados {plantio ? 'do plantio' : `da ${nomeDaOperacao(form.operacao).toLowerCase()}`}</Text>

              <Pressable accessibilityRole="button" onPress={() => router.navigate({ pathname: '/linha-ab', params: { talhaoId: talhao.id, origem: 'plano' } })} style={styles.linhaAb}>
                <View style={styles.linhaAbTextos}>
                  <Text style={styles.linhaAbRotulo}>Linha AB</Text>
                  <Text style={styles.linhaAbValor} numberOfLines={1}>
                    {linhas.direcaoGraus === null
                      ? 'Sem linha neste talhão'
                      : linhas.tipo === 'curva'
                        ? `${linhas.nome ?? 'Linha curva'} · ${linhas.total} passadas`
                        : `${linhas.propria ? (linhas.nome ?? 'Linha do talhão') : 'Padrão da fazenda'} · ${Math.round(linhas.direcaoGraus)}°`}
                  </Text>
                </View>
                <Text style={styles.linhaAbAcao}>{linhas.direcaoGraus === null ? 'Criar' : 'Trocar'}</Text>
              </Pressable>

              {pedeCultura ? (
                <CampoDeCultura valor={form.cultura} aoEscolher={form.setCultura} obrigatoria={plantio} erro={form.falta('cultura') ? 'Escolha a cultura' : null} />
              ) : null}

              {plantio ? (
                <>
                  <CampoDeNome rotulo="Variedade / híbrido *" valor={form.textos.variedade} aoMudar={(v) => form.escrever('variedade', v.slice(0, 60))} nomes={opcoes.variedades} carregando={opcoesCarregando} erro={form.falta('variedade') ? 'Escolha a variedade' : null} textos={TEXTOS_DA_VARIEDADE} />
                  <View style={styles.dupla}>
                    <View style={styles.comUsados}>
                      <Campo rotulo="Sementes por ha *" sufixo="/ha" value={form.textos.sementesPorHa} onChangeText={(v) => form.escrever('sementesPorHa', v)} placeholder="65.000" keyboardType="decimal-pad" maxLength={10} erro={form.falta('sementesPorHa') ? 'Informe a taxa' : null} />
                      <ValoresUsados valores={opcoes.valores.sementesPorHa} atual={form.textos.sementesPorHa} unidade="sementes por hectare" aoEscolher={(v) => form.escrever('sementesPorHa', v)} />
                    </View>
                    <View style={styles.comUsados}>
                      <Campo rotulo="Espaçamento" sufixo="cm" value={form.textos.espacamentoCm} onChangeText={(v) => form.escrever('espacamentoCm', v)} placeholder="50" keyboardType="decimal-pad" maxLength={6} />
                      <ValoresUsados valores={opcoes.valores.espacamentoCm} atual={form.textos.espacamentoCm} unidade="centímetros" aoEscolher={(v) => form.escrever('espacamentoCm', v)} />
                    </View>
                  </View>
                </>
              ) : null}

              {form.operacao === 'preparo' ? (
                <View style={styles.comUsados}>
                  <Campo rotulo="Profundidade de trabalho" sufixo="cm" value={form.textos.profundidadeCm} onChangeText={(v) => form.escrever('profundidadeCm', v)} placeholder="20" keyboardType="decimal-pad" maxLength={5} />
                  <ValoresUsados valores={opcoes.valores.profundidadeCm} atual={form.textos.profundidadeCm} unidade="centímetros" aoEscolher={(v) => form.escrever('profundidadeCm', v)} />
                </View>
              ) : null}

              {produto ? (
                <>
                  <CampoDeNome rotulo={produto.rotulo} valor={form.textos.produto} aoMudar={(v) => form.escrever('produto', v.slice(0, 60))} nomes={defensivo ? opcoes.defensivos : opcoes.fertilizantes} carregando={opcoesCarregando} textos={{ ...TEXTOS_DO_PRODUTO, titulo: produto.rotulo, escolher: `Escolher (${produto.exemplo.replace('Ex.: ', 'ex.: ')})` }} />
                  <View style={styles.comUsados}>
                    <Campo rotulo="Dose" sufixo={produto.unidade} value={form.textos.doseProduto} onChangeText={(v) => form.escrever('doseProduto', v)} placeholder={produto.unidade === 'L/ha' ? '2,5' : '300'} keyboardType="decimal-pad" maxLength={8} />
                    <ValoresUsados valores={defensivo ? opcoes.valores.doseDefensivo : opcoes.valores.doseFertilizante} atual={form.textos.doseProduto} unidade={produto.unidade} aoEscolher={(v) => form.escrever('doseProduto', v)} />
                  </View>
                </>
              ) : null}

              <CampoDeData rotulo="Data de início *" titulo="Quando o plano começa" valor={form.dataInicio} aoEscolher={form.setDataInicio} minimo={LIMITES_DA_DATA.minimo} maximo={LIMITES_DA_DATA.maximo} />
              {form.dataInicio < LIMITES_DA_DATA.hoje ? <Text style={styles.dica}>Plano com início no passado: os dias já trabalhados desde essa data entram na conta do plano.</Text> : null}

              <Campo rotulo="Recado para o operador" variant="recado" value={form.textos.recado} onChangeText={(v) => form.escrever('recado', v)} placeholder="Ex.: começar pela cabeceira perto da estrada" maxLength={300} />
            </View>

            <View style={styles.cartao}>
              <View style={styles.secaoTitulos}>
                <Text style={styles.tituloSecao}>3. Máquinas que vão receber *</Text>
                <Text style={styles.dica}>
                  {form.maquinasQueServem.length > 0 ? 'Já marcamos as que servem para a operação e estão online. Você pode trocar.' : 'Escolha outra operação ou conecte uma máquina compatível.'}
                </Text>
              </View>
              {form.maquinasQueServem.length > 0 ? (
                <MaquinasDoPlano maquinas={form.maquinasQueServem} marcadas={form.marcadas} sugeridas={form.sugeridas} aoAlternar={form.alternarMaquina} />
              ) : (
                <Text style={styles.semMaquina}>Nenhuma máquina conectada serve para essa operação.</Text>
              )}
              {form.maquinasOcultas > 0 ? (
                <Text style={styles.dica}>
                  {form.maquinasOcultas} {form.maquinasOcultas === 1 ? 'máquina oculta' : 'máquinas ocultas'}: não {form.maquinasOcultas === 1 ? 'serve' : 'servem'} para {nomeDaOperacao(form.operacao).toLowerCase()}.
                </Text>
              ) : null}
              {form.falta('maquinaIds') ? <Text style={styles.erroCampo}>Escolha pelo menos uma máquina</Text> : null}
            </View>

            {outros.length > 0 ? (
              <View style={styles.secao}>
                <Text style={styles.tituloSecao}>Aplicar o mesmo plano também em</Text>
                {outros.length > TALHOES_EM_BOTOES ? (
                  // Fazenda com muitos talhões: uma linha que abre a lista com busca, em vez de um botão por talhão.
                  <AutocompletarVarios rotulo="" marcadas={form.outrosTalhoes} opcoes={opcoesDeTalhao} aoAlternar={form.alternarTalhao} textos={TEXTOS_DOS_TALHOES} />
                ) : (
                  <Opcoes opcoes={outros.map((t) => ({ valor: t.id, rotulo: siglaTalhao(t.nome) }))} marcadas={form.outrosTalhoes} aoEscolher={form.alternarTalhao} />
                )}
                {form.rota ? (
                  <Text style={styles.dica}>
                    Ordem com menos deslocamento: {form.rota.nomes.join(' → ')}. São {(form.rota.metros / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km em linha reta entre os centros dos talhões (não considera estrada nem porteira). O plano é salvo nessa ordem.
                  </Text>
                ) : null}
              </View>
            ) : null}

            {form.temErro || erro ? (
              <Text accessibilityRole="alert" style={styles.erro}>
                {erro?.message ?? 'Falta preencher os campos marcados antes de salvar.'}
              </Text>
            ) : null}

            <Pressable accessibilityRole="button" disabled={salvando} onPress={salvar} style={[styles.botao, salvando && styles.botaoEsperando]}>
              <Icone nome="confere" cor={cores.sobreMilho} tamanho={18} espessura={2.2} />
              <Text style={styles.botaoTexto}>{salvando ? 'Salvando...' : plano ? 'Salvar alterações' : 'Salvar plano'}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  espera: { flex: 1, backgroundColor: cores.fundo, justifyContent: 'center' },
  conteudo: { paddingHorizontal: MARGEM_TELA, gap: 16 },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  voltar: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  titulos: { flex: 1, gap: 1 },
  passo: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.textoSuave },
  titulo: { fontFamily: fontes.titulo, fontSize: 22, lineHeight: 25, color: cores.texto },
  progresso: { flexDirection: 'row', gap: 6 },
  traco: { flex: 1, height: 4, borderRadius: 2, backgroundColor: cores.alca },
  tracoFeito: { backgroundColor: cores.primario },
  secao: { gap: 8 },
  secaoTitulos: { gap: 4 },
  tituloSecao: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 20, paddingVertical: 18, paddingHorizontal: 16, gap: 16 },
  linhaAb: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 22, backgroundColor: cores.fundo, minHeight: 56 },
  linhaAbTextos: { flex: 1, gap: 1 },
  linhaAbRotulo: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.textoSuave },
  linhaAbValor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  linhaAbAcao: { fontFamily: fontes.semi, fontSize: 13, color: cores.primario },
  dupla: { flexDirection: 'row', gap: 12 },
  // Campo com os valores já usados logo embaixo.
  comUsados: { flex: 1, gap: 8 },
  dica: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoSuave },
  semMaquina: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio, backgroundColor: cores.fundo, borderRadius: 22, padding: 12, overflow: 'hidden' },
  erroCampo: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.perigo },
  erro: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.perigoTexto, backgroundColor: cores.perigoFundo, borderWidth: 1, borderColor: cores.perigoBorda, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, overflow: 'hidden' },
  botao: { height: 56, borderRadius: 999, backgroundColor: cores.milho, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  botaoEsperando: { opacity: 0.6 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.sobreMilho },
  botaoSecundario: { height: 48, alignItems: 'center', justifyContent: 'center' },
  botaoSecundarioTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.primario },
});
