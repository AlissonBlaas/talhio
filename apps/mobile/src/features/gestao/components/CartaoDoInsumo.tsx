import { NOME_DO_GRUPO, type InsumoDoEstoque } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { diaCurto, emFalta, quantidade, reais, reaisComCentavos } from '../textos';

/** Um insumo do estoque: saldo, o que os planos ainda vão tirar e, ao abrir, as compras e as últimas saídas. */
/** `aoComprar`, `aoEditar` e `aoCorrigirCompra` só para o administrador (sem eles, os botões não aparecem). */
type Props = { insumo: InsumoDoEstoque; aoComprar?: () => void; aoEditar?: () => void; aoCorrigirCompra?: (compraId: string) => void };

export function CartaoDoInsumo({ insumo, aoComprar, aoEditar, aoCorrigirCompra }: Props) {
  const [aberto, setAberto] = useState(false);
  const falta = emFalta(insumo);
  const semCompra = insumo.saldo === null;
  const depois = insumo.saldo === null ? null : insumo.saldo - insumo.previsto;
  // Todas as compras (para corrigir qualquer uma) e as 8 saídas mais recentes.
  const entradas = insumo.movimentos.filter((m) => m.tipo === 'entrada');
  const movimentos = [...entradas, ...insumo.movimentos.filter((m) => m.tipo === 'saida').slice(0, 8)].sort((a, b) => b.dia.localeCompare(a.dia));
  return (
    <View style={[styles.cartao, falta && styles.cartaoFalta]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberto }} onPress={() => setAberto((a) => !a)} style={styles.topo}>
        <View style={styles.textos}>
          <Text style={styles.nome}>{insumo.nome}</Text>
          <Text style={styles.grupo}>
            {NOME_DO_GRUPO[insumo.grupo]}
            {insumo.precoMedio !== null ? ` · preço médio ${reaisComCentavos(insumo.precoMedio)}/${insumo.unidade}` : ''}
          </Text>
        </View>
        <View style={styles.saldoCaixa}>
          <Text style={[styles.saldo, falta && styles.saldoFalta]}>{insumo.saldo === null ? '—' : quantidade(insumo.saldo, insumo.unidade)}</Text>
          <Text style={styles.saldoRotulo}>{semCompra ? 'sem compra lançada' : 'em estoque'}</Text>
        </View>
      </Pressable>
      <Text style={styles.linha}>
        Usado na safra: {quantidade(insumo.usadoNaSafra, insumo.unidade)}
        {insumo.precoMedio !== null && insumo.usadoNaSafra ? ` (${reais(insumo.usadoNaSafra * insumo.precoMedio)})` : ''}
      </Text>
      {insumo.estimadoNaSafra ? <Text style={styles.estimado}>≈ {quantidade(insumo.estimadoNaSafra, insumo.unidade)} disso é estimado pelo plano (dose × área já feita)</Text> : null}
      {insumo.previsto ? (
        <Text style={[styles.linha, depois !== null && depois < 0 && styles.alerta]}>
          Ainda planejado: {quantidade(insumo.previsto, insumo.unidade)}
          {depois === null ? '' : depois < 0 ? ` · faltam ${quantidade(-depois, insumo.unidade)}` : ` · sobram ${quantidade(depois, insumo.unidade)}`}
        </Text>
      ) : null}
      {insumo.grupo === 'semente' && insumo.sementesPorUnidade === null ? (
        <Text style={styles.semCompra}>O plano diz sementes por hectare. Informe quantas sementes vêm em cada {insumo.unidade} (na compra) para o Talhio dar baixa.</Text>
      ) : null}
      {insumo.semConversao ? (
        <Text style={[styles.linha, styles.alerta]}>
          O plano dá a dose em {insumo.unidadeDaDose ?? 'outra unidade'} e o estoque está em {insumo.unidade}. Diga quantos {insumo.unidadeDaDose ?? ''} há em cada {insumo.unidade} (em Editar) para o plano dar baixa.
        </Text>
      ) : null}
      {semCompra ? <Text style={styles.semCompra}>Sem compra lançada, o Talhio não calcula saldo nem avisa quando vai faltar. Registre a compra para acompanhar.</Text> : null}
      {insumo.minimo !== null && insumo.saldo !== null && insumo.saldo < insumo.minimo ? <Text style={[styles.linha, styles.alerta]}>Abaixo do mínimo ({quantidade(insumo.minimo, insumo.unidade)})</Text> : null}
      {aberto ? (
        <View style={styles.movimentos}>
          {movimentos.map((m) => (
            <Pressable
              key={m.id}
              accessibilityRole={m.tipo === 'entrada' && aoCorrigirCompra ? 'button' : undefined}
              accessibilityHint={m.tipo === 'entrada' && aoCorrigirCompra ? 'Corrigir ou apagar esta compra' : undefined}
              disabled={!(m.tipo === 'entrada' && aoCorrigirCompra)}
              onPress={() => aoCorrigirCompra?.(m.id)}
              style={[styles.movimento, m.tipo === 'entrada' && aoCorrigirCompra ? styles.movimentoToque : null]}
            >
              <Text style={styles.movDia}>{diaCurto(m.dia)}</Text>
              <Text style={styles.movTexto} numberOfLines={2}>
                {m.descricao}
                {m.estimado ? <Text style={styles.estimadoMov}> · estimado pelo plano</Text> : m.automatica ? <Text style={styles.auto}> · baixa automática</Text> : null}
              </Text>
              <Text style={[styles.movQtd, m.tipo === 'entrada' ? styles.entrada : null]}>
                {m.tipo === 'entrada' ? '+' : '−'}
                {m.estimado ? '≈' : ''}
                {quantidade(m.quantidade, insumo.unidade)}
              </Text>
            </Pressable>
          ))}
          {entradas.length && aoCorrigirCompra ? <Text style={styles.semCompra}>Toque numa compra para corrigir ou apagar.</Text> : null}
        </View>
      ) : null}
      <View style={styles.acoes}>
        <Pressable accessibilityRole="button" onPress={() => setAberto((a) => !a)} style={styles.acao}>
          <Text style={styles.acaoTexto}>{aberto ? 'Esconder movimentos' : 'Ver movimentos'}</Text>
        </Pressable>
        {aoComprar ? (
          <Pressable accessibilityRole="button" onPress={aoComprar} style={styles.acao}>
            <Text style={styles.acaoTexto}>Registrar compra</Text>
          </Pressable>
        ) : null}
        {aoEditar ? (
          <Pressable accessibilityRole="button" onPress={aoEditar} style={styles.acao}>
            <Text style={styles.acaoTexto}>Editar</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 22, padding: 16, gap: 4 },
  cartaoFalta: { borderColor: cores.perigoBorda, backgroundColor: cores.perigoFundo },
  topo: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 44 },
  textos: { flex: 1, gap: 2 },
  nome: { fontFamily: fontes.titulo, fontSize: 17, lineHeight: 22, color: cores.texto },
  grupo: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  saldoCaixa: { alignItems: 'flex-end' },
  saldo: { fontFamily: fontes.titulo, fontSize: 20, color: cores.texto },
  saldoFalta: { color: cores.perigoTexto },
  saldoRotulo: { fontFamily: fontes.regular, fontSize: 12, color: cores.textoSuave },
  linha: { fontFamily: fontes.regular, fontSize: 14, color: cores.textoMedio },
  alerta: { fontFamily: fontes.semi, color: cores.perigoTexto },
  movimentos: { marginTop: 8, gap: 8, borderTopWidth: 1, borderTopColor: cores.divisor, paddingTop: 10 },
  movimento: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  movimentoToque: { minHeight: 44, alignItems: 'center' },
  movDia: { width: 52, fontFamily: fontes.semi, fontSize: 13, color: cores.textoSuave },
  movTexto: { flex: 1, fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  auto: { fontFamily: fontes.semi, color: cores.primario },
  estimadoMov: { fontFamily: fontes.semi, color: cores.alerta },
  estimado: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.alerta },
  semCompra: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  movQtd: { fontFamily: fontes.rotulo, fontSize: 13, color: cores.texto },
  entrada: { color: cores.sucesso },
  acoes: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  acao: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.cartao },
  acaoTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
});
