import type { Relatorio } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { BarraAnimada, Surgir } from '@/shared/components/animacoes';
import { horasMinutos, litros } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

import { comparacao } from '../textos';

const semTipo = (nome: string) => nome.replace(/^(Trator|Pulverizador|Colheitadeira)\s+/, '');
const numero = (valor: number, casas = 0) => valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const reais = (valor: number, casas = 0) => `R$ ${numero(valor, casas)}`;

/** Quantas máquinas aparecem na lista de "ligada e parada" antes do "e mais N". */
const MAXIMO_DE_MAQUINAS = 5;

/**
 * Dois cartões, cada um com UMA ideia (juntos num cartão só ficavam confusos, palavras do Alisson):
 * "Custo e rendimento" (três números lado a lado) e "Diesel com a máquina parada" (uma frase, depois quem mais gastou).
 * Tudo vem calculado do servidor; o que não tem leitura não aparece (nunca vira zero). Sem nada, não desenha.
 */
export function CartaoDiesel({ relatorio }: { relatorio: Relatorio }) {
  const { marchaLenta, custo, rendimento, litros: totalDeLitros } = relatorio.indicadores;
  const paradas = relatorio.porMaquina.filter((m) => (m.litrosOciosos ?? 0) > 0).sort((a, b) => (b.litrosOciosos ?? 0) - (a.litrosOciosos ?? 0));
  const temMarchaLenta = marchaLenta.litrosOciosos !== null && marchaLenta.litrosOciosos > 0;
  const { consumoLPorHa } = relatorio.indicadores;
  // Com o preço do diesel informado, o destaque é o custo em reais e a medida vai embaixo (pedido do Alisson). Sem
  // preço, a caixa mostra só a medida. A comparação é a mesma dos cartões de cima: contra o dia, os 7 dias ou o mês
  // anterior. O custo varia igual aos litros (o preço é um só), então a comparação dos litros vale para os dois.
  const { periodo } = relatorio;
  const numeros = [
    ...(totalDeLitros.valor !== null
      ? [{ rotulo: 'Diesel', ...(custo.diesel !== null ? { valor: reais(custo.diesel), unidade: litros(totalDeLitros.valor) } : { valor: litros(totalDeLitros.valor), unidade: 'no período' }), variacao: comparacao(totalDeLitros, periodo, true) }]
      : []),
    ...(consumoLPorHa.valor !== null
      ? [{ rotulo: 'Por hectare', ...(custo.porHectare !== null ? { valor: reais(custo.porHectare, 2), unidade: `${numero(consumoLPorHa.valor, 1)} L de diesel` } : { valor: `${numero(consumoLPorHa.valor, 1)} L`, unidade: 'de diesel' }), variacao: comparacao(consumoLPorHa, periodo, true) }]
      : []),
    ...(rendimento.valor !== null ? [{ rotulo: 'Rendimento', valor: `${numero(rendimento.valor, 1)} ha`, unidade: 'por hora', variacao: comparacao(rendimento, periodo) }] : []),
  ];
  const paradaContra = comparacao({ valor: marchaLenta.litrosOciosos, anterior: marchaLenta.litrosOciososAnterior }, periodo, true);
  if (!temMarchaLenta && numeros.length === 0) return null;
  const maior = Math.max(1, ...paradas.map((m) => m.litrosOciosos ?? 0));
  const semPreco = relatorio.precoDoDiesel === null && (temMarchaLenta || totalDeLitros.valor !== null);
  const visiveis = paradas.slice(0, MAXIMO_DE_MAQUINAS);

  return (
    <>
      {numeros.length > 0 || semPreco ? (
        <Surgir ordem={6} style={styles.cartao}>
          <Text style={styles.titulo}>Custo e rendimento</Text>
          {numeros.length > 0 ? (
            <View style={styles.numeros}>
              {numeros.map((n) => (
                <View key={n.rotulo} style={styles.caixa} accessible accessibilityLabel={`${n.rotulo}: ${n.valor} ${n.unidade}`}>
                  <Text style={styles.rotulo}>{n.rotulo}</Text>
                  <Text style={styles.numero} numberOfLines={1} adjustsFontSizeToFit>
                    {n.valor}
                  </Text>
                  <Text style={styles.unidade}>{n.unidade}</Text>
                  {n.variacao ? (
                    <Text style={[styles.variacao, { color: n.variacao.bom ? cores.sucesso : cores.perigoTexto }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                      {n.variacao.texto}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
          {semPreco ? <Text style={styles.apoio}>Informe o preço do diesel na Config para ver o custo em reais.</Text> : null}
        </Surgir>
      ) : null}

      {temMarchaLenta ? (
        <Surgir ordem={7} style={styles.cartao}>
          <Text style={styles.titulo}>Diesel com a máquina parada</Text>
          <Text style={styles.frase}>
            <Text style={styles.forte}>{litros(marchaLenta.litrosOciosos!)}</Text>
            {custo.marchaLenta !== null ? (
              <>
                {' '}
                (<Text style={styles.forte}>{reais(custo.marchaLenta)}</Text>)
              </>
            ) : null}{' '}
            gastos com o motor ligado e a máquina parada
            {marchaLenta.horasOciosas !== null ? `, em ${horasMinutos(marchaLenta.horasOciosas)}` : ''}.
            {marchaLenta.parteDoConsumoPct !== null ? ` É ${marchaLenta.parteDoConsumoPct}% do diesel.` : ''}
          </Text>
          {paradaContra ? <Text style={[styles.variacao, { color: paradaContra.bom ? cores.sucesso : cores.perigoTexto }]}>{paradaContra.texto}</Text> : null}
          {visiveis.length > 1 ? (
            <View style={styles.bloco}>
              <Text style={styles.rotulo}>Quem mais gastou assim</Text>
              {visiveis.map((maquina, indice) => (
                <View key={maquina.maquinaId} style={styles.linha} accessible accessibilityLabel={`${maquina.nome}: ${litros(maquina.litrosOciosos ?? 0)} com a máquina parada`}>
                  <Text style={styles.nome} numberOfLines={1}>
                    {semTipo(maquina.nome)}
                  </Text>
                  <View style={styles.trilho}>
                    <BarraAnimada percentual={Math.max(2, Math.round(((maquina.litrosOciosos ?? 0) / maior) * 100))} cor={cores.milho} altura={10} atrasoMs={120 + indice * 70} />
                  </View>
                  <Text style={styles.valor}>{litros(maquina.litrosOciosos ?? 0)}</Text>
                </View>
              ))}
              {paradas.length > visiveis.length ? <Text style={styles.apoio}>e mais {paradas.length - visiveis.length} com menos que essas.</Text> : null}
            </View>
          ) : null}
          {marchaLenta.parteDoConsumoPct !== null ? <Text style={styles.apoio}>A porcentagem considera só os dias em que o motor informou o consumo separado por estado.</Text> : null}
        </Surgir>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  numeros: { flexDirection: 'row', gap: 8 },
  caixa: { flex: 1, backgroundColor: cores.fundo, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 12, gap: 2 },
  rotulo: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.textoSuave },
  numero: { fontFamily: fontes.titulo, fontSize: 22, lineHeight: 28, color: cores.texto },
  variacao: { fontFamily: fontes.semi, fontSize: 12, lineHeight: 16, marginTop: 2 },
  unidade: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  frase: { fontFamily: fontes.regular, fontSize: 16, lineHeight: 24, color: cores.texto },
  forte: { fontFamily: fontes.titulo, fontSize: 18, color: cores.texto },
  bloco: { gap: 8 },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nome: { width: 92, fontFamily: fontes.regular, fontSize: 13, color: cores.textoMedio },
  trilho: { flex: 1, height: 10, borderRadius: 5, backgroundColor: cores.divisor, overflow: 'hidden' },
  valor: { width: 52, textAlign: 'right', fontFamily: fontes.semi, fontSize: 13, color: cores.texto },
});
