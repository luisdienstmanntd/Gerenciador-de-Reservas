# CP S2.1 — Claude — 2026-12-14

Branch: `claude/s2-1-especificacao-eep-20261214`. Base: main `2fb15ec1a47955bcf01f0783ab2e4bc1ab76e3a6`. Estado: aguardando_aceite.
Escopo autorizado: execução documental da S2.1 em nova branch e um único PR draft (proprietário, 2026-12-14). Proibido: S2.2 e posteriores; consultas ao hospedado; captura de catálogo; reconstrução de banco; SQL histórico; execução ou alteração de migrations; alterações funcionais; alteração de testes e workflows; projetos; reset; deploy; merge; baseline; F4.1, F4.2, F5a.

## Feito
- `docs/S2.1-EEP.md`: especificação candidata (11 tabelas, 5 vistas, 19 funções, 10 gatilhos, rotina de no-show, papéis, matriz de acesso por objeto e papel, integridade e concorrência RC-01..RC-12, Realtime, dependências de evidência E-01..E-09, adequações funcionais AF-01..AF-07).
- `docs/S2.1-rastreabilidade.md`: 43 linhas requisito → objeto → operação → risco → teste existente → AC → resultado esperado (FP/PP).
- `docs/S2.1-relatorio.md`: homologação do PR #39, S2-D01..D10, ressalvas editoriais da S1, riscos, exceções temporárias X-01..X-09 e checklist da S2.2.
- `docs/S2.1-EEP.sha256`: SHA-256 da EEP e da matriz.
- Correções editoriais da S1 (log de auditoria: privilégio de exclusão já revogado por migration posterior; checklist, limitações, nota e checkpoint). `IA_ESTADO.md` e `productlog.md` atualizados.

## Evidências
Fontes: 20 migrations (leitura), código, testes e documentos; **nenhuma** consulta ao hospedado, catálogo, SQL histórico ou execução de migration. Verificações: `sha256sum -c docs/S2.1-EEP.sha256`; `npm run test:f2-1b2`; CI do PR (SHA e run no relatório final). Não executado: S2.2+, reconstrução, testes novos.

## Pendências e riscos
`docs/S2.1-relatorio.md` §4 (riscos), §5 (exceções) e `docs/S2.1-EEP.md` §10 (E-01..E-09), §11 (AF-01..AF-07).

## Próxima ação exata
Auditoria independente do ChatGPT e aprovação do SHA da EEP; respostas do proprietário às pendências; autorização expressa da S2.2. Não avançar automaticamente.

## Revisão 2 (2026-12-14) — mesmo PR #40
Autorização: revisão exclusivamente documental do PR #40 (A01–A14 da auditoria do ChatGPT sobre o head `7df5953ebae779202ca7cfa9ef2f41b11f00c851`; seis decisões operacionais ratificadas S2-D11..D16). Proibido e **não feito**: congelar a EEP, merge, S2.2+, consulta ao hospedado, catálogo, reconstrução, SQL histórico, migrations, alterações funcionais, testes/workflows, projetos, reset, deploy, baseline, F4/F5a.
- `docs/S2.1-EEP.md` reescrita (12 tabelas, 5 vistas, 38 IDs de função, 13 gatilhos, 11 índices, RC-01..RC-16, AF-01..AF-12, E-01..E-15): arquitetura de perfis por funções com tabelas fechadas, protocolo transacional (F30), J01 em fases, máquina de estados do atendimento, `natureza` das linhas, versão obrigatória, auditoria só no servidor, contratos de BI, inventário de consumidores legados, separação financeira.
- `docs/S2.1-rastreabilidade.md`: 74 linhas (43 anteriores ajustadas + 31 novas A01–A14/decisões). `docs/S2.1-relatorio.md`: tabela A01–A14, S2-D11..D16, riscos R-01..R-15, exceções X-01..X-11, pendências do congelamento, checklist. `docs/S2.1-EEP.sha256` recalculado (valores no relatório §7 e no PR).
- Verificação feita: leitura de código, testes, migrations e scripts (E-02, A12); `sha256sum -c`; `npm run test:f2-1b2`; CI do PR no head publicado (resultado no relatório final ao proprietário). Não executado: qualquer teste novo, S2.2+.
- Pendências que impedem o congelamento: `docs/S2.1-relatorio.md` §8. Próxima ação: auditoria independente do ChatGPT; **não avançar automaticamente**.

## Revisão 3 (2026-12-14) — mesmo PR #40
Autorização: revisão documental final B01–B08 e decisões S2-D17..D21 (E-10, E-11, E-12, arquitetura E, R-12) sobre o head `5896741954d4a6a7e489db7ebd6d1a7fb32b3b9d`. Proibido e **não feito**: congelar a EEP, merge, S2.2+, hospedado, catálogo, reconstrução, SQL histórico, migrations, alterações funcionais, testes/workflows, projetos, reset, deploy, baseline, F4/F5a, migração de dados legados.
- EEP (edição dirigida, não reescrita): 13 tabelas (T13 `chaves_idempotencia`), F01–F41 (46 rotinas; F11a–c, F39–F41), códigos `RS001..RS017`, RC-01..RC-18, E-01..E-16 com grupos A/B/C. J01 sem DEFINER+COMMIT; marcador de sessão rebaixado; reconfirmação da origem; auditoria vinculada à operação; idempotência por conteúdo; contratos B06; horário desativado e `tipo_cliente` histórico; BI sem privilégio ao detalhe.
- Rastreabilidade: 91 linhas (17 novas). Relatório: S2-D17..D21, tabela B01–B08, riscos R-08/R-10/R-12/R-15/R-16, pendências A/B/C, checklist objetivo da S2.2. Hashes no relatório §7 e no PR.
- Verificação: ver relatório final ao proprietário (CI no head publicado, hashes a partir do commit remoto). Próxima ação: auditoria independente do ChatGPT; **não avançar automaticamente**.

## Ajustes de encerramento C01–C06 (2026-12-14) — mesmo PR #40
Autorização: ajustes exclusivamente documentais sobre o head `2950b97…` (auditoria do ChatGPT: arquitetura candidata aprovada com ressalvas). Proibido e **não feito**: congelamento, merge, S2.2, Supabase, catálogo, SQL histórico, migrations, alterações funcionais, testes novos, workflows, F4/F5a.
- C01: `bi_leitura` sem `SELECT` em V01/V04/V05 (só V02/V03, após E-01 e risco residual); matriz 8.3 corrigida; AC-BI-08. C02: `tipo_cliente` nulável condicional por `natureza` (CHECK), AC-TIPO-05..09. C03: inventário de `ultima_operacao_id`, tombstone de derivadas, uma linha de log por entidade/operação, transação correta; AC-LOG-13..15; E-07 segue como prova obrigatória. C04: passo único = alternativa não comprovada e não autorizada. C05: título/referências «revisão 2» corrigidos. C06: ordem de implementação (EEP 10.1): S2.2 só as 20 migrations; funções dependentes de E-07 só após a prova.
- Rastreabilidade: 94 linhas. Relatório §4.3. Hashes e head: relatório §7 e PR.
- Próxima ação: auditoria final do ChatGPT e aprovação expressa do hash; **não avançar automaticamente**.
