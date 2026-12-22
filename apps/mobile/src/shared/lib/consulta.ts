/**
 * O erro que a tela deve mostrar no lugar do conteúdo: só quando NÃO há dado nenhum. Se uma atualização falhou mas já
 * há dados (sinal ruim no campo), eles continuam na tela e `AvisoDadosGuardados` diz de quando são.
 */
export const erroSemDados = (consulta: { isLoadingError: boolean; error: Error | null }): Error | null => (consulta.isLoadingError ? consulta.error : null);
