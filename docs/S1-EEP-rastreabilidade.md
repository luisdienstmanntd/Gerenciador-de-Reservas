# S1 — Especificação preliminar do esquema pretendido (EEP) e rastreabilidade

Documento da S1 (documental). Segue a seção 7.2 da revisão estratégica (`docs/REV-ESTRATEGICA-banco-descartavel.md`). A EEP parte de **requisitos, código, testes, migrations existentes como decisões documentadas e documentação**; **não** usa o catálogo reconstruído nem o hospedado como fonte, para evitar comparação circular. Fontes: **C** código, **T** teste, **M** migration existente, **D** documento/decisão, **P** privada (só para os itens S1-xx). Estado de cada linha: **[C]** completa por evidência; **[D]** depende de decisão do proprietário; **[E]** depende de evidência adicional. Nada aqui altera migrations ou código.

## 1. Entidades e atributos exigidos

| Entidade | Atributos e invariantes exigidos | Fonte | Estado |
|---|---|---|---|
| Hóspedes (cadastro) | nome obrigatório; tipo obrigatório em {hóspede, externo, passante, cortesia, roomservice}; apto, código de reserva, telefone opcionais; criado em | C `database.js`, M inicial e cortesia, T `validators.test.js` | [C] (tipos e deduplicação em cascata documentados) |
| Mesas | identificador (1..18 e ROOM) único; tipo {numerada, room_service} | C, M inicial, T `qa-timers-mesas.test.js` | [C] |
| Reservas | hóspede, mesa (opcional), data, horário, base original do horário, posição, adultos, crianças, avulsa, observação, bloqueado, somente hóspedes, pagamento {pago, pendente, direto, nulo}, menu degustação, início e fim da mesa, bloqueio de origem, cancelado em, depósito retido, origem dos dados, confiável para tempo, indicador de fora da grade (room service), indicador de conflito legado, criado/atualizado em | C `_paraReservaApp`/`_paraColunasReserva`, M, T `service*.test.js`, `database.test.js` | [C] nos atributos; tipos exatos a fixar na S2 |
| Reservas: **status de recepção** | obrigatório, valores {aguardando, chegou, no_show}, padrão aguardando | C, T `qa-db.test.js`; P (S1-01/02) | [D] D-S1-1; decisão: incorporar |
| Reservas: instante de no-show | desconhecido | P (S1-03) | [D]/[E] D-S1-2 |
| Unicidade de posição ativa | no máximo uma reserva ativa por data, horário-base e posição; violação classificada como indisponibilidade só se vier desse índice (RO-13) | M, D RO-13, T `scripts/test-integridade-sql.mjs`, `database.test.js` (código 23505) | [C] intenção; **definição exata do índice [E]** (E2) |
| Configuração do dia | data única; linhas extras estruturadas; aplicação dos bloqueios semanais registrada | C, M, T | [C] |
| Configuração do sistema | linha única; capacidade, mesas, bloqueio automático, bloqueios semanais | C `salvarConfigSistema`, M | [C] |
| Log de auditoria (reservas_log) | reserva (opcional, sem FK para sobreviver a exclusões), ação em lista ampliada (CRIAR, EDITAR, EXCLUIR, DESBLOQUEAR, CANCELAR, RESTAURAR, OBSERVAR, NOSHOW, CONFIG, RECRIAR, LOGIN, LOGOUT), usuário, usuário-id, dados antes/depois, **criado em gerado no servidor** | M, T `log.test.js`, `no-show.test.js` | [C]; imutabilidade e geração no servidor dependem da F2.4b [D] |
| Notificações | texto, reserva (opcional, sem FK), lidos por (lista), criado em, evento da reserva para unicidade | C, M inicial e integridade, T `notificacao.test.js`, `qa-listener.test.js` | [C] para o conjunto atual; colunas adicionais hospedadas [D/E] |
| Cortesia, pagamento direto | tipo cortesia ocupa lugar como passante; pagamento direto como valor do campo | M, D productlog, T `scripts/teste-*cortesia*`, `teste-pagamento-direto.mjs` | [C] |
| Heartbeat | a migration histórica concede `select`, `insert` e `delete` ao anônimo na tabela de pulso; workflow `disabled_inactivity`, execuções em falha. **Decisão ratificada (D-S1-6): sem acesso anônimo na base homologada**; remoção por migration incremental antes da homologação da S2 (D03); workflow antigo intocado; mecanismo, se necessário, no provisionamento | M, D F0.2, leitura do estado do workflow | [C] decisão; mecanismo [D] |
| Intenção/pagamento/idempotência (F4.1) | **fora da S1/S2**; modelo RO-13 | D RO-13, F4-F7 §9 | não especificado aqui |

## 2. Funções, gatilhos, vistas, Realtime, privilégios

| Elemento | Exigência | Fonte | Estado |
|---|---|---|---|
| RPC marcar notificação lida | atômica, sem duplicar usuário | C `database.js`, M, T | [C] |
| RPC aplicar bloqueios semanais | atômica, idempotente por data | C, M, T | [C] |
| Gatilhos | atualizar `atualizado_em`; classificar fora da grade; limpar bloqueios da reserva (comportamento exato a especificar, [E]); notificar nova reserva (uma por reserva); identificar evento da notificação; criar log com horário do servidor | M, T | [C] nomes e eventos; **corpos [E]** (E2) |
| Limpeza de logs antigos | função privilegiada, **executável pelo papel autenticado** (migration `20261103120000`) e **não usada pelo aplicativo**: o `EXECUTE` deve ser revogado; sem agendamento nem exclusão automática até haver política de retenção aprovada (a S2.1 especifica a revogação) | M, D IA_ESTADO §13 | [D] retenção |
| Vistas de BI | consultas por dia, dia da semana, detalhado, tempo real e log; acesso só pelo papel de BI, sem dados pessoais; **a forma de controle (com ou sem `security_invoker`, privilégios sobre vistas e tabelas subjacentes) é definida na S2.4 conforme `docs/S1-requisitos-nova-base.md` seção 4.1; `security_invoker` não é presumido suficiente** | M, T `scripts/teste-qualidade-bi.mjs`, `teste-view-cortesia.cjs` | [C] contrato; [D] papel de BI (F2.3b) |
| Vista de pagamentos por dia | S1-08 a S1-12; indicadores existentes preservados; dependência do Power BI identificada e decisão sobre os contratos **durante a S2, antes do seu encerramento** (D01); novos indicadores financeiros na F10 | P | [D] D-S1-3 |
| Realtime | publicação das tabelas usadas pela tela (reservas, configuração do dia, notificações) com REPLICA IDENTITY adequada; **sem tabelas financeiras** | M, T `qa-listener.test.js`, D RO-13 | [C] lista; propriedades [E]; **não há teste de catálogo hoje** |
| RLS e privilégios | quatro camadas distintas (RLS, privilégios por papel e coluna, vistas/`security_invoker`, papel de BI — S1 §4.1); privilégios mínimos conforme a matriz (S1 §4); sem TRUNCATE/TRIGGER/REFERENCES para papéis de API; **sem exclusão física pelos perfis operacionais** (exceção temporária só com registro e prazo, nunca conformidade definitiva, S1 §4.2 e §11); **anônimo sem acesso a nenhuma tabela** (D-S1-6, S1 §4.3); **remoção obrigatória dos privilégios de exclusão e proteção do log antes da homologação da S2** (D02); teste de privilégios efetivos incluindo relações subjacentes das vistas | D F2-plano, F0.2B, S1 §4 | [D] matriz |
| Controle de RLS explícito | teste de catálogo no CI (substitui a função de evento, S1-13) | S1 §2 | [C] intenção |
| Extensões | declaradas explicitamente quando usadas; nenhuma dependência nova (RO-13 eliminou a de exclusão por intervalo) | D RO-13 | [C] |

## 3. Matriz de rastreabilidade (regra → objeto → app → teste existente → teste adicional)

| Regra de negócio | Objeto(s) | Funcionalidade | Teste existente | Teste adicional necessário |
|---|---|---|---|---|
| Disponibilidade e capacidade | reservas, config do sistema e do dia, unicidade de posição ativa | grade, criação/edição, linhas extras | `disponibilidade.test.js`, `service.disponibilidade.test.js`, `scripts/test-integridade-sql.mjs` | E3 SQL de concorrência da base (S2); F4/F5a: concorrência com pagamento |
| Posição única e indisponibilidade | índice único de posição ativa; erro de unicidade | mensagem de indisponibilidade | `database.test.js`, `service.test.js` | E2: definição do índice; classificar só esse índice (RO-13) |
| Mesas e cronômetro | mesas, início/fim da mesa | timers e mesa atribuída | `qa-timers-mesas.test.js`, `home*.test.js` | privilégio do perfil Osteria só nessas colunas |
| Bloqueios (manuais e semanais) | campos de bloqueio, config semanal, RPC de bloqueios | bloquear/desbloquear, aplicar | `service.fluxos.test.js`, `database.test.js` | idempotência da RPC e limpeza ao cancelar no SQL |
| Status de recepção e no-show | S1-01/02; rotina de no-show; log NOSHOW | chegada, fechamento após a virada | `qa-db.test.js`, `qa-audit.test.js`, `no-show.test.js` | restrição de valores, padrão, elegibilidade e idempotência no SQL (corrigir `CONFIRMADA` do script) |
| Notificações | notificações, gatilho de nova reserva, RPC lida | sino, marcar lida | `notificacao.test.js`, `qa-listener.test.js`, `qa-review-db.test.js` | uma por reserva, sem duplicar leitor, RLS por perfil |
| Cortesia | tipo cortesia, vista de cortesia | reserva de cortesia, BI | `scripts/teste-cortesia.mjs`, `teste-migration-cortesia.cjs`, `teste-view-cortesia.cjs` | integrar ao runner da S2 |
| Pagamento direto/sinal | campo de pagamento e suas restrições | pagamento na reserva | `scripts/teste-pagamento-direto.mjs`, `teste-migration-pagamento.cjs` | valores {pago, pendente, direto, nulo} no SQL |
| Cancelamento e desfazer | cancelado em, bloqueios limpos, restauração | cancelar/desfazer | `database.cancelamento.test.js`, `service.fluxos.test.js`, `scripts/test-integridade-sql.mjs` | sem exclusão física por perfis operacionais |
| Histórico e auditoria | log, ações ampliadas, horário do servidor | aba Log | `log.test.js`, `qa-audit.test.js`, `scripts/test-integridade-sql.mjs` | inserção só pelo servidor (F2.4b), imutabilidade, privilégio por perfil |
| Realtime | publicação e identidade de réplica | atualização ao vivo | `qa-listener.test.js` | **teste de catálogo** da publicação; intenções financeiras fora dela |
| Dashboard e BI | vistas de BI | dashboards, Power BI | `qa-dashboard.test.js`, `qa-analytics-audit.test.js`, `scripts/teste-qualidade-bi.mjs` | contrato de colunas; privilégios efetivos e relações subjacentes (S1 §4.1); papel de BI; sem pessoais |
| RO-13 (sem retenção temporária) | **nenhum objeto de retenção** | fluxo público futuro | `contratoReservaPublica.test.js`, `servidor.test.js`, `reserva.test.js` (protótipo isolado) | F4.1/F4.2: E3 financeiro e de concorrência (fora da S2) |
| RLS e privilégios mínimos | todas as tabelas/vistas | segurança | nenhum no catálogo hoje | **matriz de negação** por papel; todas as tabelas com RLS |

## 4. O que a EEP já fecha e o que falta
- **Completo por evidência:** hóspedes, mesas, configuração, log (contrato), notificações atuais, cortesia, pagamento direto, RPCs e a intenção das vistas de BI.
- **Depende de decisão do proprietário:** valores do status de recepção (D-S1-1); notificação de no-show (D-S1-2); vista de pagamentos (D-S1-3); matriz de acesso e perfis (D-S1-4); retenção do log.
- **Depende de evidência adicional (E2):** definição exata do índice de unicidade de posição ativa, corpos de gatilhos e funções, valores padrão e predicados; tipos exatos a fixar na S2. Estes se obtêm da especificação e da captura local, não do hospedado.

## 5. Protocolo de independência da EEP (C04)
Objetivo: a comparação E2 só prova alguma coisa se o resultado esperado **não** vier do mesmo catálogo que será validado.

1. **Definição verificável antes da implementação, por objeto.** Cada objeto da EEP final (S2.1) traz: identificador; regra de origem (requisito, decisão, teste); definição (atributos, tipos, restrições, valores padrão, predicados de índice, privilégios por papel); e o **teste de aceite** que a comprova. Objeto sem esses campos não pode ser implementado (**gate por objeto**). As linhas hoje marcadas **[E]** (definição exata do índice de posição, corpos de gatilhos e funções, valores padrão e predicados) devem ser resolvidas por especificação de requisitos e testes, **não** por leitura do catálogo da base reconstruída.
2. **Três atos separados na S2:** (a) **especificação** (S2.1: EEP congelada com hash e revisão independente); (b) **implementação** (S2.2–S2.4: reconstrução, deltas, RLS e privilégios); (c) **comparação E2** (S2.5: captura do catálogo reconstruído e confronto com a EEP congelada). Em (b), diferenças entre a base reconstruída e a EEP são **listadas**, não resolvidas editando a EEP.
3. **Emenda da EEP após o congelamento:** só com registro de justificativa baseada em requisito ou decisão do proprietário (nunca "porque o catálogo é assim"), revisão independente e novo hash. Divergência sem justificativa é defeito da implementação.
4. **Quem faz o quê:** quem implementa não aprova a emenda; a auditoria independente (ChatGPT) revisa a especificação e o relatório E2; o proprietário ratifica decisões de negócio.
5. **E2 hospedado** permanece apenas informativo e **depende de autorização específica** (nenhuma consulta ao hospedado é autorizada).

## 6. Requisitos de teste adicionais ratificados (planejamento; nada implementado)
| Requisito | Teste adicional (fatia) |
|---|---|
| Fechamento automático à meia-noite (`America/Sao_Paulo`), idempotente | reexecução não duplica log, notificação nem altera o resultado (S2.3/S2.6) |
| Chegada × fechamento automático | concorrência: chegada registrada antes do fechamento nunca vira `no_show`; resultado determinístico e auditado (S2.6) |
| Uma notificação por reserva | unicidade sob concorrência (S2.3/S2.6) |
| Resolução da notificação sem efeito financeiro | negação: nenhum gatilho, função ou privilégio liga resolução a pagamento, retenção ou estorno (S2.4/S2.6) |
| Concorrência das reservas existentes | S2.6; a concorrência **financeira** fica nas F4.1, F4.2 e F5a |
| Sem exclusão operacional, log protegido, sem anônimo | matriz de negação por papel (S2.4) |
| Exceções temporárias | registro vazio ao encerrar a S2; nenhuma transportada ao hospedado (S1 §11) |
