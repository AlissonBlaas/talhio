import type { Relatorio } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Surgir } from '@/shared/components/animacoes';
import { hectares } from '@/shared/lib/format';
import { cores, fontes } from '@/shared/theme/tokens';

import { duracao } from '../textos';
import { DesenhoDoTalhao } from './DesenhoDoTalhao';

/** Quantos talhões aparecem antes de "Ver todos". */
const PRIMEIROS = 5;
const semTipo = (nome: string) => nome.replace(/^(Trator|Pulverizador|Colheitadeira)\s+/, '');

/**
 * Os talhões em que as máquinas estiveram no período, cada um com a figura dele: o contorno e, em verde, o chão por
 * onde passaram trabalhando. Tempo e área vêm prontos do servidor. Talhão sem cobertura aparece só com o contorno e
 * diz por quê: não é "nada feito". Sem nenhum talhão, o cartão não desenha.
 */
export function CartaoTalhoes({ relatorio }: { relatorio: Relatorio }) {
  const [todos, setTodos] = useState(false);
  const talhoes = relatorio.talhoesTrabalhados;
  if (talhoes.length === 0) return null;
  const visiveis = todos ? talhoes : talhoes.slice(0, PRIMEIROS);
  return (
    <Surgir ordem={8} style={styles.cartao}>
      <Text style={styles.titulo}>Talhões trabalhados</Text>
      {visiveis.map((t) => (
        <View
          key={t.talhaoId}
          style={styles.linha}
          accessible
          accessibilityLabel={`${t.nome}: ${duracao(t.horas * 60)} de máquina${t.cobertaHa !== null ? `, ${hectares(t.cobertaHa)} de ${hectares(t.areaHa)} cobertos` : ''}`}>
          <DesenhoDoTalhao talhao={t} />
          <View style={styles.textos}>
            <Text style={styles.nome} numberOfLines={1}>
              {t.nome}
            </Text>
            <Text style={styles.valor}>{t.cobertaHa !== null ? `${hectares(t.cobertaHa)} de ${hectares(t.areaHa)} · ${t.cobertaPct}%` : `${hectares(t.areaHa)} · área feita sem medida`}</Text>
            <Text style={styles.apoio} numberOfLines={2}>
              {duracao(t.horas * 60)} de máquina{t.paradoMin >= 5 ? ` · ${duracao(t.paradoMin)} parada` : ''} · {t.maquinas.map(semTipo).join(', ')}
            </Text>
          </View>
        </View>
      ))}
      {talhoes.length > PRIMEIROS ? (
        <Pressable accessibilityRole="button" onPress={() => setTodos((atual) => !atual)} style={styles.mais}>
          <Text style={styles.maisTexto}>{todos ? 'Mostrar menos' : `Ver todos os ${talhoes.length} talhões`}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.nota}>
        Em verde, por onde as máquinas passaram trabalhando (caminho x largura do implemento). Talhão "sem medida" teve máquina dentro, mas falta a largura do implemento dela, ou linhas no talhão, para calcular a área.
      </Text>
    </Surgir>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  textos: { flex: 1, gap: 2 },
  nome: { fontFamily: fontes.semi, fontSize: 16, lineHeight: 20, color: cores.texto },
  valor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 19, color: cores.textoMedio },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  mais: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: cores.primarioSuave },
  maisTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.textoSobreSuave },
  nota: { fontFamily: fontes.regular, fontSize: 11, lineHeight: 15, color: cores.textoSuave },
});
