# REL — identidade do cliente e histórico de relacionamento

Requisito novo do proprietário (2026-12-27) e análise de impacto. Documento incremental: **não altera a EEP congelada** e **não implementa nada** (nenhuma tabela, função, migration ou dado). Base analisada: PR #50, código `58002bc`, mais o app atual na main.

## 1. Decisões do proprietário

| Id | Decisão |
|---|---|
| REL-D1 | Cada cliente tem identidade individual persistente, como hóspede ou externo, através de hospedagens e apartamentos diferentes, quando a associação for legítima e confirmada. |
| REL-D2 | A arquitetura deve permitir calcular: visitas realizadas, primeira e última visita, frequência de retorno, reservas futuras, cancelamentos, no-shows, habitué e histórico. Visita **não** é contagem de reservas. |
| REL-D3 | Alterar o cadastro atual não pode mudar o contexto histórico das reservas. |
| REL-D4 | Pesquisar e reutilizar cliente antes de nova reserva; nome não é identificador único; **sem fusão automática**. |
| REL-D5 | Anonimização automática suspensa até a E-09. Registro anonimizado não admite edição operacional. Inativo não é anonimizado. Nada é anonimizado, excluído ou alterado agora. |

## 2. Diagnóstico

### 2.1 Já contemplado
- `hospedes.id` persistente, chave imutável; `reservas.hospede_id` obrigatório em reserva real, FK `RESTRICT`.
- Reserva real não pode ser excluída nem perder o hóspede (G07/G11). Cancelamento é lógico.
- `status_recepcao` (`aguardando`/`chegou`/`no_show`), `inicio_mesa`, `fim_mesa`, `cancelado_em` e `no_show_em` distinguem atendimento, cancelamento e ausência.
- `reservas.tipo_cliente` é cópia histórica do tipo.
- F36: alteração parcial, versão otimista, sem exclusão, auditoria com antes e depois.

Portanto os indicadores de REL-D2 podem ser **calculados** a partir de `reservas`, desde que a identidade esteja correta. Não é preciso guardar contadores.

### 2.2 Riscos de perda ou distorção de histórico

| # | Risco | Evidência | Gravidade |
|---|---|---|---|
| R1 | **O histórico hoje hospedado pode não chegar à base nova.** A estratégia C→B não exige preservar os registros operacionais atuais e nenhuma migração está autorizada (E-13). | EEP §10, E-13 | alta |
| R2 | **Editar o cadastro reescreve o passado.** Só o tipo é copiado para a reserva; nome, apartamento, código e telefone são lidos ao vivo do cadastro. Trocar o apartamento numa nova estadia muda a exibição de todas as reservas anteriores. | `ler_reservas` (junção com `hospedes`); F36 atualiza no lugar | alta |
| R3 | **O app atual une pessoas diferentes.** Sem apartamento e sem código (hóspede), ou sem telefone (externo), o cadastro é reaproveitado só por nome e tipo: homônimos viram uma pessoa. Com apartamento, mesmo nome e mesmo apartamento em estadias diferentes também. | `js/core/database.js`, `_resolverHospedeId` | alta para o histórico existente |
| R4 | **O app atual divide a mesma pessoa.** Novo apartamento, novo telefone ou troca hóspede/externo criam outro cadastro. | idem | alta |
| R5 | **Exclusão física no app atual** ("EXCLUIR", para erro de digitação) apaga a reserva; resta só o log. | `js/features/reservas/modal.js` | média (a base nova impede) |
| R6 | **RS016 força duplicar o cliente.** Quem tem reserva não pode mudar de/para room service, e a mensagem da F36 manda cadastrar outro hóspede. | F36, EEP §6.5 (B07) | alta para REL-D1 |
| R7 | **O tipo pertence à pessoa, não à visita.** A F02 copia `hospedes.tipo`; reservar o mesmo cliente como externo exige mudar o cadastro antes. | F02 | média |
| R8 | **Revincular reescreve o tipo histórico.** Trocar `hospede_id` (F21, ou uma futura fusão manual) faz a F02 copiar o tipo do novo cadastro. | F02 | média |
| R9 | **Não há como pesquisar clientes na base nova.** `hospedes` é fechada; só se chega a um hóspede pelas reservas de um intervalo (F32) e nenhuma função da EEP faz busca. | EEP §6, §8.3 | alta para REL-D4 |
| R10 | **A única reconstrução possível do contexto antigo é o log**, que terá retenção definida pela E-09. | F31 | média |

### 2.3 Anonimização: a proteção citada em REL-D5 ainda não existe
Não há hoje nenhuma regra que impeça editar um registro com `anonimizado_em` preenchido: nem gatilho, nem restrição, nem verificação na F36 (que só recusa **gravar** esse campo). Também não há rotina de anonimização, então nenhum registro da base nova está anonimizado. **Para cumprir REL-D5 é preciso uma correção** (recusar na F36 a edição de registro anonimizado); ela não foi feita porque migrations para este requisito dependem de aprovação.

### 2.4 A F36 está preparada?
Em parte. Mantém a identidade e audita, mas: sobrescreve o contexto de estadias passadas (R2), induz à duplicação no caso de room service (R6), não protege anonimizado (2.3) e não oferece busca (R9).

## 3. Conceitos

| Conceito | Precisa de tabela própria? |
|---|---|
| Cliente | já é `hospedes` (identidade, nome atual, telefone de contato atual) |
| Reserva | já é `reservas`; deve guardar o contexto daquele dia |
| Atendimento realizado | não: é a reserva com chegada registrada |
| Hospedagem | não agora: apartamento e código na reserva bastam; o código agrupa a estadia |
| Histórico de relacionamento | não: consulta derivada de `reservas` |

## 4. Alternativas

| | Vantagens | Desvantagens |
|---|---|---|
| **A.** Manter o modelo e só calcular indicadores | nenhum esforço estrutural | mantém R2, R6 e R7; o contexto perdido não se recupera |
| **B.** `hospedes` como cliente + contexto copiado na reserva | pequeno; reaproveita tudo; consultas simples | dados pessoais passam a existir também em `reservas` e no log dela (aumenta o escopo da E-09); exige adendo à EEP e ajuste de F02, F32, F20 e F21 |
| **C.** Tabelas separadas `clientes`, `hospedagens`, `reservas`, `atendimentos` | modela estadias com rigor | recepção teria de gerir estadias sem integração com o sistema do hotel; muitas funções e junções; reescreve parte já homologada |

**Recomendação: B.**

## 5. Proposta (B), a detalhar só após aprovação

- **Cadastro (`hospedes`):** identidade, nome e telefone atuais. `apto`, `codigo_reserva` e `tipo` ficam apenas como último valor conhecido, para preencher o formulário.
- **Reserva:** copiar, na criação, nome, apartamento, código e telefone de contato, ao lado de `tipo_cliente`. Editáveis só naquela reserva (cobre "código agora, apartamento depois"); reservas passadas seguem a regra de correção pela gerência.
- **Tipo por reserva:** F20/F21 informam o tipo da reserva; assim a RS016 pode deixar de ser necessária (R6, R7).
- **Revinculação:** trocar o cliente de uma reserva preserva o contexto copiado.
- **Busca:** função para recepção e gerência que devolve **candidatos** (nome, telefone normalizado) com a data da última visita; a escolha é sempre explícita. Telefone não é único.
- **Visita (proposta):** reserva real, não cancelada, com `status_recepcao = 'chegou'`, contada **uma vez por data**. Room service a decidir. Acompanhantes não são identificados: conta só para o titular.
- **Indicadores e habitué:** consulta derivada; o limiar de habitué é configuração, não dado gravado.
- **Landing page:** nunca unir automaticamente nem revelar se um cliente existe; a reserva pública entra como registro a confirmar e associar pela recepção.

## 6. Impacto

| Item | Efeito |
|---|---|
| FF1 (PR #50) | Nada do que foi entregue precisa ser desfeito. Recomendada uma correção pequena: recusar edição de anonimizado (REL-Q1). |
| F20 / F21 | **Não devem ser implementadas antes de REL-Q2 a Q4**: cada reserva criada sem contexto o perde para sempre. Continua válido travar o hóspede antes de ler o tipo. |
| F32 | Passa a devolver o contexto da reserva; a lista de colunas por perfil se mantém (Osteria e financeiro sem telefone). |
| F14 | Sem chegada registrada não há visita contada; a métrica depende dela. |
| Auditoria | Cópias em `reservas` passam ao log da reserva; o log segue imutável. |
| E-09 | Passa a abranger cadastro, cópias nas reservas, log, `obs` e textos de notificação. Precisa dizer se o histórico agregado sobrevive à anonimização. |
| Indicadores e Power BI | V02/V03 não mudam. Relacionamento é dado pessoal: fora do BI até a E-01. |

## 7. Decisões que o proprietário precisa tomar

| Id | Pergunta | Recomendação |
|---|---|---|
| REL-Q1 | Autoriza, no PR #50, a migration que recusa editar registro anonimizado? | sim |
| REL-Q2 | Adota a alternativa B (com adendo à EEP)? | sim |
| REL-Q3 | O que é visita: só chegada registrada? room service conta? duas reservas no mesmo dia contam uma? | chegada; room service fora; uma por data |
| REL-Q4 | O tipo passa a ser da reserva, revendo a RS016? | sim |
| REL-Q5 | O histórico do sistema atual deve ser preservado (reabre a E-13)? Inclui revisar uniões e divisões já existentes. | sim, preservar uma cópia antes de qualquer troca de base; migração em etapa própria |
| REL-Q6 | Quantas visitas, em que período, definem habitué? | decidir depois; não bloqueia o modelo |
| REL-Q7 | Quem pode ver o histórico de relacionamento? | gerência e recepção |

## 8. Sequência recomendada
1. Decidir REL-Q1 a Q5. A Q5 é independente e deve vir antes de qualquer corte do sistema atual.
2. Correção de anonimizado (REL-Q1).
3. Adendo à EEP (identidade × contexto, visita, RS016).
4. Migration do contexto na reserva, F02 e F32.
5. Busca de clientes, F20 e F21.
6. F14 (chegada), depois indicadores e habitué.
7. E-09 antes da F4; associação da landing page junto da F4/F5a.

## 9. Limites desta análise
Feita sobre o código e a especificação; o banco hospedado não foi consultado, então não se sabe **quantos** cadastros já estão unidos ou divididos.
