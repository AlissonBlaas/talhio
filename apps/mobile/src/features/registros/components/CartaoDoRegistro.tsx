import { NOME_DA_CATEGORIA, tipoDoRegistro, type RegistroDeCampo } from '@talhio/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { assinatura } from '../textos';
import { FotoDoRegistro } from './FotoDoRegistro';

/** Um registro de campo: o que foi, a observação como a pessoa escreveu, e quem, quando e onde. `children` = as ações. */
export function CartaoDoRegistro({ registro, children, variant = 'cheio' }: { registro: RegistroDeCampo; children?: ReactNode; variant?: 'cheio' | 'compacto' }) {
  // No mapa: foto pequena ao lado do texto (até 3 linhas), para o registro não cobrir o que está sendo olhado.
  if (variant === 'compacto') {
    return (
      <View style={[styles.cartao, styles.cartaoCompacto]}>
        {registro.temFoto ? <FotoDoRegistro registroId={registro.id} qtd={registro.qtdFotos ?? 1} compacta /> : null}
        <View style={styles.compactoTexto}>
          <Text style={styles.categoria} numberOfLines={1}>{NOME_DA_CATEGORIA[tipoDoRegistro(registro)]}</Text>
          <Text style={styles.texto} numberOfLines={3}>{registro.texto}</Text>
          <Text style={styles.assinatura} numberOfLines={1}>{assinatura(registro)}</Text>
        </View>
        {children}
      </View>
    );
  }
  return (
    <View style={styles.cartao}>
      <Text style={styles.categoria}>{NOME_DA_CATEGORIA[tipoDoRegistro(registro)]}</Text>
      <Text style={styles.texto}>{registro.texto}</Text>
      {registro.temFoto ? <FotoDoRegistro registroId={registro.id} qtd={registro.qtdFotos ?? 1} /> : null}
      <Text style={styles.assinatura}>{assinatura(registro)}</Text>
      {children ? <View style={styles.acoes}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, padding: 18, gap: 6 },
  categoria: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.texto },
  assinatura: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  cartaoCompacto: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12, borderRadius: 20 },
  compactoTexto: { flex: 1, gap: 2, minWidth: 0 },
  acoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
});
