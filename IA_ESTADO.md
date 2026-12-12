# IA_ESTADO — Painel central de continuidade (Osteria Di Lucca)

Repositório público. Leia primeiro `AGENTS.md` e `CLAUDE.md`, depois este painel, depois **confira o estado real do GitHub** (o GitHub prevalece sobre este arquivo). Este painel descreve estado, não histórico; o histórico está em `docs/checkpoints/` e `productlog.md`. Nada aqui autoriza merge, deploy, migration, mudança de permissões ou escrita no banco.

- Última atualização: consolidação RO-13 pelo Codex; o SHA deste painel é o commit do PR #33 no GitHub.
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
| F2.0–F2.5 | Plano de segurança (Auth, migrations, privilégios, views/Power BI, perfis, separação de interfaces) | Proposta; `docs/F2-plano-seguranca.md`; F2.1a integrada pelo PR #25; F2.1b.1 em revisão documental no PR #28; F2.1b.2/.3 não iniciadas e dependem de revisão e autorização próprias |
| F3 | Refatoração e arquitetura modular | F3.0a, F3.0b e F3.0c (c.1 a c.3, PRs #19 a #23) concluídas; **F3.0c encerrada**: protótipo completo de reserva pública e pagamento simulado, isolado, não apropriado para produção. F3.0d estabilização de teste integrada pelo PR #27; dívida local de teardown JSDOM registrada; restante da F3 não autorizado |
| F4 | Motor central de disponibilidade e reservas | Proposta técnica F4–F7 integrada pelo PR #24; **F4.0** (harness PostgreSQL 17 descartável) **integrada pelo PR #26** (merge commit `714351efb8913566c1d12b5101aec0220e38e77c`, head aprovado `ac1e5038ce18ab2ed03020a9f481fdc1674510e5`); F4.1 bloqueada: depende da evidência F2.1a/F2.1b aprovada/reconciliada e de autorização específica |
| F5 | Integração das operações internas ao motor central | Subdividida em F5a (proteção transacional de toda operação interna que altera capacidade, obrigatória antes do fluxo público integrado) e F5b (melhorias complementares, adiáveis). |
| F6 | Ambientes e API segura | Etapa essencial do MVP Sandbox; requer autorização específica, dependências de segurança e ambiente isolado. |
| F7 | Reservas temporárias durante pagamento | **Retirada por RO-13; número preservado sem renumerar F8–F14.** Pagamentos pendentes não ocupam mesas. |
| F8 | Mercado Pago em sandbox | Cartão de crédito e PIX, após pré-verificação obrigatória e aviso ao cliente. Etapa essencial do MVP Sandbox; requer autorização própria. |
| F9 | Webhooks, estornos e conciliação | Pagamento verificado, reserva após revalidação transacional; indisponibilidade gera ocorrência e estorno integral inicialmente manual. |
| F10 | Dashboard financeiro | Mínimo operacional autorizado para intenções pendentes/ocorrências, restrito ao painel financeiro autorizado; BI completo é adiável. |
| F11 | Landing page da Osteria | Protótipo isolado integrado (F3.0c.1); publicação não autorizada |
| F12 | Homologação integrada | Homologação Sandbox com dados sintéticos e cenários de concorrência, revalidação, aviso e atendimento; essencial antes de qualquer ativação. |
| F13 | Ativação controlada em produção | Planejado; implementação ainda não autorizada |
| F14 | Monitoramento e manutenção | Planejado; implementação ainda não autorizada |

## 4. Fase atual

Fortalecimento (F1.x), segurança (F0.2/F2) e preparação do motor de reservas. F2.1b.1 integrada pelo PR #28; proposta F2.1b.2 integrada pelo PR #30. F2.1b.2a permanece no PR #31 (Claude), preservado e fora desta atividade; confirmar no GitHub o head e a revisão independente antes de qualquer etapa dependente. X6 integrada pelo PR #32 em `e0d367b`. RO-13 está consolidada documentalmente no PR #33; nenhuma implementação está autorizada por esta atividade.

### Caminho prioritário até o MVP Sandbox

Essenciais, sujeitos a autorização específica por fatia:
1. Completar e revisar dependências F2 e integridade de migrations; não iniciar implementação baseada em artefatos não integrados.
2. F4.1/F4.2 em ambiente descartável: registrar intenção sem reter disponibilidade, checar antecedência antes do pagamento e, após pagamento verificado, revalidar validade comercial/capacidade na mesma transação antes de criar reserva ou ocorrência.
3. F5a obrigatória: transacionar todas as operações internas que afetem capacidade sob mecanismo compatível com a confirmação pública; homologar concorrência.
4. F6 isolada e segura; F8/F9 Sandbox com cartão e PIX, webhooks verificados e estorno integral manual em caso aprovado sem disponibilidade.
5. F10 mínimo no painel financeiro autorizado; F11 com pré-verificação obrigatória, aviso antes do pagamento e aviso imediato com atendimento humano em indisponibilidade.
6. F12 homologação ponta a ponta com dados sintéticos. Isso entrega Sandbox, não libera produção.

Adiáveis: F5b e seus aperfeiçoamentos que não alterem capacidade; BI financeiro completo além da operação mínima autorizada; automação de purga/rotinas administrativas (a regra de retenção de dados é definida separadamente); F13/F14. Nenhuma operação que afete capacidade pode ser classificada como F5b.

## 5. Fatias concluídas

F1.1 (PR #8), F1.2/F1.3 (PR #9), F1.4 (PR #11), F1.5C.1 (PR #13), F1.5C.2 (PR #17), F1.5C.3 (PR #18), F3.0a (PR #19), F3.0b (PR #20), F3.0c.1 (PR #21), F3.0c.2 (PR #22) e F3.0c.3 (PR #23, merge commit `c8a06f1`) e F3.0d (estabilização de testes, PR #27, merge commit `4f3511c`), todos integrados à main. F0.2 e F0.1 têm registro documental integrado (PRs #12 e #15). F2.1a integrada (PR #25); F4.0 integrada (PR #26), com registro documental integrado pelo PR #29.

## 6. Fatias em andamento

- F1.5A — PR #10 draft, head `b868e610c1c9eddb82a4c2dfc28dd23d435db407`; homologação parcial, merge não autorizado.
- F2.1b.1 — PR #28 integrado em `64bc197`; coleta sanitizada e parecer do Claude preservados conforme os registros anteriores. Esse aceite documental não aprova baseline semântico ou de segurança.
- F2.1b.2 — proposta D1–D9 integrada pelo PR #30 em `e0a6767`; 2a no PR #31 e X6 no PR #32 são frentes independentes. X6 implementada, em revisão; 2b, F2.1b.3 e F4.1 não iniciadas.

## 7. Fatias pendentes

F2.0 a F2.5 (F2.1b.2a no PR #31 preservado; 2b e F2.1b.3 dependem das respectivas revisões/autorização); F1.5B (decisões pendentes); F1.5C.x (29 falhas na main; no PR #10, 30 em um conjunto diferente); definir separadamente retenção administrativa dos dados da intenção; telefone estrangeiro na tela interna; API e banco da reserva pública; fotos, logotipo oficial, cardápio e contatos da página pública; limpeza das demais telas ao fim da sessão; Heartbeat (F6).

## 8. Último SHA confirmado da main

`e0d367b00c8be5b0bcd326ad930fd8b3771fe8e2` (merge do PR #32/X6), confirmado como base atual do PR #33. CI pós-merge registrada no GitHub: quality com gates obrigatórios aprovados e baseline Vitest 794 testes, 765 aprovados e 29 falhas conhecidas; PostgreSQL harness aprovado. Reconfirme a main antes de qualquer integração.

## 9. PRs ativos (conferidos em 2026-12-11)

| PR | Branch | Estado | Dono | Observação |
|---|---|---|---|---|
| #10 | `fix/f1-5a-audit-observations-blocks` | draft, head `b868e610c1c9eddb82a4c2dfc28dd23d435db407` | Codex | Homologação parcial; merge não autorizado. |
| #28 | `docs/f2-1b1-metadata-draft` | integrado em `64bc197` | Codex | F2.1b.1 documental, com ressalvas. |
| #30 | `claude/f2-1b2-proposta` | integrado em `e0a6767` | Claude | Proposta F2.1b.2; decisões D1–D9 aprovadas. |
| #31 | `claude/f2-1b2a-normalizador` | draft; head conferido `bbfcdab56b6b25357a446609a51d1c8ae998f255` | Claude | Etapa 2a; correções R01–R07; aguarda nova auditoria independente. Preservar branch e `scripts/f2-1b2/`. |
| #32 | `codex/f2-1b2-x6-replay-shared` | integrado em `e0d367b` | Codex | X6, extração compartilhada de replay; testes em PostgreSQL descartável. |
| #33 | `claude/regra-sem-retencao` | draft; head conferido no GitHub | Codex (transferência formal do Claude) | Consolidação documental P1–P11 RO-13; sem CI, código, merge ou deploy. |

PRs #25, #26 e #29 foram integrados; #5 está fechado.

## 10. Responsáveis atuais e intercambialidade

O proprietário decide autorizações e aprovações. Claude e Codex podem assumir qualquer fase mediante autorização do proprietário. Claude permanece responsável pelo PR #31 (2a), preservado e sem alterações nesta atividade. A consolidação RO-13 foi transferida formalmente ao Codex no PR #33; não há alteração em `scripts/f2-1b2/`.

Ao assumir atividade, confirme estado remoto e exclusividade. Não altere branch, PR ou arquivos reservados a outro agente ativo.

## 11. Estado dos testes

- Main `e0d367b`: CI pós-merge do PR #32 registrada no GitHub; checks obrigatórios e harness PostgreSQL aprovados. Baseline Vitest: 794 testes, 765 aprovados e 29 falhas conhecidas; sem novas/removidas/alteradas no detector de regressões.
- PR #32, código SHA `640e62be2ae9405bedb00c0d3faa5f902ec14310`: Quality 48906044222 com `installation-windows`, `isolated-checks` e `regressions` aprovados; Vitest 794/765/29, igual ao baseline; detector sem `added`, `removed` ou `changedErrors`. Harness PostgreSQL 48906044232 aprovado: experimentos 20/20, autotestes 29/29, replay 20/20 em PostgreSQL 17.12, 13 tabelas e limpeza comprovada. Quatro novos casos/subtestes contados no harness; dois testes reais verificam consulta ao catálogo com conexão aberta e limpeza mesmo após falha do gancho.
- Main `d9b4dc1` (anterior): checks obrigatórios aprovados; manifesto de 709 testes, 680 aprovados e 29 falhas conhecidas.
- PR #17, SHA revisado `acd4edb`: execução 48402544229, checks obrigatórios aprovados.
- Main `c8a06f1` (PR #23): manifesto de 794 testes, 765 aprovados e 29 falhas conhecidas idênticas; CI do head aprovada nos três checks obrigatórios (execução 48529993889); CI da main: ver GitHub.
- PR #27, SHA revisado `b99b46872e28473d24bfd8e93aa63a25715cecaa`, integrado em `4f3511c28067791bedf80faa4ab1225a26d02f31`; CI pós-merge 48680817251: 794 testes, 765 aprovados e 29 falhas conhecidas; detector `added: []`, `removed: []`, `changedErrors: []`, `runtime.unhandledErrors: 0`, `runtime.moduleErrors: 0`; checks obrigatórios passaram. Os erros locais de teardown JSDOM permanecem dívida técnica, fora do escopo.
- PR #28, referência documentalmente aprovada `aa48c6b0d6088ff9325488f434c94cc6d7862efe`: sem workflow associado; o proprietário agora autorizou a CI existente, inclusive SQL isolado em PGlite. Consulte o head e as execuções reais no GitHub; não atribua resultados de um SHA a outro.
- PR #10 `b868e61`: execução 47957102266, checks obrigatórios aprovados; 379 testes, 349 aprovados e 30 falhas conhecidas. Browser em fixture simulada validou handler inline, não homologação integrada.
- Checks obrigatórios para a main: `installation-windows`, `isolated-checks`, `regressions`. O `vitest` **não** é obrigatório enquanto houver falhas conhecidas e continua aparecendo como falho (esperado). Detalhes: `docs/F1.4-ci.md`.
- Nenhum teste ponta a ponta contra o banco hospedado foi feito.

## 12. Bloqueios técnicos

- Configuração do Auth do Supabase não verificada (F2.0); crítica para o alcance de usuários externos ao sistema interno.
- F2.1b.1: coleta sanitizada preservada em branch privada; parecer independente do Claude registrado (aprovado com ressalvas; sem baseline semântico ou de segurança); aceite final de suficiência e decisão sobre coleta complementar pendentes. F2.1b.2/.3 não iniciadas e aguardam autorização própria.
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
- Reserva pública: RO-01 a RO-12 permanecem no histórico (PL-2026-12-09-005); RO-13 P1–P11 aprovadas e consolidadas em PL-2026-12-12-011. Estorno integral inicialmente manual; retenção administrativa de dados da intenção definida separadamente.
- Página pública (2026-12-09): abertura com a imagem do conceito e animação minimalista da assinatura (PL-2026-12-09-007).
- Complementares (PL-2026-12-09-006): crianças contam no limite e não ocupam linha; 4 adultos exigem 2 linhas seguidas; telefones internacionais em E.164; só dados sintéticos no Sandbox.

## 13b. Requisitos obrigatórios da futura API (F3.0c encerrada em 2026-12-10)

O servidor simulado **não** é apropriado para produção. A API real deve ter: (1) identificação individual e persistente das tentativas financeiras; (2) versão autoritativa dos estados gerada pelo servidor; (3) prazo original da reserva imutável; (4) conciliação de ocorrências financeiras posteriores à confirmação; (5) idempotência persistente; (6) atomicidade transacional; (7) recuperação após recarregamento e falhas de comunicação; (8) proteção contra abuso e acúmulo de reservas temporárias. Mapeamento em `docs/F4-F7-proposta-motor-transacional.md`.

## 14. Decisões pendentes

Política de retenção do log; retomada seletiva do Log v4 e granularidade do registro de no-show (F1.5B); autoridade e desenho de recriação de reservas; autoria/confiabilidade do conteúdo do log (eventos gerados no servidor); consumo do Power BI e decisão das views (F2.3); modelo de perfis (F2.4); revisão independente e aceite da suficiência da coleta privada sanitizada; eventual integração do PR #10. Para a reserva pública: RO-13 P1–P11 aprovadas. A retenção/purga administrativa dos dados da intenção (P4) ainda precisa de definição separada; liberação de linhas extras e ativação continuam dependendo de autorização e planejamento próprios. Proposta F4–F7: D1–D5, D7 e D10 decididas em 2026-12-10; P1–P11 da RO-13 agora aprovadas; D8/P1 define estorno integral inicialmente manual. D6/P4 mantém pendente apenas a política administrativa de retenção/purga dos dados de intenção; D9 e hospedagem seguem dependentes de autorização e confirmação de ambiente. Versão do PostgreSQL e extensões continuam como evidência histórica, não como configuração atual verificada. Versão do PostgreSQL (histórico: 17, relatório privado da F0.2) e extensões (histórico: sem `pg_cron`/`pg_net`, F0.2B) são evidência histórica, não configuração atual verificada.

## 15. Autorizações e propostas

- Decisão comercial RO-13 P1–P11 aprovada pelo proprietário: sem retenção temporária; reserva só após pagamento verificado e revalidação transacional; P1–P11 consolidadas no PR #33 exclusivamente documental. Estorno integral inicialmente manual; cartão e PIX; F5a obrigatória e F5b adiável; F7 retirada sem renumeração. Proibidos nesta atividade: implementação, migrations, banco hospedado, harness, CI, merge e deploy. P4 exige definir retenção administrativa dos dados separadamente.

- X6 integrada pelo PR #32; preservar PR #31 (Claude) sem alterações. A consolidação RO-13 é documental e não autoriza código, testes, migrations, banco hospedado, harness, execução de CI, merge ou deploy.
- Proibidos: consultar Supabase hospedado; executar SQL histórico recuperado; alterar migrations, PR #10, PR #31 ou evidências privadas; tocar `scripts/f2-1b2/`; iniciar 2b, F2.1b.3 ou F4.1; deploy, merge ou alteração de proteções.

## 16. Próxima atividade exata

1. Concluir a revisão independente do head atual do PR #31 (Claude) e manter esse PR separado; conferir o estado remoto antes de qualquer passo dependente.
2. Revisar o head documental do PR #33 (RO-13) e aguardar autorização explícita do proprietário para integração; manter draft, sem merge.
3. A etapa 2b e F4.1/F4.2 permanecem não autorizadas; qualquer implementação posterior exige autorização própria. Preservar PR #10 e PR #31.

## 17. Links

- RO-13: decisões P1–P11 consolidadas no PR #33 draft; checkpoint original de Claude `CP-RO13-SEM-RETENCAO-CLAUDE-20261212.md` preservado e checkpoint de transferência/consolidação `CP-RO13-CONSOLIDACAO-CODEX-20261212.md`.

- Checkpoints: `docs/checkpoints/` (modelo: `MODELO.md`; atividade F3.0d integrada: `CP-F3.0C-TESTES-CODEX-20261210.md`; F4.0: `CP-F4.0-CLAUDE-20261210.md`; F2.1b.1: `CP-F2.1B1-CODEX-20261211.md` e `docs/F2.1b.1-metadados-hospedados.md` no PR #28; atividade F2.1a: `CP-F2.1A-CODEX-20261210.md`; última atividade F4–F7: `CP-F4F7-PROPOSTA-CLAUDE-20261210.md`; F3.0c.3: `CP-F3.0C3-CLAUDE-20261209.md`; anteriores: `CP-F3.0C2-CLAUDE-20261209.md`, `CP-F3.0C1-CLAUDE-20261209.md`, `CP-F3.0B-CLAUDE-20261209.md`, `CP-F3.0A-CLAUDE-20261209.md`, `CP-F1.5C3-CLAUDE-20261209.md`, `CP-F1.5C2-CLAUDE-20261209.md`; F1.5A.1: `CP-F1.5A.1-CODEX-20261207.md`; F2.1a: checkpoint histórico `CP-F2.1A-CODEX-20261207.md` na branch `audit/f2-1a-migration-inventory`; novo checkpoint `CP-F2.1A-CODEX-20261210.md` e relatório `docs/F2.1a-inventario-migrations.md` integrados pelo PR #25; continuidade integrada: `CP-CONTINUIDADE-CLAUDE-20261207.md`).
- Reserva pública: `docs/F3.0b-contrato-reserva-publica.md`, `docs/F3.0c3-contrato-idempotencia.md`; proposta do motor: `docs/F4-F7-proposta-motor-transacional.md`; execução local do protótipo: `work/osteria-publica/README.md` ("Como executar em qualquer computador").
- Análise e CI: `docs/F1.3-falhas-vitest.md`, `docs/F1.3-proposta-ci.md`, `docs/F1.4-ci.md`.
- Segurança: `docs/F0.2B-auditoria-complementar-sanitizada.md`, `docs/F2-plano-seguranca.md`, `docs/auditoria-supabase-reproducao-somente-leitura.md`. Relatório público da F0.2 e checkpoint CP-F0.2 integrados na main pelo PR #12.
- Proposta F1.5B: branch `audit/f1-5b-log-noshows`, `docs/F1.5B-proposta-log-noshows.md`.
- Histórico do produto: `productlog.md`; plano antigo: `plano_de_ação.md`; LGPD: `LGPD.md`.

## Registro por agente

Cada agente edita apenas o próprio bloco, resumido (detalhes no checkpoint).

### Claude
- Estado: F3.0c concluída; proposta F4–F7 integrada (PR #24); F4.0 integrada (PR #26, merge `714351efb8913566c1d12b5101aec0220e38e77c`). Checkpoint: `docs/checkpoints/CP-F4.0-CLAUDE-20261210.md`. O teste intermitente de reserva foi corrigido pela F3.0d (PR #27, Codex). Checkpoint da proposta: `docs/checkpoints/CP-F4F7-PROPOSTA-CLAUDE-20261210.md`.
- RO-13: análise original e transferência formal do Claude permanecem registradas no PR #33 e no checkpoint `CP-RO13-SEM-RETENCAO-CLAUDE-20261212.md`. O estado vigente P1–P11 foi consolidado pelo Codex no PR #33; checkpoint próprio `CP-RO13-CONSOLIDACAO-CODEX-20261212.md`. Nada implementado.
- F1.5C.2 concluída (PR #17 integrado).
- Atividades anteriores (continuidade, F0.2, F0.2B) concluídas e integradas.
- F2.1b.2: proposta documental (sem implementação) em `docs/F2.1b.2-proposta-pareamento-baseline.md`, branch `claude/f2-1b2-proposta`, revisão 3 (decisões D1–D9 aprovadas), aguardando revisão independente e autorização de integração; 2a/2b não iniciam antes dessa integração, e 2b depende da integração da X6 (Codex). Checkpoint: `docs/checkpoints/CP-F2.1B2-PROPOSTA-CLAUDE-20261211.md`. PR #30 em draft.

### Codex

**Estado atual:** continuidade RO-13 P1–P11 consolidada documentalmente no PR #33 draft (branch `claude/regra-sem-retencao` sob transferência formal); aguarda revisão independente do ChatGPT. PR #31 permanece separado e preservado; a revisão da F2.1b.2a é independente. Nenhuma implementação RO-13 está autorizada.

**Registros históricos:** os apontamentos abaixo descrevem estados e próximas ações da época; não são tarefas atuais.

- F3.0d concluída e integrada pelo PR #27; merge commit da main `4f3511c28067791bedf80faa4ab1225a26d02f31`. Correção restrita aos testes; dívida local de teardown JSDOM mantida no checkpoint.
- (Registro anterior) Responsável pela proposta documental F1.5A.1, depois integrada pelo PR #16; PR #10 preservado e sem autorização de merge.
- (Registrado por Claude a pedido do proprietário, 2026-12-09) Atividade anterior: F2.1a em WIP, branch histórica `audit/f2-1a-migration-inventory` (`8c96a3f`), checkpoint `CP-F2.1A-CODEX-20261207.md`. O inventário foi publicado no PR #25 na branch `docs/f2-1a-inventory-draft`; não confundir com a branch histórica.
- Registro histórico anterior à integração: F2.1a documental em revisão no PR #25 (draft), branch `docs/f2-1a-inventory-draft`, sincronizada por merge da main `4f3511c28067791bedf80faa4ab1225a26d02f31`; proveniência do inventário permanece a main original `074082a755bd023f284cc25b81f2d20b2083a417`. Branch histórica `audit/f2-1a-migration-inventory` intacta em `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`; checkpoints histórico e novo permanecem distintos. Próxima ação: revisão independente do PR #25; F2.1b.1 requer autorização específica. PR #10 e PR #26 do Claude preservados.

- Histórico anterior à retomada: em 2026-12-11, PR #25 integrado em `f409573ce81279adca04365bd537fb385f4812ac`; F2.1b.1 coletou metadados somente leitura no projeto confirmado. PR draft #28/branch `docs/f2-1b1-metadata-draft`; evidências brutas sem armazenamento privado durável (bloqueio registrado). Próxima ação: revisão independente do PR #28; F2.1b.2/.3 não iniciadas.

- Histórico da retomada F2.1b.1: coleta `20261211T121158Z_F2.1b1_codex` persistida em branch privada `evidencias/f2-1b1-coleta-20261211`, commit dos artefatos `ff0dc7d2bace7c487b9ef574fd2342e061d19a9f`; manifesto com 18 arquivos verificado. Aguardam revisão independente os artefatos e o PR #28; F2.1b.2/.3 não autorizadas.
