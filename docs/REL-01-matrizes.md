# REL-01 — Matrizes de impacto, E-09 e permissões (proposta, não ratificada)

Complemento de `REL-adendo-proposto.md`. Nada aqui está implementado.

## 1. Impacto nas funções e estruturas

| Item | Hoje | Mudança proposta | Etapa | Risco |
|---|---|---|---|---|
| F02 | copia o tipo do cadastro; `RS006` se o tipo muda sem titular | usar tipo informado; não recapturar na troca; derivar fora da grade | REL-02 (aceitar informado) e FF3 (troca) | testes S2.3 cumulativos afirmam o comportamento atual |
| F15/G06 | lista de colunas sem `tipo_cliente` | incluir | REL-02 | sem isso, troca de tipo escaparia da capacidade |
| G03/F03 | não observa tipo | derivadas pela F25 | FF3 | derivada órfã em room service |
| F06 | notifica em inserção e troca de titular; não regrava | troca de titular resolve ou regrava | FF3 | nome do titular anterior exposto |
| F20 | não existe | contexto, tipo informado, F36 interna, trava do hóspede, recusa anonimizado | FF2 | dupla chamada da F31 |
| F21 | não existe | contexto e tipo; **sem** `hospede_id` | FF3 | diverge da EEP §10 |
| F22 | não existe | preserva contexto e tipo; room service segue fora da grade | FF3 | baixo |
| F25 | não existe | também na troca de tipo | FF2/FF3 | médio |
| Titular (nova) | — | substituição e correção | FF3 | transferência indevida de dados |
| Duplicado (nova) | — | `principal_id` | FF3 | ciclos (um só nível) |
| Busca (nova) | — | só leitura, DEFINER | FF2 | exposição excessiva (limite 10, termo mínimo) |
| Indicadores (nova leitura) | — | calculados na consulta | após FF4 | desempenho: desprezível na escala esperada |
| F32 | apto, código e tipo vêm do cadastro | vêm da reserva, mesmo formato; sem retorno ao cadastro quando nulo | REL-02 | tela que esperava apto verá vazio |
| F36 | recusa anonimizado; `RS016` | RS016 só sai após o substituto | FF3 | baixo |
| CHECK `fora_grade_roomservice` | derivado de `tipo_cliente` | inalterada | — | — |
| Mesa `ROOM`, ocupação (I09), bloqueios derivados, capacidade | regras atuais | inalteradas; só a troca de tipo passa a exigir o protocolo 6.3 | FF3 | — |
| No-show (J01, F11a/b) | exclui room service pelo tipo da reserva | inalterado | — | — |
| Notificações | texto com nome | entram na E-09 | E-09 | — |
| Auditoria (F19/F31) | snapshot integral da linha | colunas novas entram sozinhas no snapshot | REL-02 | mais dado pessoal em log imutável |
| Power BI | vistas sem acesso a detalhe | relacionamento não exposto | E-01 | — |
| Landing page (F4/F5a) | não existe | não revela existência; sem vínculo automático | futura | enumeração |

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
| acompanhantes | não há campo; aparecem em `obs` | como `obs` | — | — | junto de `obs` | nenhum | média |
| equipe (`perfis_funcionario`, autor no log) | responsabilização | gerência | gerência | a decidir | fora do escopo do cliente | — | — |
| backups, exportações, capturas de tela, Power BI, base atual | recuperação e análise | conforme posse | não | a decidir | não alcançados pela rotina do banco | — | alta |

### 2.2 Anonimização, pseudonimização e log
- Apagar nome e telefone e manter `hospede_id` é **pseudonimização**: as datas, horários e mesas ainda formam um perfil, reidentificável por fontes externas numa operação pequena. Continua sendo tratamento de dado pessoal.
- O `id` não pode ser removido (a reserva exige hóspede; EEP A05 mantém linha e id).
- O log é só de acréscimo (G08) e o F19 confere estado e hash no commit. Anonimizar o cadastro **não** limpa o log, e o hash sem sal de uma linha com dados pessoais permite testar palpites.

| Estratégia para o log | Efeito | Observação |
|---|---|---|
| L1 expirar o log após prazo | simples; não mexe nos indicadores | exige exceção ao G08; não atende pedido antes do prazo |
| L2 redação por procedimento do proprietário (remove chaves pessoais e os hashes das linhas afetadas, registra a redação) **[R]** | atende pedido individual | exceção controlada ao G08; a integridade das linhas redigidas deixa de ser reproduzível |
| L3 não gravar valores pessoais no log | resolve a origem | altera F31/E-07 homologados e perde o "nome anterior" |
| L4 cifrar por cliente e descartar a chave | preserva imutabilidade | complexidade desproporcional |

Indicadores agregados sem identificador podem sobreviver; indicadores por cliente deixam de existir para quem for anonimizado de fato. Nada foi implementado, excluído nem consultado.

### 2.3 Decisões E-09

| Antes da REL-02 | Recomendação | Alternativa |
|---|---|---|
| **E9-1** aprovar a finalidade de `apto_reserva` e `codigo_hospedagem`, sabendo que passam a constar do log | aprovar: necessários à operação e ao histórico | não criar: o histórico de estadia se perde |
| **E9-2** princípio: a anonimização **alcança o log** | sim, direção L2 combinada com L1; detalhar depois | L3 agora: reabrir E-07 antes da REL-02 |
| **E9-3** o que sobrevive | indicadores agregados; o perfil por id fica pseudonimizado, com acesso restrito, até prazo a definir | romper o vínculo: exige mudar o modelo |

Podem aguardar (antes de dados reais): prazos e fundamento jurídico (com orientação jurídica), atendimento a titulares, backups e exportações, orientação sobre o que não escrever em `obs`, idempotência, Power BI, base atual.

## 3. Permissões propostas (não aplicadas)

| Informação | Recepção | Gerência | Osteria | Financeiro | Landing page |
|---|---|---|---|---|---|
| buscar clientes | sim | sim | não | não | não |
| nome | sim | sim | das reservas visíveis (já) | como hoje | não |
| telefone | sim | sim | **não** | **não** (já) | não |
| contexto da reserva | sim | sim | apto da reserva visível | apto e código (já) | não |
| histórico de visitas do cliente | sim | sim | não | **não** | não |
| quantidade anterior e classificação | sim | sim | **[P8]**, só da reserva visível | não | não |
| última visita | sim | sim | não | não | não |
| criar ou editar cadastro | F36 | F36 | não | não | não |
| duplicados | ver | decidir | não | não | não |
| troca / correção de titular | antes do atendimento / hoje e futuro | todas | não | não | não |
| limiares de habitué | ver | alterar (F28) | não | não | não |

Confronto: a EEP §8.3 já dá a recepção e gerência os dados cadastrais por F32/F36 e nega telefone à Osteria e ao financeiro. Busca, histórico e indicadores são **acréscimos** e exigem adendo. O H06 fixa a lista de colunas da Osteria: exibir classificação exige novo adendo. A landing page responde igual exista ou não o cliente; a associação é confirmada pela recepção.
