# Adendo de relacionamento com clientes — revisão REL-01 (NÃO RATIFICADO)

2026-12-28. Base: main `f5bd4c5`. Para nova auditoria independente e autorização do proprietário. **Não altera a EEP congelada nem o adendo H06**, e não autoriza implementação.
Complementos: matrizes (`REL-01-matrizes.md`); critérios de aceite e plano (`REL-01-aceite-e-plano.md`).

Marcas: **[A]** aprovado; **[PD]** preferência ou direção do proprietário, sem aprovação da forma física; **[R]** recomendação técnica; **[P]** pendente; **[D]** dependência futura.

## 0. Histórico e estado das decisões
| Versão | Conteúdo |
|---|---|
| Análise (PR #50) | `REL-cliente-relacionamento.md`: REL-D1..D12, diagnóstico |
| Adendo v1 (PR #50) | contexto na reserva; REL-AC-01..10 |
| v2 (PR #51, `33baeeb`) | três cenários de vínculo, busca, visitas, travas, P1–P8; recomendava manter `roomservice` como tipo |
| v3 (revisão REL-H01..H08) | registra as decisões de 2026-12-28; terceiros, matriz de substituição, invariantes de `principal_id`, modalidade, busca, privacidade, concorrência e transição |

| Id | Decisão do proprietário (2026-12-28) | Estado |
|---|---|---|
| P1 | identidade em `hospedes`, contexto na reserva; `apto_reserva`, `codigo_hospedagem`; sem cópia automática; nome e telefone só no cadastro | **[A]** |
| P2 | categoria e modalidade são conceitos distintos; preferência por separar | **[PD]** física não aprovada |
| P3 | `principal_id` reversível, só gerência, motivo, auditoria, confirmação, concorrência; sem reescrever reservas | **[A]** com proteções |
| P4 | troca de titular só antes da chegada e do atendimento, não cancelada, sem no-show, data ≥ hoje; com pagamento, só gerência e justificativa; nada pessoal transferido automaticamente; correção com contrato próprio | **[A]** com restrições |
| P5 | separar solicitante de titular que comparece; contato do solicitante quando necessário; ausente e acompanhantes não identificados não recebem visita | **[PD]** |
| P6 | room service à parte; só entrega confirmada; sem usar `chegou` | **[PD]** |
| P7 | classificação pelas visitas anteriores; faixas configuráveis; total separado | **[A]** |
| P8 | Osteria vê só quantidade anterior e classificação, das reservas já autorizadas | **[PD]** futura |
| E9-1 | finalidade das duas colunas, inclusive no log | **[A]** finalidade |
| E9-2 | privacidade alcança as cópias na auditoria | **[A]** princípio; **sem** alteração do log nem exceção ao G08 |
| E9-3 | manter agregados não identificáveis; o identificável segue retenção e acesso | **[A]** direção |

## 1. Modelo de identidade e contexto

| Camada | Onde |
|---|---|
| Identidade individual | `hospedes.id` **[A]** |
| Contato atual | `hospedes.nome`, `telefone` **[A]** |
| Contexto da hospedagem | `reservas.apto_reserva`, `codigo_hospedagem` **[A]** |
| Dados da reserva | data, horário, paxs, mesa, categoria, modalidade |
| Solicitante | contato próprio na reserva, quando diferente do titular **[PD]** |
| Atendimento | salão: chegada e tempos; room service: entrega confirmada |
| Histórico e indicadores | derivados; nada gravado **[A]** |

Toda escrita passa por função, com auditoria F31.

| Campo | Finalidade; origem | Tipo, nulo, validação | Grava | Captura e correção | E-09 |
|---|---|---|---|---|---|
| `hospedes.id` | identidade; banco | uuid, não | ninguém | na criação | permanece |
| `hospedes.nome` | reconhecer; recepção | text, não vazio | F36 | grafia; **nunca trocar de pessoa** | tratar |
| `hospedes.telefone` | contato e busca; cliente | text, sim; E.164 como orientação | F36 | qualquer momento | tratar |
| `hospedes.apto`, `codigo_reserva`, `tipo` | só sugestão de preenchimento **[R]** | como hoje | F36 | "último informado"; não é histórico | tratar |
| `reservas.apto_reserva` | local naquela ocasião; recepção | text, sim, não vazio; só reserva real | F20, F21 | corrige só aquela reserva | tratar |
| `reservas.codigo_hospedagem` | estadia; hotel | idem | F20, F21 | idem | tratar |
| `reservas.tipo_cliente` | categoria na ocasião | text, obrigatório em reserva | F20, F21 | por reserva (§5) | avaliar (quase-identificador) |

- Sugestão não confirmada não vira histórico. Reserva criada só com o código é completada depois, uma a uma, sem tocar outras reservas.
- Nome e telefone não são copiados: a correção de grafia vale para todas as visitas e o valor anterior fica no log.

## 1-A. Solicitante, titular, presença e acompanhantes (REL-H01)

| Papel | Definição | Recebe visita |
|---|---|---|
| Solicitante | quem pede a reserva | só se for também o titular |
| Titular (`hospede_id`) | quem se espera que compareça e receba o histórico | sim, com presença |
| Presença confirmada | chegada (F14) do grupo **e** titular presente | — |
| Acompanhante | demais pessoas | não, sem identificação própria |

| Alternativa | Dados | Avaliação |
|---|---|---|
| T1: titular = quem comparece; `solicitante_nome` e `solicitante_contato` na reserva só quando for outra pessoa | mínimos, sem cadastro | **[R]** |
| T2: `solicitante_id` apontando para `hospedes` | cria cadastro de quem pode nunca vir | mais dado e retenção |
| T3: titular = solicitante, com marcador de ausência | não identifica quem veio | rejeitada: o histórico de B se perde |

**Reserva de A para B:** `hospede_id` = B; contato de A nos campos do solicitante. A não recebe visita porque não é titular.

| Caso | Tratamento |
|---|---|
| solicitante também participa | visita é do titular; se A é a referência do grupo, registrar A como titular. Só uma pessoa por reserva recebe visita nesta versão |
| solicitante não participa | não é titular; sem visita |
| titular substituído | §2-B; o solicitante é confirmado ou limpo |
| casal | titular conta; a outra pessoa é acompanhante |
| presente, com o nome conhecido | titular = presenteado; solicitante = quem presenteia |
| presente, sem saber quem virá | titular = solicitante com `titular_presente = false` até haver troca de titular **[R/P]** |
| feita pela recepção do hotel | titular = hóspede; o hotel não é solicitante pessoa: a autoria já fica no log |
| landing page | quem preenche declara o titular; vínculo a cadastro existente só pela recepção; até lá há cadastro novo, agrupável depois |

**Presença e F14 [R]:** F14a registra a chegada do grupo e presume o titular. Se quem chegou é outra pessoa identificada, fazer a troca de titular **antes** de registrar a chegada (P4); se já registrada, usar a correção (§2-C). Se o titular não veio e ninguém é identificado, recepção ou gerência marcam `titular_presente = false` (coluna nova, padrão verdadeiro, **[P]**): a reserva segue atendida e não gera visita. Criação com F20; marcador junto de F14 (FF4).

## 2. Agrupar, substituir e corrigir (REL-H02)

Três operações, três funções, nunca uma genérica. A F21 deixa de aceitar `hospede_id` **[R]** (diverge da EEP §10 e §6.3.8: precisa de ratificação).

| | A. Agrupar duplicados | B. Substituir titular | C. Corrigir pessoa selecionada |
|---|---|---|---|
| Situação | dois ids, uma pessoa | outra pessoa assume | engano de cadastro (homônimo) |
| Reserva | não é alterada | muda `hospede_id` | muda `hospede_id` |

### Matriz de autorização
| Condição da reserva | B: recepção | B: gerência | C: recepção | C: gerência |
|---|---|---|---|---|
| futura ou de hoje, `aguardando`, sem tempos, sem pagamento registrado | sim | sim | sim | sim |
| idem, **com** pagamento registrado | não | sim, justificativa | não **[R]** | sim |
| chegada registrada, hoje | não | **não** | sim **[R]** | sim |
| atendimento iniciado ou encerrado | não | **não** | hoje: sim **[R]** | sim |
| cancelada ou no-show, hoje ou futura | não | **não** | sim | sim |
| data anterior a hoje, qualquer estado | não | **não** | não | sim, como `CORRECAO` |
| titular atual ou novo anonimizado | não | não | não | não |

A gerência **não** pode fazer qualquer troca: B é proibida para todos fora da primeira e segunda linhas. Motivo obrigatório em B e C. Agrupamento (A): só gerência, qualquer estado das reservas, pois não as altera.

**Pagamento registrado [R/P]:**

| Valor | Considerado | Motivo |
|---|---|---|
| `pagamento` nulo ou `pendente` | não | nada registrado |
| `pagamento` `pago` | sim | |
| `pagamento` `direto` | sim | acerto fora do sistema; conservador |
| `deposito_retido` verdadeiro | sim | há depósito |
| `deposito_retido` falso | sim | houve decisão sobre um depósito |
| `deposito_retido` nulo | não | sem sinal |

Vale o caso mais restritivo dos dois campos. **Nenhuma** operação altera pagamento, estorna, transfere ou reembolsa; os valores permanecem na reserva e a tela avisa a gerência. Sem regra de Mercado Pago.

### Dados em B e C
| Dado | B (outra pessoa) | C (mesma ocasião, cadastro errado) |
|---|---|---|
| apartamento, código | limpos; só o que for digitado para o novo titular | confirmação explícita obrigatória |
| categoria, modalidade | informadas de novo | confirmadas |
| telefone | vem do cadastro novo; nada copiado | idem |
| `obs`, `obs_atendimento` | **limpos**; texto novo só se digitado. A tela mostra o anterior para o operador decidir o que redigir | escolha explícita manter ou limpar; sem escolha, recusa |
| restrições alimentares (hoje em `obs`) | perguntar de novo; nunca herdar | confirmar com o cliente |
| dados do cadastro | ficam no cadastro anterior | ficam em cada cadastro |
| solicitante | confirmar ou limpar | idem |
| paxs, chd, menu, `avulsa`, mesa | mantidos (são da reserva) | mantidos |
| pagamento, `deposito_retido` | inalterados | inalterados |

O valor anterior fica no log (antes e depois).

**Notificações:** o índice legado `notificacoes_reserva_unica` admite uma por reserva e o F06 não regrava (`ON CONFLICT DO NOTHING`). **[R]** B e C atualizam o **texto da mesma linha** (nova reserva ou no-show) com o nome novo e zeram `lido_por`, na mesma operação, auditado como `NOTIFICACAO`. Não insere nem apaga, não mexe no índice e o log mantém o texto anterior (que contém o nome: E-09). Não verificado por execução.

## 2-A. `principal_id` (REL-H03)
Duplicado aponta para o principal; consultas agrupam por `coalesce(principal_id, id)`. FK `hospedes(id)` sem exclusão em cascata.

| Invariante | Garantia |
|---|---|
| I1 nunca apontar para si | CHECK |
| I2 sem ciclos | consequência de I3 |
| I3 um nível: o principal não aponta; quem tem dependentes não vira secundário | função, após travas; gatilho de último recurso **[R]** |
| I4 secundário não recebe reserva nova | F20 e função de titular, após travar |
| I5 anonimizado não participa | função, nos dois lados |
| I6 revalidação depois das travas | releitura de ambos e dos dependentes |
| I7 associações incompatíveis não coexistem | toda mudança de vínculo trava **os dois** ids com `FOR UPDATE`, em ordem crescente |

| Corrida | Resultado |
|---|---|
| A→B e B→A | mesmas travas; a segunda vê A já apontando e é recusada |
| A→B e B→C | disputam B; vence uma; a outra viola I3 |
| dois principais para A | disputam A; a segunda é recusada |
| agrupar × criar reserva no futuro secundário | F20 usa `FOR SHARE`, conflita; quem espera relê e, se virou secundário, recusa (o operador escolhe o principal) |
| agrupar × anonimizar | ambos `FOR UPDATE`; quem espera relê |

- **Desfazer:** volta a nulo, com motivo. Reservas feitas no principal depois do agrupamento ficam nele; a gerência recebe a lista e usa C nas que forem da outra pessoa.
- **Associação indevida:** desfazer e, se couber, associar de novo.
- **Reservas futuras no secundário** ao agrupar: não são movidas; contam no grupo e podem ser corrigidas por C. Não são "novas".
- **Visitas:** datas distintas sobre todos os ids do grupo; mesma data conta uma vez.
- **Visibilidade:** telas operacionais mostram o cadastro da própria reserva; busca e histórico (recepção e gerência) mostram nome e telefone do principal e listam contatos divergentes como "outros contatos do grupo". Nenhum valor é copiado entre cadastros.
- Nenhuma fusão automática.

## 3. Busca de clientes (REL-H05) **[R]**
- **Telefone:** só dígitos; `+` ou `00` iniciais indicam DDI; 10 ou 11 dígitos sem DDI são tratados como `+55`. **Exata** = número completo igual. **Parcial** = só os 8 finais iguais (ou número sem DDD), rotulada como parcial. Estrangeiros comparam o número completo com DDI.
- Telefone compartilhado devolve todos; só o telefone atual é pesquisado (o antigo está no log, que não é fonte de busca).
- **Nome:** sem acentos e sem diferença de caixa; espaços colapsados; hífen vira espaço; apóstrofo é ignorado. Todas as palavras presentes. Palavra de 2 letras só casa inteira (nomes como "Li"); busca parcial exige 3.
- **Código de hospedagem:** exato.
- **Ordem:** código, telefone exato, nome completo exato, telefone parcial, nome parcial; depois última visita, nome, id.
- **Limite:** 10; a função lê 11 e, havendo mais, informa "há outros resultados; refine".
- **Resultado mínimo:** id, nome, 4 dígitos finais do telefone, data da última visita, quantidade, marca "parcial". **Sem apartamento** na lista (minimização).
- Seleção sempre explícita; correspondência, parcial ou exata, nunca vincula sozinha. Sempre há "nenhum destes: cadastrar".
- Anonimizados não aparecem; achar um secundário mostra o principal.
- Sem acesso para Osteria, financeiro, anônimo e landing page. Sem CPF ou documento.
- Duas recepções ao mesmo tempo podem duplicar (homônimos impedem unicidade); corrige-se por A.

## 4. Visitas e classificação
**[A]** Visita de salão: reserva real, não cancelada, `status_recepcao='chegou'`, data ≤ hoje, titular presente (§1-A), uma por cliente e data. Referência: `reservas.data`, mesmo que o atendimento passe da meia-noite. Futuras, no-shows, bloqueios e room service fora.

| Indicador na data de referência R | Cálculo |
|---|---|
| visitas anteriores | datas distintas < R (base da classificação) |
| total | datas distintas até hoje |
| primeira / última | menor / maior |
| últimos 12 meses | datas em [R − 12 meses, R) |
| frequência | (última − primeira) ÷ (n − 1) dias, n ≥ 2 |
| dias desde a última | R − última anterior |
| futuras, cancelamentos, no-shows | contagens próprias |

**Classificação [A]:** 0 novo cliente; 1 primeira visita realizada; 2 recorrente; 3–5 habitué; 6–10 habitué frequente; 11+ habitué especial. Faixas futuras configuráveis: começam em 0, contíguas, sem sobreposição, a última sem teto. Nunca gravada no cliente.

## 5. Categoria e modalidade (REL-H04)
Parecer: **separar (B)** **[R]**, em fatia própria, depois de aprovada.

| | A. `roomservice` continua sendo tipo | B. categoria + `modalidade` (`salao`, `room_service`) |
|---|---|---|
| "hóspede usando room service" | não representa | representa |
| entrega (P6) | condicionada a um tipo de cliente | condicionada à modalidade, coerente |
| RS016 e cadastro | o cadastro continua carregando um serviço | o cadastro deixa de precisar dele |
| custo | nenhum | alto: `roomservice` aparece em 17 migrations e em cerca de 20 arquivos do app atual |
| risco | modelo confunde pessoa e serviço | transição com duas fontes; CHECK, J01, F06, F02, F32, vistas e BI |

A v2 recomendava A por custo. Muda porque a preferência é B, P6 já exige tratar a modalidade e o custo é **menor agora**: a base nova não tem dados nem função que grave reservas. Depois da FF2 exigirá converter linhas.

**Transição proposta (expandir, trocar, contrair):**
1. **B1:** coluna `modalidade` (nula fora de reserva real), derivada de `tipo_cliente`, com CHECK de coerência. Nada muda de comportamento.
2. **B2:** `fora_grade_roomservice` passa a derivar da modalidade; adaptar CHECK, F02, F06, J01/F11a, F15/G06, F32, vistas; `tipo_cliente` passa a aceitar qualquer categoria em room service.
3. **B3:** retirar `roomservice` da categoria e do cadastro; só então a RS016 perde o objeto.
Na base nova B2 e B3 podem ir na mesma fatia, por não haver dados. O app atual segue na base atual, sem mudança.

**Estados do pedido de room service [PD]:** registrado (reserva não cancelada); cancelado (`cancelado_em`); entregue (confirmação explícita); não confirmado (nem um nem outro: não conta, não vira no-show); presencial é chegada no salão, outra modalidade.

| Confirmação | Avaliação |
|---|---|
| E1: `reservas.entregue_em` (só room service), função própria idempotente, autor no log; recepção, Osteria e gerência | **[R]** mínima |
| E2: `status_entrega` com estados intermediários | sem requisito que os peça |
| E3: tabela de pedidos | desproporcional |

Pedido entregue não se cancela (`RS004`); erro se corrige pela gerência. CHECK: `entregue_em` nulo fora de room service. F14 não se aplica a room service (recusar com `RS004` **[R]**; a EEP não diz).
**Indicadores:** pedidos entregues **e** dias distintos com entrega, lado a lado; dois pedidos no dia = 2 e 1. Nunca somam às visitas de salão.

**Enquanto não houver substituto, RS016 permanece.** O substituto exige: F02 sem recaptura; categoria e modalidade mudando só por F21 com o protocolo 6.3; **G06 incluindo `tipo_cliente` (e `modalidade`) na lista de colunas** — hoje não dispara se só o tipo mudar; e derivadas removidas pela F25 (o G03 não observa o tipo).

## 6. Concorrência e integridade (REL-H07)
**Ordem de travas:** global → dias → mesas → reservas → configuração (EEP §6.3) → **`hospedes`, por id crescente**. A EEP não posiciona `hospedes`; a regra é compatível com a F36 atual e precisa constar da ratificação.
**Depois de esperar, reconfirmar:** reserva conforme §6.3.4 (data, horário, bloco, mesa, cancelamento, versão); hóspede: versão, `anonimizado_em`, `principal_id`, categoria sugerida. F20, F21 e titular travam o hóspede com `FOR SHARE` (a FK sozinha não bloqueia edição sem mudança de chave).

| Código | Repetição |
|---|---|
| `40P01`, `40001`, `RS013` | automática, até 3 vezes |
| `RS001` | não repetir sozinho: reler, mostrar e o usuário decide |
| `RS014` | erro do cliente: a chave não é reutilizada |
| resultado incerto (queda) | F20: repetir com a mesma chave e conteúdo; demais: reler; repetição de algo aplicado dá `RS001` |

- F20 adquire todas as travas (F30) antes de chamar a F36 na mesma transação; a F31 registra duas operações distintas (**a comprovar na FF2**).
- Qualquer falha depois de criar o hóspede ou a reserva, inclusive da auditoria no commit (`RS011`), desfaz tudo. A F20 não captura a exceção em subtransação.

## 7. Preservação de dados existentes (plano conceitual, nada executado)
Não se presume que haja dados reais nem que tudo seja descartável **[A]**.
1. Inventário por categoria: sintético, desenvolvimento, cadastro real, reserva real; e por qualidade: validado, incompleto, inferido.
2. Autorização específica e backup com destino privado.
3. Conferência da cópia (contagens e amostra) e restauração ensaiada.
4. Reconciliação de identidades por pessoa, com o cenário A; nada automático.
5. Carga em ambiente isolado com `origem_dados='importacao'`; **apto, código e tipo inferidos ficam nulos ou marcados como inferidos, nunca apresentados como fato**.
6. Conferência de totais (clientes, reservas, visitas por período) contra a origem.
7. Rollback: a base de origem permanece intacta até o aceite; critérios de aceite definidos antes da troca.

## 8. Privacidade
Inventário, estratégias do log e riscos em `REL-01-matrizes.md` §2.

## 9. Ordem recomendada e transição (REL-H08)
1. Nova auditoria e ratificação.
2. REL-02: estrutura de contexto e de identidade principal, F02, G06, F32.
3. Fatia de modalidade (B1–B3), se aprovada.
4. FF2: busca, F20, derivadas, solicitante.
5. FF3: F21, titular, correção, agrupamento, substituto da RS016.
6. FF4: chegada, entrega, presença; depois indicadores e exibição.
7. Privacidade (E-09) completa antes de dados reais; landing page depois.

`principal_id` é antecipado para a REL-02 **[R]**: sem função que o grave fica sempre nulo, e a busca e a F20 da FF2 já nascem tratando-o, sem reabri-las na FF3. Matriz de invariantes por etapa em `REL-01-aceite-e-plano.md` §4.

## 10. Pendências
| Id | Decisão | Recomendação | Alternativa |
|---|---|---|---|
| P2 | separar modalidade fisicamente | sim, fatia própria antes da FF2 | manter o tipo; custo futuro maior |
| P5a | campos do solicitante | T1 | T2: cadastro do solicitante |
| P5b | marcador `titular_presente` | sim, padrão verdadeiro | não criar: ausência sem substituto conta visita indevida |
| P6a | confirmação de entrega | `entregue_em` (E1) | estados de entrega |
| P4a | o que é pagamento registrado; correção com pagamento | tabela do §2; só gerência | só `pago` e depósito verdadeiro |
| P4b | correção (C) pela recepção em reserva de hoje já atendida | permitir, auditada | só gerência |
| R1 | antecipar `principal_id` na REL-02 | sim | FF3, reabrindo F20 e busca |
| R2 | F21 sem `hospede_id`; `hospedes` na ordem de travas | ratificar | manter a EEP e uma função genérica |
| E9-4 | estratégia do log | dados pessoais fora do log imutável, em armazenamento separado (matrizes §2.3) | L2 com exceção ao G08 |
