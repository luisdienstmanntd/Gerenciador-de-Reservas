# Adendo de relacionamento com clientes — revisão REL-01 (NÃO RATIFICADO)

2026-12-27. Base: main `f5bd4c5`. Para ratificação do proprietário após auditoria independente. **Não altera a EEP congelada** nem autoriza implementação.
Complementos: matrizes de impacto, E-09 e permissões (`REL-01-matrizes.md`); critérios de aceite e plano REL-02 (`REL-01-aceite-e-plano.md`).

Marcas usadas: **[A]** aprovado pelo proprietário; **[R]** recomendação técnica; **[P]** pendência do proprietário (§10); **[D]** dependência de etapa futura.

## 0. Histórico
| Versão | Conteúdo |
|---|---|
| Análise (PR #50) | `REL-cliente-relacionamento.md`: REL-D1..D12, diagnóstico, alternativas |
| Adendo v1 (PR #50) | copiar só apartamento e código; REL-AC-01..10 |
| Direção | **[A]** alternativa B e direção do adendo aprovadas; decisões técnicas seguem abertas |
| v2 (REL-01) | separa os três cenários de vínculo (REL-AC-04 revisado); busca, visitas, travas, E-09 e plano |

## 1. Modelo de identidade e contexto

| Camada | Onde |
|---|---|
| Identidade individual | `hospedes.id` **[A]** |
| Contato atual | `hospedes.nome`, `telefone` **[A]** |
| Contexto da hospedagem | `reservas.apto_reserva`, `codigo_hospedagem` **[A direção; nomes R]** |
| Dados da reserva | data, horário, paxs, mesa, `tipo_cliente` |
| Atendimento | `status_recepcao`, `inicio_mesa`, `fim_mesa` |
| Histórico e indicadores | derivados por consulta; nada gravado **[A]** |

Toda escrita passa por função, com auditoria F31 (antes e depois). Leitura conforme a matriz de permissões.

| Campo | Finalidade; origem | Tipo, nulo, validação | Grava | Captura e correção | E-09 |
|---|---|---|---|---|---|
| `hospedes.id` | identidade; banco | uuid, não | ninguém | na criação; nunca muda | permanece |
| `hospedes.nome` | reconhecer; recepção | text, não, não vazio | F36 (recepção, gerência) | criação; correção de grafia, **nunca trocar de pessoa** | substituir |
| `hospedes.telefone` | contato e busca; cliente | text, sim; E.164 como orientação | F36 | qualquer momento | apagar |
| `hospedes.apto`, `codigo_reserva`, `tipo` | só sugestão de preenchimento **[R]** | como hoje | F36 | "último informado"; não é histórico | apagar apto e código |
| `reservas.apto_reserva` | onde o cliente estava naquela ocasião; recepção | text, sim; `btrim` não vazio; só `natureza='reserva'` | F20, F21 | na criação ou depois; corrige só aquela reserva | apagar |
| `reservas.codigo_hospedagem` | identificar a estadia; hotel | idem | F20, F21 | idem | apagar |
| `reservas.tipo_cliente` | classificar a ocasião; recepção | text; obrigatório em reserva; lista atual | F20, F21 (futuro) | por reserva; troca para/de room service segue §5 | mantido |

- **Sem cópia automática** **[R]:** o formulário pode sugerir o último apartamento ou código, mas a função grava só o que foi confirmado no pedido. Sugestão não confirmada não vira histórico.
- **Reserva antes do apartamento:** grava o código, `apto_reserva` nulo; F21 completa depois, só naquela reserva. Estadia com várias reservas é atualizada uma a uma; atualização em lote por código é evolução possível, não proposta agora.
- Nome e telefone não são copiados: correção de grafia vale para todas as visitas e o valor anterior fica no log.

## 2. Três cenários de vínculo (substitui o "revincular" genérico)

| | A. Cadastro duplicado | B. Troca de titular | C. Pessoa errada selecionada |
|---|---|---|---|
| Situação | dois ids, uma pessoa | outra pessoa assume a reserva | homônimo escolhido por engano |
| Contexto (apto, código, tipo) | intocado em todas | **não é herdado**: cada campo confirmado ou limpo | mantido (é da pessoa que veio), com confirmação |
| `obs`, `obs_atendimento` | intocadas | manter ou limpar, escolha explícita | idem |
| Quem **[P]** | gerência | recepção e gerência, antes do atendimento | hoje ou futuro: recepção e gerência; passado: só gerência (`CORRECAO`) |
| Estados | qualquer, exceto anonimizado | só `aguardando`, sem tempos, não cancelada, data ≥ hoje | qualquer, exceto cliente anonimizado |
| Efeito nas visitas | somadas por data, sem duplicar | visita futura passa ao novo titular | visita passa ao titular correto |

**A — duplicidade [R].** Não reescrever reservas. Criar `hospedes.principal_id` (nulo por padrão): o duplicado passa a apontar para o principal e tudo é agrupado por `coalesce(principal_id, id)`. Regras: gerência, motivo obrigatório, ambos travados, um só nível (o principal não aponta para ninguém), nenhum anonimizado; desfazer é voltar a nulo, com nova auditoria. O principal é **escolhido explicitamente**; a tela mostra contato, última visita e quantidade de cada um. Reserva nova nunca usa o secundário. Anonimizar uma pessoa alcança o principal e todos os apontados **[D E-09]**.
Alternativa: reatribuir `hospede_id` de cada reserva. Mais simples de consultar, mas reescreve histórico, é difícil de desfazer e, com o F02 atual, recaptura o tipo.

**B — troca de titular.** Função própria, motivo obrigatório. O contato vem do cadastro do novo titular, então telefone nunca é transferido. Proibida depois da chegada ou do atendimento, em reserva cancelada, com no-show ou passada: cria-se outra reserva. Com `pagamento = 'pago'` ou `deposito_retido` preenchido, só gerência **[P]**, pois o valor se refere ao titular anterior.
A notificação de nova reserva guarda o nome anterior e o F06 não a substitui (`ON CONFLICT DO NOTHING`): a função deve resolver ou regravar essa notificação.

**C — vínculo errado.** Função própria (a mesma de B com natureza `correcao` e regras distintas), motivo obrigatório. Indicadores se recalculam sozinhos; o log guarda o vínculo anterior.

**Consequência para a F21 [R]:** `hospede_id` sai da lista de campos editáveis; o vínculo só muda pela função de titular, que exige a natureza `substituicao` ou `correcao`. Diverge da EEP §10 (F21) e §6.3.8 e precisa constar da ratificação.

## 3. Busca de clientes (recepção e gerência) **[R]**
- **Critérios:** código de hospedagem (exato, nas reservas e no cadastro); telefone só com dígitos, comparando os 8 finais (tolera máscara, DDI, DDD); nome sem acentos, sem diferença de caixa, espaços colapsados, todas as palavras digitadas presentes (mínimo de 3 letras). Apartamento não é critério de identidade.
- **Resultado:** até 10 candidatos, sem paginação ("refine a busca"): id, nome, 4 dígitos finais do telefone, data da última visita, apartamento daquela visita, quantidade de visitas.
- **Ordem:** código exato, telefone, nome exato, última visita mais recente, nome, id.
- Anonimizados não aparecem; busca que acha um secundário mostra o principal.
- Seleção sempre explícita; há sempre a opção "nenhum destes: cadastrar". Homônimos aparecem separados. Sem telefone e estrangeiros: busca por nome ou código. Sem CPF ou documento **[A]**.
- **Duas recepções ao mesmo tempo:** não há restrição de unicidade possível (homônimos legítimos). Aceita-se o duplicado e corrige-se pelo cenário A. A repetição da mesma requisição é coberta pela chave idempotente da F20 quando o cadastro nasce dentro dela; criar pela F36 à parte e repetir duplica.
- Sem índice nem extensão obrigatória no início; `unaccent` é a opção recomendada para acentos.

## 4. Visitas e classificação
**[A]** Visita: `natureza='reserva'`, não cancelada, `status_recepcao='chegou'`, uma por cliente e data; room service à parte; futuras, no-shows e bloqueios fora.
**Data de referência [R]:** `reservas.data` (data operacional da reserva), nunca o relógio de `inicio_mesa`/`fim_mesa`. Atendimento que passa da meia-noite continua na mesma data e não conta duas vezes. Exige `data ≤ dia_operacional()`.

| Indicador (mesa; room service calculado igual, à parte) | Cálculo na data de referência R |
|---|---|
| visitas anteriores | datas distintas de visita **< R** |
| primeira / última visita | menor / maior dessas datas |
| total | datas distintas até hoje |
| últimos 12 meses | datas em [R − 12 meses, R) |
| frequência de retorno | (última − primeira) ÷ (n − 1) dias, quando n ≥ 2 |
| dias desde a última | R − última anterior |
| reservas futuras, cancelamentos, no-shows | contagens próprias, nunca visitas |

**Classificação [A como proposta configurável; base R/P]:** 0 novo cliente; 1 primeira visita realizada; 2 recorrente; 3–5 habitué; 6–10 habitué frequente; 11+ habitué especial. Aplicada às **visitas anteriores**, para a equipe saber se o cliente já veio antes de hoje. Limiares na configuração, alterados só pela gerência; classificação nunca gravada no cliente.

| Cenário | Resultado |
|---|---|
| duas reservas na mesma data | uma visita |
| cancelamento depois da chegada | deixa de contar |
| correção gerencial de status | recalcula; log preservado |
| troca de titular | vale o titular atual (só antes da chegada) |
| correção de vínculo | a visita acompanha o titular correto |
| cadastros duplicados | agrupados, datas sem repetição |
| reserva para terceiros | **[P]** registrar em nome de quem comparece **[R]** |
| acompanhantes | não recebem visita sem identificação individual **[A]** |
| só room service | 0 visitas de mesa; contagem própria |

Room service não passa por chegada obrigatória nem por no-show: **[P]** contar só o atendimento registrado como `chegou` **[R]** ou todo pedido não cancelado.

## 5. Tipo de cliente e room service
**[A]** O tipo passará a ser da reserva; RS016 e contratos atuais ficam até haver substituto equivalente.

| Alternativa | Vantagem | Custo |
|---|---|---|
| **manter `roomservice` em `reservas.tipo_cliente`** **[R]** | CHECK, J01, I01, I09, F06, V02 e mesa `ROOM` intactos | num pedido de room service não se sabe se a pessoa era "hóspede" (presume-se) |
| separar `categoria` e `modalidade` | modelo mais puro | muda CHECK, F02, F06, F11a, F32, vistas, BI e importação, sem requisito que o exija |

**Substituto da RS016.** RS016 existe porque o tipo nasce do cadastro. Quando nascer na reserva:
1. F02 usa o tipo informado (cadastro só se omitido), não recaptura quando o titular muda e deriva `fora_grade_roomservice` a cada mudança de tipo;
2. o tipo só muda por F21, em tabela fechada, com o protocolo 6.3: entrar em room service libera posição e derivadas; sair exige posição livre e dentro das linhas, senão `RS002` e nada muda;
3. **o gatilho G06 (F15) precisa incluir `tipo_cliente` na lista de colunas** — hoje não dispara se só o tipo mudar; e as derivadas precisam ser removidas pela F25 (o G03 não observa o tipo);
4. só então a F36 deixa de recusar a troca de tipo do cadastro.
Até os quatro itens estarem implementados e testados, **RS016 permanece**.

## 6. Concorrência e integridade
**Ordem de travas [R]:** global → dias → mesas → reservas → configuração (EEP §6.3) → **`hospedes` por último, por id crescente**. A EEP não posiciona `hospedes`; a ordem acima é compatível com a F36 atual (reservas antes do hóspede, sem travar configuração).

| Situação | Tratamento |
|---|---|
| F36 × F20/F21 | F20, F21 e titular travam o hóspede com `FOR SHARE` (a chave estrangeira sozinha não bloqueia uma edição sem mudança de chave) e só então leem `anonimizado_em`, `principal_id` e tipo |
| anonimização concorrente | futura rotina usa `FOR UPDATE`; quem espera relê e recusa (`RS006`) |
| dois ajustes de contexto | `reservas.versao` (`RS001`) |
| troca de titular simultânea | versão da reserva; hóspedes antigo e novo travados em ordem de id |
| vínculo de duplicado | ambos `FOR UPDATE` em ordem de id; reconfirma um só nível |
| cadastro dentro da F20 | F20 adquire **todas** as travas (F30) antes; depois chama F36 (mesma transação e autor; a nova trava global compartilhada é reentrante) e a F31 registra duas operações distintas |
| reserva falha depois de criar o cliente | a transação inteira desfaz cadastro e log: **não sobra cadastro órfão**; a F20 não pode capturar a exceção em subtransação |
| repetição | F20 por chave idempotente (o hash inclui os dados do cliente); `RS013`/`40P01` repetidos até 3 vezes |

Risco a comprovar na FF2: duas chamadas à F31 na mesma transação (F36 e F20) passam pela verificação diferida; exige teste próprio.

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
Inventário, riscos e decisões em `REL-01-matrizes.md` §2. Ponto crítico: o log é imutável e guarda cópias integrais de cadastro e reserva, com hash.

## 9. Ordem recomendada
1. Auditoria e ratificação deste adendo; decisões mínimas E-09.
2. REL-02: estrutura de contexto, F02 e F32.
3. FF2: busca, F20 (com F36 na mesma transação), derivadas.
4. FF3: F21, troca e correção de titular, duplicados, substituto da RS016.
5. FF4: chegada e atendimento; depois visitas, classificação e exibição.
6. E-09 implementada antes de dados reais; landing page depois.

## 10. Decisões que dependem do proprietário

| Id | Decisão | Recomendação | Alternativa e consequência |
|---|---|---|---|
| P1 | Ratificar o modelo do §1 (duas colunas, sem cópia automática) | sim | copiar também nome/telefone: mais dado pessoal a anonimizar |
| P2 | Room service | manter como tipo da reserva | separar modalidade: modelo mais puro, muito mais mudança |
| P3 | Duplicados | apontar para um principal; só gerência | reatribuir reservas: reescreve histórico, desfazer é difícil |
| P4 | Troca de titular | só antes da chegada e com data ≥ hoje; com pagamento registrado, só gerência | proibir sempre com pagamento: mais seguro, obriga cancelar e recriar |
| P5 | Reserva para terceiros | registrar em nome de quem comparece | marcador `titular_presente`: uma coluna e um passo a mais na tela |
| P6 | Contagem de room service | só com atendimento registrado | contar pedidos: conta entrega não confirmada |
| P7 | Base da classificação | visitas anteriores à data | total: o cliente novo já aparece como "primeira visita" depois de chegar |
| P8 | Osteria vê quantidade anterior e classificação | sim, só esses dois dados (exige adendo ao H06) | não exibir: a equipe do salão não reconhece o habitué |

E-09: E9-1 a E9-3 em `REL-01-matrizes.md` §2.3.
