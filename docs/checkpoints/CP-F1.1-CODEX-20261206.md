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

## Validação final
Duas instalações limpas Windows com npm ci (scripts habilitados) passaram e árvores npm ls --all --json são idênticas. Linux descartável Node 24.23.0/npm 11.21.3: npm ci passou, 179 pacotes; diferenças de árvore limitadas aos bindings opcionais @rolldown e lightningcss específicos de plataforma. Compatível com instalação em runners Linux; GitHub Actions não executado nesta atividade. npm 11 emitiu aviso sobre política allowScripts de @firebase/util e protobufjs; não foram habilitados scripts adicionais.
Linux sem rede durante Vitest/cobertura: 348 testes, 313 aprovados, 35 reprovados, 7 arquivos reprovados. Cobertura V8: linhas 54,76%, statements 53,18%, funções 52,33%, branches 51,47%. Instrumentação @vitest/coverage-v8 4.1.9 instalada fora do projeto, sem alteração do manifesto/lockfile. Baseline histórico reproduzido. Nenhuma nova falha observada.
Windows: scripts teste-qualidade-bi.mjs, teste-pagamento-direto.mjs e teste-cortesia.mjs passaram; test:sql passou com PGlite em memória. Revisão dos imports confirmou isolamento; migrar-dados.mjs não executado.
Falhas preservadas: log.test.js 16, service.fluxos.test.js 9, qa-analytics-audit.test.js 3, qa-db.test.js 2, no-show.test.js 2, validators.test.js 2, qa-analytics-read-audit.test.js 1.
Bloqueios de ferramentas recuperados: Docker inicialmente parado; instalação auxiliar de cobertura no Windows falhou edgesOut, substituída por instrumentação externa Linux. Sem impacto no lockfile da atividade.
Escopo final: package-lock.json e este checkpoint. Nenhum arquivo funcional modificado. Firebase já exclui **/*.md, incluindo este checkpoint.
SHA inicial: 2b8c324e8d492918fef43528b7b441d5ae09e59e. Primeiro checkpoint remoto: e3d382ba70ed0abbd3e35eba1d52e97561feb3c8.
Próxima ação exata: revisão independente do PR draft e autorização para a fatia seguinte. F0.1 continua bloqueada. Roadmap desta atividade é o de evolução, distinto do plano antigo Firestore/Supabase.
