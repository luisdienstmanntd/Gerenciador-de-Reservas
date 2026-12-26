# IA_ESTADO — Painel central de continuidade (Osteria Di Lucca)

Repositório público. Leia primeiro `AGENTS.md` e `CLAUDE.md`, depois este painel, depois **confira o estado real do GitHub** (o GitHub prevalece sobre este arquivo). Este painel descreve estado, não histórico; o histórico está em `docs/checkpoints/` e `productlog.md`. Nada aqui autoriza merge, deploy, migration, mudança de permissões ou escrita no banco.

- Última atualização: 2026-12-26 (America/Sao_Paulo) por Claude (**S2.4b integrada e homologada** (PR #48, head `f5408722678d6b870d5bd45144199fb1bbb94311`, main `1756f569bd434ba9cabd98f4493229a529259a8c`); **S2.5 (comparação estrutural E2 e inventário) em PR draft**, branch `claude/s2-5-comparacao-e2-20261226`, `docs/S2.5-relatorio.md`; aguarda auditoria independente e decisão do proprietário; **nenhuma função de negócio implementada**) | Anterior: 2026-12-24 (America/Sao_Paulo) por Claude (**S2.4b — revisão corretiva final S24B-05..07 no PR #48 (draft)**: rotina restrita ao fechamento de no-show; F31 única escritora de `reservas_log`; INVOKER medido (só leitura) e adendo F19 DEFINER atualizado, NÃO ratificado; `test:s2-4b` 50/50; cadeia de 37 `6b20200014a2c231905cd5ac66e302eb6ddf2b1b443f34dc2e684a7fe449f799`; código testado `bbdaef1`, fail-before `6745a58`; aguardando auditoria independente; **F35, F11b e funções públicas NÃO implementadas**) | Anterior: 2026-12-22 (America/Sao_Paulo) por Claude (**S2.4b — revisão corretiva S24B-01..04 aplicada no PR #48 (draft)**, branch `claude/s2-4b-auditoria-definitiva-20261220`: efeito derivado sem alterar a reserva (`declarar_efeito_derivado`), evento de sessão interno (`registrar_evento_sessao`), vínculo confiável com execuções (`checar_execucao`) e adendo PROPOSTO não ratificado para F19 DEFINER (`docs/S2.4b-adendo-proposto-F19-definer.md`); `test:s2-4b` 47/47; cadeia de 37 `344fd88ef6eab88b491485507e193f2a86b205335534e5ea6612af24b1580bff`; código testado `62c876c`, fail-before `e24c4d0`; aguardando nova auditoria independente; **F35, F11b e funções públicas NÃO implementadas**) | Anterior (2026-12-20): S2.4b — implementação definitiva de F19/F31 (G10) em PR draft, aguardando auditoria independente e nova autorização; **main `f9c9eebc77feac126cb1de97f5e537d410d50a05`** (PR #47/S2.4 integrado pelo ChatGPT com autorização do proprietário, head `b69ce7271c40ce06a04520dd7735d2fca67b5115`; cadeia de 34 `f79dc0fe7f95376aa5d80c28715ad3c6b2c7cbd049b3f9ca8393aec7097b4634`; CI pós-merge verificada; Vitest vermelho = baseline 889/860/29). **S2.4b:** 3 migrations incrementais (`20261220100000_s2_4b_ledger_captura.sql`, `20261220100100_s2_4b_registro_verificacao.sql`, `20261220100200_s2_4b_chaves_imutaveis.sql`), cadeia de 37 (antes da revisão S24B: `a6fef02d817cb440e7c1615d4d19383bf1648664f0af9f097918ae84a072e952`); schema interno `aud_interno` (ledger técnico, captura nas 7 entidades, F31 `registrar_auditoria`, F19 diferida, controle/limpeza segura do ledger); `test:s2-4b` 38/38 na CI cumulativa; F19 DEFINER (divergência justificada); nenhuma função de negócio implementada; E-09 pendente. Relatório `docs/S2.4b-relatorio.md`; manifesto `docs/S2.4b-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.4b-CLAUDE-20261220.md`. Anterior (2026-12-18, S2.4): (revisões H01–H06, H07–H09 e residual H08.1 da auditoria independente aplicadas no PR #47; aguardando nova auditoria); **main `59512bf5cf8c4460657d583d4d7f239cb1b17156`** (PR #46/S2.3e integrado pelo proprietário; cadeia de 32 `b26930a2c52a458920b72fd2fc3354621b89dee36d75ada6ac5d5021218f543f`). **S2.4 (segurança do banco, RLS, privilégios efetivos, P01/T12 e prova técnica E-07) executada em PR draft** (branch `claude/s2-4-seguranca-e07-20261216`): 3 migrations incrementais não destrutivas (cadeia de 34 `f79dc0fe7f95376aa5d80c28715ad3c6b2c7cbd049b3f9ca8393aec7097b4634`), `test:s2-4` 38/38 integrada à CI cumulativa; E-07 comprovado como **protótipo descartável de teste** (não instalado na cadeia oficial; F19/F31 definitivas e funções dependentes seguem bloqueadas até nova autorização); E-16 viável só como verificação complementar (sem função oficial); E-15 sem chave de serviço no repositório; aplicativo legado e keep-alive de `heartbeat` perdem acesso direto (sem deploy; decisão do proprietário). Relatório `docs/S2.4-relatorio.md`; manifesto `docs/S2.4-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.4-CLAUDE-20261216.md`; aguarda auditoria independente. Anterior: **main homologada `dd424486a343b34546bd6468cec9d8ed933cf7b4`** (PR #45/S2.3d integrado; S2.3d homologada). **S2.3e (funções independentes de E-07: F01–F03, F05–F10, F15–F18, F32, F33, F38–F40, F11a, F11c, núcleo F30) executada em PR draft** (branch `claude/s2-3e-funcoes-independentes-20261215`): 4 migrations não destrutivas, `test:s2-3e` 22/22, cadeia de 32 `b26930a2c52a458920b72fd2fc3354621b89dee36d75ada6ac5d5021218f543f` (após a revisão H01–H06 e o adendo H06, `docs/S2.3e-adendo-H06.md`); G09/F18 não ativado por causa do índice legado; aguarda auditoria independente. Checkpoint `docs/checkpoints/CP-S2.3E-CLAUDE-20261216.md`. Anterior: main `95e5f7bf72119d3152c35b7e1a223f2a5f69af68` (PR #44/S2.3c integrado pelo ChatGPT; S2.3c homologada). **S2.3d (T04–T08, T10, T12, T13: estruturas de auditoria, configuração, notificações, heartbeat e tabelas de apoio) executada em PR draft** (branch `claude/s2-3d-estruturas-auditoria-20261215`): 2 migrations não destrutivas, `test:s2-3d` 11/11, cadeia de 28 `436b3a73354c665c5a283666ca2993e623d89bebc3d16dbc93dcfc507e9a0a54`; aguarda auditoria independente. Checkpoint `docs/checkpoints/CP-S2.3D-CLAUDE-20261215.md`. Anterior: main `876da5f1a4a5820361535a8f27b3a5c49137721f` (PR #43/S2.3b integrado pelo ChatGPT; CI pós-merge: Quality 49562374066, PostgreSQL harness 49562374159). **S2.3c (integridade de T03: natureza, CHECKs, FK RESTRICT, I01/I03/I09/I10) executada em PR draft** (branch `claude/s2-3c-integridade-reservas-20261215`): 1 migration, `test:s2-3c` 13/13, cadeia de 26 `8423a990aa165049cb35b9996920c4f0c8714d536a49bf52851b3cede9a883ae`; aguarda auditoria independente. Checkpoint `docs/checkpoints/CP-S2.3C-CLAUDE-20261215.md`. Anterior: main `9a44628644b4394326b07dd584f6b30808dbfe54` (PR #42/S2.3a integrado pelo ChatGPT; CI pós-merge: Quality 49558742522, PostgreSQL harness 49558742430). **S2.3b (T03) executada em PR draft** (branch `claude/s2-3b-t03-reservas-20261215`): 1 migration estrutural, `test:s2-3b` 9/9, cadeia de 25 `8fb7feef1b581f31bd08c397678ff7874a3fc5c5dc587cce592e58b5166272b3`; aguarda auditoria independente. Checkpoint `docs/checkpoints/CP-S2.3B-CLAUDE-20261215.md`. Anterior: main `8cf654402da32e7ea1a30879e3b0f74b346c4b9c` (PR #41 integrado pelo ChatGPT com autorização do proprietário; head `9bd1d6d…`; CI pós-merge run 49365702476: `installation-windows`, `isolated-checks`, `regressions` com sucesso; vitest vermelho esperado; baseline 889/860/29; detector vazio; testedCommit `8cf6544…`; `Protecao-main` ativa). **S2.1 homologada e congelada** (EEP `66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4`; rastreabilidade `7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c`). **S2.2 homologada `aprovado_com_ressalvas`** (20/20 em duas reconstruções, PostgreSQL 17 com stubs; ressalva de atomicidade em `20261021005822_…`; hash do conjunto `233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721`). **S2.3a (T01, T02, T09, T11) executada em PR draft** (branch `claude/s2-3a-estruturas-fundamentais-20261214`): 4 migrations incrementais, 12 testes novos, duas reconstruções 24/24; **revisão H01–H05 aplicada no mesmo PR** (autoteste do harness corrigido; `test:s2-3a` na CI; T02 exige 19 registros; volumes Docker; testes reforçados; decisões S2-D22..D26; hash da cadeia de 24 `56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72`); aguarda nova auditoria independente. Checkpoint: `docs/checkpoints/CP-S2.3A-CLAUDE-20261214.md`.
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
| F2.0–F2.5 | Plano de segurança (Auth, migrations, privilégios, views/Power BI, perfis, separação de interfaces) | Reformulado pela estratégia C → B (PR #38): F2.1c obsoleta, F2.1b.3 reformulada; F2.0/F2.2/F2.3/F2.4 viram requisitos do baseline (S2) e do checklist do projeto novo; **F2.5 permanece gate obrigatório da API pública**. Plano histórico preservado em `docs/F2-plano-seguranca.md` |
| F3 | Refatoração e arquitetura modular | F3.0a, F3.0b e F3.0c (c.1 a c.3, PRs #19 a #23) concluídas; **F3.0c encerrada**: protótipo completo de reserva pública e pagamento simulado, isolado, não apropriado para produção. F3.0d estabilização de teste integrada pelo PR #27; dívida local de teardown JSDOM registrada; restante da F3 não autorizado |
| F4 | Motor central de disponibilidade e reservas | Proposta técnica F4–F7 integrada (PR #24); F4.0 integrada (PR #26). **F4.1/F4.2 dependem da S2 (baseline local validado) e de autorização específica; não iniciadas** |
| F5 | Integração das operações internas ao motor central (F5a obrigatória antes do fluxo público integrado; F5b adiável, pela RO-13) | Na proposta F4–F7 e no roadmap RO-13; implementação não autorizada |
| F6 | Ambientes e API segura | Na proposta F4–F7; implementação não autorizada |
| F7 | Reservas temporárias durante pagamento | **Retirada pela RO-13** (reserva só após pagamento verificado; numeração preservada); não será implementada |
| F8 | Mercado Pago em sandbox | Planejado; implementação ainda não autorizada |
| F9 | Webhooks, estornos e conciliação | Planejado; implementação ainda não autorizada |
| F10 | Dashboard financeiro | Planejado; implementação ainda não autorizada |
| F11 | Landing page da Osteria | Protótipo isolado integrado (F3.0c.1); publicação não autorizada |
| F12 | Homologação integrada | Planejado; implementação ainda não autorizada |
| F13 | Ativação controlada em produção | Planejado; implementação ainda não autorizada |
| F14 | Monitoramento e manutenção | Planejado; implementação ainda não autorizada |

## 4. Fase atual

Fortalecimento (F1.x), segurança (F0.2/F2) e preparação do motor de reservas. Estratégia **C → B aprovada** (PR #38): reconstrução local descartável e, só depois, novo projeto hospedado, com o atual intacto como referência. **S0 e S1 homologadas** (PR #39, main `2fb15ec1a47955bcf01f0783ab2e4bc1ab76e3a6`). **S2.1 (especificação independente e verificável do esquema) em PR draft**: `docs/S2.1-EEP.md` (candidata, hash em `docs/S2.1-EEP.sha256`), `docs/S2.1-rastreabilidade.md` e `docs/S2.1-relatorio.md`; congelamento só após auditoria independente e aprovação do SHA. S2.2 em diante, F4.1, F4.2, F5a, provisionamento hospedado, Mercado Pago e migrations não iniciados e não autorizados.

### Roadmap vigente (S1, 2026-12-14)

**S0 (encerrada) → S1 → S2 → F4.1 → F4.2 → F5a → provisionamento hospedado → F2.5/F6 → F8/F9 → F10 → F11 → F12 → F13.** S1: decisão dos 13 itens e especificação do esquema pretendido (documental). S2: baseline local (ajustes aprovados, privilégios/RLS explícitos, captura E2 contra a especificação, CI de reconstrução do zero, E3 da base existente). Provisionamento hospedado só após S2, F4.1, F4.2 e F5a validadas localmente, com autorizações específicas e separadas. F2.5 é gate obrigatório da API pública. Registros históricos (F2.1b.2/2c, plano F2, proposta F4–F7) preservados; o roadmap anterior fica substituído onde divergir.

**Decisões ratificadas (2026-12-14; detalhes não mencionados seguem indefinidos):** D-S1-1 status `aguardando`/`chegou`/`no_show`, fechamento automático à meia-noite de Brasília, correção auditada pela gerência; D-S1-2 uma notificação por reserva para recepção e gerência, com resolução registrada, sem estorno ou retenção automática; D-S1-3 indicadores existentes preservados, dependências do Power BI e decisão sobre os contratos **durante a S2, antes do seu encerramento**, novos indicadores financeiros na F10; D-S1-4 privilégio mínimo, uma unidade operacional, separação financeira, sem exclusão operacional do histórico; D-S1-5 sem consultas ao hospedado sem autorização específica; D-S1-6 sem acesso anônimo à tabela de pulso na base homologada (necessidade avaliada no provisionamento); D-S1-7 histórico operacional preservado, política de retenção e anonimização antes da F4. **Condições de encerramento da S2:** privilégios de exclusão removidos e log protegido (D02), acesso anônimo ao pulso removido por migration incremental (D03), Power BI decidido (D01), nenhuma exceção temporária aberta. Detalhe em `docs/S1-requisitos-nova-base.md` §6, §10–§12.

**Decisões complementares da S2.1 (S2-D01 a S2-D10, 2026-12-14):** elegibilidade e automação do no-show (dias anteriores, cliente identificado, não cancelada, aguardando, sem atendimento; servidor à meia-noite de Brasília, com recuperação, idempotência e auditoria); notificação específica de no-show única por reserva e tipo, sem apagar a de criação; resolução por recepção e gerência com responsável e horário, sem exclusão nem efeito financeiro; permissões de recepção, Osteria e financeiro (financeiro solicita estorno, gerência autoriza, servidor executa); histórico consultável por perfil, sem exclusão operacional e com auditoria retroativa; Power BI preservado sem dados pessoais; delegação técnica de nomes, tipos, índices e restrições ao agente, sem alterar regras de negócio. Detalhe e rastreio em `docs/S2.1-relatorio.md` §2. **Revisão 3 (S2-D17 a S2-D21, 2026-12-14):** ocupação efetiva única por mesa física (estrutural, sem duração fixa; `ROOM` virtual); linhas extras só por ação explícita, com limite técnico configurável (proposta 12, S2-D10); chegada sem cronômetro após a meia-noite sinalizada à gerência, sem no-show; arquitetura de segurança E aprovada (sem antecipar a implementação); BI detalhado sem privilégio até inventário e proposta (risco de reidentificação não aceito). **Revisão 2 (S2-D11 a S2-D16, 2026-12-14):** capacidade como posições por horário (3 a cada 30 min, mais linhas extras; `capacidade=30` não é limite de pessoas); atribuição de mesa física por recepção, Osteria e gerência; histórico por perfil e conclusão de atendimento após a meia-noite; textos e exibição das notificações; no-show à meia-noite sem alcançar atendimento em curso; room service excluído do no-show.

### Caminho prioritário até o MVP Sandbox

1. F3.0a, F3.0b e F3.0c (concluídas; protótipo isolado, não apropriado para produção).
2. F2.1a integrada pelo PR #25; F1.5A.1 documental integrada pelo PR #16; F2.1b.1 integrada; F2.1b.2c integrada (PR #37; pendências em `docs/F2.1b.2c-reconciliacao-parcial-e-caminho-critico.md`, reclassificadas na proposta do PR #38); F2.0 (Auth), privilégios mínimos e F2.1b.3 exigem autorização específica por fatia.
3. F4: esquema de intenção/pagamento (F4.1) e função transacional de pagamento verificado, revalidação e reserva (F4.2), em PostgreSQL descartável primeiro; sem reserva temporária (RO-13); F5a obrigatória antes do fluxo público integrado.
4. F6: API em ambiente separado.
5. F8/F9: Mercado Pago Sandbox, webhook verificado e conciliação.
6. F11 (página mínima) e F12 (homologação). Cada passo exige autorização própria.

## 5. Fatias concluídas

F1.1 (PR #8), F1.2/F1.3 (PR #9), F1.4 (PR #11), F1.5C.1 (PR #13), F1.5C.2 (PR #17), F1.5C.3 (PR #18), F3.0a (PR #19), F3.0b (PR #20), F3.0c.1 (PR #21), F3.0c.2 (PR #22) e F3.0c.3 (PR #23, merge commit `c8a06f1`) e F3.0d (estabilização de testes, PR #27, merge commit `4f3511c`), todos integrados à main. F0.2 e F0.1 têm registro documental integrado (PRs #12 e #15). F2.1a integrada (PR #25); F4.0 integrada (PR #26), com registro documental integrado pelo PR #29.

## 6. Fatias em andamento

- F1.5A — PR #10 draft, head `b868e610c1c9eddb82a4c2dfc28dd23d435db407`; homologação parcial, merge não autorizado.
- F2.1b.1 — PR #28 integrado em `64bc197`; coleta sanitizada e parecer do Claude preservados conforme os registros anteriores. Esse aceite documental não aprova baseline semântico ou de segurança.
- F2.1b.2 — proposta D1–D9 integrada pelo PR #30 em `e0a6767`; 2a integrada pelo PR #31 (`33f542f`); X6 pelo PR #32; 2b integrada pelo PR #34 (`0bd3b57`); reprodução privada executada em 2026-12-13 (ver §16); reprodução privada integrada pelo PR #36 (main `68124ba`); F2.1b.2c integrada pelo PR #37 (main `6838d5c`); revisão estratégica integrada pelo PR #38 (main `8e2c99d`; ver §16); F2.1b.3 e F4.1 não iniciadas.

- RO-13 F3 — PR #35 INTEGRADO (main `5a46b159d8536ba3939d1b7535566f4f800649bb`; CI pós-merge aprovada nos três checks obrigatórios; sem deploy nem Mercado Pago; garantias transacionais reais ainda dependem de F4/F5a): motor, contrato de pagamento, servidor simulado e protótipo sem retenção; correções C01–C05 aplicadas na mesma branch; testes 889 (860 aprovados, 29 falhas conhecidas idênticas); manifesto do baseline 794→889 e mapa das 156 identidades removidas no checkpoint. Checkpoint: `docs/checkpoints/CP-RO13-F3-IMPLEMENTACAO-CLAUDE-20261213.md`.

## 7. Fatias pendentes

F2.0 a F2.5 (F2.1a e F2.1b.1 integradas; F2.1b.2 integrada até 2b e reprodução (PRs #30–#36); F2.1b.2c integrada (PR #37); F2.1b.3 reformulada na proposta do PR #38 e não iniciada); F1.5B (decisões pendentes); F1.5C.x (29 falhas na main; no PR #10, 30 em um conjunto diferente); estorno, privacidade e retenção na reserva pública; telefone estrangeiro na tela interna; API e banco da reserva pública; fotos, logotipo oficial, cardápio e contatos da página pública; limpeza das demais telas ao fim da sessão; Heartbeat (F6).

## 8. Último SHA confirmado da main

`1756f569bd434ba9cabd98f4493229a529259a8c` (PR #48/S2.4b integrado; head autorizado `f5408722678d6b870d5bd45144199fb1bbb94311`), conferido no GitHub em 2026-12-26. CI pós-merge: `regressions`, `isolated-checks`, `installation-windows` e `pg-harness` com sucesso; `vitest` vermelho = baseline 889/860/29; detector sem novas regressões. S2.4b homologada pelo proprietário: `test:s2-4b` 50/50, replay 37/37 `aprovado_com_ressalvas`, correções S24B-01..07 aprovadas. Cadeia de 37 `6b20200014a2c231905cd5ac66e302eb6ddf2b1b443f34dc2e684a7fe449f799`.

## 9. PRs ativos (conferidos em 2026-12-14)

| PR | Branch | Estado | Dono | Observação |
|---|---|---|---|---|
| #10 | `fix/f1-5a-audit-observations-blocks` | draft, head `b868e610c1c9eddb82a4c2dfc28dd23d435db407` | Codex | Homologação parcial; merge não autorizado. |
| #28 | `docs/f2-1b1-metadata-draft` | integrado em `64bc197` | Codex | F2.1b.1 documental, com ressalvas. |
| #30 | `claude/f2-1b2-proposta` | integrado em `e0a6767` | Claude | Proposta F2.1b.2; decisões D1–D9 aprovadas. |
| #31 | `claude/f2-1b2a-normalizador` | integrado na main `33f542f` | Claude | F2.1b.2a, normalizador/manifesto/pareamento; histórico no productlog e checkpoint do Claude. |
| #34 | `claude/f2-1b2b-replay-catalogo` | integrado em `0bd3b57` | Claude | Etapa 2b (replay local em PostgreSQL descartável, captura de catálogo, comparação nominal); correções B01–B03 incluídas. |
| #35 | `claude/ro13-f3-implementacao` | integrado em `5a46b15` | Claude | RO-13 F3 + correções C01–C05; head `e2ec759`. |
| #36 | `claude/f2-1b2b-reproducao-privada-20261213` | integrado em `68124ba` | Claude | Reprodução privada da F2.1b.2b (documental, sanitizada); head `582b378`. |
| #37 | `claude/f2-1b2c-reconciliacao-documental-20261214` | integrado em `6838d5c` | Claude | F2.1b.2c: reconciliação parcial E1 aceita documentalmente; paralelizações e mudanças de roadmap NÃO aprovadas; F2.5 segue gate da API pública. |
| #38 | `claude/revisao-estrategica-banco-descartavel-20261214` | integrado em `8e2c99d` | Claude | Revisão estratégica (banco descartável): estratégia C → B, D1–D6, A01–A07, B01–B05; head `46cddc6`. |
| #39 | `claude/s1-requisitos-nova-base-20261214` | integrado em `2fb15ec` | Claude | S1: requisitos da nova base, EEP preliminar, matriz de acesso, decisões ratificadas; head `0c95004`. |
| #40 | `claude/s2-1-especificacao-eep-20261214` | integrado em `94cbe26` (head `97c40ea…`) | Claude | S2.1 encerrada; EEP congelada pelo proprietário (hashes no cabeçalho). |
| #41 | `claude/s2-2-reconstrucao-historica-20261214` | integrado em `8cf6544` (head `9bd1d6d…`) | Claude | S2.2 homologada com ressalvas. |
| #32 | `codex/f2-1b2-x6-replay-shared` | integrado em `e0d367b` | Codex | X6: extração compartilhada do replay do harness. |
| #33 | `claude/regra-sem-retencao` | integrado em `48ef895` | Claude (transferência do Codex, autorizada pelo proprietário) | RO-13 P1–P11 e ajustes A01–A06, exclusivamente documentais; head aprovado `bc0d12b`, árvore idêntica à auditada. |

PRs #25, #26 e #29 foram integrados; #5 está fechado.

## 10. Responsáveis atuais e intercambialidade

O proprietário decide autorizações e aprovações. Em 2026-12-12 o proprietário autorizou o Claude a assumir as atividades do Codex, temporariamente indisponível; o Claude responde pelo PR #34 (F2.1b.2b). Preservar os registros dos PRs #31, #32 e #33.

Ao assumir atividade, confirme estado remoto e exclusividade. Não altere branch, PR ou arquivos reservados a outro agente ativo.

## 11. Estado dos testes

- Main `48ef895`: PRs #31, #32 e #33 integrados. Baseline conhecido Vitest: 794 testes, 765 aprovados e 29 falhas conhecidas (confirmado na CI do PR #33 em `bc0d12b`: `regressions`, `isolated-checks` e `installation-windows` aprovados).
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
- F2.1b.1/2: evidência privada preservada e reproduzida (teto E1, correspondência nominal; sem baseline semântico ou de segurança). A estratégia da F4.1 foi aprovada e integrada (PR #38): PEN-02 substituída pela decisão de fonte de verdade; pendências reclassificadas (M 2, R 8, C 6, S 3). F2.5 permanece gate obrigatório da API pública. F2.1b.3 reformulada e não iniciada; sem autorização para S2 ou consultas ao hospedado; a S1 documental está no PR #39.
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
- Reserva pública: RO-01 a RO-12 permanecem no histórico; RO-13 P1–P11 e correções documentais A01–A06 estão integrados (PR #33). Estorno integral inicialmente manual; retenção administrativa dos dados da intenção será definida separadamente.
- Página pública (2026-12-09): abertura com a imagem do conceito e animação minimalista da assinatura (PL-2026-12-09-007).
- S2.4b (ratificadas em 2026-12-26): D1 F19 permanece `SECURITY DEFINER`, com isolamento do ledger e privilégios mínimos; D2 verificação do proprietário efetivo no hospedado em etapa futura autorizada; D3 a F11b registra a auditoria com a execução em andamento e a conclui atomicamente na mesma transação; D4 ressalvas estruturais documentadas aceitas, sem autorização para remover legado.
- Complementares (PL-2026-12-09-006): crianças contam no limite e não ocupam linha; 4 adultos exigem 2 linhas seguidas; telefones internacionais em E.164; só dados sintéticos no Sandbox.

## 13b. Requisitos obrigatórios da futura API (F3.0c encerrada em 2026-12-10)

O servidor simulado **não** é apropriado para produção. A API real deve ter: (1) identificação individual e persistente das tentativas financeiras; (2) versão autoritativa dos estados gerada pelo servidor; (3) prazo original da reserva imutável; (4) conciliação de ocorrências financeiras posteriores à confirmação; (5) idempotência persistente; (6) atomicidade transacional; (7) recuperação após recarregamento e falhas de comunicação; (8) proteção contra abuso e acúmulo de reservas temporárias. Mapeamento em `docs/F4-F7-proposta-motor-transacional.md`.

## 14. Decisões pendentes

Pendências da S2.1 (EEP §10 e `docs/S2.1-relatorio.md` §8): resolvidas E-02..E-05, E-10..E-12, R-04, R-05 e a arquitetura E; **abertas, com fase-limite/responsável/critério em EEP §10:** Power BI (E-01), agendador (E-06), mecanismo de auditoria (E-07, bloqueia implementar escritas), perfis (E-08), retenção (E-09), dados legados (E-13, só se houver decisão de migrar; **não autorizada**), Realtime (E-14), credenciais privilegiadas (E-15), `pg_locks` (E-16). Nenhuma impede reconstruir as 20 migrations. Demais itens históricos:

Política de retenção do log; retomada seletiva do Log v4 e granularidade do registro de no-show (F1.5B); autoridade e desenho de recriação de reservas; autoria/confiabilidade do conteúdo do log (eventos gerados no servidor); consumo do Power BI e decisão das views (F2.3); modelo de perfis (F2.4); revisão independente e aceite da suficiência da coleta privada sanitizada; eventual integração do PR #10. Para a reserva pública: estorno, privacidade e retenção, liberação de linhas extras e ativação; recuperação da reserva após recarregar a página. Proposta F4–F7: D1–D5, D7 e D10 decididas pelo proprietário em 2026-12-10 (registradas na §2 da proposta); **pendentes**: D6 (política definitiva de retenção; só dados sintéticos até lá), D8 (política comercial e legal de estorno antes de operação real) e D9 (hospedagem da API; Supabase de homologação já decidido como independente). Versão do PostgreSQL (histórico: 17, relatório privado da F0.2) e extensões (histórico: sem `pg_cron`/`pg_net`, F0.2B) são evidência histórica, não configuração atual verificada.

## 15. Autorizações e propostas

- Autorização vigente: somente a **S2.1** (primeira entrega e **revisões 2 e 3 no mesmo PR #40**, concedidas em 2026-12-14), exclusivamente documental, em nova branch e um único PR draft (especificação, registro da homologação do PR #39, decisões complementares S2-D01 a S2-D10, correção das ressalvas editoriais da S1, exceções temporárias e checklist da S2.2), concedida pelo proprietário em 2026-12-14. Proibidos: S2.2 ou fatias posteriores; consultas ao Supabase hospedado; captura de catálogo; reconstrução de banco; SQL histórico; execução ou alteração de migrations; alterações funcionais; alteração de testes ou workflows; criação ou exclusão de projetos; reset; deploy; merge; alteração do baseline; F4.1, F4.2 e F5a. Autorizações anteriores estão concluídas e integradas.
- Proibidos: consultar Supabase hospedado; executar SQL histórico recuperado; alterar migrations, PR #10, PR #31 ou evidências privadas; alterar `scripts/f2-1b2/`; iniciar F2.1b.3, F4.1, F4.2 ou F5a; deploy, merge ou alteração de proteções.

## 16. Próxima atividade exata

0. (Claude, PR draft da S2.5) Aguardar a auditoria independente do ChatGPT e nova autorização expressa do proprietário. Decisões pendentes em `docs/S2.5-relatorio.md` §8 (legado de notificação, leitura do financeiro L-11, CHECK de room service, E-01, lacunas, ratificação de 23 divergências, primeira fatia). Não iniciar funções de negócio, S2.6 ou posteriores.
1. (PR #34, integrado) Correções B01–B03 na main. A reprodução privada foi feita em 2026-12-13 e integrada pelo PR #36. Checkpoint anterior: `docs/checkpoints/CP-F2.1B2B-CLAUDE-20261212.md`. Evidências privadas append-only (revisões anteriores preservadas).
2. RO-13 integrada (PRs #33 e #35; funcional concluída no protótipo isolado; garantias transacionais reais dependem de F4/F5a). F2.1b.3 e F4 não iniciadas e dependem de autorização própria.
3. Preservar o PR #10 e a main homologada; não reabrir o PR #33.

## 17. Links

- Checkpoints: `docs/checkpoints/` (modelo: `MODELO.md`; atividade F3.0d integrada: `CP-F3.0C-TESTES-CODEX-20261210.md`; F4.0: `CP-F4.0-CLAUDE-20261210.md`; F2.1b.1: `CP-F2.1B1-CODEX-20261211.md` e `docs/F2.1b.1-metadados-hospedados.md` no PR #28; atividade F2.1a: `CP-F2.1A-CODEX-20261210.md`; última atividade F4–F7: `CP-F4F7-PROPOSTA-CLAUDE-20261210.md`; F3.0c.3: `CP-F3.0C3-CLAUDE-20261209.md`; anteriores: `CP-F3.0C2-CLAUDE-20261209.md`, `CP-F3.0C1-CLAUDE-20261209.md`, `CP-F3.0B-CLAUDE-20261209.md`, `CP-F3.0A-CLAUDE-20261209.md`, `CP-F1.5C3-CLAUDE-20261209.md`, `CP-F1.5C2-CLAUDE-20261209.md`; F1.5A.1: `CP-F1.5A.1-CODEX-20261207.md`; F2.1a: checkpoint histórico `CP-F2.1A-CODEX-20261207.md` na branch `audit/f2-1a-migration-inventory`; novo checkpoint `CP-F2.1A-CODEX-20261210.md` e relatório `docs/F2.1a-inventario-migrations.md` integrados pelo PR #25; continuidade integrada: `CP-CONTINUIDADE-CLAUDE-20261207.md`).
- Reserva pública: `docs/F3.0b-contrato-reserva-publica.md`, `docs/F3.0c3-contrato-idempotencia.md`; proposta do motor: `docs/F4-F7-proposta-motor-transacional.md`; execução local do protótipo: `work/osteria-publica/README.md` ("Como executar em qualquer computador").
- Análise e CI: `docs/F1.3-falhas-vitest.md`, `docs/F1.3-proposta-ci.md`, `docs/F1.4-ci.md`.
- Segurança: `docs/F0.2B-auditoria-complementar-sanitizada.md`, `docs/F2-plano-seguranca.md`, `docs/auditoria-supabase-reproducao-somente-leitura.md`. Relatório público da F0.2 e checkpoint CP-F0.2 integrados na main pelo PR #12.
- Proposta F1.5B: branch `audit/f1-5b-log-noshows`, `docs/F1.5B-proposta-log-noshows.md`.
- Histórico do produto: `productlog.md`; plano antigo: `plano_de_ação.md`; LGPD: `LGPD.md`.

## Registro por agente

Cada agente edita apenas o próprio bloco, resumido (detalhes no checkpoint).

### Claude
- S2.3c (integridade de T03): PR draft, branch `claude/s2-3c-integridade-reservas-20261215`; `docs/S2.3c-relatorio.md`, `docs/S2.3c-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.3C-CLAUDE-20261215.md`.
- S2.4 (segurança, RLS, privilégios, P01/T12, prova E-07): **integrada** (PR #47, main `f9c9eeb…`); `docs/S2.4-relatorio.md`, `docs/S2.4-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.4-CLAUDE-20261216.md`.
- S2.5 (comparação E2, inventário e plano): PR draft, branch `claude/s2-5-comparacao-e2-20261226`; `docs/S2.5-relatorio.md`; checkpoint `docs/checkpoints/CP-S2.5-CLAUDE-20261226.md`. Revisão corretiva E2-01..05 aplicada (relatório §10); aguarda nova auditoria.
- S2.4b (implementação definitiva F19/F31): **integrada e homologada** (PR #48); branch `claude/s2-4b-auditoria-definitiva-20261220`; `docs/S2.4b-relatorio.md`, `docs/S2.4b-adendo-proposto-F19-definer.md` (proposta, não ratificada), `docs/S2.4b-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.4b-CLAUDE-20261220.md`.
- S2.3e (funções independentes de E-07, integrada; PR #46): branch `claude/s2-3e-funcoes-independentes-20261215`; `docs/S2.3e-relatorio.md`, `docs/S2.3e-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.3E-CLAUDE-20261216.md`.
- S2.3d (T04–T08, T10, T12, T13, homologada; PR #45 integrado): PR, branch `claude/s2-3d-estruturas-auditoria-20261215`; `docs/S2.3d-relatorio.md`, `docs/S2.3d-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.3D-CLAUDE-20261215.md`.
- S2.3b (T03, homologada; PR #43 integrado): PR, branch `claude/s2-3b-t03-reservas-20261215`; `docs/S2.3b-relatorio.md`, `docs/S2.3b-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.3B-CLAUDE-20261215.md`.
- S2.3a (estruturas fundamentais T01, T02, T09, T11, homologada; PR #42 integrado): PR, branch `claude/s2-3a-estruturas-fundamentais-20261214`; `docs/S2.3a-relatorio.md`, `docs/S2.3a-cobertura-parcial-ac.md`, `docs/S2.3a-manifesto-cadeia.json`; checkpoint `docs/checkpoints/CP-S2.3A-CLAUDE-20261214.md`. S2.2 integrada (PR #41); S2.1 congelada.
- S2.2 (reconstrução histórica local): PR draft, branch `claude/s2-2-reconstrucao-historica-20261214`; `docs/S2.2-relatorio.md`, `docs/S2.2-manifesto-migrations.json`; checkpoint `docs/checkpoints/CP-S2.2-CLAUDE-20261214.md`. S2.1 encerrada: PR #40 integrado, EEP congelada.
- S2.1 (especificação independente da nova base): PR draft, branch `claude/s2-1-especificacao-eep-20261214`; `docs/S2.1-EEP.md`, `docs/S2.1-rastreabilidade.md`, `docs/S2.1-relatorio.md`, `docs/S2.1-EEP.sha256`. Checkpoint: `docs/checkpoints/CP-S2.1-CLAUDE-20261214.md`. Sem Supabase, catálogo, migrations, SQL histórico, código, testes, workflows, merge ou deploy.
- S1 (requisitos da nova base): **integrada pelo PR #39** (main `2fb15ec`); documentos `docs/S1-requisitos-nova-base.md` e `docs/S1-EEP-rastreabilidade.md`; detalhe privado no commit `35859aa9504ba682b8df0ca0e26b5c6c4f0c078a` (publicado também na branch privada da F2.1b.2c, em fast-forward, explicado e verificado em `docs/S1-requisitos-nova-base.md` §9.1). Checkpoint: `docs/checkpoints/CP-S1-CLAUDE-20261214.md`.
- Revisão estratégica (banco descartável, revisão 2 com D1–D6 e A01–A07, B01–B05): **integrada pelo PR #38** (head `46cddc6`, main `8e2c99d`), branch `claude/revisao-estrategica-banco-descartavel-20261214`; estratégia C→B aprovada, 19 pendências reclassificadas. Checkpoint: `docs/checkpoints/CP-REV-ESTRATEGICA-CLAUDE-20261214.md`.
- F2.1b.2c: integrada (PR #37), branch `claude/f2-1b2c-reconciliacao-documental-20261214`; relatório sanitizado `docs/F2.1b.2c-reconciliacao-parcial-e-caminho-critico.md`; revisão privada `d7a92c7c35b2da2d0b8c567159d72b381cdbf10c`. Checkpoint: `docs/checkpoints/CP-F2.1B2C-CLAUDE-20261214.md`.
- F2.1b.2b reprodução final concluída e integrada (PR #36); checkpoint `docs/checkpoints/CP-F2.1B2B-REPRODUCAO-CLAUDE-20261213.md`.
- RO-13 F3: PR #35 (integrado), branch `claude/ro13-f3-implementacao`; protótipo isolado sem reserva temporária; testes e capturas no checkpoint `docs/checkpoints/CP-RO13-F3-IMPLEMENTACAO-CLAUDE-20261213.md`. Sem Supabase, migrations, Mercado Pago, merge ou deploy.
- Estado: F3.0c concluída; proposta F4–F7 integrada (PR #24); F4.0 integrada (PR #26, merge `714351efb8913566c1d12b5101aec0220e38e77c`). Checkpoint: `docs/checkpoints/CP-F4.0-CLAUDE-20261210.md`. O teste intermitente de reserva foi corrigido pela F3.0d (PR #27, Codex). Checkpoint da proposta: `docs/checkpoints/CP-F4F7-PROPOSTA-CLAUDE-20261210.md`.
- F1.5C.2 concluída (PR #17 integrado).
- Atividades anteriores (continuidade, F0.2, F0.2B) concluídas e integradas.
- F2.1b.2a: implementada no PR draft da branch `claude/f2-1b2a-normalizador` (normalizador, manifesto, pareamento; testes sintéticos; sem SQL, sem Supabase, sem harness). Checkpoint: `docs/checkpoints/CP-F2.1B2A-CLAUDE-20261211.md`. Revisões privadas `c726c14` e `revisao/f2-1b2a-correcoes-claude-20261212`. Correções R01–R07 aplicadas; testes diferenciais em PostgreSQL 17 descartável (workflow não obrigatório). 2b não iniciada.
- F2.1b.2b: implementada e integrada (PR #34), branch `claude/f2-1b2b-replay-catalogo`: `scripts/f2-1b2/{catalogo-captura,catalogo-comparacao,replay-catalogo}.mjs`, fixtures e testes sintéticos; consome a função compartilhada da X6 sem alterar harness. Evidência privada anterior: `revisao/f2-1b2b-replay-catalogo-claude-20261212`; reprodução final: branch privada `revisao/f2-1b2b-reproducao-final-claude-20261213` (commit `fa0dfe3e53e5765fc5281555b62fe71e84b37a4c`). Correções B01–B03 aplicadas. Sem Supabase, sem SQL histórico.
- F2.1b.2 (histórico): proposta documental integrada pelo PR #30 em `docs/F2.1b.2-proposta-pareamento-baseline.md`, branch `claude/f2-1b2-proposta`, revisão 3 (decisões D1–D9 aprovadas), aguardando revisão independente e autorização de integração; 2a/2b não iniciam antes dessa integração, e 2b depende da integração da X6 (Codex). Checkpoint: `docs/checkpoints/CP-F2.1B2-PROPOSTA-CLAUDE-20261211.md`. PR #30 em draft.

### Codex

**Estado atual:** F2.1a integrada pelo PR #25; F2.1b.1 em revisão documental no PR #28, com coleta atual preservada no repositório privado e parecer independente do Claude publicado (`revisao/f2-1b1-claude-20261211`, `571998b`, aprovado com ressalvas). Aguardar revisão independente; F2.1b.2/.3 e F4.1 não estão autorizadas.

**Registros históricos:** os apontamentos abaixo descrevem estados e próximas ações da época; não são tarefas atuais.

- F3.0d concluída e integrada pelo PR #27; merge commit da main `4f3511c28067791bedf80faa4ab1225a26d02f31`. Correção restrita aos testes; dívida local de teardown JSDOM mantida no checkpoint.
- (Registro anterior) Responsável pela proposta documental F1.5A.1, depois integrada pelo PR #16; PR #10 preservado e sem autorização de merge.
- (Registrado por Claude a pedido do proprietário, 2026-12-09) Atividade anterior: F2.1a em WIP, branch histórica `audit/f2-1a-migration-inventory` (`8c96a3f`), checkpoint `CP-F2.1A-CODEX-20261207.md`. O inventário foi publicado no PR #25 na branch `docs/f2-1a-inventory-draft`; não confundir com a branch histórica.
- Registro histórico anterior à integração: F2.1a documental em revisão no PR #25 (draft), branch `docs/f2-1a-inventory-draft`, sincronizada por merge da main `4f3511c28067791bedf80faa4ab1225a26d02f31`; proveniência do inventário permanece a main original `074082a755bd023f284cc25b81f2d20b2083a417`. Branch histórica `audit/f2-1a-migration-inventory` intacta em `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`; checkpoints histórico e novo permanecem distintos. Próxima ação: revisão independente do PR #25; F2.1b.1 requer autorização específica. PR #10 e PR #26 do Claude preservados.

- Histórico anterior à retomada: em 2026-12-11, PR #25 integrado em `f409573ce81279adca04365bd537fb385f4812ac`; F2.1b.1 coletou metadados somente leitura no projeto confirmado. PR draft #28/branch `docs/f2-1b1-metadata-draft`; evidências brutas sem armazenamento privado durável (bloqueio registrado). Próxima ação: revisão independente do PR #28; F2.1b.2/.3 não iniciadas.

- Histórico da retomada F2.1b.1: coleta `20261211T121158Z_F2.1b1_codex` persistida em branch privada `evidencias/f2-1b1-coleta-20261211`, commit dos artefatos `ff0dc7d2bace7c487b9ef574fd2342e061d19a9f`; manifesto com 18 arquivos verificado. Aguardam revisão independente os artefatos e o PR #28; F2.1b.2/.3 não autorizadas.
