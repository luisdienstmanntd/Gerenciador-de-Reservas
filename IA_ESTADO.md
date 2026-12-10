# IA_ESTADO — Painel central de continuidade (Osteria Di Lucca)

Repositório público. Leia primeiro `AGENTS.md` e `CLAUDE.md`, depois este painel, depois **confira o estado real do GitHub** (o GitHub prevalece sobre este arquivo). Este painel descreve estado, não histórico; o histórico está em `docs/checkpoints/` e `productlog.md`. Nada aqui autoriza merge, deploy, migration, mudança de permissões ou escrita no banco.

- Última atualização: 2026-12-10 (America/Sao_Paulo) por Codex. Este arquivo não contém o hash do commit que o grava; obtenha-o no Git.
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
| F2.0–F2.5 | Plano de segurança (Auth, migrations, privilégios, views/Power BI, perfis, separação de interfaces) | Proposta; `docs/F2-plano-seguranca.md`; nada implementado |
| F3 | Refatoração e arquitetura modular | F3.0a, F3.0b e F3.0c (c.1 a c.3, PRs #19 a #23) concluídas; **F3.0c encerrada**: protótipo completo de reserva pública e pagamento simulado, isolado, não apropriado para produção; restante da F3 não autorizado |
| F4 | Motor central de disponibilidade e reservas | Proposta técnica F4–F7 integrada pelo PR #24; **F4.0** (harness PostgreSQL descartável) em trabalho isolado no PR draft #26 (Claude); F4.1 só após F2.1a/F2.1b e autorização específica |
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

Fortalecimento (F1.x), segurança (F0.2/F2) e preparação do motor de reservas. Ciclos correntes: estabilização de teste intermitente da F3.0c no PR draft #27 (Codex); F4.0 isolada no PR draft #26 (Claude); F2.1a no PR draft #25, com retomada posterior de F2.1b.1. F4.1 depende de F2.1a/F2.1b e de autorização específica.

### Caminho prioritário até o MVP Sandbox

1. F3.0a, F3.0b e F3.0c (concluídas; protótipo isolado, não apropriado para produção).
2. F2.1a (Codex) e integridade transacional (F1.5A.1); F2.0 (Auth) e privilégios mínimos.
3. F4: função transacional de disponibilidade e reserva, em PostgreSQL descartável, com a reserva temporária visível ao sistema interno (F7).
4. F6: API em ambiente separado.
5. F8/F9: Mercado Pago Sandbox, webhook verificado e conciliação.
6. F11 (página mínima) e F12 (homologação). Cada passo exige autorização própria.

## 5. Fatias concluídas

F1.1 (PR #8), F1.2/F1.3 (PR #9), F1.4 (PR #11), F1.5C.1 (PR #13), F1.5C.2 (PR #17), F1.5C.3 (PR #18), F3.0a (PR #19), F3.0b (PR #20), F3.0c.1 (PR #21), F3.0c.2 (PR #22) e F3.0c.3 (PR #23, merge commit `c8a06f1`), todas integradas à main. F0.2 e F0.1 têm registro documental integrado (PRs #12 e #15).

## 6. Fatias em andamento

- F1.5A — PR #10 (draft), SHA revisado `b868e610c1c9eddb82a4c2dfc28dd23d435db407`; homologação parcial, merge não autorizado.
- F1.5A.1 — proposta documental integrada pelo PR #16; sem implementação; alternativas aguardam decisão.
- F4–F7 — proposta técnica integrada pelo PR #24. F4.0 — Claude, branch `claude/f4-0-harness-postgres`, PR draft #26: harness PostgreSQL descartável em desenvolvimento; preservar o trabalho.
- F2.1a — inventário documental em PR draft #25, branch `docs/f2-1a-inventory-draft`; aguarda revisão/integração. `audit/f2-1a-migration-inventory` e `CP-F2.1A-CODEX-20261207.md` são históricos.
- F0.2 — documentação integrada pelo PR #12; compatibilidade de catálogo não garante homologação funcional ou segurança integral.
- F0.1 concluída; registro documental integrado pelo PR #15.

## 7. Fatias pendentes

F2.0 a F2.5 (propostas); F1.5B (decisões pendentes); F1.5C.x (29 falhas na main; no PR #10, 30 em um conjunto diferente); estorno, privacidade e retenção na reserva pública; telefone estrangeiro na tela interna; API e banco da reserva pública; fotos, logotipo oficial, cardápio e contatos da página pública; limpeza das demais telas ao fim da sessão; Heartbeat (F6).

## 8. Último SHA confirmado da main

`c8a06f17a009bcbb641b434053ed4fb9a8dd96a3` (merge do PR #23), confirmado por `git fetch` em 2026-12-10. Reconfirme antes de agir.

## 9. PRs ativos (conferidos em 2026-12-10)

| PR | Branch | Estado | Dono | Observação |
|---|---|---|---|---|
| #10 | `fix/f1-5a-audit-observations-blocks` | draft, head `b868e610c1c9eddb82a4c2dfc28dd23d435db407` | Codex | Escopo revisado favoravelmente, homologação parcial; merge não autorizado. |
| #25 | `docs/f2-1a-inventory-draft` | draft | Codex | Inventário documental F2.1a; aguarda retomada após revisão/integração do PR #27. |
| #26 | `claude/f4-0-harness-postgres` | draft | Claude | F4.0 em desenvolvimento; branch preservada. |
| #27 | `fix/f3-0c-testes-intermitentes` | draft | Codex | Estabilização de testes; merge não autorizado nesta atividade. |

## 10. Responsáveis atuais e intercambialidade

O proprietário decide autorizações e aprovações. Claude e Codex podem assumir qualquer fase mediante autorização do proprietário, sem responsabilidades técnicas permanentes por IA. Em 2026-12-10: Claude responde pelo PR #26/F4.0; Codex pelo PR #27/testes intermitentes F3.0c. O PR #25/F2.1a fica preservado para retomada posterior; demais responsáveis no quadro de PRs.

Ao assumir atividade, confirme estado remoto e exclusividade. Não altere branch, PR ou arquivos reservados a outro agente ativo.

## 11. Estado dos testes

- Main `d9b4dc1` (anterior): checks obrigatórios aprovados; manifesto de 709 testes, 680 aprovados e 29 falhas conhecidas.
- PR #17, SHA revisado `acd4edb`: execução 48402544229, checks obrigatórios aprovados.
- Main `c8a06f1` (PR #23): manifesto de 794 testes, 765 aprovados e 29 falhas conhecidas idênticas; CI do head aprovada nos três checks obrigatórios (execução 48529993889); CI da main: ver GitHub.
- PR #27, head `0b9ed45500221d4cb66f5a48683e3f1a456727fe`, execução 48675339646: 794 total, 765 aprovados, 29 falhas; detector `regressions` passou com `added: []`, `removed: []`, `changedErrors: []`. `installation-windows`, `isolated-checks` e `regressions` passaram; `vitest` ficou vermelho pelas 29 falhas conhecidas. Filtro local dos cinco casos de pagamento passou cinco vezes; arquivo completo local reportou dois unhandled rejections tardios fora do alvo.
- PR #10 `b868e61`: execução 47957102266, checks obrigatórios aprovados; 379 testes, 349 aprovados e 30 falhas conhecidas. Browser em fixture simulada validou handler inline, não homologação integrada.
- Checks obrigatórios para a main: `installation-windows`, `isolated-checks`, `regressions`. O `vitest` **não** é obrigatório enquanto houver falhas conhecidas e continua aparecendo como falho (esperado). Detalhes: `docs/F1.4-ci.md`.
- Nenhum teste ponta a ponta contra o banco hospedado foi feito.

## 12. Bloqueios técnicos

- Configuração do Auth do Supabase não verificada (F2.0); crítica para o alcance de usuários externos ao sistema interno.
- PR #10: homologação parcial, decisão sobre integridade e autorização específica pendentes; nenhum INSERT de teste hospedado nesta atividade.
- PR #27: a execução local do arquivo completo teve dois unhandled rejections tardios após teardown; a CI Docker do PR registrou 765/794 aprovados e detector sem falhas novas. Nenhuma mudança funcional foi feita.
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

- Autorização anterior: Codex podia preparar a proposta documental F1.5A.1 em PR draft; nenhuma implementação funcional foi autorizada por aquela autorização.
- Autorização atual do proprietário (2026-12-10): somente estabilizar testes intermitentes F3.0c em branch independente e PR draft; sem alteração de código funcional, detector, baseline, CI ou dependências. Não fazer merge nesta atividade.
- PR #10 permanece draft sem autorização de merge e não deve ser modificado.
- PR #23 integrado em 2026-12-10, por autorização específica, com merge commit e sem bypass. O planejamento técnico F4–F7 foi concluído e integrado pelo PR #24; PR #26/F4.0 está em draft com Claude. Não alterar PR #25, PR #26 ou PR #10. PR #27 não tem autorização de merge. A autorização condicional antiga para o PR #25 será retomada após revisão e integração da correção PR #27.
- Nesta atividade: sem acesso ao Supabase, F2.1b.1, migrations, db push, repair, deploy, Mercado Pago ou agendamento.
- F1.5B, F1.5C.x, F2, o restante da F3 e fases posteriores são propostas ou planejamento. Nenhuma execução funcional decorre deste painel.
- Nenhum merge, deploy, migration, alteração de permissões, escrita no banco ou alteração do ruleset está autorizado por este registro.

## 16. Próxima atividade exata

1. Revisão independente do PR #27; nenhuma integração desta correção sem autorização específica. Após a revisão e integração, retomar a revisão/integração condicionada do PR #25. F2.1b.1 não será iniciada antes dessa retomada; F2.1b.2/.3 exigem autorização própria.
2. PR #26/F4.0 permanece com Claude, sem alteração desta atividade. F4.1 depende das evidências F2.1a/F2.1b e de autorização específica.
3. Decisões do proprietário ainda pendentes: PR #10, pendências da reserva pública, retomada do Log v4 e configuração de Auth (F2.0).
## 17. Links

- Checkpoints: `docs/checkpoints/` (modelo: `MODELO.md`; estabilização de testes: `CP-F3.0C-TESTES-CODEX-20261210.md`; última atividade do Claude: `CP-F4F7-PROPOSTA-CLAUDE-20261210.md`; F3.0c.3: `CP-F3.0C3-CLAUDE-20261209.md`; anteriores: `CP-F3.0C2-CLAUDE-20261209.md`, `CP-F3.0C1-CLAUDE-20261209.md`, `CP-F3.0B-CLAUDE-20261209.md`, `CP-F3.0A-CLAUDE-20261209.md`, `CP-F1.5C3-CLAUDE-20261209.md`, `CP-F1.5C2-CLAUDE-20261209.md`; F1.5A.1: `CP-F1.5A.1-CODEX-20261207.md`; F2.1a: na branch `audit/f2-1a-migration-inventory`, `CP-F2.1A-CODEX-20261207.md`; continuidade integrada: `CP-CONTINUIDADE-CLAUDE-20261207.md`).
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
- Atividade atual (2026-12-10): estabilização de teste intermitente da F3.0c no PR draft #27, branch `fix/f3-0c-testes-intermitentes`. Alteração de teste apenas; head `0b9ed45500221d4cb66f5a48683e3f1a456727fe`; execução 48675339646 confirmou 794 testes, 765 aprovados e 29 falhas conhecidas, sem identidades novas pelo detector. Não fazer merge.
- (Registro anterior) Responsável pela proposta documental F1.5A.1, depois integrada pelo PR #16; PR #10 preservado e sem autorização de merge.
- (Registrado por Claude a pedido do proprietário, 2026-12-09) Atividade anterior: F2.1a em WIP, branch histórica `audit/f2-1a-migration-inventory` (`8c96a3f`), checkpoint `CP-F2.1A-CODEX-20261207.md`. O inventário foi publicado no PR #25 em branch `docs/f2-1a-inventory-draft`; não confundir com a branch histórica.
