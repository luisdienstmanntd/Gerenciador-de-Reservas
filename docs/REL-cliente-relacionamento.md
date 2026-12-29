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

Decisões de 2026-12-27 sobre as perguntas do §7:

| Id | Decisão |
|---|---|
| REL-D6 (Q1) | Proteção de anonimizado na F36 autorizada e implementada no PR #50 (`RS006`). |
| REL-D7 (Q2) | Alternativa B como diretriz; cópia de dados pessoais limitada ao necessário; só planejamento. |
| REL-D8 (Q3) | Visita: reserva real, não cancelada, `chegou`, uma por cliente e data; room service à parte; acompanhantes podem ser identificados no futuro. |
| REL-D9 (Q5) | Preservar o histórico **real**; fictícios não alimentam indicadores; antes de substituir a base, decisão específica sobre registros reais, backup, validação e migração. Sem acesso, backup ou migração autorizados agora. |
| REL-D10 (Q4) | O tipo passará a ser da reserva; **RS016 permanece** até adendo aprovado e auditado. |
| REL-D11 (Q6) | Faixas iniciais de habitué configuráveis pela gerência (adendo §6); classificação calculada, nunca gravada. |
| REL-D12 (Q7) | Recepção e gerência: busca, histórico, visitas, última visita, reutilização. Osteria: avaliar visão limitada ao cliente da reserva, sem telefone nem financeiro. Financeiro: sem acesso. Landing page: não revela existência nem une. Sem mudança de permissões agora. |

Depois da integração do PR #50 o proprietário aprovou a **direção arquitetural** do adendo; as decisões técnicas seguem abertas. Especificação: `REL-adendo-proposto.md` (v2, REL-01), `REL-01-matrizes.md`, `REL-01-aceite-e-plano.md`.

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

### 2.3 Anonimização
Na análise inicial não havia proteção alguma. Com REL-D6, a F36 passou a recusar qualquer alteração de cadastro com `anonimizado_em` preenchido, para todos os perfis, conferindo o estado depois das travas. Continua não havendo rotina de anonimização nem reversão. F20/F21 deverão recusar reutilizar cadastro anonimizado.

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

## 5. Proposta (B)
Detalhada em `docs/REL-adendo-proposto.md` (não ratificada), que revê o conjunto de campos copiados: apartamento e código, além do tipo já existente; nome e telefone não.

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

## 7. Perguntas respondidas
REL-Q1 a Q7 foram respondidas em 2026-12-27 (REL-D6..D12, §1). Permanecem abertas: aprovação do adendo, E-09, E-01 e a decisão específica sobre registros reais antes de qualquer troca de base.

## 8. Sequência
A do `docs/REL-adendo-proposto.md` §7.

## 9. Limites desta análise
Feita sobre o código e a especificação; o banco hospedado não foi consultado, então não se sabe **quantos** cadastros já estão unidos ou divididos.
