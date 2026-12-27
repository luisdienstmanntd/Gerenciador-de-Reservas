# Adendo proposto — relacionamento com clientes (NÃO RATIFICADO)

Proposta para revisão independente (2026-12-27). Aplica as diretrizes REL-D1..D12 (`docs/REL-cliente-relacionamento.md`). **Não altera a EEP congelada** e não autoriza implementação; só vale depois de aprovada e auditada.

## 1. Modelo

| Separação | Onde fica |
|---|---|
| Identidade atual do cliente | `hospedes`: id, nome, telefone de contato atual |
| Dados específicos da reserva | `reservas`: data, horário, paxs, mesa, status, `tipo_cliente` |
| Contexto da hospedagem | `reservas`: apartamento e código daquela ocasião; sem tabela de hospedagem |
| Atendimento realizado | `reservas`: chegada registrada e horários de mesa |
| Histórico de relacionamento | consulta derivada; nada gravado |

## 2. Campos pessoais copiados para a reserva (mínimo)

| Campo | Copiar? | Finalidade | Tratamento na E-09 |
|---|---|---|---|
| apartamento | sim | saber onde o cliente estava naquela visita; operação do dia | apagar na anonimização e no prazo que a E-09 definir |
| código de hospedagem | sim | identificar a estadia; agrupar reservas dela | idem |
| tipo de cliente | já existe | indicadores e regras de grade | não identifica; mantido |
| nome | **não** | é atributo da identidade: correção de grafia deve valer para todas as reservas; o valor anterior fica no log | anonimizado no cadastro |
| telefone | **não** | contato atual; não descreve a visita | anonimizado no cadastro |

Revê a primeira análise, que sugeria copiar também nome e telefone. Consequência aceita: F36 não pode ser usada para transformar o cadastro de uma pessoa em outra; para outra pessoa cria-se outro cadastro. `hospedes.apto` e `codigo_reserva` passam a ser só "último informado", para preencher formulário, nunca identidade nem histórico.

## 3. Contratos afetados e impacto na EEP

| Contrato | Mudança futura |
|---|---|
| §5.1 `hospedes` | `tipo`, `apto`, `codigo_reserva` viram valores de preenchimento |
| §5.3 `reservas` | novas colunas de contexto; `tipo_cliente` passa a ser informado pela reserva; CHECK de `fora_grade_roomservice` permanece |
| F02 | deixa de copiar o tipo do cadastro; usa o informado (cadastro só como padrão) e não reescreve ao trocar `hospede_id` |
| F15 e F25 | mudar o tipo de uma reserva de/para room service move-a para fora ou para dentro da grade: liberar ou alocar posições e derivadas, ou rejeitar por inteiro (`RS002`) |
| F20 | recebe tipo e contexto; reutiliza `hospede_id` escolhido explicitamente; trava o hóspede antes de lê-lo; recusa cliente anonimizado |
| F21 | edita tipo e contexto; revincular cliente preserva o contexto |
| F32 | devolve contexto da reserva; futuramente visitas e classificação conforme perfil |
| F36 e RS016 | RS016 perde a razão de existir quando o tipo for da reserva; **permanece até este adendo ser aprovado** |
| Room service | mesa `ROOM`, fora da grade, sem no-show (`CHECK` R-05), sem notificação de nova reserva: tudo passa a depender do tipo **da reserva** |
| Auditoria (F19/F31) | contexto entra no log da reserva; troca de tipo auditada com antes e depois |
| §8.3 | busca e histórico: recepção e gerência; Osteria só o cliente da reserva visível, sem telefone nem financeiro; financeiro nada |
| §7 vistas | V01–V03 já usam o tipo da reserva; relacionamento fora do BI até a E-01 |
| E-09 | abrange cadastro, contexto nas reservas, logs, `obs`, textos de notificação |

## 4. Reservas existentes
Na base nova ainda não há reserva real. Se houver dados a trazer (REL-D9, decisão específica antes de qualquer substituição de base), o contexto antigo só pode ser preenchido com o valor atual do cadastro ou reconstruído do log: marcar a origem (`origem_dados`) e não apresentar como fato o que for inferido. Registros fictícios ou de desenvolvimento não entram na base operacional.

## 5. Identificação, homônimos e duplicação
- Busca por telefone normalizado, nome normalizado e código de hospedagem, devolvendo **candidatos** com o que os distingue (final do telefone, última visita, último apartamento registrado em reserva).
- Escolha sempre explícita da recepção. Nome não é único; telefone pode ser compartilhado, mudar ou faltar; nada é unido sozinho.
- Riscos de duplicação: busca ignorada na pressa, telefone novo, grafias diferentes, cliente da landing page. Fusão manual futura (auditada e reversível) exige proposta própria.
- Landing page: resposta idêntica exista ou não o cliente; reserva pública entra para confirmação pela recepção, sem vínculo automático.
- Os cadastros do app atual podem estar unidos ou divididos indevidamente; revisar antes de qualquer migração.

## 6. Visitas e classificação
Visita: reserva real, não cancelada, `status_recepcao = 'chegou'`, contada uma vez por cliente e data da reserva; room service em contagem separada. Futuras, canceladas, no-shows e bloqueios não contam. Só o titular; acompanhantes identificados podem ser modelados depois, sem presumir que existam. Correção gerencial muda o indicador e fica no log.

| Visitas | Classificação inicial (configurável pela gerência) |
|---|---|
| 0 | novo cliente |
| 1 | primeira visita realizada |
| 2 | recorrente |
| 3 a 5 | habitué |
| 6 a 10 | habitué frequente |
| 11 ou mais | habitué especial |

Calculada na consulta; nunca gravada no cliente.

## 7. Dependências e ordem recomendada
1. Revisão independente e aprovação deste adendo.
2. E-09: ao menos a definição dos campos, da finalidade e do que sobrevive à anonimização.
3. Colunas de contexto, F02 e F32 (antes ou junto da FF2).
4. FF2: busca de clientes, F20 e F21 já com contexto e tipo por reserva, F15/F25; revisão da RS016.
5. F14 (registro de chegada): sem ela não há visita.
6. Indicadores, classificação e configuração dos limiares; permissões de §3.
7. F4/F5a e landing page.
Decisão independente e anterior a qualquer troca de base: registros reais do sistema atual (preservação, backup, validação, migração).

## 8. Critérios de aceite e testes futuros

| Id | Critério |
|---|---|
| REL-AC-01 | mudar apartamento ou código no cadastro não altera reservas anteriores |
| REL-AC-02 | o mesmo cliente tem reservas como hóspede e externo sem segundo cadastro |
| REL-AC-03 | troca de tipo para/de room service numa reserva ajusta grade, posições e mesa ou rejeita por inteiro |
| REL-AC-04 | revincular cliente preserva tipo e contexto |
| REL-AC-05 | duas reservas atendidas na mesma data contam uma visita; futura, cancelada, no-show e bloqueio não contam; room service à parte |
| REL-AC-06 | correção gerencial altera a contagem e mantém a trilha |
| REL-AC-07 | busca devolve homônimos separados e não une nada |
| REL-AC-08 | Osteria não recebe telefone nem dados financeiros; financeiro não recebe histórico |
| REL-AC-09 | resposta pública não distingue cliente existente de inexistente |
| REL-AC-10 | anonimizado não é editável nem reutilizável em reserva nova |
