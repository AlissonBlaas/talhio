import { NOME_DA_OPERACAO_DO_IMPLEMENTO, type Implemento } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Carregando, ErroComTentarDeNovo, Vazio } from '@/shared/components/estado-tela';
import { cores, fontes } from '@/shared/theme/tokens';

import { useImplementos, useMudarImplementos } from '../hooks/useImplementos';

const comVirgula = (v: number) => String(v).replace('.', ',');

/**
 * Os implementos da fazenda (os da John Deere já chegam sozinhos) para conferir e informar a largura de cada um, de
 * uma vez. Cada linha salva a sua. Usado no onboarding; depois é a aba Implementos, em Máquinas.
 */
export function PassoImplementos() {
  const { implementos, carregando, erro, atualizar } = useImplementos();
  if (carregando) return <Carregando />;
  if (erro) return <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />;
  if (implementos.length === 0) return <Vazio>Nenhum implemento ainda. Os da John Deere chegam sozinhos em alguns minutos; os outros você cadastra na aba Implementos, em Máquinas.</Vazio>;
  return (
    <View style={styles.lista}>
      {implementos.map((implemento) => (
        <LinhaDoImplemento key={`${implemento.id}-${implemento.larguraM ?? ''}`} implemento={implemento} />
      ))}
    </View>
  );
}

function LinhaDoImplemento({ implemento }: { implemento: Implemento }) {
  const mudar = useMudarImplementos();
  const atual = implemento.larguraM;
  const [texto, setTexto] = useState(atual === null ? '' : comVirgula(atual));
  const digitado = texto.trim() === '' ? null : Number(texto.replace(',', '.'));
  const valido = digitado === null || (Number.isFinite(digitado) && digitado >= 0.5 && digitado <= 60);
  const mudou = valido && digitado !== atual;

  return (
    <View style={styles.item}>
      <View style={styles.topo}>
        <View style={styles.textos}>
          <Text style={styles.nome} numberOfLines={1}>{implemento.nome}</Text>
          <Text style={styles.operacao} numberOfLines={1}>{NOME_DA_OPERACAO_DO_IMPLEMENTO[implemento.operacao]}</Text>
        </View>
        <View style={styles.campo}>
          <TextInput accessibilityLabel={`Largura de ${implemento.nome} em metros`} value={texto} onChangeText={setTexto} placeholder="—" placeholderTextColor={cores.textoSuave} keyboardType="decimal-pad" maxLength={5} style={styles.entrada} />
          <Text style={styles.unidade}>m</Text>
        </View>
      </View>
      {!valido ? <Text style={styles.erro}>Use um valor entre 0,5 e 60 metros.</Text> : atual === null ? <Text style={styles.apoio}>Sem largura: o hectare sai por 12 m.</Text> : null}
      {mudar.erro ? <Text style={styles.erro}>Não deu para salvar. Tente de novo.</Text> : null}
      {mudou ? (
        <Pressable accessibilityRole="button" disabled={mudar.ocupado} onPress={() => mudar.salvar({ id: implemento.id, dados: { nome: implemento.nome, operacao: implemento.operacao, larguraM: digitado } })} style={styles.salvar}>
          <Text style={styles.salvarTexto}>{mudar.ocupado ? 'Salvando…' : digitado === null ? 'Remover largura' : 'Salvar largura'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lista: { gap: 6 },
  item: { paddingTop: 10, gap: 6 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  textos: { flex: 1, gap: 2, minWidth: 0 },
  nome: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  operacao: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.textoSuave },
  campo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entrada: { width: 76, height: 44, borderRadius: 14, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, textAlign: 'center', fontFamily: fontes.semi, fontSize: 16, color: cores.texto },
  unidade: { fontFamily: fontes.medio, fontSize: 14, color: cores.textoMedio },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  erro: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 18, color: cores.perigoTexto },
  salvar: { minHeight: 44, borderRadius: 22, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  salvarTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.sobreMilho },
});
