# CP F1.1 — 2026-12-06

Agente Codex. Branch fix/f1-1-install-reproducibility.
SHA inicial 2b8c324e8d492918fef43528b7b441d5ae09e59e.
Escopo autorizado: instalação reproduzível, checkpoint e PR draft. F0.1 bloqueada.
Checkout isolado. PR #5 aberto e reservado ao trabalho existente.
Reprodução Windows: Node 22.15.0, npm 10.9.2. npm ci --ignore-scripts falhou EUSAGE com core/runtime 1.11.1/1.11.3 e wasi-threads 1.2.2/1.2.3 ausentes/inconsistentes.
Arquivo modificado: este checkpoint.
Próxima ação: examinar caminhos opcionais do lockfile e reparar apenas sua resolução preservando versões existentes.

Checkpoint intermediário: lockfile reparado por npm install --package-lock-only --ignore-scripts.
Causa comprovada: grafo WASI incompleto. @rolldown/binding-wasm32-wasi exige core/runtime 1.11.1; @napi-rs/wasm-runtime aceita ^1.7.1. Faltavam entradas core/runtime e versões aninhadas de wasi-threads. O resolvedor adicionou 1.11.3 no topo e preservou 1.11.1/1.2.2 aninhados.
Supabase JS 2.110.2 e demais versões existentes preservadas, exceto wasi-threads no topo 1.2.2 -> 1.2.3. Alterações de metadados peer geradas pelo npm.
Duas instalações Windows limpas passaram com scripts habilitados, 177 pacotes cada. Vitest 348/313/35 reproduzido. Três scripts sintéticos e test:sql PGlite passaram. git diff --check passou.
Linux e cobertura em validação. F1.1 em andamento, revisão independente pendente.
Referências: https://docs.npmjs.com/cli/v10/commands/npm-ci/ e https://nodejs.org/en/about/previous-releases . Node 22 LTS usado com npm 10.9.2 para reproduzir ambiente disponível; nenhuma atualização de runtime imposta ao aplicativo.
Próxima ação exata: finalizar cobertura e instalação Linux, comparar árvores, atualizar checkpoint e abrir PR draft.
