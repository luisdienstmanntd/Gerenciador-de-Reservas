# RO-13 — Reserva pública sem retenção temporária: análise de impacto e decisões consolidadas

Data de referência do registro: 2026-12-12 (America/Sao_Paulo). Análise original: Claude. Consolidação documental: Codex, após transferência formal. Base: main `e0d367b00c8be5b0bcd326ad930fd8b3771fe8e2`. Estado: **decisões P1–P11 aprovadas; consolidação no PR #33. Nada foi implementado.** Documento exclusivamente documental: sem código, migration, banco hospedado, harness, PR ativo, deploy ou merge. Dados do Supabase não foram consultados.

## 0. Resumo

- **Decisão (RO-13, proprietário, 2026-12-12):** a reserva pública só é criada **depois da confirmação efetiva do pagamento**. Acabam a retenção temporária de mesa ou disponibilidade, o cronômetro de 15 minutos, a expiração de reserva temporária, o bloqueio de horários por pagamento pendente e a conversão de retenção em reserva. RO-13 **substitui RO-08** (prazo de 15 minutos).
- **Impacto:** grande no desenho e pequeno no que já existe em produção (nada do fluxo público está no ar). Atinge a proposta F4–F7, os contratos F3.0b/F3.0c.3, o protótipo isolado, a F4.1 a F7 do roadmap e parte dos experimentos do harness F4.0. Não atinge o sistema interno atual, as migrations, o banco hospedado nem a trilha F2.
- **O desenho fica mais simples:** desaparecem `linha_retida`, a restrição de exclusão por janela (`btree_gist`), o gatilho que consulta retenções, a conversão em duas fases, a expiração lógica, a visibilidade de retenções na grade (Realtime) e o limite de "uma retenção ativa por contato". O banco continua sendo o juiz final por **lock por data + índice único de posição + revalidação de capacidade** dentro de uma única transação.
- **O risco muda de lugar:** sem retenção, clientes podem pagar concorrentemente pelo último horário; apenas a primeira transação válida que obtiver disponibilidade sob lock/revalidação confirma. Demais pagamentos aprovados geram ocorrência, sem reserva acima da capacidade. Estorno integral inicialmente manual, com aviso imediato na página e atendimento humano.
- **Decisão consolidada:** P1–P11 estão aprovadas; a matriz de F5a/F5b e o caminho essencial ao MVP Sandbox constam da seção 6. A seção 8 registra as recomendações originais e é superada pela seção 10. Nada foi implementado.

## 1. Decisão registrada e o que ela substitui

| Item anterior | Fonte | Situação após RO-13 |
|---|---|---|
| RO-08: prazo de 15 minutos para pagamento | `productlog.md` PL-2026-12-09-005 | **Substituída** por RO-13 |
| Reserva temporária (`aguardando_pagamento`, `expiraEm`, estado `expirada`) | F3.0b, `js/core/contratoReservaPublica.js` | **Revogada** como conceito |
| "A reserva temporária precisa ocupar linhas também para o sistema interno" | F3.0b "O que depende do banco" | **Revogada**: nada ocupa linha antes do pagamento |
| D1 (recepção não cancela retenção), D2 (tabela própria de retenções), D3 (sem tolerância após expiração), D4 (uma retenção por contato) | F4–F7 §2 | **Sem objeto** como regras de retenção. D4 sobrevive como limite de abuso sobre **intenções** de pagamento (seção 5) |
| D5 (recuperação por cookie) | F4–F7 §2 e §4 | **Adaptada**: o cookie recupera a **intenção/estado do pagamento**, não uma retenção |
| D6 (política de retenção de dados pendente) | F4–F7 §2 | **Mantida e ampliada**: a intenção guarda dados pessoais antes de existir reserva |
| D7 (Checkout Pro), D8 (estorno manual inicialmente), D9 (hospedagem), D10 (trilha de integridade) | F4–F7 §2 | Mantidas. D8 ganha urgência |
| RO-01 a RO-07, RO-09 a RO-12 | PL-2026-12-09-005 | Mantidas. RO-02 (antecedência mínima) exige decisão nova: ver P3 |

## 2. Novo fluxo e invariantes

1. Cliente consulta a disponibilidade pública (`garantida: false`); pagamentos pendentes não aparecem nem ocupam mesa.
2. Seleciona data, horário e quantidade de pessoas e preenche os dados necessários.
3. **Pré-verificação obrigatória:** imediatamente antes de iniciar o pagamento, o servidor verifica disponibilidade e regras comerciais naquele momento; o resultado é informativo, não garante lugar e não retém disponibilidade.
4. **Aviso obrigatório antes do pagamento:** a página informa que pagamento pendente não reserva mesa, que a reserva só existe após pagamento verificado e confirmação do servidor e que outro atendimento pode ocupar o horário antes da confirmação.
5. O servidor cria idempotentemente a intenção e a preferência de pagamento para cartão de crédito ou PIX. A intenção não é reserva, não ocupa disponibilidade e não tem cronômetro comercial.
6. O provedor notifica; o servidor verifica a assinatura e consulta o estado do pagamento no provedor (`verificadoNoServidor`). O registro financeiro verificado deve ser durável e recuperável independentemente da transação que tenta criar a reserva.
7. Sob o lock da data, a transação revalida validade comercial (inclusive antecedência) e capacidade. F5a assegura que as operações internas que alteram capacidade, linhas extras ou configuração de disponibilidade participem do mesmo protocolo de proteção.
8. Se a disponibilidade continuar válida, cria reserva e vínculo financeiro de forma atômica e idempotente. Se não, não excede capacidade: registra ocorrência financeira rastreável; a página informa imediatamente a indisponibilidade e oferece atendimento humano; inicia-se estorno integral inicialmente manual.

Invariantes que os testes futuros devem provar:
- I1. Nenhuma linha de `reservas` (nem outra estrutura que afete a consulta de disponibilidade) existe por causa de uma intenção sem pagamento verificado.
- I2. Para um pagamento verificado, existe no máximo uma reserva (idempotência por pagamento e por intenção, mesmo com webhook repetido, concorrente ou fora de ordem).
- I3. O número de reservas ativas por horário nunca excede a capacidade, inclusive sob concorrência entre pagantes e entre pagante e recepção, com todas as mutações de capacidade cobertas por F5a.
- I4. Todo pagamento aprovado sem reserva tem ocorrência financeira rastreável; a ocorrência pode ser encerrada após resolução, mas seu histórico financeiro e de atendimento é integralmente preservado e auditável.
- I5. A página nunca afirma "reservado" antes de o servidor confirmar a reserva.

## 3. Inventário de impacto

Contagens abaixo vêm de busca textual no repositório (main `e0d367b`) e de leitura dos arquivos citados; são **estimativas de escopo**, a confirmar na implementação. Títulos de teste foram classificados por leitura do nome, não executados.

### 3.1 Roadmap e painel

| Local | Conteúdo afetado | Ação proposta |
|---|---|---|
| `IA_ESTADO.md` §3, linha F7 ("Reservas temporárias durante pagamento") | Fase inteira | Marcar como **retirada por RO-13** (esta PR) |
| `IA_ESTADO.md` §3, linhas F4/F5/F6 e §4 passo 3 ("reserva temporária visível ao sistema interno (F7)") | Descrições | Reescrever **após aprovação** da seção 6; nesta PR apenas nota |
| `IA_ESTADO.md` §13b (requisitos da futura API: "prazo original da reserva imutável", "acúmulo de reservas temporárias") | Requisitos 3 e 8 | Reformular após aprovação (seção 4) |
| Divergência de numeração | O painel chama F7 de "Reservas temporárias"; `docs/F4-F7-proposta-motor-transacional.md` §8 chama F7 de "Página" e F8/F9 de Mercado Pago | Registrada; resolvida pela proposta da seção 6 (P6) |

### 3.2 Documentação

| Arquivo | O que trata de retenção | Ação |
|---|---|---|
| `docs/F4-F7-proposta-motor-transacional.md` | §1, §2 (D1–D6), §3 inteiro (modelo, T2, T3 parcial, T4, "impedir site × recepção", T6 parcial, expiração, Realtime T1), §4 (abuso/cookie), §5 (tentativa persistente parcial), §7 (experimentos T2/T5/C-3), §8 (fatias F4.1 a F7) | Aviso no topo (esta PR); revisão integral após aprovação |
| `docs/F3.0b-contrato-reserva-publica.md` | "Reserva temporária", máquina de estados, "O que depende do banco" | Aviso no topo; contrato novo na implementação |
| `docs/F3.0c3-contrato-idempotencia.md` | §2 (reserva temporária pertence à chave), §3, §4 (`sem_linha_na_confirmacao`), §5 (desistência), `pagar` dentro do prazo | Aviso no topo; reescrever com a intenção de pagamento |
| `docs/F3.0-mapa-motor-reservas.md` | Contratos 2, 4 e 5 da futura API (`POST reserva-temporaria`, "confirma ou libera", "Expiração automática") | Aviso no topo |
| `work/osteria-publica/README.md` | Fluxo "mesa separada por 15 minutos", contratos do adaptador | Aviso no topo |
| `productlog.md` | RO-08, PL-2026-12-09-005, -010, PL-2026-12-10-001/-002/-003 | Histórico preservado; nova entrada PL-2026-12-12-009 |
| Checkpoints históricos (`CP-F3.0B/C2/C3`, `CP-F4F7`, `CP-F4.0`) | Descrevem o estado da época | **Não editar** (registro histórico) |
| `LGPD.md`, `REVISAO_TECNICA.md`, `docs/F1.5A.1-*`, `docs/F2*` | Ocorrências de "retenção" referem-se a dados/log, **não** a reserva | Sem impacto |

### 3.3 Regras comerciais

RO-08 substituída. A antecedência mínima é verificada antes do pagamento e a validade comercial, novamente na confirmação. Só cartão de crédito e PIX. O pagamento pode ocorrer sem mesa: P1 prevê estorno integral inicialmente manual; P5 e P10 exigem aviso prévio e mensagem imediata com atendimento humano.

### 3.4 Arquitetura e banco (esboço da F4.1, nada migrado)

| Elemento da proposta atual | Destino |
|---|---|
| `reserva_publica` (`expira_em`, estado de retenção, `reserva_id` após converter) | **Substituir** por `intencao_pagamento` (sem `expira_em` de disponibilidade) |
| `linha_retida` e `janela tstzrange` | **Remover** |
| `EXCLUDE USING gist` e dependência de `btree_gist` | **Remover** (reduz dependência a confirmar no hospedado) |
| Gatilho em `reservas` que consulta `linha_retida` | **Remover**; fica o índice único de posição já existente |
| `confirmar_retencao` (encurta janela, converte) | **Substituir** por `criar_reserva_paga` (lock da data, revalida, insere, vincula) |
| `idempotencia_reserva`, `tentativa_pagamento`, `pagamento`, `aviso_provedor`, `conciliacao`, `limite_abuso` | **Manter**, ajustando chaves à intenção; `conciliacao` ganha o motivo `pago_sem_disponibilidade` |
| T2 (unicidade com expiração), T4 (conversão sem janela), expiração lógica/materializada, T1 (Realtime/`retencoes_ativas`) | **Remover** |
| T3 (protocolo de locks por data), T5 (relógio autoritativo para regras de tempo), T6 (inventário dos caminhos internos) | **Manter**, com T5 reduzido a regras de antecedência e T6 sem o foco em retenção (a coluna "retenção" some; a análise de capacidade permanece) |
| Cookie D5 | **Adaptar** para o estado da intenção (mesmas regras: `HttpOnly`, `Secure`, sem chave em URL) |

### 3.5 Código puro e protótipo isolado (nada é alterado nesta PR)

| Componente | Retenção | Reaproveitável |
|---|---|---|
| `js/core/configuracaoPublica.js` | `prazoPagamentoMinutos` (padrão 15; validado de 1 a 1440) | Remover o campo; manter sinal, antecedências e horários |
| `js/core/disponibilidadePublica.js` | `reservasTemporarias` como entrada e validação (`temporariaValida`), `seguraLinhas`; `consultarDisponibilidadePublica` e `planejarReservaPublica` | Manter consulta e planejamento; remover a entrada de temporárias (a consulta passa a depender só de reservas internas, bloqueios e extras) |
| `js/core/contratoReservaPublica.js` | `criarReservaTemporaria`, `reservaTemporariaIntegra` (`criadaEm`/`expiraEm`), `venceu`/`expirarSeVencida`, `cancelarAntesDoPagamento`, estados `aguardando_pagamento`/`expirada`, motivos `pago_apos_expiracao` e `pago_reserva_cancelada`, ramo de prazo em `impedimento` e em `processarPagamento` | Manter e **reaproveitar**: `normalizarDadosCliente`, ordenação e deduplicação de avisos (`atualizadoEm`, `PRECEDENCIA`), pagamento principal, estorno, reaprovação, duplicidade, valor divergente. Reescrever o objeto central (intenção em vez de reserva temporária) |
| `work/osteria-publica/reserva/servidor-simulado.js` | `expirar`, `desistir`, `sem_linha_na_confirmacao`, estado do prazo | Reescrever em torno de intenção → pagamento → criação ou ocorrência |
| `work/osteria-publica/reserva/tela-reserva.js`, `acompanhamento.js`, `interface.js`, `estado.js`, `validacao.js` | Contagem regressiva (`restanteMs`, `prazo-bloco`), "Mesa separada", "Prazo encerrado", botão e confirmação de desistência, fila de abandonadas, validação de `expiraEm`/estados, textos de ocorrência | Remover cronômetro, desistência e fila de abandono; novos estados de tela (seção 5). O controle de revalidação periódica e a conferência de respostas (F3.0c.3 itens 6, 9–13) continuam úteis para a intenção |
| `work/osteria-publica/reserva.html`, `reserva.css`, `controles-demo.js` | Texto "A mesa fica separada por …", `#prazo-bloco`, botões "Desistir", "Adiantar 5/15 minutos" | Ajustar na implementação |
| `adaptador-disponibilidade-simulado.js` | `reservasTemporarias: []`, repasse de `prazoPagamentoMinutos` | Simplificar |

### 3.6 Testes

| Arquivo | Total (it/test) | Relacionados à retenção por título (aprox.) | Observação |
|---|---|---|---|
| `js/core/contratoReservaPublica.test.js` | 24 | ~5 | Ex.: "vence 15 minutos após a criação", "expira no instante exato; cancelar só vale antes do pagamento", "pendente e recusado aguardam sem estender o prazo", "aviso divergente depois do prazo também expira a reserva", "aprovado após expiração ou cancelamento vai para conciliação". Os demais (ordem, duplicidade, estorno, conciliação) migram para a intenção |
| `js/core/disponibilidadePublica.test.js` | 18 | ~2 | "reserva temporária segura as linhas apenas enquanto pendente e no prazo"; fixtures com `reservasTemporarias` |
| `work/osteria-publica/reserva/servidor.test.js` | 39 | ~13 | Idempotência da chave, desistência, `sem_linha_na_confirmacao`, prazo |
| `work/osteria-publica/reserva/reserva.test.js` | 85 | ~10 | Cronômetro, desistência, abandono, ocorrências |
| Harness F4.0 (`scripts/pg-harness/experimentos/`) | 20 experimentos catalogados em `catalogo-esperado.json` | `T2-1` a `T2-4` (janela, reuso, histórico, uma retenção por contato), `T5-2` (expiração durante espera), `C-3` (conversão sem janela), apoio em `modelos.mjs` (`linha_retida`, gatilho experimental) | **Não alterar nesta PR.** Permanecem como evidência histórica de técnica. T3-1..4, T5-1, C-1, C-2 e T6-1..3 (inclusive capacidade) continuam úteis |

Consequência de processo: o detector da CI é *fail-closed* e compara identidades de testes com `scripts/ci/baseline-main.json`. Remover ou renomear testes na implementação exige PR próprio, com manifesto atualizado e justificativa teste a teste; nada disso ocorre agora.

### 3.7 O que não é afetado

Sistema interno atual (reservas, bloqueios, log, cortesia, BI), migrations existentes, banco hospedado, trilha F2 (F2.1b.2a/2b, X6), F4.0 como harness e a CI. O PR #10 e o PR #31 não são tocados.

## 4. Requisitos antigos × destino

| # | Requisito anterior | Destino |
|---|---|---|
| A1 | Reservar linhas por 15 minutos durante o pagamento | **Removido** |
| A2 | Expirar, materializar `expirada`, notificar | **Removido** |
| A3 | Convertê-la em reserva definitiva sem janela de corrida | **Substituído** por criação atômica sob lock (N2) |
| A4 | Uma retenção ativa por contato; limites por retenção | **Adaptado**: limites sobre intenções (N6) |
| A5 | Retenção visível ao sistema interno (grade, Realtime, `retencoes_ativas`) | **Removido**; opcional: lista informativa de intenções pendentes sem efeito na grade (P7) |
| A6 | Gatilho recusa posição retida pelo site | **Removido**, mas índice único e lock não bastam por si: o índice evita duplicidade da posição específica; o lock só coordena os escritores que o usam. F5a é necessária para que operações internas que alteram capacidade, linhas extras ou configuração de disponibilidade usem a mesma proteção transacional que a reserva pública. |
| A7 | Prazo original imutável (§13b item 3) | **Removido** como prazo de reserva; permanece a imutabilidade de data/horário/valor da **intenção** depois de enviada ao provedor |
| A8 | Desistência antes do pagamento, fila de abandono | **Removido**: sem pagamento não há reserva a desfazer |
| A9 | Idempotência da chave da reserva e da tentativa de pagamento | **Mantido**, com a chave identificando a **intenção** |
| A10 | `pago_apos_expiracao`, `pago_reserva_cancelada`, `sem_linha_na_confirmacao` | `pago_apos_expiracao` removido; `sem_linha_na_confirmacao` substituído por `pago_sem_disponibilidade`; `pago_reserva_cancelada` a reavaliar (só faz sentido após a reserva existir e ser cancelada) |
| A11 | Conciliação manual e estorno autorizado (D8) | **Mantido** |

## 5. Novos requisitos

- N1. **Intenção de pagamento** registrada separadamente: pedido (data, horário, adultos, crianças, valor, moeda), dados mínimos de contato necessários para criar a reserva depois, identificador, chave de idempotência, estado (`criada`, `pagamento_iniciado`, `paga`, `reserva_criada`, `sem_disponibilidade`, `encerrada`). Não ocupa linha, não aparece na consulta pública nem na grade.
- N2. **Criação atômica e idempotente** (`criar_reserva_paga`): lock da data (protocolo T3), revalidação completa da validade comercial e da disponibilidade (grade, antecedência, bloqueios semanais, linhas extras liberadas, linhas por adultos e configuração vigente), posições calculadas pelo servidor, inserção em `reservas` e vínculo com o pagamento na transação. Classificar falta de disponibilidade somente quando o diagnóstico identificar SQLSTATE `23505` e a restrição específica `reservas_posicao_ativa_unica`; qualquer outra violação `23505` é erro de integridade, não indisponibilidade. A verificação do pagamento permanece durável fora da transação de reserva; após rollback, registrar ocorrência idempotente em transação persistente própria e manter caminho recuperável/outbox caso a gravação falhe. A confirmação do pagamento deve ficar durável fora da transação de reserva que pode reverter; após rollback por colisão de capacidade, abrir ocorrência idempotente em transação persistente própria. Se a gravação da ocorrência falhar, manter o pagamento verificado recuperável e reprocessar por fluxo idempotente/outbox, sem perder o registro financeiro.
- N3. **Unicidade**: um pagamento verificado cria no máximo uma reserva; um id externo de pagamento é único globalmente; avisos repetidos ou concorrentes não duplicam.
- N4. **Ocorrência financeira** `pago_sem_disponibilidade`: todo pagamento aprovado e verificado sem reserva tem ocorrência rastreável e idempotente. Ela pode ser encerrada após resolução, mas o registro financeiro, decisões, comunicação e estorno permanecem integralmente preservados em histórico auditável; não há estorno automático.
- N5. **Estados da página**: "Aguardando confirmação do pagamento" (sem mesa separada), "Reserva confirmada", "Pagamento aprovado, mas o horário ficou indisponível. Não foi criada reserva; iniciaremos estorno integral inicialmente manual e você pode falar com nosso atendimento humano", "Pagamento recusado: nenhuma reserva foi criada". A mensagem de indisponibilidade aparece imediatamente. Nenhuma contagem regressiva, nenhum "mesa separada", nenhum botão de desistir de reserva.
- N6. **Abuso**: limites configuráveis por visitante, IP e globais sobre a criação de intenções e de preferências no provedor (o custo agora é a chamada ao provedor, não o bloqueio de mesa); CAPTCHA progressivo antes de criar a intenção; sem bloqueio às cegas de redes compartilhadas.
- N7. **Pré-verificação não vinculante** (P8): consulta imediatamente antes de enviar o cliente ao provedor, que informa mas não reserva nem garante.
- N8. **Aviso ao cliente antes do pagamento** (P5): texto claro de que a disponibilidade só é garantida após a confirmação do pagamento e do que acontece se o horário for ocupado.
- N9. **Privacidade**: dados pessoais existem antes da reserva; política de purga de intenções sem pagamento (P4), sem efeito em disponibilidade.
- N10. **Recuperação**: o cliente que recarrega ou volta do provedor vê o estado da intenção por cookie seguro ou token (D5 adaptada), sem chave em URL ou log.
- N11. **Testes de aceite** (para a F4.2 e a F12): duas intenções pagas para o último horário (uma reserva e uma ocorrência); pagante × recepção na mesma posição; webhook duplicado, concorrente e fora de ordem; pagamento aprovado depois de recusa; valor divergente; estorno após reserva; falha entre verificar o pagamento e criar a reserva (reprocessável sem duplicar); nenhuma linha criada por intenção sem pagamento (I1).

## 6. Roadmap aprovado e caminho mínimo ao MVP Sandbox
**F7 está retirada sem renumerar F8–F14.** O roadmap aprovado separa o trabalho transacional interno em F5a, obrigatória para o fluxo público integrado, e F5b, complementar e adiável. A designação F5a/F5b não cria fases novas nem move a numeração posterior.

| Fase/fatia | Entrega aprovada | Classe |
|---|---|---|
| F4.0 | Harness existente; sem alteração nesta atividade. Experimentos de retenção ficam como evidência histórica até revisão própria. | Concluída |
| F4.1 | Esquema de intenção, tentativas, pagamento, ocorrências e chaves idempotentes; sem reserva temporária, janela ou bloqueio por intenção. Migrations só após dependências F2 e autorização específica, com teste descartável. | Essencial |
| F4.2 | Pré-verificação obrigatória; pagamento verificado no servidor; revalidar regra comercial e capacidade; criar reserva ou ocorrência na mesma transação, idempotente. | Essencial |
| F5a | Proteger transacionalmente todas as alterações internas de capacidade e disponibilidade: criar/editar/cancelar/mover reservas; bloquear/liberar posições; abrir, fechar ou alterar linhas extras; semeadura que ocupa posições; e mudanças em configuração de disponibilidade/capacidade/grade. Todos usam o mesmo protocolo de lock/revalidação da confirmação pública. Cobrir concorrência interna × pagamento e preservar regressões. Nenhuma operação que afete capacidade/disponibilidade pode ser empurrada a F5b. | **Obrigatória antes de integrar o fluxo público Sandbox** |
| F5b | Melhorias complementares de manutenção/ergonomia e expansão de endurecimento de caminhos que não alterem capacidade; documentar e testar separadamente. | Complementar; adiável |
| F6 | API e ambiente Sandbox isolados, controles de acesso, CSP, gestão de segredo no servidor e recuperação segura da intenção. | Essencial |
| F7 | Reservas temporárias durante pagamento. | **Retirada por RO-13; número preservado, fases seguintes não renumeradas** |
| F8 | Checkout Sandbox com cartão de crédito e PIX; aviso obrigatório antes do encaminhamento. | Essencial |
| F9 | Webhook assinado e consulta do pagamento no provedor, processamento idempotente, ocorrência por pagamento sem disponibilidade e estorno integral inicialmente manual. | Essencial |
| F10 | Painel financeiro mínimo, restrito a perfis autorizados, para intenções pendentes e ocorrências. Intenções não aparecem na grade nem na disponibilidade pública. | Essencial no mínimo operacional do Sandbox |
| F11 | Página mínima com pré-verificação não vinculante, aviso prévio obrigatório, estados de pagamento e mensagem imediata quando o horário não estiver mais disponível, indicando atendimento humano. | Essencial |
| F12 | Homologação integrada com dados sintéticos e cenários de duplicidade, concorrência, regras comerciais, indisponibilidade após pagamento e atendimento/estorno manual. | Essencial antes de qualquer ativação |
| F13 | Ativação em produção, fora do MVP Sandbox e sujeita a nova autorização e validação operacional. | Fora do escopo do MVP |
| F14 | Monitoramento e manutenção após ativação. | Posterior |

### Caminho mínimo até o MVP Sandbox

1. Confirmar as dependências de segurança e integridade (F2.0/F2.2/F2.5 e F2.1a/F2.1b conforme o roadmap); revisar a base vigente e obter autorização própria para cada fatia.
2. Implementar/testar F4.1 e F4.2 exclusivamente em ambiente descartável: intenção não retém; pagamento só confirma após verificação no servidor e revalidação transacional de validade comercial e disponibilidade.
3. Concluir F5a, cobrindo cada operação interna que afeta capacidade e a disputa com confirmação pública sob o mesmo protocolo de serialização. F5b pode ficar para depois.
4. Preparar F6 em ambiente isolado, com segredos apenas no servidor e controle de acesso mínimo.
5. Integrar F8/F9 com cartão e PIX em Sandbox; sem disponibilidade após pagamento aprovado, criar ocorrência, executar estorno integral manual e manter trilha de atendimento.
6. Entregar F10 mínimo para equipe financeira autorizada e F11 com pré-verificação e aviso obrigatório antes do pagamento, além de aviso imediato e caminho humano para indisponibilidade.
7. Homologar em F12 com dados sintéticos. O resultado é um MVP Sandbox, não autorização de produção.

### Melhorias adiáveis

F5b, dashboard/BI financeiro completo além da fila mínima autorizada, automação de purga/rotinas administrativas (a política de retenção de dados deve ser definida separadamente e não é cronômetro comercial), e F13/F14. Nenhuma dessas melhorias pode adiar aviso obrigatório, pré-verificação, F5a, revalidação transacional, painel autorizado mínimo ou tratamento manual de pagamento aprovado sem disponibilidade.
## 7. Riscos novos e mitigação

| Risco | Mitigação |
|---|---|
| Pagamento aprovado sem mesa (concorrência entre pagantes) | N2/N4; pré-verificação (N7); aviso ao cliente (N8); fila de ocorrências e contato manual; frequência medida na homologação |
| Estorno integral | P1: inicialmente manual para pagamento aprovado sem disponibilidade; operação assistida documentada e ocorrência rastreável |
| Pagamento pendente não reserva disponibilidade | P2 limita os meios a cartão de crédito e PIX; intenção pendente não bloqueia horário |
| Antecedência/validade comercial muda enquanto o pagamento ocorre | P3: checar antecedência antes do pagamento e repetir a validação comercial na confirmação transacional |
| Dados pessoais em intenções pendentes | P4: definir retenção/purga administrativa separadamente, sem prazo comercial e sem efeito sobre capacidade |
| Abuso de criação de preferências no provedor | N6 |
| Expectativa do cliente ("paguei, logo tenho mesa") | P5 exige aviso antes do pagamento; P10 exige atualização imediata da página e atendimento humano |
| Regressão ao remover testes | PR de implementação com manifesto de testes atualizado e revisão independente |

## 8. Recomendações originais (registro histórico, superadas pela seção 10)

| ID | Pergunta | Recomendação |
|---|---|---|
| P1 | Política de estorno (RO-09/D8): automático, manual ou crédito; prazo; quem decide | Manter manual; **decidir antes de F13**; não ativar fluxo público sem ela |
| P2 | Meios de pagamento permitidos (só imediatos: cartão e PIX; excluir boleto) | Só imediatos |
| P3 | Regras de tempo (RO-02 antecedência de 120 min, RO-03 limite de 30 dias) avaliadas no início do pagamento ou na confirmação | Avaliar no **início do pagamento** com tolerância configurável na confirmação; decisão do proprietário |
| P4 | Validade da intenção apenas para o pagamento e purga de intenções abandonadas (privacidade); **sem efeito em disponibilidade** | Prazo curto configurável, definido com D6 |
| P5 | Texto do aviso antes do pagamento e revisão legal/consumidor | Obrigatório antes da F13 |
| P6 | Numeração: F7 reservada como "retirada" ou renumerar F8–F14 | Reservar |
| P7 | A recepção vê intenções pendentes? | Sem efeito na grade; lista informativa opcional na F10 |
| P8 | Pré-verificação não vinculante antes de enviar ao provedor | Sim |
| P9 | Ordem de desempate entre pagantes simultâneos: vence quem tiver o pagamento **verificado** primeiro | Sim |
| P10 | Comunicação ao cliente com `pago_sem_disponibilidade` (canal, texto, prazo) | Contato manual pela recepção no início |

## 9. Limites da atividade documental

Implementação funcional, testes, migrations, banco hospedado, harness, PR #10, PR #31, merge e deploy permanecem fora desta atividade. A transferência autoriza somente esta consolidação documental no PR #33; não autoriza iniciar F4.1/F4.2 ou qualquer fase de implementação.


## 10. Consolidação das decisões aprovadas P1–P11

| ID | Decisão do proprietário | Regra consolidada |
|---|---|---|
| P1 | Estorno integral inicialmente manual | Pagamento aprovado sem disponibilidade abre ocorrência; inicia-se estorno integral manual, sem ação automática. |
| P2 | Cartão de crédito e PIX | São os meios aceitos no fluxo Sandbox. |
| P3 | Verificações em dois momentos | Verificar antecedência antes de iniciar o pagamento; ao confirmar, revalidar validade comercial vigente e disponibilidade dentro da transação. |
| P4 | Sem cronômetro comercial | Não há prazo de retenção nem expiração que libere mesa. Retenção/purga dos dados da intenção é política administrativa separada. |
| P5 | Aviso antes do pagamento | Antes de pagar, informar que intenção e pagamento pendente não garantem nem bloqueiam mesa; a reserva só existe após pagamento verificado e confirmação do servidor, e pode haver indisponibilidade. |
| P6 | F7 retirada sem renumeração | Manter o número F7 marcado como retirado; não deslocar F8–F14. |
| P7 | Intenções pendentes em painel autorizado | Exibir somente no painel financeiro com autorização e controle de acesso; nunca na disponibilidade pública ou grade de capacidade. |
| P8 | Pré-verificação obrigatória | Consultar disponibilidade imediatamente antes de encaminhar ao pagamento; é informativa, não vinculante e não cria retenção. |
| P9 | Primeira transação válida que obtiver disponibilidade | Concorrentes são serializados no mecanismo transacional. Prioridade cabe à primeira transação válida que obtiver e confirmar a disponibilidade sob lock/revalidação, sem precedência baseada apenas no horário da intenção ou do pagamento. |
| P10 | Comunicação imediata e humana | Se o pagamento aprovado não puder gerar reserva, a página informa imediatamente e direciona para atendimento humano. |
| P11 | F5a obrigatória e F5b adiável | F5a protege transacionalmente alterações de capacidade, linhas extras e configuração de disponibilidade; F5b reúne apenas melhorias complementares e pode ser adiada. |

A seção 8 preserva as propostas que estavam pendentes antes da aprovação; esta seção 10 é a fonte normativa atual.
