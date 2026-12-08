# IA_ESTADO — Painel central de continuidade (Osteria Di Lucca)

Repositório público. Leia primeiro `AGENTS.md` e `CLAUDE.md`, depois este painel, depois **confira o estado real do GitHub** (o GitHub prevalece sobre este arquivo). Este painel descreve estado, não histórico; o histórico está em `docs/checkpoints/` e `productlog.md`. Nada aqui autoriza merge, deploy, migration, mudança de permissões ou escrita no banco.

- Última atualização: 2026-12-07 (UTC) por Codex. Este arquivo não contém o hash do commit que o grava; obtenha-o no Git.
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
| F0.2 | Auditoria somente leitura do Supabase hospedado (parecer sobre o PR #10) | Concluída; documentação em revisão no PR #12 |
| F0.2B | Auditoria complementar (Auth, privilégios padrão, Realtime, Storage, agendamento, Vault) | Executada em leitura; resumo sanitizado neste PR de continuidade; **configuração do Auth não verificada** |
| F1.1 | Instalação reproduzível (lockfile) | Concluída (PR #8) |
| F1.2/F1.3 | Baseline de testes e classificação individual das falhas (G1–G8) | Concluída (PR #9); `docs/F1.3-falhas-vitest.md` |
| F1.4 | CI de qualidade com detector fail-closed e manifesto de baseline | Concluída (PR #11); `docs/F1.4-ci.md` |
| F1.5A | Auditoria de observações e bloqueios (OBSERVAR/EDITAR) | Em andamento (PR #10, Codex) |
| F1.5B | Contratos de Log e no-show (proposta em 6 fatias) | Proposta publicada na branch `audit/f1-5b-log-noshows`; sem PR; aguarda decisões |
| F1.5C.1 | Reconciliar testes de Cortesia e telefone (F13-001/034/035) | Concluída (PR #13) |
| F1.5C.x | Reconciliar as demais falhas do baseline (grupos G1–G8 em `docs/F1.3-falhas-vitest.md`) | Pendente |
| F2.0–F2.5 | Plano de segurança (Auth, migrations, privilégios, views/Power BI, perfis, separação de interfaces) | Proposta; `docs/F2-plano-seguranca.md`; nada implementado |
| F3 | Refatoração e arquitetura modular | Planejado; implementação ainda não autorizada |
| F4 | Motor central de disponibilidade e reservas | Planejado; implementação ainda não autorizada |
| F5 | Integração das operações internas ao motor central | Planejado; implementação ainda não autorizada |
| F6 | Ambientes e API segura | Planejado; implementação ainda não autorizada |
| F7 | Reservas temporárias durante pagamento | Planejado; implementação ainda não autorizada |
| F8 | Mercado Pago em sandbox | Planejado; implementação ainda não autorizada |
| F9 | Webhooks, estornos e conciliação | Planejado; implementação ainda não autorizada |
| F10 | Dashboard financeiro | Planejado; implementação ainda não autorizada |
| F11 | Landing page da Osteria | Planejado; implementação ainda não autorizada |
| F12 | Homologação integrada | Planejado; implementação ainda não autorizada |
| F13 | Ativação controlada em produção | Planejado; implementação ainda não autorizada |
| F14 | Monitoramento e manutenção | Planejado; implementação ainda não autorizada |

## 4. Fase atual

Fortalecimento (F1.x) e segurança (F0.2/F2). Ciclo corrente: revisão da atualização documental F0.1 e dos PRs #12 e #10. Cada integração depende de autorização específica. F1.5B/F1.5C.x e F2 são propostas pendentes.

## 5. Fatias concluídas

F1.1 (PR #8), F1.2/F1.3 (PR #9), F1.4 (PR #11), F1.5C.1 (PR #13), todas integradas à main. F0.2 e F0.2B concluídas em leitura (documentação: PR #12 e PR de continuidade).

## 6. Fatias em andamento

- F1.5A — PR #10 (draft), responsável atual Codex. Aguardando revisão independente do SHA atual e autorização de integração.
- F0.2 — PR #12 (draft), responsável atual Codex após transferência do Claude. Relatório sanitizado aguarda revisão; sincronização da branch é atividade futura, sujeita à autorização e ao isolamento.
- Registro documental da conclusão F0.1 — branch `docs/f0-1-completion`, responsável atual Codex. Aguardará revisão do PR próprio.

## 7. Fatias pendentes

F2.0 a F2.5 (propostas); F1.5B (decisões pendentes); F1.5C.x (30 falhas restantes no PR #10, 32 na main); registro documental da conclusão F0.1 (aguarda revisão); reconciliação do PR #5; destino do histórico de migrations (F2.1).

## 8. Último SHA confirmado da main

`d94d389e9217569bb59364a5e60c6ed0c4338258` (merge do PR #14), confirmado por `git fetch` em 2026-12-07. Reconfirme antes de agir: a main pode ter avançado.

## 9. PRs ativos (conferidos em 2026-12-07)

| PR | Branch | Estado | Dono | Observação |
|---|---|---|---|---|
| #5 | `fix/home-atualizacao-automatica` | aberto, não draft, conflito com a main, parado desde 2026-10-24 | preservado | Não modificar sem pedido do proprietário. |
| #10 | `fix/f1-5a-audit-observations-blocks` | draft, head `762f212bdd027fc184fe33361d6b11e631492cc6` | Codex | Base sincronizada após PR #13; 379 testes, 349 aprovados e 30 falhas conhecidas. F0.2 reporta compatibilidade de catálogo; PR #12 segue em revisão. Aguarda revisão independente, homologação e autorização específica. |
| #12 | `audit/f0-2-hosted-schema` | draft, head `8fe0454`; checks obrigatórios aprovados; atrás da main | Codex, por transferência | Documentação F0.2 sanitizada; revisão independente anterior ao SHA `fcdb7e1`, houve ajustes posteriores. |
| F0.1 registro | `docs/f0-1-completion` | PR documental em preparação | Codex | Atualização do painel e histórico após integração do PR #14. |

## 10. Responsáveis atuais e intercambialidade

O proprietário decide autorizações e aprovações. Claude e Codex podem assumir qualquer fase mediante autorização do proprietário, sem responsabilidades técnicas permanentes por IA. O Claude encerrou sua sessão neste projeto e está temporariamente em outro projeto. O Codex recebeu a continuidade e responde atualmente pelo registro documental da conclusão F0.1; responsáveis por demais atividades estão no quadro de PRs.

Ao assumir atividade, confirme estado remoto e exclusividade. Não altere branch, PR ou arquivos reservados a outro agente ativo.

## 11. Estado dos testes

- Main `d94d389`: Vitest 353 testes, 321 aprovados, **32 falhas conhecidas** (baseline em `scripts/ci/baseline-main.json`); CI na main (run 47954640211) com `installation-windows`, `isolated-checks` e `regressions` aprovados.
- PR #10 `d6629b6`/`762f212`: 379 testes, 349 aprovados, 30 falhas; detector sem falhas novas; cobertura Linux (linhas) ≈ 57,6%. Há pendência de validar handlers inline em navegador real.
- Checks obrigatórios para a main: `installation-windows`, `isolated-checks`, `regressions`. O `vitest` **não** é obrigatório enquanto houver falhas conhecidas e continua aparecendo como falho (esperado). Detalhes: `docs/F1.4-ci.md`.
- Nenhum teste ponta a ponta contra o banco hospedado foi feito.

## 12. Bloqueios técnicos

- Configuração do Auth do Supabase não verificada (F2.0); crítica para o alcance de usuários externos ao sistema interno.
- PR #10 depende de: revisão da F0.2, homologação funcional (nenhum INSERT de teste hospedado foi feito) e autorização específica.
- 32 falhas de teste conhecidas aguardam decisões de produto (F1.3/F1.5B/F1.5C.x).
- PR #12 atrás da main; PR #5 com conflito.
- Acesso HTTPS direto ao endpoint do Auth do projeto foi recusado pelo proxy do ambiente da sessão (não contornado).
- O registro documental da conclusão de F0.1 aguarda revisão em PR próprio.

## 13. Decisões aprovadas

- O código público de produção é a base da main (`productlog.md`, PL-2026-11-04-002).
- Cortesia é categoria contabilizada separadamente; telefone com DDD e máscara, sem truncamento, com suporte a +55 (PL-2026-11-04-003/006).
- Main protegida por ruleset administrativo (PR e checks obrigatórios; detalhes fora do repositório público). Todo trabalho entra por PR; sem force push.
- Vitest permanece não obrigatório enquanto existirem as falhas conhecidas; detector compara identidades, sem compensação numérica.
- Nenhuma limpeza automática, agendamento ou exclusão de logs antes de política de retenção explicitamente aprovada.
- Repositório público: relatórios privados completos e detalhes exploráveis não são publicados; coleta é reproduzível de forma somente leitura (`docs/auditoria-supabase-reproducao-somente-leitura.md`).
- Correções do plano F2 não serão implementadas sem aprovação por fatia.

## 14. Decisões pendentes

Política de retenção do log; retomada seletiva do Log v4 e granularidade do registro de no-show (F1.5B); autoridade e desenho de recriação de reservas; destino do PR #5; autoria/confiabilidade do conteúdo do log (eventos gerados no servidor); consumo do Power BI e decisão das views (F2.3); modelo de perfis (F2.4); local privado durável para evidências brutas; quando mesclar os PRs #12 e #10.

## 15. Autorizações e propostas

- Autorização atual: Codex pode preparar por PR próprio a atualização documental do painel e do productlog após integração do PR #14. A transferência do Claude para o Codex foi expressamente informada pelo proprietário.
- PR #10 e PR #12 aguardam revisão e decisões específicas. PR #5 está preservado. Nenhuma alteração nesses PRs está autorizada nesta atividade.
- F1.5B, F1.5C.x, F2 e fases posteriores são propostas ou planejamento. Nenhuma execução funcional decorre deste painel.
- Nenhum merge, deploy, migration, alteração de permissões, escrita no banco ou alteração do ruleset está autorizado por este registro.

## 16. Próxima atividade exata

1. Aguardar revisão independente da atualização documental de F0.1 e autorização específica para sua integração.
2. Após integração, cada atividade concluída ou interrompida atualiza `IA_ESTADO.md` e seu checkpoint na respectiva branch, com persistência remota.
3. Aguardar orientação do proprietário para revisão/sincronização do PR #12, homologação do PR #10 ou seleção de outra fatia. F2.0 é proposta, não atividade autorizada.

## 17. Links

- Checkpoints: `docs/checkpoints/` (modelo: `MODELO.md`; desta atividade: `CP-F0.1-CONCLUSAO-CODEX-20261207.md`; continuidade integrada: `CP-CONTINUIDADE-CLAUDE-20261207.md`).
- Análise e CI: `docs/F1.3-falhas-vitest.md`, `docs/F1.3-proposta-ci.md`, `docs/F1.4-ci.md`.
- Segurança: `docs/F0.2B-auditoria-complementar-sanitizada.md`, `docs/F2-plano-seguranca.md`, `docs/auditoria-supabase-reproducao-somente-leitura.md`. Relatório público da F0.2 e checkpoint CP-F0.2: branch `audit/f0-2-hosted-schema` (PR #12), até a integração.
- Proposta F1.5B: branch `audit/f1-5b-log-noshows`, `docs/F1.5B-proposta-log-noshows.md`.
- Histórico do produto: `productlog.md`; plano antigo: `plano_de_ação.md`; LGPD: `LGPD.md`.

## Registro por agente

Cada agente edita apenas o próprio bloco, resumido (detalhes no checkpoint).

### Claude
- Estado: concluída a atividade de continuidade e a F0.2B; sessão encerrada na Osteria em 2026-12-07.
- Branches: `audit/f0-2-hosted-schema` (PR #12), `docs/ai-continuity`.
- Pendente para retomar: aguardar revisão; executar F2.0 só com orientação do proprietário. Checkpoints: `docs/checkpoints/CP-CONTINUIDADE-CLAUDE-20261207.md` e `CP-F0.2-CLAUDE-20261207.md` (na branch do PR #12).

### Codex
- Responsável atual pelo registro documental da conclusão F0.1 após integração do PR #14. PR #10 permanece em draft e aguarda revisão independente. Detalhes no checkpoint desta atividade.
