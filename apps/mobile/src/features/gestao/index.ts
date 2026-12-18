// Porta de entrada da feature: de fora, importe só daqui.
// Gestão da safra (18/12): caderno de campo, estoque de insumos e custo da safra, servidos por `/v1/gestao`.
// A rota /gestao abre pela porta: na primeira vez neste aparelho, o passo a passo vem antes.
export { EntradaDaGestaoScreen as GestaoScreen } from './screens/EntradaDaGestaoScreen';
export { PassoAPassoScreen } from './screens/PassoAPassoScreen';
export { CadernoDoTalhaoScreen } from './screens/CadernoDoTalhaoScreen';
export { EstoqueScreen } from './screens/EstoqueScreen';
export { LancarManejoScreen } from './screens/LancarManejoScreen';
export { RegistrarCompraScreen } from './screens/RegistrarCompraScreen';
export { EditarInsumoScreen } from './screens/EditarInsumoScreen';
