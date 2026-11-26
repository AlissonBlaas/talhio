import type { ResultadoImportacao } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

/**
 * Os talhões do arquivo que ficaram de fora e por quê (hoje: contorno que cruza a si mesmo). Sem isso a pessoa conta
 * os talhões no mapa e não entende por que falta um. Não desenha nada quando todos entraram.
 */
export function TalhoesRecusados({ recusados }: { recusados: ResultadoImportacao['recusados'] }) {
  if (!recusados?.length) return null;
  return (
    <View style={styles.caixa}>
      <Text style={styles.titulo}>
        {recusados.length === 1 ? '1 talhão ficou de fora' : `${recusados.length} talhões ficaram de fora`}
      </Text>
      {recusados.slice(0, 8).map((r) => (
        <Text key={r.nome} style={styles.nome} numberOfLines={1}>
          {r.nome}
        </Text>
      ))}
      {recusados.length > 8 ? <Text style={styles.texto}>e mais {recusados.length - 8}.</Text> : null}
      <Text style={styles.texto}>{recusados[0]!.motivo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caixa: { padding: 14, borderRadius: 20, gap: 4, backgroundColor: cores.perigoFundo },
  titulo: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.aviso },
  nome: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.texto },
});
