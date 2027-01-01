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
| v3 (REL-H01..H08, `71356b0`) | terceiros, matriz de substituição, `principal_id`, modalidade, busca, privacidade, concorrência |
| v4 (REL-H09..H12) | decisões finais do proprietário; transição em fatia única, presença em três estados, permissões com precedência, contratos de retorno |

| Id | Decisão do proprietário (2026-12-28, vigente) | Estado |
|---|---|---|
| P1 | identidade em `hospedes`, contexto na reserva, sem cópia automática; nome e telefone só no cadastro | **[A]** |
| P2 | categoria e modalidade independentes, em fatia própria **antes da FF2** | **[A]** |
| P3 | `principal_id` reversível, só gerência, com proteções; estrutura na REL-02, sem unificação | **[A]** |
| P4 | correção de identidade após chegada ou com pagamento registrado: só gerência, com justificativa; substituição após chegada proibida a todos | **[A]** |
| P5 | nome e contato do solicitante ausente na reserva, sem cadastro; presença confirmada, ausente ou não confirmada; só a confirmada gera visita | **[A]** |
| P6 | entrega de room service confirmada com data e hora; pedidos e dias separados; não é visita presencial | **[A]** |
| P7 | classificação pelas visitas anteriores; faixas configuráveis | **[A]** |
| P8 | Osteria vê só quantidade anterior e classificação | **[PD]** futura |
| R2 | F21 não substitui cliente; ordem global de travas com `hospedes` por último | **[A]** |
| E9-1 a E9-3 | finalidade; princípio de alcançar a auditoria; agregados preservados | **[A]** nos limites anteriores |
| E9-4 | dados pessoais fora do log imutável | **[A] direção**, condicionada à especificação e aprovação da E-09 |

Nenhuma aprovação acima autoriza implementação.

## 1. Modelo de identidade e contexto

| Camada | Onde |
|---|---|
| Identidade individual | `hospedes.id` **[A]** |
| Contato atual | `hospedes.nome`, `telefone` **[A]** |
| Contexto da hospedagem | `reservas.apto_reserva`, `codigo_hospedagem` **[A]** |
| Dados da reserva | data, horário, paxs, mesa, categoria, modalidade |
| Solicitante ausente | nome e contato na reserva **[A]** |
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

## 1-A. Solicitante, titular, presença e acompanhantes (REL-H01, H10)

| Papel | Definição | Recebe visita |
|---|---|---|
| Solicitante | quem pede; quando não é o titular e não vem, só nome e contato na reserva, **sem cadastro [A]** | não |
| Titular (`hospede_id`) | quem se espera que compareça | só com presença **confirmada** |
| Acompanhante | demais pessoas | não, sem identificação própria |

**Coluna `presenca_titular` [A estados; nome R]:** `nao_confirmada` (padrão), `confirmada`, `ausente`; obrigatória em reserva real, nula nas demais linhas.

| Regra | Efeito |
|---|---|
| nada a infere | criação, edição, chegada sem resposta e início de atendimento **não** a tornam confirmada |
| quem informa | recepção e gerência; na chegada (F14a) também a Osteria **[P5c]** |
| `confirmada` | só com chegada registrada e modalidade salão (CHECK) |
| chegada desfeita (F12) ou troca/correção de titular | volta a `nao_confirmada`; na correção, a gerência pode confirmar no mesmo pedido |
| room service | sempre `nao_confirmada`: presença não se aplica |

| Caso | Titular | Presença | Visita |
|---|---|---|---|
| A reserva para B, B vem | B (A nos campos do solicitante) | confirmada na chegada | B |
| titular não vem, sem substituto | o registrado | ausente | ninguém |
| grupo chega, não se sabe se o titular veio | o registrado | não confirmada | ninguém, até confirmar |
| solicitante vem e não é o titular | o titular | do titular | só o titular; o solicitante é acompanhante |
| solicitante é a referência do grupo | o próprio solicitante | confirmada | solicitante |
| casal | titular | do titular | só o titular |
| presente sem saber quem virá | solicitante | não confirmada | ninguém; substituir **antes** da chegada |
| chega outra pessoa identificada | substituir antes de registrar a chegada | — | a nova pessoa |

Reserva do hotel: titular é o hóspede. Landing page: declara o titular; nenhum vínculo automático. Depois da chegada não há substituição: se o titular não veio, marca-se `ausente`; a correção de identidade vale apenas para **engano** de identificação.

**FF2 × FF4:** a FF2 cria a coluna e os campos do solicitante; a F20 não aceita presença e toda reserva nasce `nao_confirmada`. A FF4 é a única que passa a confirmá-la. Entre as duas não há indicador, então nada é contado por omissão. Reservas atendidas sem confirmação formam uma pendência para recepção, sob pena de subcontar.

## 2. Agrupar, corrigir, substituir e alterar (REL-H02, H11)

Quatro operações distintas. A F21 não troca `hospede_id` **[A]**.

| | A. Agrupar duplicados | C. Corrigir identidade | B. Substituir titular | D. Alterar cadastro (F36) |
|---|---|---|---|---|
| Situação | dois ids, uma pessoa | a reserva foi atribuída por engano | outra pessoa assume de fato | grafia, telefone da mesma pessoa |
| `hospede_id` | inalterado | muda | muda | inalterado |
| Presença | inalterada | volta a não confirmada (gerência pode confirmar) | volta a não confirmada | inalterada |

D nunca transforma o cadastro em outra pessoa. A: só gerência, motivo obrigatório. D: recepção e gerência, menos anonimizado.

### Matriz de B e C
| Condição da reserva | B recepção | B gerência | C recepção | C gerência |
|---|---|---|---|---|
| hoje ou futura, antes da chegada, sem tempos, sem restrição financeira | sim | sim | sim | sim |
| idem, com restrição financeira | não | sim, justificativa | não | sim |
| chegada registrada ou presença informada | não | **não** | não | sim |
| atendimento iniciado ou encerrado; room service entregue | não | **não** | não | sim |
| cancelada ou no-show, hoje ou futura, sem restrição financeira | não | **não** | sim | sim |
| data anterior a hoje | não | **não** | não | sim, `CORRECAO` |
| titular atual ou novo anonimizado; novo secundário | não | não | não | não |

Motivo obrigatório em B e C, para qualquer perfil.

**Precedência (a primeira que se aplicar recusa):**
1. perfil sem acesso à operação — `42501`;
2. depois das travas: cadastro anonimizado ou secundário — `RS006`;
3. versão divergente — `RS001`;
4. estado que proíbe a operação para todos — `RS004`;
5. data passada sem ser gerência — `RS005`;
6. chegada, atendimento ou restrição financeira sem ser gerência — `42501`;
7. motivo ou confirmação de campo ausente — `22023`.

### Informação financeira
| Sinal | Classe | Restringe a gerência |
|---|---|---|
| pagamento verificado (futuro, F4/F5a) | **comprovado**; não existe hoje | sim |
| `pagamento = 'pago'` ou `deposito_retido` verdadeiro | **registrado** (marcação operacional, não prova) | sim |
| `pagamento = 'direto'` ou `deposito_retido` falso | **inconclusivo** | sim **[P4c]**, por cautela |
| `pagamento` nulo ou `pendente` e depósito nulo | sem registro | não |

Vale o sinal mais restritivo. Nenhuma operação copia, move, estorna ou altera pagamento ou depósito: os campos ficam na **reserva**, a gerência confirma que leu o aviso, o log guarda quem era o titular quando houve a troca, e nenhum histórico financeiro por cliente é derivado desses campos.

### Dados em B e C
| Dado | B | C |
|---|---|---|
| apartamento, código | limpos; só o digitado para o novo titular | confirmação explícita |
| categoria | informada de novo | confirmada |
| modalidade | da reserva; inalterada | inalterada |
| telefone | do cadastro novo; nada copiado | idem |
| `obs`, `obs_atendimento`, restrições alimentares | **limpos**; texto novo só se digitado; a tela mostra o anterior | escolha explícita manter ou limpar |
| solicitante | confirmar ou limpar | idem |
| paxs, chd, menu, `avulsa`, mesa, pagamento, depósito | inalterados | inalterados |

**Notificações:** o índice legado admite uma por reserva e o F06 não regrava. B e C atualizam o texto da mesma linha e zeram `lido_por`, na mesma operação, como `NOTIFICACAO`. Não verificado por execução.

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
**[A]** Visita de salão: reserva real, não cancelada, `status_recepcao='chegou'`, data ≤ hoje, `presenca_titular = 'confirmada'` (§1-A), modalidade salão, uma por cliente e data. Referência: `reservas.data`, mesmo que o atendimento passe da meia-noite. Futuras, no-shows, bloqueios e room service fora.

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

## 5. Categoria e modalidade (REL-H04, H09)
**[A]** Independentes, em fatia própria (**MOD**) entre a REL-02 e a FF2. Substitui as etapas B1–B3 da v3, que deixavam duas fontes e conflitavam com a FF3.

- `reservas.tipo_cliente` = **categoria**: hospede, externo, passante, cortesia.
- `reservas.modalidade` = **serviço**: `salao`, `room_service`; obrigatória em reserva real, nula nas demais.
- `fora_grade_roomservice` = derivada **somente** da modalidade.

### Fonte de verdade por etapa
| Etapa | Serviço (room service ou não) | Categoria | Quem escreve |
|---|---|---|---|
| hoje e após REL-02 | `tipo_cliente` | `tipo_cliente` | nenhuma função de reserva |
| após MOD | `modalidade` | `tipo_cliente`, sem `roomservice` | nenhuma função de reserva |
| FF2 | idem | idem | F20 informa as duas |
| FF3 | idem | idem | F21 altera, com protocolo 6.3 |

Não há etapa com as duas fontes ativas: a MOD troca tudo **numa única migration**, sem estado intermediário persistido.

### O que a MOD faz, junto
1. **Pré-condição que aborta:** existir linha em `hospedes` ou `reservas` com `roomservice`. A migration não converte nem presume a categoria.
2. Criar `modalidade`; CHECKs de coerência; `fora_grade_roomservice` passa a derivar dela.
3. Retirar `roomservice` das listas de `tipo_cliente` e `hospedes.tipo` (F36 passa a recusar com `22023`).
4. F02 deriva de modalidade e **mantém a recusa `RS006`** de alterar categoria ou modalidade de reserva existente: é a proteção equivalente enquanto não existe F21.
5. F06, J01/F11a, G06 (lista com `modalidade`), F32 e V02 adaptados.
6. O ramo `RS016` da F36 **permanece no código** (inalcançável) até a FF3 testar as transições da F21; o teste atual que espera `RS016` precisa ser substituído por um que espere a recusa equivalente, o que a autorização da MOD deve aprovar expressamente.

**Room service histórico (importação futura):** não prova a categoria. Entra com modalidade `room_service` e categoria `nao_informado`, valor aceito só quando `origem_dados = 'importacao'` e nunca escolhido pela F20 ou F36 **[P2a]**.

**Estados do pedido:** registrado; cancelado; **entregue** (`entregue_em`, data e hora confirmadas por recepção, Osteria ou gerência, FF4) **[A]**; não confirmado (não conta, não vira no-show). Entregue não se cancela (`RS004`); erro, só gerência. F14 recusa room service (`RS004`).
**Indicadores [A]:** pedidos entregues e dias distintos, lado a lado; nunca somam às visitas de salão. A identidade é a mesma entre hospedagens, visitas como externo, salão e room service.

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

## 6-A. Contratos de retorno (REL-H12)
Toda função devolve campos nomeados; nenhuma devolve a linha inteira.

| Função | Devolve | Não devolve |
|---|---|---|
| F36 (hoje devolve `to_jsonb` da linha) | `id`, `nome`, `apto`, `codigo_reserva`, `telefone`, `tipo`, `versao` | `principal_id`, `ultima_operacao_id`, `anonimizado_em`, `criado_em` |
| F32 | os campos atuais por perfil; apto e código passam a vir da reserva | `principal_id`, `ultima_operacao_id` (já não devolve); campos novos só com contrato |
| busca | `id` do principal, `nome`, final do telefone, `ultima_visita`, `visitas`, `correspondencia`, `ha_mais` | `principal_id`, telefone completo, apartamento, ids secundários |
| agrupamento | ids envolvidos e versões, só à gerência | — |
| F20, F21, titular, correção | `reserva_id`, `versao`, `operacao_id`, derivadas | dados de cadastro |

**Compatibilidade [R]:** a F36 é ajustada na REL-02, que acrescenta `principal_id` e o exporia. Não há consumidor na base nova; um teste da FF1 lê `anonimizado_em` no retorno e precisará ser ajustado. Campos novos de reserva entram na F32 apenas quando a fatia os declarar.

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

## 9. Sequência (REL-H08, H09)
1. Auditoria e ratificação.
2. **REL-02:** contexto, `principal_id`, F02, G06, F32 e retorno da F36.
3. **MOD:** categoria e modalidade.
4. **FF2:** busca, F20, derivadas, solicitante, coluna de presença.
5. **FF3:** F21, correção, substituição, agrupamento, transições com protocolo 6.3, fim da RS016.
6. **FF4:** chegada com presença, entrega; depois indicadores e exibição.
7. E-09 especificada, aprovada e implementada antes de dados reais; landing page depois.

Matriz de invariantes em `REL-01-aceite-e-plano.md` §4.

## 10. Pendências
| Id | Decisão | Recomendação | Alternativa |
|---|---|---|---|
| P2a | categoria de room service importado sem prova | valor `nao_informado`, só em importação | permitir categoria nula |
| P4c | financeiro inconclusivo restringe à gerência | sim | tratar como sem registro |
| P5c | Osteria confirma presença na chegada | sim | só recepção e gerência: mais pendências |
| H12 | retorno explícito da F36 já na REL-02 | sim | ocultar só `principal_id` |
| P8 | adendo ao H06 para a Osteria | antes dos indicadores | não exibir |
| E-09 | especificação completa, inclusive o armazenamento separado | fatia própria antes de dados reais | — |

## 11. Decisões ratificadas após a homologação (2026-12-29)
REL-01, REL-H01..H12 e os 58 critérios aprovados (PR #51). Onde diferirem do texto acima, valem estas:

| Id | Decisão | Quando se aplica |
|---|---|---|
| D1 | retorno explícito da F36, sete campos | REL-02 (H12) |
| D2 | categoria "não informado" só para histórico importado sem evidência, com especificação futura | importação |
| D3 | `direto` e depósito falso restringem a alteração de identidade à gerência | FF3 (P4c) |
| D4 | Osteria pode confirmar a presença do titular na chegada | FF4 (P5c) |
| D5 | futuro adendo ao H06: habitué, quantidade de visitas **e última visita** para a Osteria (amplia P8) | indicadores; nada ampliado agora |
| D6 | E-09 obrigatória antes de dados reais | E-09 |
| D7 | RS016 e seus testes preservados | até substituta aprovada |

## 12. Adendo da MOD (C1): retorno da F32 e V02
Decisões D1–D6 ratificadas pelo proprietário ([plano](C1-MOD-plano.md)), implementadas na C1. A EEP congelada e o `S2.3e-adendo-H06.md` não são editados; este item os complementa.

**F32 (`ler_reservas`):** todos os perfis passam a receber a chave `modalidade` (`salao`, `room_service`; nula em bloqueios e linhas sem cliente). Linhas visíveis, demais chaves, filtros e concessões não mudam.

| Perfil | Linhas | Retorno |
|---|---|---|
| gerência, recepção | todas do período | anterior + `modalidade` |
| Osteria | reservas reais não canceladas, de hoje em diante ou com atendimento em curso | anterior + `modalidade` |
| financeiro | reservas reais, inclusive canceladas | anterior + `modalidade` |
| sem perfil, inativo, anônimo, `service_role` | nenhuma | `42501` |

**V02:** mesmo contrato de colunas. Categoria é a registrada na reserva; room service de qualquer categoria conta somente em `qtd_roomservice`. E-01 continua aberta.
