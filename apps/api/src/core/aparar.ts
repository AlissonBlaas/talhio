/**
 * Tira de um mapa de coisas guardadas com prazo (`ate`) as que já venceram e, se ainda passar de `teto`, as mais
 * antigas. Para os mapas "por talhão" ou "por fazenda" dos serviços, que sem isto só cresciam: a entrada vencida de um
 * talhão que ninguém mais abriu ficava na memória (com os mapas de cobertura dentro) até a API reiniciar.
 * Só faz o trabalho quando o mapa passa de `teto`: no caminho de cada pedido não custa nada.
 */
export function aparar<V extends { ate: number }>(mapa: Map<string, V>, teto: number, agora = Date.now()): void {
  if (mapa.size <= teto) return;
  for (const [chave, valor] of mapa) if (valor.ate <= agora) mapa.delete(chave);
  for (const chave of mapa.keys()) {
    if (mapa.size <= teto) break;
    mapa.delete(chave);
  }
}
