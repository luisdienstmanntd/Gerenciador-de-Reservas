# CP F0.2 — Claude — 2026-12-07

Branch audit/f0-2-hosted-schema, base origin/main a70222c7f4f87474673d4ff6c80082e7f0987783. Atividade documental e somente leitura. PR #10 (51ea6b2) e PR #5 preservados. Nenhum código funcional, teste, CI, ruleset ou productlog.md alterado. Codex trabalha separadamente na F1.5C.1.

## Estado da main e proteção

Main a70222c integrou o PR #11 (.github/workflows/quality.yml; docs/F1.4-ci.md). Jobs: installation-windows, isolated-checks, regressions e vitest.

Ruleset Protecao-main, ID 28922070, ativo e sem bypass, verificado pela API do GitHub em 07/12/2026 conforme comunicação do proprietário: pull requests obrigatórios; branch atualizada antes do merge; resolução obrigatória de conversas; sem force push; sem exclusão da main; merge como único método de integração; checks obrigatórios installation-windows, isolated-checks e regressions. Vitest não é obrigatório enquanto existirem as 35 falhas conhecidas. Esta sessão não verificou o ruleset diretamente e não o modificou.

## Execução

Fetch e leitura direta de origin/main, docs/F1.4-ci.md e do checkpoint CP-F1.4. Projeto Supabase confirmado pelo código (fiamtckdglzdrynmrlpj). Auditoria por catálogo registrada em docs/F0.2-auditoria-supabase-hospedado.md, sem leitura de dados pessoais, sem escrita.

## Resultado

PR #10 compatível com o banco hospedado, sem migration. Riscos e divergências no relatório: TRUNCATE/TRIGGER/REFERENCES ainda concedidos a anon/authenticated; limpar_logs_antigos executável por qualquer autenticado e sem chamador; cinco views sem security_invoker; histórico de migrations divergente (versões distintas, status_recepcao sem arquivo, pagamento_direto sem registro, 13 migrations antigas sem registro).

## Pendências e próxima ação

Escopo ainda não auditado: auth, storage, realtime, configuração do Auth, privilégios default, sequences, extensões de agendamento, Vault. Correções sugeridas dependem de aprovação e de migration própria. Próxima ação: revisão deste relatório pelo proprietário; nenhum merge ou deploy autorizado.
