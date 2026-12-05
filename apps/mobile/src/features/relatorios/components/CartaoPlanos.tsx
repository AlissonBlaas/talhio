import { NOME_DA_OPERACAO_DO_PLANO as OPERACAO, type Relatorio } from '@talhio/shared';
import { StyleSheet, Text, View } from 'react-native';

import { BarraAnimada, Surgir } from '@/shared/components/animacoes';
import { hectares } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

const dia = (data: string) => new Date(`${data}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');

/**
 * Planejado contra realizado: de cada plano, a área dos talhões e quanto as máquinas dele já cobriram, com a previsão
 * de término quando o servidor a calcula. Sem plano no período, não desenha.
 */
export function CartaoPlanos({ relatorio }: { relatorio: Relatorio }) {
  // Os planos de preparo do solo vêm em campo à parte (app antigo valida a operação com a lista fechada).
  const planos = [...relatorio.andamentoDosPlanos, ...(relatorio.andamentoDoPreparo ?? [])].sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
  if (planos.length === 0) return null;
  return (
    <Surgir ordem={10} style={styles.cartao}>
      <Text style={styles.titulo}>Planejado e realizado</Text>
      {planos.map((p, indice) => (
        <View key={p.planoId} style={styles.bloco}>
          <View style={styles.topo}>
            <Text style={styles.nome} numberOfLines={2}>
              {OPERACAO[p.operacao]}
              {p.cultura ? ` de ${p.cultura.toLowerCase()}` : ''} <Text style={styles.onde}>{p.talhoes.join(', ')}</Text>
            </Text>
            <Text style={styles.valor}>{p.feitaHa === null ? `${hectares(p.planejadaHa)}` : `${hectares(p.feitaHa)} de ${hectares(p.planejadaHa)}`}</Text>
          </View>
          {p.feitoPct !== null ? (
            <View style={styles.trilho}>
              <BarraAnimada percentual={Math.max(2, Math.min(100, p.feitoPct))} cor={cores.milho} altura={10} atrasoMs={120 + indice * 70} />
            </View>
          ) : null}
          <Text style={styles.apoio}>
            {p.feitaHa === null
              ? `Começa em ${dia(p.dataInicio)}. Sem passada registrada das máquinas do plano nesses talhões.`
              : [
                  `${p.feitoPct}% feito`,
                  p.faltamHa !== null && p.faltamHa > 0 ? `faltam ${hectares(p.faltamHa)}` : null,
                  `${p.diasTrabalhados} ${p.diasTrabalhados === 1 ? 'dia trabalhado' : 'dias trabalhados'}`,
                  p.ritmoDiarioHa !== null ? `${hectares(p.ritmoDiarioHa)} por dia` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </Text>
          {p.previsaoDeTermino ? <Text style={styles.previsao}>Nesse ritmo, trabalhando todo dia, termina em {dia(p.previsaoDeTermino)}.</Text> : null}
        </View>
      ))}
      <Text style={styles.nota}>Feito = chão que as máquinas do plano cobriram nos talhões dele, pelo caminho e a largura do implemento. Sem a largura informada, o plano fica sem número.</Text>
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  bloco: { gap: 6 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  nome: { flex: 1, fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  onde: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  valor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 20, color: cores.texto },
  trilho: { height: 10, borderRadius: 5, backgroundColor: cores.divisor, overflow: 'hidden' },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  previsao: { fontFamily: fontes.semi, fontSize: 13, lineHeight: 18, color: cores.texto },
  nota: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 15, color: cores.textoSuave },
});
