import type { Maquina } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useDefinirLargura } from '../hooks/useDefinirLargura';

const comVirgula = (v: number) => String(v).replace('.', ',');

/**
 * A largura do implemento, no painel que abre ao tocar na máquina no mapa: sem ela a máquina não tem hectares, então
 * o aviso e o campo ficam à mão, antes de entrar nos detalhes. Com largura informada vira uma linha discreta, que o
 * administrador troca ali mesmo (trocou de implemento, troca a largura). Monte com `key={maquina.id}`: o que está
 * digitado é de UMA máquina.
 */
export function LarguraNoMapa({ maquina }: { maquina: Maquina }) {
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { definir, salvando, erro } = useDefinirLargura(maquina.id);
  const atual = maquina.larguraImplementoM;
  const [texto, setTexto] = useState(atual === null ? '' : comVirgula(atual));

  const digitado = texto.trim() === '' ? null : Number(texto.replace(',', '.'));
  const valido = digitado === null || (Number.isFinite(digitado) && digitado >= 0.5 && digitado <= 60);
  const mudou = valido && digitado !== atual;
  const falta = atual === null;

  if (!admin && !falta) return null;

  return (
    <View style={[styles.caixa, falta && styles.caixaAviso]}>
      <View style={styles.linha}>
        <View style={styles.textos}>
          <Text style={[styles.titulo, falta && styles.tituloAviso]}>{falta ? 'Largura do implemento não definida' : 'Largura do implemento'}</Text>
          {falta ? <Text style={styles.apoio}>{admin ? 'Sem ela, esta máquina fica sem hectares.' : 'Sem ela, esta máquina fica sem hectares. Peça ao administrador para informar.'}</Text> : null}
        </View>
        {admin ? (
          <View style={styles.campo}>
            <TextInput
              accessibilityLabel={`Largura do implemento de ${maquina.nome}, em metros`}
              value={texto}
              onChangeText={setTexto}
              placeholder="0,0"
              placeholderTextColor={cores.textoSuave}
              keyboardType="decimal-pad"
              returnKeyType="done"
              maxLength={5}
              style={[styles.entrada, !valido && styles.entradaErrada]}
            />
            <Text style={styles.unidade}>m</Text>
          </View>
        ) : null}
      </View>
      {!valido ? <Text style={styles.erro}>Use um valor entre 0,5 e 60 metros.</Text> : null}
      {erro ? <Text style={styles.erro}>Não deu para salvar. Tente de novo.</Text> : null}
      {admin && mudou ? (
        <Pressable accessibilityRole="button" disabled={salvando} onPress={() => definir(digitado)} style={[styles.salvar, salvando && styles.salvando]}>
          <Text style={styles.salvarTexto}>{salvando ? 'Salvando…' : digitado === null ? 'Remover largura' : 'Salvar largura'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  caixa: { gap: 8, paddingVertical: 4 },
  caixaAviso: { padding: 14, borderRadius: 20, backgroundColor: cores.perigoFundo },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  textos: { flex: 1, gap: 2 },
  titulo: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 18, color: cores.textoMedio },
  tituloAviso: { fontFamily: fontes.semi, color: cores.aviso },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.texto },
  campo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entrada: { minWidth: 72, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 14, textAlign: 'right', fontFamily: fontes.semi, fontSize: 15, color: cores.texto, backgroundColor: cores.cartao },
  entradaErrada: { borderColor: cores.aviso },
  unidade: { fontFamily: fontes.semi, fontSize: 14, color: cores.textoMedio },
  erro: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.aviso },
  salvar: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  salvando: { opacity: 0.6 },
  salvarTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.sobreMilho },
});
