export const planosKeys = {
  todos: ['planos'] as const,
  lista: () => [...planosKeys.todos, 'lista'] as const,
  plano: (id: string) => [...planosKeys.todos, 'plano', id] as const,
  culturas: () => [...planosKeys.todos, 'culturas'] as const,
  /** Debaixo de `todos`: salvar um plano refaz as opções (o que acabou de ser usado entra na lista). */
  opcoes: () => [...planosKeys.todos, 'opcoes'] as const,
};
