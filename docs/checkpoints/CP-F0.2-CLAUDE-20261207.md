# CP F0.2 — Claude — 2026-12-07

Branch audit/f0-2-hosted-schema, base origin/main a70222c7f4f87474673d4ff6c80082e7f0987783. Atividade documental e somente leitura. PR #10 (51ea6b2) e PR #5 preservados. Nenhum código funcional, teste, CI, ruleset ou productlog.md alterado. Codex trabalha separadamente na F1.5C.1.

## Estado da main e proteção

Main a70222c integrou o PR #11 (CI de qualidade; ver docs/F1.4-ci.md). A main está protegida por ruleset administrativo, com PR e checks obrigatórios, conforme informado pelo proprietário. Detalhes administrativos (identificadores, exceções e configurações) não são reproduzidos neste repositório público; esta sessão não verificou nem modificou o ruleset.

## Execução

Fetch e leitura direta de origin/main e da documentação de CI. Projeto Supabase identificado pelo código. Auditoria somente leitura por catálogo; nenhuma escrita. A revisão independente do PR #12 (SHA fcdb7e18a5fb1a32169e466c685c3f844c74d6c4) confirmou os arquivos e os checks obrigatórios.

## Revisão documental complementar (esta versão)

- A view de auditoria calcula campos_alterados só para EDITAR; para OBSERVAR é nulo. Diferenciados: compatibilidade de inserção, apresentação na interface (diff no cliente) e exposição nas views.
- Sanitização por o repositório ser público: relatório público reduzido a conclusões e categorias; evidências detalhadas, configuração administrativa e plano de correção foram movidos para relatório privado.
- Recomendação sobre limpeza de logs ajustada: nenhuma limpeza automática, agendamento ou exclusão antes de política de retenção explicitamente aprovada.
- Diferenciada a identidade autenticada (usuario_id) da confiabilidade do conteúdo do evento.
- Diferenciados: compatibilidade com o catálogo, homologação funcional (pendente) e segurança integral (não afirmada).

## Limitação reconhecida

O commit fcdb7e1, já publicado nesta branch pública, contém a versão detalhada anterior do relatório. O histórico não foi reescrito nem foi usado force push; a versão anterior permanece acessível pelo histórico do PR. A exposição deve ser tratada como ocorrida.

## Resultado e próxima ação

PR #10 compatível com o catálogo; sem homologação funcional e sem afirmação de segurança integral. F0.2B (Auth, privilégios default, sequences, Realtime, Storage, agendamento e Vault) executada em leitura e registrada em relatório privado, com a configuração do Auth ainda não verificada. Próxima ação: revisão do proprietário; PR #12 permanece em draft; nenhum merge ou deploy autorizado.

## Retomada pelo Codex — revisão documental

- Responsável atual: Codex; branch `audit/f0-2-hosted-schema`, PR #12 em draft. Head inicial: `8fe0454169c3fb91d539233a278c9c7c16aeb8b6`.
- Main após integração autorizada do PR #15: `870bb58a9ad913f4eb433ccecb9975d7798003de`; sincronização por merge, sem force push. F0.1 concluída.
- Escopo: revisão das evidências existentes, sanitização, painel e checkpoint; nenhuma nova auditoria hospedada, escrita, migration, deploy ou mudança de permissões. PRs #5 e #10 preservados.
- Conclusões preservadas: compatibilidade de catálogo para inserção não comprova homologação funcional nem segurança integral. Diferença de apresentação na view, integridade do conteúdo, atomicidade, concorrência e idempotência permanecem relevantes. Configuração Auth não verificada.
- Removidos identificadores detalhados de migrations do resumo público atual; categorias de divergências mantidas. O histórico público anterior continua acessível, conforme limitação acima.
- Arquivos alterados nesta retomada: painel, relatório público e este checkpoint. CI e SHA final devem ser consultados no GitHub. Próxima ação: concluir CI, atualizar resultados e aguardar revisão independente; não integrar o PR #12 sem autorização.

- CI da main `870bb58`, execução 47955492513: `installation-windows`, `isolated-checks` e `regressions` aprovados; Vitest falhou com baseline conhecido, detector sem erros adicionais. Artefatos `vitest-results` e `regression-comparison` disponíveis. A CI do head do PR deve ser verificada no GitHub após o push final.
