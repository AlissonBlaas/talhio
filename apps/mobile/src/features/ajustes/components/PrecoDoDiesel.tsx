import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useAjustes } from '../hooks/useAjustes';

const comVirgula = (v: number) => v.toFixed(2).replace('.', ',');

/**
 * Preço do litro de diesel da fazenda. É o que transforma os litros dos relatórios em reais (custo do diesel, custo
 * por hectare e quanto custou a marcha lenta). Só o administrador altera; os demais só veem. Sem props.
 */
export function PrecoDoDiesel() {
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { ajustes, carregando, erro, mudar, salvando, erroAoSalvar } = useAjustes();
  const atual = ajustes?.precoDoDiesel ?? null;
  const [texto, setTexto] = useState('');
  // O campo começa com o preço gravado e volta a ele depois de salvar.
  useEffect(() => setTexto(atual === null ? '' : comVirgula(atual)), [atual]);

  const digitado = texto.trim() === '' ? null : Number(texto.replace(',', '.'));
  const valido = digitado === null || (Number.isFinite(digitado) && digitado >= 1 && digitado <= 30);
  const mudou = valido && digitado !== atual;

  if (carregando) return <Text style={styles.apoio}>Carregando…</Text>;
  if (erro) return <Text style={[styles.apoio, styles.erro]}>Não consegui ler o preço do diesel. Atualize o aplicativo e tente de novo.</Text>;

  return (
    <View style={styles.cartao}>
      <View style={styles.topo}>
        <Text style={styles.rotulo}>Preço do diesel</Text>
        {admin ? (
          <View style={styles.campo}>
            <Text style={styles.unidade}>R$</Text>
            <TextInput accessibilityLabel="Preço do litro de diesel em reais" value={texto} onChangeText={setTexto} placeholder="0,00" placeholderTextColor={cores.textoSuave} keyboardType="decimal-pad" maxLength={5} style={styles.entrada} />
            <Text style={styles.unidade}>por litro</Text>
          </View>
        ) : (
          <Text style={styles.valor}>{atual === null ? 'Não informado' : `R$ ${comVirgula(atual)} por litro`}</Text>
        )}
      </View>
      <Text style={[styles.apoio, !valido && styles.erro]}>
        {!valido
          ? 'Informe o preço de um litro, em reais (entre 1 e 30).'
          : atual === null
            ? 'Com o preço, os relatórios mostram o custo do diesel, o custo por hectare e quanto custou a máquina ligada e parada.'
            : 'Usado nos relatórios para mostrar o custo do diesel em reais.'}
      </Text>
      {erroAoSalvar ? <Text style={[styles.apoio, styles.erro]}>Não deu para salvar. Tente de novo.</Text> : null}
      {admin && mudou ? (
        <Pressable accessibilityRole="button" disabled={salvando} onPress={() => mudar({ precoDoDiesel: digitado })} style={styles.salvar}>
          <Text style={styles.salvarTexto}>{salvando ? 'Salvando…' : digitado === null ? 'Remover preço' : 'Salvar preço'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, gap: 8 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rotulo: { fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  valor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  campo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entrada: { minWidth: 72, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 14, textAlign: 'right', fontFamily: fontes.semi, fontSize: 15, color: cores.texto, backgroundColor: cores.fundo },
  unidade: { fontFamily: fontes.semi, fontSize: 14, color: cores.textoMedio },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  erro: { color: cores.aviso },
  salvar: { alignSelf: 'flex-end', minHeight: 44, borderRadius: 22, paddingHorizontal: 18, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  salvarTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.sobreMilho },
});
