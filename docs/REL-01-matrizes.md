# REL-01 — Matrizes de impacto, E-09 e permissões (proposta, não ratificada)

Complemento de `REL-adendo-proposto.md`. Nada aqui está implementado.

## 1. Impacto nas funções e estruturas

| Item | Hoje | Mudança proposta | Etapa | Modalidade (P2) / entrega (P6) | Risco |
|---|---|---|---|---|---|
| F02 | copia o tipo do cadastro; `RS006` sem troca de titular | REL-02: usar o informado; MOD: derivar da modalidade e manter a recusa | REL-02, MOD, FF3 | fonte única por etapa | testes cumulativos afirmam o atual |
| F06 | notifica inserção e troca; não regrava | B e C atualizam o texto da mesma linha | FF3 | condição passa à modalidade | nome anterior exposto |
| F11a e futura F11b | excluem room service por tipo, grade e mesa | por modalidade | MOD; no-show | entrega não vira no-show | elegibilidade errada na transição |
| F15 / G06 | colunas sem `tipo_cliente` | incluir; depois `modalidade` | REL-02; MOD | essencial | troca escaparia da capacidade |
| G03/F03 | não observa tipo | derivadas pela F25 | FF3 | idem | derivada órfã |
| F20 | não existe | contexto, categoria, F36 interna, solicitante, trava, recusa anonimizado e secundário | FF2 | recebe modalidade | duas chamadas da F31 |
| F21 | não existe | não substitui cliente **[A]** | FF3 | troca de modalidade com protocolo 6.3 | diverge da EEP |
| F25 | não existe | também em troca de tipo ou modalidade | FF2/FF3 | idem | médio |
| F32 | apto, código e tipo do cadastro | apto e código da reserva; categoria da reserva | REL-02 | expõe modalidade e entrega conforme perfil | tela verá apto vazio |
| F36 | recusa anonimizado; `RS016`; devolve a linha inteira | retorno explícito; recusa `roomservice`; ramo `RS016` fica até FF3 | REL-02, MOD, FF3 | cadastro só com categoria | um teste da FF1 e um de `RS016` a ajustar |
| Titular, correção, agrupamento | não existem | funções próprias | FF3 | — | transferência indevida |
| Entrega (nova) | — | confirmar entrega | FF4 | `entregue_em` | confirmação esquecida subconta |
| Busca (nova) | — | leitura DEFINER | FF2 | — | exposição |
| Indicadores | — | por consulta | após FF4 | salão e room service separados | baixo |
| CHECK `fora_grade_roomservice` | derivado do tipo | derivado da modalidade, na mesma transação | MOD | troca atômica | — |
| RS016 | ativa | inalcançável após MOD, substituída por CHECK e `22023`; removida com as transições | MOD, FF3 | proteção equivalente | — |
| Mesa `ROOM` | fora da ocupação | inalterada | — | corresponde a `room_service` | — |
| Histórico e notificações | texto com nome | entram na E-09 | E-09 | — | — |
| Auditoria F19/F31 | snapshot integral | colunas novas entram sozinhas | REL-02 | idem | mais dado pessoal no log |
| Power BI | sem detalhe | sem relacionamento; V02 agrupa por tipo | E-01 | V02 muda na MOD | indicador atual muda |
| Landing page | não existe | não revela existência | futura | declara modalidade | enumeração |

## 2. E-09

### 2.1 Inventário
| Dado e local | Finalidade / necessidade | Lê | Correção | Retenção (critério a decidir) | Anonimização | Efeito em indicadores | Reidentificação |
|---|---|---|---|---|---|---|---|
| nome, telefone (`hospedes`) | reconhecer e contatar; necessários | recepção, gerência; nome também Osteria/financeiro | F36 | enquanto houver relacionamento + prazo | substituir/apagar | nenhum | alta se mantidos |
| apto, código (`hospedes` e, futuro, `reservas`) | operação do dia e estadia | idem, por reserva | F36, F21 | idem, possivelmente menor | apagar | nenhum | alta com data (cruza com o hotel) |
| `obs`, `obs_atendimento` | atendimento; texto livre | recepção, gerência, Osteria | F21, F37 (acrescenta) | curta | apagar | nenhum | **pode conter dado sensível** (saúde, alergia, acompanhantes) |
| `avulsa` | taxa avulsa (legado, texto) | recepção, gerência | F21 | como a reserva | revisar conteúdo | nenhum | baixa |
| histórico de visitas (derivado) | relacionamento | conforme §3 | via reserva | segue as reservas | ver 2.2 | é o próprio | média |
| `reservas_log` (antes/depois) e `estado_hash` | trilha | gerência (F40) | imutável | a decidir | **conflito, 2.2** | nenhum (indicadores vêm das reservas) | **alta**: nome, telefone e tudo o mais |
| `notificacoes.texto` | aviso | recepção, Osteria, gerência | não | curta | reescrever | nenhum | alta |
| `chaves_idempotencia.conteudo_hash` | repetição segura | ninguém | não | janela de retentativa | expirar | nenhum | hash de nome/telefone permite confirmar por tentativa |
| solicitante (nome, contato; futuro) | avisar e confirmar a reserva | recepção, gerência | F21 | curta, após a data | apagar | nenhum | alta; pessoa que talvez nunca compareceu |
| identidades agrupadas (`principal_id`) | histórico único | recepção, gerência | gerência | como o cadastro | tratar o grupo inteiro | altera contagens | ligação entre cadastros revela a pessoa |
| `entregue_em`, `presenca_titular` (futuros) | atendimento | equipe | por função | como a reserva | manter | é o próprio | baixa |
| acompanhantes | não há campo; aparecem em `obs` | como `obs` | — | — | junto de `obs` | nenhum | média |
| equipe (`perfis_funcionario`, autor no log) | responsabilização | gerência | gerência | a decidir | fora do escopo do cliente | — | — |
| backups, exportações, capturas de tela, Power BI, base atual | recuperação e análise | conforme posse | não | a decidir | não alcançados pela rotina do banco | — | alta |

### 2.2 Conceitos (REL-H06)
| Conceito | Significado aqui |
|---|---|
| Pseudonimização | sem nome e telefone, o perfil por `id` continua: **é dado pessoal**, com acesso e retenção |
| Anonimização efetiva | nenhuma combinação disponível, aqui ou fora, permite reconhecer a pessoa; **retirar nome e telefone não basta** |
| Retenção | por quanto tempo e sob que acesso (prazos a definir, não propostos) |
| Eliminação | remover o dado, inclusive cópias |
| Agregado preservado | contagens sem identificador e sem grupos pequenos |

**Verificação de reidentificação (antes de declarar anonimizado):** nenhuma saída com `id` estável; células menores que k suprimidas (k a definir); busca por nome, telefone, apartamento e código em todas as colunas de texto, log e notificações sem resultado; teste de cruzamento data + horário + mesa + pessoas contra lista externa sintética; parecer humano registrado. Sem isso, chamar de pseudonimizado.

### 2.3 Log imutável: estratégias (nenhuma aplicada; sem exceção ao G08)

| | L1 expirar o log | L2 redigir linhas | L3 não gravar dado pessoal | L4 cifrar por cliente |
|---|---|---|---|---|
| Integridade | total até expirar; exclusão exige exceção ao G08 | hashes das linhas redigidas deixam de ser reproduzíveis | total | total (hash sobre o cifrado) |
| Recuperação de valor anterior | até expirar | perdida nas redigidas | **perdida desde o início** | até descartar a chave |
| Retenção | tudo junto | por pessoa | não se aplica ao dado pessoal | por pessoa |
| Minimização | nenhuma | posterior | máxima | igual à atual |
| Rastreabilidade | perdida ao expirar | autor e data mantidos | "o que mudou" sem valores | mantida enquanto houver chave |
| Reidentificação | alta até expirar; hash de linha permite testar palpites | baixa se remover também os hashes | baixa | baixa sem a chave |
| Custo | baixo | médio | altera F19/F31 (E-07) | alto: gestão de chaves |

**Direção aprovada, condicionada à especificação e aprovação da E-09 [A direção]: L3 com armazenamento separado.** O log imutável passa a guardar os campos não pessoais e seu hash; os valores pessoais anteriores vão para uma tabela própria, fechada, ligada à linha do log e eliminável. Isso desfaz a contradição: o que é imutável não contém dado pessoal, e o que contém não é imutável. Preserva a recuperação até o prazo, dispensa exceção ao G08 e não deixa hash de dado pessoal no log. Custo: altera o F19/F31 homologados, em fatia própria autorizada. Feito **antes de haver dados reais**, nenhuma linha antiga precisa de tratamento. L4 é a segunda opção; L2 só se a base real já existir quando se decidir.

### 2.4 Cópias de segurança e restauração
Backups contêm os dados até expirarem. Manter lista das anonimizações (só ids e datas) e **reaplicá-la antes de liberar** uma base restaurada. Exportações e capturas não são alcançadas: controlar quem as gera.

### 2.5 Estado das decisões E-09
| Id | Estado |
|---|---|
| E9-1 | finalidade aprovada. Consequência: apto e código passam a constar do log e seguem a sua retenção |
| E9-2 | princípio aprovado; alteração do log e exceção ao G08 **não** aprovadas |
| E9-3 | direção aprovada |
| E9-4 | direção aprovada (2.3); especificação e implementação pendentes |

**Dependências da E-09:** especificar o armazenamento separado e o que é dado pessoal (inclusive solicitante, `obs`, texto de notificação, contexto); ajustar F19/F31 em fatia própria; definir prazos, k, pedidos de titulares e backups. Deve preceder qualquer dado real; não bloqueia REL-02, MOD ou FF2.

**Necessário para a REL-02:** nada além de E9-1. **Antes de dados reais:** especificação da E9-4, prazos e fundamento jurídico (com orientação jurídica), k dos agregados, pedidos de titulares, backups, orientação sobre `obs`, dados do solicitante e acompanhantes, idempotência, Power BI, base atual. Nada aqui declara conformidade jurídica.

## 3. Permissões propostas (não aplicadas)

| Informação ou ação | Recepção | Gerência | Osteria | Financeiro | Landing page |
|---|---|---|---|---|---|
| buscar clientes | sim | sim | não | não | não |
| nome | sim | sim | das reservas visíveis | como hoje | não |
| telefone | sim | sim | não | não | não |
| contexto da reserva | sim | sim | apto da reserva visível | apto e código | não |
| solicitante | sim | sim | não | não | não |
| histórico e última visita | sim | sim | não | não | não |
| quantidade anterior e classificação | sim | sim | **futura**, só da reserva visível | não | não |
| criar ou editar cadastro | F36 | F36 | não | não | não |
| agrupar duplicados | não | sim | não | não | não |
| substituir titular | antes da chegada, sem restrição financeira | antes da chegada, também com ela | não | não | não |
| corrigir identidade | antes da chegada, hoje e futuro, sem restrição financeira | qualquer data e estado | não | não | não |
| confirmar entrega (futuro) | sim | sim | sim | não | não |
| informar presença (futuro) | sim | sim | só na chegada **[P5c]** | não | não |
| limiares de habitué | ver | alterar | não | não | não |

Detalhe por estado e precedência: adendo §2; contratos de retorno: adendo §6-A. Busca, histórico e indicadores são acréscimos à EEP §8.3 e exigem adendo.

### 3.1 Proposta de atualização do H06 (não aplicada)
Acrescentar, só para a Osteria e só nas linhas que o H06 já permite, dois campos dentro de `hospede`: `visitas_anteriores` (inteiro) e `classificacao` (texto), calculados sobre o grupo de identidade, na data da reserva, salão apenas. Sem id de grupo, datas, telefone ou outro campo. O adendo H06 vigente **não muda** até aprovação própria.
