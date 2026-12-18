import { NOME_DO_MANEJO, type Manejo } from '@talhio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { COR_DO_MANEJO, diaCurto, quantidade, reais } from '../textos';

/** Tracejado feito com pedaços (borda tracejada de um lado só não sai igual no iOS e no Android). */
const TRACOS = Array.from({ length: 40 }, (_, n) => n);

const ORIGEM = { 'john-deere': 'Veio da John Deere', plano: 'Feito · estimado pelo plano', manual: 'Lançado à mão' } as const;

/**
 * Um manejo na linha do tempo do caderno. Feito = bolinha cheia e linha contínua; planejado = bolinha vazada e linha
 * tracejada (a "passada" da marca: cheia é feito, tracejada é o que falta).
 */
type Props = {
  manejo: Manejo;
  ultimo: boolean;
  /** Plano começado: abrir o lançamento que confirma o que foi feito (só administrador). */
  aoConfirmar?: () => void;
  /** Lançado à mão ou confirmado: corrigir e apagar (só administrador). */
  aoCorrigir?: () => void;
  aoApagar?: () => void;
};

export function ItemDoManejo({ manejo, ultimo, aoConfirmar, aoCorrigir, aoApagar }: Props) {
  const cor = COR_DO_MANEJO[manejo.tipo];
  const planejado = manejo.situacao === 'planejado';
  const andamento = manejo.situacao === 'em-andamento';
  const pct = andamento && manejo.areaHa && manejo.areaFeitaHa !== null ? Math.min(100, Math.round((manejo.areaFeitaHa / manejo.areaHa) * 100)) : null;
  const periodo = manejo.diaFim && manejo.diaFim !== manejo.dia ? `${diaCurto(manejo.dia)} a ${diaCurto(manejo.diaFim)}` : diaCurto(manejo.dia);
  const custo = manejo.insumos.reduce((s, i) => s + (i.custo ?? 0), 0);
  const quem = [...manejo.maquinas, ...manejo.operadores, manejo.autor ? `por ${manejo.autor}` : null].filter(Boolean).join(' · ');
  return (
    <View style={styles.linha}>
      <View style={styles.trilho}>
        <View style={[styles.bolinha, planejado ? { borderColor: cor, backgroundColor: cores.fundo } : andamento ? { borderColor: cor, backgroundColor: cores.milho } : { backgroundColor: cor, borderColor: cor }]} />
        {ultimo ? null : planejado || andamento ? (
          <View style={styles.fioTracejado}>
            {/* Os traços ficam soltos (absolute) e o excesso é cortado: o fio acompanha a altura do cartão, sem esticá-lo. */}
            <View style={styles.tracos}>
              {TRACOS.map((n) => (
                <View key={n} style={styles.traco} />
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.fio} />
        )}
      </View>
      <View style={[styles.cartao, planejado && styles.cartaoPlanejado]}>
        <View style={styles.cabeca}>
          <Text style={[styles.tipo, { color: cor === cores.milho ? cores.alerta : cores.texto }]}>{NOME_DO_MANEJO[manejo.tipo]}</Text>
          <Text style={styles.dia}>{periodo}</Text>
        </View>
        <Text style={styles.titulo}>{manejo.titulo}</Text>
        {manejo.insumos.map((i) => (
          <View key={`${i.nome}-${i.dose}`} style={styles.insumo}>
            <Text style={styles.insumoNome} numberOfLines={1}>
              {i.nome}
            </Text>
            <Text style={styles.insumoDose}>
              {i.dose !== null && i.unidadeDose ? quantidade(i.dose, i.unidadeDose) : ''}
              {i.total !== null && i.unidade ? ` · ${i.estimado ? '≈ ' : ''}${quantidade(i.total, i.unidade)}` : ''}
            </Text>
          </View>
        ))}
        {pct !== null ? (
          <View style={styles.andamento}>
            <View style={styles.barra}>
              <View style={[styles.barraFeita, { width: `${pct}%` }]} />
            </View>
            <Text style={styles.andamentoTexto}>
              {manejo.areaFeitaHa?.toLocaleString('pt-BR')} de {manejo.areaHa?.toLocaleString('pt-BR')} ha feitos ({pct}%), pelo caminho das máquinas
            </Text>
            <Text style={styles.estimadoTexto}>≈ Consumo ESTIMADO: dose do plano × área já feita. Vira número certo quando alguém confirmar o que foi feito.</Text>
          </View>
        ) : null}
        {manejo.produtividadeScHa !== null ? (
          <Text style={styles.destaque}>
            {manejo.produtividadeScHa.toLocaleString('pt-BR')} sc/ha{manejo.umidadePct !== null ? ` · umidade ${manejo.umidadePct.toLocaleString('pt-BR')}%` : ''}
          </Text>
        ) : null}
        {manejo.observacao ? <Text style={styles.observacao}>{manejo.observacao}</Text> : null}
        <Text style={styles.rodape}>
          {[manejo.areaHa !== null ? `${manejo.areaHa.toLocaleString('pt-BR')} ha` : null, manejo.dieselL ? `${manejo.dieselL.toLocaleString('pt-BR')} L de diesel` : null, custo ? (planejado ? `previsto ${reais(custo)}` : andamento ? `≈ ${reais(custo)} até agora` : reais(custo)) : null].filter(Boolean).join(' · ')}
        </Text>
        {quem ? <Text style={styles.rodape}>{quem}</Text> : null}
        <View style={[styles.origem, manejo.origem === 'john-deere' && styles.origemDeere, andamento && styles.origemAndamento]}>
          <Text style={[styles.origemTexto, manejo.origem === 'john-deere' && styles.origemTextoDeere, andamento && styles.origemTextoAndamento]}>
            {planejado ? 'Ainda não começou' : andamento ? 'Em andamento · estimado pelo plano' : manejo.origem === 'manual' && manejo.planoId ? 'Plano confirmado' : ORIGEM[manejo.origem]}
          </Text>
        </View>
        {aoConfirmar || aoCorrigir || aoApagar ? (
          <View style={styles.acoes}>
            {aoConfirmar ? (
              <Pressable accessibilityRole="button" onPress={aoConfirmar} hitSlop={8} style={styles.acao}>
                <Text style={styles.acaoTexto}>Confirmar o que foi feito</Text>
              </Pressable>
            ) : null}
            {aoCorrigir ? (
              <Pressable accessibilityRole="button" onPress={aoCorrigir} hitSlop={8} style={styles.acao}>
                <Text style={styles.acaoTexto}>Corrigir</Text>
              </Pressable>
            ) : null}
            {aoApagar ? (
              <Pressable accessibilityRole="button" onPress={aoApagar} hitSlop={8} style={styles.acao}>
                <Text style={styles.apagarTexto}>Apagar</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { flexDirection: 'row', gap: 12 },
  trilho: { width: 18, alignItems: 'center' },
  bolinha: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, marginTop: 18 },
  fio: { flex: 1, width: 3, borderRadius: 2, backgroundColor: cores.trilho, marginTop: 4, marginBottom: -18 },
  fioTracejado: { flex: 1, width: 3, overflow: 'hidden', marginTop: 4, marginBottom: -18 },
  tracos: { position: 'absolute', top: 0, left: 0, gap: 4 },
  traco: { width: 3, height: 6, borderRadius: 2, backgroundColor: cores.bordaForte },
  cartao: { flex: 1, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 20, padding: 14, gap: 4, marginBottom: 12 },
  cartaoPlanejado: { borderStyle: 'dashed', backgroundColor: cores.fundo },
  cabeca: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  tipo: { flex: 1, fontFamily: fontes.rotulo, fontSize: 13, letterSpacing: 0.3 },
  dia: { fontFamily: fontes.semi, fontSize: 13, color: cores.textoSuave },
  titulo: { fontFamily: fontes.titulo, fontSize: 17, lineHeight: 22, color: cores.texto },
  insumo: { flexDirection: 'row', gap: 8, alignItems: 'baseline' },
  insumoNome: { flex: 1, fontFamily: fontes.medio, fontSize: 14, color: cores.textoMedio },
  insumoDose: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  destaque: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sucesso },
  observacao: { fontFamily: fontes.italico, fontSize: 14, lineHeight: 19, color: cores.textoMedio },
  rodape: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  origem: { alignSelf: 'flex-start', marginTop: 6, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: cores.neutroFundo },
  origemDeere: { backgroundColor: cores.primarioSuave },
  origemTexto: { fontFamily: fontes.semi, fontSize: 12, color: cores.neutro },
  origemTextoDeere: { color: cores.textoSobreSuave },
  origemAndamento: { backgroundColor: cores.alertaFundo },
  origemTextoAndamento: { color: cores.alerta },
  andamento: { gap: 4, marginTop: 4 },
  acoes: { flexDirection: 'row', gap: 16, marginTop: 2 },
  acao: { minHeight: 44, justifyContent: 'center' },
  acaoTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.primario },
  apagarTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.perigo },
  barra: { height: 8, borderRadius: 4, backgroundColor: cores.trilho, overflow: 'hidden' },
  barraFeita: { height: 8, borderRadius: 4, backgroundColor: cores.milho },
  andamentoTexto: { fontFamily: fontes.semi, fontSize: 13, color: cores.textoMedio },
  estimadoTexto: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
});
