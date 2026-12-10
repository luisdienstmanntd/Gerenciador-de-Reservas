# IA_ESTADO — Painel central de continuidade (Osteria Di Lucca)

Repositório público. Leia primeiro `AGENTS.md` e `CLAUDE.md`, depois este painel, depois **confira o estado real do GitHub** (o GitHub prevalece sobre este arquivo). Este painel descreve estado, não histórico; o histórico está em `docs/checkpoints/` e `productlog.md`. Nada aqui autoriza merge, deploy, migration, mudança de permissões ou escrita no banco.

- Última atualização: 2026-12-10 (America/Sao_Paulo) por Claude. Este arquivo não contém o hash do commit que o grava; obtenha-o no Git.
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
| F4 | Motor central de disponibilidade e reservas | Proposta técnica F4–F7 revisada (decisões D1–D10 e ajustes T1–T8 incorporados; PR draft); **F4.0** (harness PostgreSQL descartável) detalhada, sem autorização de implementação; F4.1 só após F2.1a/F2.1b e autorização específica |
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

Fortalecimento (F1.x), segurança (F0.2/F2) e preparação do motor de reservas (F3.0). Prioridade do proprietário (2026-12-09): primeiro MVP integrado de reservas públicas com Mercado Pago Sandbox. Ciclos correntes: F2.1a concluída documentalmente em PR #25 (draft); preparação da F2.1b pendente de revisão e autorização. A proposta F4–F7 foi integrada pelo PR #24; F4.0 segue independente e F4.1 depende da reconciliação F2.1b.

### Caminho prioritário até o MVP Sandbox

1. F3.0a, F3.0b e F3.0c (concluídas; protótipo isolado, não apropriado para produção).
2. F2.1a (Codex, conclusão documental no PR #25) e integridade transacional (F1.5A.1); F2.0 (Auth) e privilégios mínimos. A coleta e a reconciliação F2.1b permanecem pendentes.
3. F4: função transacional de disponibilidade e reserva, em PostgreSQL descartável, com a reserva temporária visível ao sistema interno (F7).
4. F6: API em ambiente separado.
5. F8/F9: Mercado Pago Sandbox, webhook verificado e conciliação.
6. F11 (página mínima) e F12 (homologação). Cada passo exige autorização própria.

## 5. Fatias concluídas

F1.1 (PR #8), F1.2/F1.3 (PR #9), F1.4 (PR #11), F1.5C.1 (PR #13), F1.5C.2 (PR #17), F1.5C.3 (PR #18), F3.0a (PR #19), F3.0b (PR #20), F3.0c.1 (PR #21), F3.0c.2 (PR #22) e F3.0c.3 (PR #23, merge commit `c8a06f1`), todas integradas à main. F0.2 e F0.1 têm registro documental integrado (PRs #12 e #15).

## 6. Fatias em andamento

- F1.5A — PR #10 (draft), SHA revisado `b868e610c1c9eddb82a4c2dfc28dd23d435db407`; homologação parcial, merge não autorizado.
- F1.5A.1 — proposta documental integrada pelo PR #16; sem implementação; alternativas aguardam decisão.
- Planejamento F4–F7 — Claude, branch `docs/f4-f7-proposta-motor-transacional`, PR draft: proposta técnica do motor transacional; sem implementação.
- F2.1a — conclusão documental no PR #25 (draft), branch efetivamente usada `docs/f2-1a-inventory-draft`, head `ffe72f36d1ff6d7313fe0a89fdd4ef648fe9e46f`, base main `074082a755bd023f284cc25b81f2d20b2083a417`. A branch histórica `audit/f2-1a-migration-inventory` permanece no SHA `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`; não foi atualizada.
- F0.2 — documentação integrada pelo PR #12; compatibilidade de catálogo não garante homologação funcional ou segurança integral.
- F0.1 concluída; registro documental integrado pelo PR #15.

## 7. Fatias pendentes

F2.0 a F2.5 (propostas; F2.1a documental em revisão no PR #25, F2.1b por fatias); F1.5B (decisões pendentes); F1.5C.x (29 falhas na main; no PR #10, 30 em um conjunto diferente); estorno, privacidade e retenção na reserva pública; telefone estrangeiro na tela interna; API e banco da reserva pública; fotos, logotipo oficial, cardápio e contatos da página pública; limpeza das demais telas ao fim da sessão; Heartbeat (F6).

## 8. Último SHA confirmado da main

`c8a06f17a009bcbb641b434053ed4fb9a8dd96a3` (merge do PR #23), confirmado por `git fetch` em 2026-12-10. Reconfirme antes de agir.

## 9. PRs ativos (conferidos em 2026-12-10)

| PR | Branch | Estado | Dono | Observação |
|---|---|---|---|---|
| #10 | `fix/f1-5a-audit-observations-blocks` | draft, head `b868e610c1c9eddb82a4c2dfc28dd23d435db407` | Codex | Escopo revisado favoravelmente, homologação parcial; merge não autorizado. |
| (PR da proposta F4–F7) | `docs/f4-f7-proposta-motor-transacional` | draft | Claude | Proposta técnica; sem autorização de merge. O PR #23 foi integrado e o PR #5 encerrado sem merge. |

## 10. Responsáveis atuais e intercambialidade

O proprietário decide autorizações e aprovações. Claude e Codex podem assumir qualquer fase mediante autorização do proprietário, sem responsabilidades técnicas permanentes por IA. Em 2026-12-10: Claude responde pela proposta F4–F7 e Codex pelo WIP F2.1a; demais responsáveis no quadro de PRs.

Ao assumir atividade, confirme estado remoto e exclusividade. Não altere branch, PR ou arquivos reservados a outro agente ativo.

## 11. Estado dos testes

- Main `d9b4dc1` (anterior): checks obrigatórios aprovados; manifesto de 709 testes, 680 aprovados e 29 falhas conhecidas.
- PR #17, SHA revisado `acd4edb`: execução 48402544229, checks obrigatórios aprovados.
- Main `c8a06f1` (PR #23): manifesto de 794 testes, 765 aprovados e 29 falhas conhecidas idênticas; CI do head aprovada nos três checks obrigatórios (execução 48529993889); CI da main: ver GitHub.
- PR #10 `b868e61`: execução 47957102266, checks obrigatórios aprovados; 379 testes, 349 aprovados e 30 falhas conhecidas. Browser em fixture simulada validou handler inline, não homologação integrada.
- Checks obrigatórios para a main: `installation-windows`, `isolated-checks`, `regressions`. O `vitest` **não** é obrigatório enquanto houver falhas conhecidas e continua aparecendo como falho (esperado). Detalhes: `docs/F1.4-ci.md`.
- Nenhum teste ponta a ponta contra o banco hospedado foi feito.

## 12. Bloqueios técnicos

- Configuração do Auth do Supabase não verificada (F2.0); crítica para o alcance de usuários externos ao sistema interno.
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

- Autorização atual: Codex pode preparar proposta documental F1.5A.1 e PR draft independente; nenhuma implementação funcional autorizada.
- PR #10 permanece draft sem autorização de merge e não deve ser modificado.
- PR #23 integrado em 2026-12-10, por autorização específica, com merge commit e sem bypass. Autorizado agora: apenas o planejamento técnico F4–F7 em branch independente, em PR draft. Não autorizados: API, motor transacional, migrations executáveis, acesso ao Supabase hospedado, Mercado Pago, credenciais, deploy, hospedagem.
- F1.5B, F1.5C.x, F2, o restante da F3 e fases posteriores são propostas ou planejamento. Nenhuma execução funcional decorre deste painel.
- Nenhum merge, deploy, migration, alteração de permissões, escrita no banco ou alteração do ruleset está autorizado por este registro.

## 16. Próxima atividade exata

1. F2.1a: revisar PR #25 (draft), sem merge autorizado. F2.1b após revisão e autorização específica, em três fatias: (1) coleta mínima somente leitura do histórico hospedado; (2) pareamento, manifesto de hashes, baseline e comparação semântica em ambiente descartável; (3) plano e ensaio de recuperação. F4.1 depende de evidência aprovada e baseline reproduzível; não duplicar o harness F4.0 do Claude e reutilizar componentes aprovados quando disponíveis.
2. F4.0 pode seguir de forma independente conforme autorização própria, sem migrations F4.1 nem acesso hospedado.
3. Decisões do proprietário que destravam trabalho: integração do PR #10 (a direção técnica é corrigir antes a integridade transacional); pendências da reserva pública (estorno, privacidade, retenção); retomada do Log v4; verificação da configuração do Auth (F2.0).
4. Cada atividade atualiza este painel e o seu checkpoint na respectiva branch.

## 17. Links

- Checkpoints: `docs/checkpoints/` (modelo: `MODELO.md`; última atividade F4–F7: `CP-F4F7-PROPOSTA-CLAUDE-20261210.md`; F3.0c.3: `CP-F3.0C3-CLAUDE-20261209.md`; anteriores: `CP-F3.0C2-CLAUDE-20261209.md`, `CP-F3.0C1-CLAUDE-20261209.md`, `CP-F3.0B-CLAUDE-20261209.md`, `CP-F3.0A-CLAUDE-20261209.md`, `CP-F1.5C3-CLAUDE-20261209.md`, `CP-F1.5C2-CLAUDE-20261209.md`; F1.5A.1: `CP-F1.5A.1-CODEX-20261207.md`; F2.1a: checkpoint histórico `CP-F2.1A-CODEX-20261207.md` na branch `audit/f2-1a-migration-inventory`; novo checkpoint `CP-F2.1A-CODEX-20261210.md` e relatório `docs/F2.1a-inventario-migrations.md` na branch do PR #25 `docs/f2-1a-inventory-draft`; continuidade integrada: `CP-CONTINUIDADE-CLAUDE-20261207.md`).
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
- (Registro anterior) Responsável pela proposta documental F1.5A.1, depois integrada pelo PR #16; PR #10 preservado e sem autorização de merge.
- F2.1a documental concluída e em revisão no PR #25 (draft), branch efetivamente usada `docs/f2-1a-inventory-draft`, head `ffe72f36d1ff6d7313fe0a89fdd4ef648fe9e46f`, baseada na main `074082a755bd023f284cc25b81f2d20b2083a417`. A branch histórica `audit/f2-1a-migration-inventory` segue intacta em `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`; checkpoint de início de 2026-12-07 permanece histórico. Próxima atividade: F2.1b após revisão/autorização; detalhes no novo checkpoint `CP-F2.1A-CODEX-20261210.md`. PR #10 e F4.0 do Claude preservados.
