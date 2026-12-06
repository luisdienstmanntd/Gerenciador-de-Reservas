# CP F1.3 — Codex — 2026-12-06

Branch audit/f1-3-test-failures. F0.1 bloqueada, F0.2 pendente.
PR #8 integrado após conferir SHA aprovado, dois arquivos e ausência de hooks. Workflow existente apenas schedule/workflow_dispatch; nenhum deploy associado ao merge encontrado. Apps externos não enumeráveis pela API consultada (404). PR #5 aberto no SHA f3db4198d19a528a7d5f2f6617c44deb31b5c1fc.
Base main 1791749, árvore idêntica ao SHA aprovado 35aaac76574e545cdd8d7586b12455ac27aca78e.
Escopo: baseline, investigação e proposta CI documental. Nenhuma correção funcional autorizada.
Próxima ação: instalação limpa, relatório JSON e classificação individual.

Baseline reproduzido após npm ci limpo: 348/313/35, Node 22.15.0/npm 10.9.2 Windows. Matriz docs/F1.3-falhas-vitest.md contém 35 registros e 8 grupos causais. Dois caminhos com ausência de auditoria comprovada; demais incompatibilidades de contrato ou requisito indefinido. Nenhuma falha adicional observada. Cobertura histórica F1.1 54,76%, sem nova medição nesta atividade.
Arquivos modificados: checkpoint, matriz e proposta de CI. Próxima ação: revisar matriz individual e decisões G1/G3/G6; autorizar fatia G2. Sem alterações de assertions, mocks, código funcional ou workflow.

Revisão independente aplicada: função F13-033 corrigida, retirada de recursos v4 distinguida de atualização de testes, preservação obrigatória dos 25 cenários e ressalvas de OBSERVAR/persistência/atomicidade. PR continua documental.
