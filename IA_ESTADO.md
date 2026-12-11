# IA_ESTADO — Painel central de continuidade (Osteria Di Lucca)

Repositório público. Leia primeiro `AGENTS.md` e `CLAUDE.md`, depois este painel, depois **confira o estado real do GitHub** (o GitHub prevalece sobre este arquivo). Este painel descreve estado, não histórico; o histórico está em `docs/checkpoints/` e `productlog.md`. Nada aqui autoriza merge, deploy, migration, mudança de permissões ou escrita no banco.

- Última atualização: 2026-12-11 (America/Sao_Paulo) por Codex. Este arquivo não contém o hash do commit que o grava; obtenha-o no Git.
- Como atualizar: ver "Atualização obrigatória" em `AGENTS.md`. Edite só o que mudou e o seu bloco em "Registro por agente".

## 1. Objetivo do projeto

Sistema web de gestão de reservas do restaurante Osteria Di Lucca (hotel boutique, Gramado-RS): grade em tempo real por horário e mesa, bloqueios, cronômetro de mesas, log de auditoria, dashboard e views para Power BI, usado em tablets por recepção, osteria e gerência. Produção: osteriadilucca.web.app. Contexto completo em `README.md`; dados pessoais sujeitos à LGPD (`LGPD.md`).

## 2. Arquitetura e tecnologias

Frontend em HTML/CSS/JavaScript com módulos ES nativos, sem bundler nem framework (Chart.js para gráficos). Banco e tempo real: Supabase/PostgreSQL com RLS e Realtime. Autenticação: Supabase Auth (e-mail/senha). Hospedagem estática: Firebase Hosting (site `osteriadilucca`; deploy manual). Testes: Vitest, Node. CI: GitHub Actions (`.github/workflows/quality.yml`, heartbeat do banco). Migrations em `supabase/migrations/`. Detalhes: `README.md`, `plano_de_ação.md` (migração Firestore → Supabase, concluída), `docs/F1.4-ci.md`.

## 3. Roadmap por fases

Este é o roadmap de evolução solicitado pelo proprietário. As fases futuras são planejamento e não autorizam implementação. A numeração é distinta do plano histórico Firestore → Supabase. As subdivisões F0, F1 e F2 abaixo mantêm seu histórico.

| Fase | Descrição | Estado |
|---|---|---|
| F0 | Auditoria e continuidade entre IAs | Em andamento, conforme subdivisões abaixo |
| F1 | Estabilização, testes e CI | Em andamento, conforme subdivisões abaixo |
| F2 | Segurança e controle de acesso | Planejado, conforme subdivisões abaixo |
| Histórico | Migração Firestore → Supabase (plano em `plano_de_ação.md`), sincronização GitHub × produção, Log de auditoria, Cortesia, BI (ver `productlog.md`) | Concluída |
| F0.1 | Mecanismo de continuidade entre IAs | Concluída após revisão e integração do PR #14. Não depende da recuperação de sessões ou computadores anteriores. |
| F0.2 | Auditoria somente leitura do Supabase hospedado (parecer sobre o PR #10) | Concluída; documentação integrada pelo PR #12 |
| F0.2B | Auditoria complementar (Auth, privilégios padrão, Realtime, Storage, agendamento, Vault) | Executada em leitura; resumo sanitizado neste PR de continuidade; **configuração do Auth não verificada** |
| F1.1 | Instalação reproduzível (lockfile) | Concluída (PR #8) |
| F1.2/F1.3 | Baseline de testes e classificação individual das falhas (G1–G8) | Concluída (PR #9); `docs/F1.3-falhas-vitest.md` |
| F1.4 | CI de qualidade com detector fail-closed e manifesto de baseline | Concluída (PR #11); `docs/F1.4-ci.md` |
| F1.5A | Auditoria de observações e bloqueios (OBSERVAR/EDITAR) | Em andamento (PR #10, Codex) |
| F1.5B | Contratos de Log e no-show (proposta em 6 fatias) | Proposta publicada na branch `audit/f1-5b-log-noshows`; sem PR; aguarda decisões |
| F1.5C.1 | Reconciliar testes de Cortesia e telefone (F13-001/034/035) | Concluída (PR #13) |
| F1.5C.2 | Reconciliar testes de atualização em tempo real da Home (F13-002/004) | Concluída (PR #17) |
| F1.5C.3 | Home com dados desatualizados (F13-003) | Concluída (PR #18) |
| F1.5C.x | Reconciliar as demais falhas do baseline (grupos G1–G8 em `docs/F1.3-falhas-vitest.md`) | Pendente |
| F2.0–F2.5 | Plano de segurança (Auth, migrations, privilégios, views/Power BI, perfis, separação de interfaces) | Proposta; `docs/F2-plano-seguranca.md`; F2.1a integrada pelo PR #25; F2.1b.1 em revisão documental no PR draft #28; F2.1b.2/.3 não iniciadas e dependentes de evidência/autorizações próprias |
| F3 | Refatoração e arquitetura modular | F3.0a, F3.0b e F3.0c (c.1 a c.3, PRs #19 a #23) concluídas; **F3.0c encerrada**: protótipo completo de reserva pública e pagamento simulado, isolado, não apropriado para produção. F3.0d estabilização de teste integrada pelo PR #27; dívida local de teardown JSDOM registrada; restante da F3 não autorizado |
| F4 | Motor central de disponibilidade e reservas | Proposta técnica F4–F7 integrada pelo PR #24; **F4.0** (harness PostgreSQL descartável) em desenvolvimento isolado no PR draft #26 (Claude); F4.1 depende da evidência F2.1a/F2.1b aprovada e de autorização específica |
| F5 | Integração das operações internas ao motor central | Na proposta F4–F7; implementação não autorizada |
| F6 | Ambientes e API segura | Na proposta F4–F7; implementação não autorizada |
| F7 | Reservas temporárias durante pagamento | Na proposta F4–F7; implementação não autorizada |
| F8 | Mercado Pago em sandbox | Planejado; implementação ainda não autorizada |
| F9 | Webhooks, estornos e conciliação | Planejado; implementação ainda não autorizada |
| F10 | Dashboard financeiro | Planejado; implementação ainda não autorizada |
| F11 | Landing page da Osteria | Protótipo isolado integrado (F3.0c.1); publicação não autorizada |
| F12 | Homologação integrada | Planejado; implementação ainda não autorizada |
| F13 | Ativação controlada em produção | Planejado; implementação ainda não autorizada |
| F14 | Monitoramento e manutenção | Planejado; implementação ainda não autorizada |

## 4. Fase atual

Fortalecimento (F1.x), segurança (F0.2/F2) e preparação do motor de reservas. Prioridade do proprietário (2026-12-09): primeiro MVP integrado de reservas públicas com Mercado Pago Sandbox. Ciclos correntes: F2.1a integrada pelo PR #25; coleta F2.1b.1 somente leitura preservada em branch privada e em revisão documental no PR draft #28; aceite independente pendente. F2.1b.2/.3 não iniciadas. F3.0d foi integrada pelo PR #27. F4.0 segue independente no PR draft #26; F4.1 depende da reconciliação aprovada F2.1b e de autorização específica.

### Caminho prioritário até o MVP Sandbox

1. F3.0a, F3.0b e F3.0c (concluídas; protótipo isolado, não apropriado para produção).
2. F2.1a (Codex, integrada no PR #25) e integridade transacional (F1.5A.1); F2.0 (Auth) e privilégios mínimos. F2.1b.1 teve coleta somente leitura; F2.1b.2 depende da revisão das evidências preservadas, harness F4.0 aprovado e autorização específica; F2.1b.3 também requer autorização própria.
3. F4: função transacional de disponibilidade e reserva, em PostgreSQL descartável, com a reserva temporária visível ao sistema interno (F7).
4. F6: API em ambiente separado.
5. F8/F9: Mercado Pago Sandbox, webhook verificado e conciliação.
6. F11 (página mínima) e F12 (homologação). Cada passo exige autorização própria.

## 5. Fatias concluídas

F1.1 (PR #8), F1.2/F1.3 (PR #9), F1.4 (PR #11), F1.5C.1 (PR #13), F1.5C.2 (PR #17), F1.5C.3 (PR #18), F3.0a (PR #19), F3.0b (PR #20), F3.0c.1 (PR #21), F3.0c.2 (PR #22), F3.0c.3 (PR #23, merge commit `c8a06f1`), F3.0d (PR #27, merge commit `4f3511c`) e F2.1a documental (PR #25, merge commit `f409573ce81279adca04365bd537fb385f4812ac`), todos integrados à main. F0.2 e F0.1 têm registro documental integrado (PRs #12 e #15).

## 6. Fatias em andamento

- F1.5A — PR #10 (draft), SHA revisado `b868e610c1c9eddb82a4c2dfc28dd23d435db407`; homologação parcial, merge não autorizado.
- F1.5A.1 — proposta documental integrada pelo PR #16; sem implementação; alternativas aguardam decisão.
- F4–F7 — proposta técnica integrada pelo PR #24. F4.0 — Claude, branch `claude/f4-0-harness-postgres`, PR draft #26: harness PostgreSQL descartável em desenvolvimento; preservar o trabalho.
- F2.1a — concluída documentalmente e integrada pelo PR #25 (merge commit `f409573ce81279adca04365bd537fb385f4812ac`). Branch `docs/f2-1a-inventory-draft`; base original do inventário `074082a755bd023f284cc25b81f2d20b2083a417` preservada como proveniência. A branch histórica `audit/f2-1a-migration-inventory` permanece intacta no SHA `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`; checkpoints histórico `CP-F2.1A-CODEX-20261207.md` e novo `CP-F2.1A-CODEX-20261210.md` são distintos.
- F2.1b.1 — Codex, coleta mínima de metadados somente leitura em 2026-12-11; relatório sanitizado em PR draft #28, branch `docs/f2-1b1-metadata-draft`. Nova coleta sanitizada foi preservada em repositório privado; revisão independente e aceite de suficiência permanecem pendentes. F2.1b.2/.3 não iniciadas.
- F0.2 — documentação integrada pelo PR #12; compatibilidade de catálogo não garante homologação funcional ou segurança integral.
- F0.1 concluída; registro documental integrado pelo PR #15.

## 7. Fatias pendentes

F2.0 a F2.5 (propostas; F2.1a documental integrada pelo PR #25; F2.1b.1 em revisão documental no PR #28; F2.1b.2/.3 pendentes, sem início); F1.5B (decisões pendentes); F1.5C.x (29 falhas na main; no PR #10, 30 em um conjunto diferente); estorno, privacidade e retenção na reserva pública; telefone estrangeiro na tela interna; API e banco da reserva pública; fotos, logotipo oficial, cardápio e contatos da página pública; limpeza das demais telas ao fim da sessão; Heartbeat (F6).

## 8. Último SHA confirmado da main

`f409573ce81279adca04365bd537fb385f4812ac` (merge commit do PR #25), confirmado no GitHub em 2026-12-11; CI pós-merge 48683569942: checks obrigatórios aprovados, 794 testes, 765 aprovados e 29 falhas conhecidas sem regressões. Reconfirme antes de agir.

## 9. PRs ativos (conferidos em 2026-12-11)

| PR | Branch | Estado | Dono | Observação |
|---|---|---|---|---|
| #10 | `fix/f1-5a-audit-observations-blocks` | draft, head `b868e610c1c9eddb82a4c2dfc28dd23d435db407` | Codex | Escopo revisado favoravelmente, homologação parcial; merge não autorizado. |
| #26 | `claude/f4-0-harness-postgres` | draft | Claude | F4.0 em desenvolvimento; preservar branch e harness. |
| #28 | `docs/f2-1b1-metadata-draft` | draft, head informado pelo GitHub | Codex | Coleta F2.1b.1; documental e sanitizado; aguarda revisão independente. |

## 10. Responsáveis atuais e intercambialidade

O proprietário decide autorizações e aprovações. Claude e Codex podem assumir qualquer fase mediante autorização do proprietário, sem responsabilidades técnicas permanentes por IA. Em 2026-12-11: Claude responde pelo PR #26/F4.0; Codex pelo PR #28/F2.1b.1 documental. F2.1a e F3.0d foram integradas pelos PRs #25 e #27; demais responsáveis no quadro de PRs.

Ao assumir atividade, confirme estado remoto e exclusividade. Não altere branch, PR ou arquivos reservados a outro agente ativo.

## 11. Estado dos testes

- Main `d9b4dc1` (anterior): checks obrigatórios aprovados; manifesto de 709 testes, 680 aprovados e 29 falhas conhecidas.
- PR #17, SHA revisado `acd4edb`: execução 48402544229, checks obrigatórios aprovados.
- Main `c8a06f1` (PR #23): manifesto de 794 testes, 765 aprovados e 29 falhas conhecidas idênticas; CI do head aprovada nos três checks obrigatórios (execução 48529993889); CI da main: ver GitHub.
- PR #27, SHA revisado `b99b46872e28473d24bfd8e93aa63a25715cecaa`, integrado em `4f3511c28067791bedf80faa4ab1225a26d02f31`; CI pós-merge 48680817251: 794 testes, 765 aprovados e 29 falhas conhecidas; detector `added: []`, `removed: []`, `changedErrors: []`, `runtime.unhandledErrors: 0`, `runtime.moduleErrors: 0`; checks obrigatórios passaram. Os erros locais de teardown JSDOM permanecem dívida técnica, fora do escopo.
- Main `f409573ce81279adca04365bd537fb385f4812ac` (merge PR #25): CI pós-merge 48683569942; `installation-windows`, `isolated-checks` e `regressions` passaram. Vitest manteve 794 testes, 765 aprovados e 29 falhas conhecidas; detector sem regressões (`added: []`, `removed: []`, `changedErrors: []`).
- PR #10 `b868e61`: execução 47957102266, checks obrigatórios aprovados; 379 testes, 349 aprovados e 30 falhas conhecidas. Browser em fixture simulada validou handler inline, não homologação integrada.
- Checks obrigatórios para a main: `installation-windows`, `isolated-checks`, `regressions`. O `vitest` **não** é obrigatório enquanto houver falhas conhecidas e continua aparecendo como falho (esperado). Detalhes: `docs/F1.4-ci.md`.
- Nenhum teste ponta a ponta contra o banco hospedado foi feito.

## 12. Bloqueios técnicos

- Configuração do Auth do Supabase não verificada (F2.0); crítica para o alcance de usuários externos ao sistema interno.
- F2.1b.1: nova coleta sanitizada `20261211T121158Z_F2.1b1_codex` preservada em branch privada, com manifesto verificado; revisão independente e aceite de suficiência pendentes no PR #28. F2.1b.2/.3 não iniciadas nem autorizadas.
- Dívida técnica F3.0d: duas rejeições tardias foram reproduzidas apenas na execução local do arquivo completo após teardown JSDOM; mantida registrada sem ampliar esta atividade. CI pós-merge satisfez as métricas runtime do detector.
- PR #10: homologação parcial, decisão sobre integridade e autorização específica pendentes; nenhum INSERT de teste hospedado nesta atividade.
- Falhas de teste conhecidas (29 na main) aguardam decisões de produto (F1.3/F1.5B/F1.5C.x).
- Workflow `Supabase Heartbeat` desativado e com as 21 execuções disponíveis em falha: manter desativado; decisão encaminhada à fase de infraestrutura e monitoramento (F6).
- Pendência de segurança: revisar a limpeza de dados das demais telas no encerramento ou troca de sessão; limitações da F1.5C.3 continuam. Não há declaração de segurança integral.
- Acesso HTTPS direto ao endpoint do Auth do projeto foi recusado pelo proxy do ambiente da sessão (não contornado).
- A documentação F0.1 foi integrada pelo PR #15.

## 13. Decisões aprovadas

- O código público de produção é a base da main (`productlog.md`, PL-2026-11-04-002).
- Cortesia é categoria contabilizada separadamente; telefone com DDD e máscara, sem truncamento, com suporte a +55 (PL-2026-11-04-003/006).
- Main protegida por ruleset administrativo (PR e checks obrigatórios; detalhes fora do repositório público). Todo trabalho entra por PR; sem force push.
- Vitest permanece não obrigatório enquanto existirem as falhas conhecidas; detector compara identidades, sem compensação numérica.
- Nenhuma limpeza automática, agendamento ou exclusão de logs antes de política de retenção explicitamente aprovada.
- Repositório público: relatórios privados completos e detalhes exploráveis não são publicados; coleta é reproduzível de forma somente leitura (`docs/auditoria-supabase-reproducao-somente-leitura.md`).
- Correções do plano F2 não serão implementadas sem aprovação por fatia.
- Home sem conexão ou com falha (2026-12-09): manter os últimos dados válidos do dia com aviso de desatualização; nunca usá-los como confirmação de disponibilidade (PL-2026-12-09-002).
- Reserva pública (2026-12-09): regras RO-01 a RO-12 (PL-2026-12-09-005); estorno (RO-09) pendente.
- Página pública (2026-12-09): abertura com a imagem do conceito e animação minimalista da assinatura (PL-2026-12-09-007).
- Complementares (PL-2026-12-09-006): crianças contam no limite e não ocupam linha; 4 adultos exigem 2 linhas seguidas; telefones internacionais em E.164; só dados sintéticos no Sandbox.

## 13b. Requisitos obrigatórios da futura API (F3.0c encerrada em 2026-12-10)

O servidor simulado **não** é apropriado para produção. A API real deve ter: (1) identificação individual e persistente das tentativas financeiras; (2) versão autoritativa dos estados gerada pelo servidor; (3) prazo original da reserva imutável; (4) conciliação de ocorrências financeiras posteriores à confirmação; (5) idempotência persistente; (6) atomicidade transacional; (7) recuperação após recarregamento e falhas de comunicação; (8) proteção contra abuso e acúmulo de reservas temporárias. Mapeamento em `docs/F4-F7-proposta-motor-transacional.md`.

## 14. Decisões pendentes

Política de retenção do log; retomada seletiva do Log v4 e granularidade do registro de no-show (F1.5B); autoridade e desenho de recriação de reservas; autoria/confiabilidade do conteúdo do log (eventos gerados no servidor); consumo do Power BI e decisão das views (F2.3); modelo de perfis (F2.4); local privado durável para evidências brutas; eventual integração do PR #10. Para a reserva pública: estorno, privacidade e retenção, liberação de linhas extras e ativação; recuperação da reserva após recarregar a página. Proposta F4–F7: D1–D5, D7 e D10 decididas pelo proprietário em 2026-12-10 (registradas na §2 da proposta); **pendentes**: D6 (política definitiva de retenção; só dados sintéticos até lá), D8 (política comercial e legal de estorno antes de operação real) e D9 (hospedagem da API; Supabase de homologação já decidido como independente). Versão do PostgreSQL (histórico: 17, relatório privado da F0.2) e extensões (histórico: sem `pg_cron`/`pg_net`, F0.2B) são evidência histórica, não configuração atual verificada.

## 15. Autorizações e propostas

- Autorização encerrada: Codex estabilizou testes intermitentes F3.0d em branch independente; PR #27 foi integrado com autorização específica, merge commit e sem bypass. Nenhuma alteração funcional, baseline, detector, workflows ou dependências.
- Autorização atual: retomada F2.1b.1 somente leitura e persistência privada da coleta sanitizada, sem escrita hospedada nem acesso a registros individuais, Auth ou segredos. PR #28 documental, draft e sem autorização de merge. F2.1b.2/.3 não estão autorizadas.
- PR #10 permanece draft sem autorização de merge e não deve ser modificado.
- PR #24 integrou a proposta F4–F7. PR #26/F4.0 é mantido pelo Claude; apenas o SHA novo da main foi comunicado para sincronização, sem alteração da branch/harness. PR #25 foi integrado por autorização específica. PR #28 contém apenas documentação sanitizada.
- F1.5B, F1.5C.x, F2, o restante da F3 e fases posteriores são propostas ou planejamento. Nenhuma execução funcional decorre deste painel.
- Não fazer merge do PR #28. Nenhum deploy, migration, db push, repair, alteração de permissões/Auth/RLS, escrita hospedada ou alteração do ruleset foi executado ou autorizado por esta atividade. A integração do PR #25 ocorreu pelo SHA aprovado, merge commit e sem bypass.

## 16. Próxima atividade exata

1. Revisão independente do PR #28 atualizado e de seus gates; não fazer merge nesta rodada.
2. Para F2.1b.2, primeiro revisar e aceitar a evidência privada preservada, aguardar aprovação/integração do harness F4.0 do Claude e autorização específica. Reutilizar componentes aprovados, sem duplicar harness; calcular hashes e comparar baseline em PostgreSQL descartável com dados sintéticos. Não tratar o replay de 20 migrations como prova de equivalência, especialmente pela atomicidade própria da migration `20261021005822`.
3. F2.1b.3 continua separada e não iniciada; exige política e autorização próprias, distinguindo schema sintético de backup real com dados pessoais, nunca em desenvolvimento. F4.1 segue bloqueada até baseline aprovado, replay reproduzível e autorização específica.
4. Preservar PR #10, PR #26, o harness e os registros do Claude.

## 17. Links

- Checkpoints: `docs/checkpoints/` (modelo: `MODELO.md`; atividade F3.0d integrada: `CP-F3.0C-TESTES-CODEX-20261210.md`; atividade F2.1a: `CP-F2.1A-CODEX-20261210.md`; última atividade F4–F7: `CP-F4F7-PROPOSTA-CLAUDE-20261210.md`; F3.0c.3: `CP-F3.0C3-CLAUDE-20261209.md`; anteriores: `CP-F3.0C2-CLAUDE-20261209.md`, `CP-F3.0C1-CLAUDE-20261209.md`, `CP-F3.0B-CLAUDE-20261209.md`, `CP-F3.0A-CLAUDE-20261209.md`, `CP-F1.5C3-CLAUDE-20261209.md`, `CP-F1.5C2-CLAUDE-20261209.md`; F1.5A.1: `CP-F1.5A.1-CODEX-20261207.md`; F2.1a: checkpoint histórico `CP-F2.1A-CODEX-20261207.md` na branch `audit/f2-1a-migration-inventory`; novo checkpoint `CP-F2.1A-CODEX-20261210.md` e relatório `docs/F2.1a-inventario-migrations.md` integrados pelo PR #25; F2.1b.1: `CP-F2.1B1-CODEX-20261211.md` e `docs/F2.1b.1-metadados-hospedados.md` no PR draft #28 `docs/f2-1b1-metadata-draft`; continuidade integrada: `CP-CONTINUIDADE-CLAUDE-20261207.md`).
- Reserva pública: `docs/F3.0b-contrato-reserva-publica.md`, `docs/F3.0c3-contrato-idempotencia.md`; proposta do motor: `docs/F4-F7-proposta-motor-transacional.md`; execução local do protótipo: `work/osteria-publica/README.md` ("Como executar em qualquer computador").
- Análise e CI: `docs/F1.3-falhas-vitest.md`, `docs/F1.3-proposta-ci.md`, `docs/F1.4-ci.md`.
- Segurança: `docs/F0.2B-auditoria-complementar-sanitizada.md`, `docs/F2-plano-seguranca.md`, `docs/auditoria-supabase-reproducao-somente-leitura.md`. Relatório público da F0.2 e checkpoint CP-F0.2 integrados na main pelo PR #12.
- Proposta F1.5B: branch `audit/f1-5b-log-noshows`, `docs/F1.5B-proposta-log-noshows.md`.
- Histórico do produto: `productlog.md`; plano antigo: `plano_de_ação.md`; LGPD: `LGPD.md`.

## Registro por agente

Cada agente edita apenas o próprio bloco, resumido (detalhes no checkpoint).

### Claude
- Estado: F3.0c concluída (PR #23 integrado); proposta técnica F4–F7 revisada (T1–T8, D1–D10) em PR draft, aguardando revisão final. Checkpoint: `docs/checkpoints/CP-F4F7-PROPOSTA-CLAUDE-20261210.md`.
- F1.5C.2 concluída (PR #17 integrado).
- Atividades anteriores (continuidade, F0.2, F0.2B) concluídas e integradas.

### Codex
- F3.0d concluída e integrada pelo PR #27; merge commit da main `4f3511c28067791bedf80faa4ab1225a26d02f31`. Correção restrita aos testes; dívida local de teardown JSDOM mantida no checkpoint.
- (Registro anterior) Responsável pela proposta documental F1.5A.1, depois integrada pelo PR #16; PR #10 preservado e sem autorização de merge.
- (Registrado por Claude a pedido do proprietário, 2026-12-09) Atividade anterior: F2.1a em WIP, branch histórica `audit/f2-1a-migration-inventory` (`8c96a3f`), checkpoint `CP-F2.1A-CODEX-20261207.md`. O inventário foi publicado no PR #25 na branch `docs/f2-1a-inventory-draft`; não confundir com a branch histórica.
- F2.1a documental em revisão no PR #25 (draft), branch `docs/f2-1a-inventory-draft`, sincronizada por merge da main `4f3511c28067791bedf80faa4ab1225a26d02f31`; proveniência do inventário permanece a main original `074082a755bd023f284cc25b81f2d20b2083a417`. Branch histórica `audit/f2-1a-migration-inventory` intacta em `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`; checkpoints histórico e novo permanecem distintos. Próxima ação: revisão independente do PR #25; F2.1b.1 requer autorização específica. PR #10 e PR #26 do Claude preservados.
- Histórico anterior à retomada: em 2026-12-11, PR #25 integrado em `f409573ce81279adca04365bd537fb385f4812ac`; F2.1b.1 coletou metadados somente leitura no projeto confirmado. PR draft #28/branch `docs/f2-1b1-metadata-draft`; evidências brutas sem armazenamento privado durável (bloqueio registrado). Próxima ação: revisão independente do PR #28; F2.1b.2/.3 não iniciadas.

- Retomada F2.1b.1: coleta `20261211T121158Z_F2.1b1_codex` persistida em branch privada `evidencias/f2-1b1-coleta-20261211`, commit dos artefatos `ff0dc7d2bace7c487b9ef574fd2342e061d19a9f`; manifesto com 18 arquivos verificado. Aguardam revisão independente os artefatos e o PR #28; F2.1b.2/.3 não autorizadas.
