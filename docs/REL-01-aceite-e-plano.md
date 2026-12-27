# REL-01 — Critérios de aceite e plano da REL-02 (proposta, não ratificada)

Complemento de `REL-adendo-proposto.md`. Dados exclusivamente sintéticos. Nenhum teste executável foi criado. REL-AC-01..10 mantêm o identificador e o assunto do adendo v1; o 04 foi revisado (antes tratava troca de titular e correção como um só "revincular", agora 04 e 18) e o 05 não mudou de sentido. 11–27 são novos.

## 1. Por etapa

| Etapa | Critérios |
|---|---|
| REL-02 (estrutura) | REL-AC-01, REL-AC-11, REL-AC-12, REL-AC-13 |
| FF2 (criação e busca) | REL-AC-02, REL-AC-07, REL-AC-10, REL-AC-15, REL-AC-16, REL-AC-17, REL-AC-26 |
| FF3 (alteração, vínculo) | REL-AC-03, REL-AC-04, REL-AC-14, REL-AC-18, REL-AC-19, REL-AC-20, REL-AC-21 |
| FF4 (atendimento) com indicadores | REL-AC-05, REL-AC-06, REL-AC-22 |
| indicadores de relacionamento | REL-AC-08, REL-AC-23, REL-AC-24, REL-AC-25 |
| E-09 | REL-AC-27 |
| landing page | REL-AC-09 |

## 2. Critérios

### REL-AC-01 — Contexto preservado por reserva (REL-02)
- **Regra:** REL-D7. **Pré-condição:** Cliente Sintético A com reservas R1 (apto 101) e R2. **Entrada:** mudar `apto` no cadastro para 202.
- **Resultado:** R1 e R2 mantêm o contexto gravado.
- **Auditoria:** só `HOSPEDE`. **Histórico:** inalterado.
- **Perfis:** F36: recepção, gerência. **Negação:** outros perfis: 42501. **Depende de:** colunas novas.

### REL-AC-02 — Hóspede e externo no mesmo cadastro (FF2)
- **Regra:** REL-D10. **Pré-condição:** A com reserva como hóspede. **Entrada:** nova reserva como externo com o mesmo id.
- **Resultado:** aceita; a anterior segue hóspede.
- **Auditoria:** `CRIAR`. **Histórico:** um só cliente.
- **Perfis:** recepção, gerência. **Negação:** tipo fora da lista: 22023. **Depende de:** F20.

### REL-AC-03 — Troca de tipo para/de room service (FF3)
- **Regra:** RS016 substituta; EEP 6.3.8. **Pré-condição:** reserva na grade com derivadas; outra em room service. **Entrada:** mudar o tipo pela F21.
- **Resultado:** entrar libera posição e derivadas; sair sem posição livre: RS002 e nada muda.
- **Auditoria:** `EDITAR` com antes e depois; rejeição sem log. **Histórico:** capacidade coerente.
- **Perfis:** recepção, gerência. **Negação:** Osteria, financeiro: 42501. **Depende de:** F21, F25, G06.

### REL-AC-04 — Troca de titular não herda dados (FF3)
- **Regra:** cenário B. **Pré-condição:** reserva futura de A, apto 101, código C1, obs "sintética". **Entrada:** substituir por B sem informar contexto.
- **Resultado:** recusada até cada campo ser confirmado ou limpo; nada de A é copiado.
- **Auditoria:** motivo obrigatório; antes e depois. **Histórico:** A perde a visita futura.
- **Perfis:** recepção, gerência; com pagamento só gerência. **Negação:** chegada registrada, cancelada, no-show ou passada: RS004; B anonimizado: RS006. **Depende de:** função de titular; P4.

### REL-AC-05 — Uma visita por cliente e data (FF4/IND)
- **Regra:** REL-D8. **Pré-condição:** A com duas reservas `chegou` na mesma data; uma futura, uma cancelada, um no-show. **Entrada:** calcular.
- **Resultado:** 1 visita.
- **Auditoria:** —. **Histórico:** futura, cancelada e no-show fora.
- **Perfis:** recepção, gerência. **Negação:** financeiro: 42501. **Depende de:** F14, indicadores.

### REL-AC-06 — Correção gerencial muda o indicador (FF4/IND)
- **Regra:** REL-D8. **Pré-condição:** visita contada. **Entrada:** gerência corrige o status com motivo.
- **Resultado:** contagem diminui.
- **Auditoria:** `CORRECAO`. **Histórico:** log mantém o estado anterior.
- **Perfis:** gerência. **Negação:** recepção em data passada: RS005. **Depende de:** F12.

### REL-AC-07 — Homônimos separados (FF2)
- **Regra:** §3. **Pré-condição:** dois "Cliente Sintético Homônimo". **Entrada:** buscar pelo nome.
- **Resultado:** dois candidatos; nada unido.
- **Auditoria:** nenhuma (leitura). **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** Osteria, financeiro, anônimo: 42501. **Depende de:** busca.

### REL-AC-08 — Visibilidade por perfil (IND)
- **Regra:** §3 das matrizes; H06. **Pré-condição:** cliente com visitas. **Entrada:** Osteria lê a reserva do dia.
- **Resultado:** sem telefone, histórico ou última visita; quantidade e classificação só se P8.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** Osteria. **Negação:** financeiro não recebe relacionamento. **Depende de:** P8, adendo H06.

### REL-AC-09 — Resposta pública neutra (LP)
- **Regra:** REL-D12. **Pré-condição:** um contato sintético existente e um inexistente. **Entrada:** enviar reserva pública.
- **Resultado:** respostas indistinguíveis; sem vínculo automático.
- **Auditoria:** origem registrada. **Histórico:** recepção confirma depois.
- **Perfis:** anônimo. **Negação:** qualquer consulta de histórico: negada. **Depende de:** F4/F5a.

### REL-AC-10 — Anonimizado não é reutilizável (FF2)
- **Regra:** REL-D5/D6. **Pré-condição:** cliente anonimizado (fixture). **Entrada:** criar ou vincular reserva; editar.
- **Resultado:** RS006; nada muda.
- **Auditoria:** sem log. **Histórico:** inalterado.
- **Perfis:** todos. **Negação:** inclusive gerência. **Depende de:** F20, função de titular.

### REL-AC-11 — Contexto só em reserva real (REL-02)
- **Regra:** §1. **Pré-condição:** bloqueio e linha sem cliente. **Entrada:** gravar apto ou código.
- **Resultado:** violação de CHECK; nada gravado.
- **Auditoria:** sem log. **Histórico:** —.
- **Perfis:** nenhum caminho de API. **Negação:** texto só com espaços: recusado. **Depende de:** CHECK.

### REL-AC-12 — Leitura usa o contexto da reserva (REL-02)
- **Regra:** §1. **Pré-condição:** reserva com contexto nulo; cadastro com apto. **Entrada:** ler pela F32.
- **Resultado:** apto nulo, sem recorrer ao cadastro; formato da resposta igual.
- **Auditoria:** —. **Histórico:** nada inferido.
- **Perfis:** conforme F32. **Negação:** perfis sem F32: 42501. **Depende de:** F32.

### REL-AC-13 — Tipo informado não é sobrescrito (REL-02)
- **Regra:** §5. **Pré-condição:** cliente cadastrado como externo. **Entrada:** inserção interna com tipo hóspede.
- **Resultado:** grava hóspede; sem tipo, usa o do cadastro.
- **Auditoria:** conforme a operação. **Histórico:** —.
- **Perfis:** interno. **Negação:** escrita direta por API: 42501. **Depende de:** F02.

### REL-AC-14 — Contexto informado depois (FF3)
- **Regra:** §1. **Pré-condição:** reserva só com código. **Entrada:** completar apartamento.
- **Resultado:** só aquela reserva muda; versão +1.
- **Auditoria:** `EDITAR`. **Histórico:** outras intocadas.
- **Perfis:** recepção, gerência. **Negação:** versão antiga: RS001. **Depende de:** F21.

### REL-AC-15 — Cliente criado na mesma transação (FF2)
- **Regra:** §6. **Pré-condição:** nenhum cliente. **Entrada:** F20 com dados novos; repetir com a mesma chave.
- **Resultado:** um cliente e uma reserva; repetição devolve o mesmo resultado.
- **Auditoria:** `HOSPEDE` e `CRIAR`. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** chave com outro conteúdo: RS014. **Depende de:** F20.

### REL-AC-16 — Falha da reserva não deixa cadastro órfão (FF2)
- **Regra:** §6. **Pré-condição:** horário lotado. **Entrada:** F20 com cliente novo.
- **Resultado:** RS002; nenhum cliente, reserva ou log.
- **Auditoria:** nada. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-17 — Concorrência F36 × F20 (FF2)
- **Regra:** §6. **Pré-condição:** cliente existente. **Entrada:** anonimização simulada em andamento e criação de reserva.
- **Resultado:** a criação espera e recebe RS006.
- **Auditoria:** só o da anonimização. **Histórico:** —.
- **Perfis:** —. **Negação:** sem deadlock. **Depende de:** F20.

### REL-AC-18 — Correção de homônimo (FF3)
- **Regra:** cenário C. **Pré-condição:** reserva atendida vinculada ao homônimo errado. **Entrada:** corrigir com motivo.
- **Resultado:** vínculo certo; contexto confirmado; visita migra sem duplicar.
- **Auditoria:** antes e depois, motivo. **Histórico:** anterior no log.
- **Perfis:** passada: só gerência. **Negação:** recepção em data passada: RS005; sem motivo: 22023. **Depende de:** função de titular.

### REL-AC-19 — Duplicado sem reescrita (FF3)
- **Regra:** cenário A. **Pré-condição:** A1 e A2 com visitas, uma na mesma data. **Entrada:** gerência aponta A2 para A1.
- **Resultado:** visitas somadas por data; `hospede_id` das reservas igual.
- **Auditoria:** motivo, antes e depois. **Histórico:** reversível.
- **Perfis:** gerência. **Negação:** recepção: 42501; anonimizado: RS006; dois níveis: recusado. **Depende de:** principal_id.

### REL-AC-20 — Desfazer duplicado (FF3)
- **Regra:** cenário A. **Pré-condição:** A2 apontando A1. **Entrada:** voltar a nulo.
- **Resultado:** contagens separadas novamente.
- **Auditoria:** novo registro. **Histórico:** nada perdido.
- **Perfis:** gerência. **Negação:** recepção: 42501. **Depende de:** 19.

### REL-AC-21 — Notificação não mantém o titular anterior (FF3)
- **Regra:** cenário B. **Pré-condição:** reserva do dia notificada em nome de A. **Entrada:** substituir por B.
- **Resultado:** nenhum aviso pendente com o nome de A.
- **Auditoria:** notificação auditada. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** função de titular.

### REL-AC-22 — Atendimento após a meia-noite (FF4/IND)
- **Regra:** §4; R-04. **Pré-condição:** atendimento iniciado 23:30 da data D e encerrado em D+1. **Entrada:** calcular.
- **Resultado:** uma visita em D.
- **Auditoria:** `ATENDIMENTO`. **Histórico:** nenhuma em D+1.
- **Perfis:** equipe autorizada. **Negação:** —. **Depende de:** F14.

### REL-AC-23 — Visitas anteriores e atual (IND)
- **Regra:** §4; P7. **Pré-condição:** A com 2 visitas passadas e reserva hoje já `chegou`. **Entrada:** consultar.
- **Resultado:** anteriores 2 (recorrente); total 3.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** financeiro: 42501. **Depende de:** indicadores.

### REL-AC-24 — Room service separado (IND)
- **Regra:** REL-D8; P6. **Pré-condição:** A só com room service. **Entrada:** calcular.
- **Resultado:** 0 visitas de mesa; contagem própria.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** P6.

### REL-AC-25 — Limiares configuráveis (IND)
- **Regra:** REL-D11. **Pré-condição:** 5 visitas anteriores. **Entrada:** gerência altera a faixa.
- **Resultado:** classificação muda sem gravar no cliente.
- **Auditoria:** `CONFIG`. **Histórico:** visitas inalteradas.
- **Perfis:** gerência. **Negação:** recepção: 42501; faixas sobrepostas: 22023. **Depende de:** coluna de configuração.

### REL-AC-26 — Busca tolerante e limitada (FF2)
- **Regra:** §3. **Pré-condição:** cadastros sintéticos com acento, máscara e +55. **Entrada:** buscar sem acento, com dígitos, 2 letras.
- **Resultado:** encontra pelos dois primeiros; 2 letras recusadas; no máximo 10.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** termo curto: 22023. **Depende de:** busca.

### REL-AC-27 — Anonimização alcança todas as cópias (E-09)
- **Regra:** E9-2. **Pré-condição:** cliente sintético com log, notificação e obs. **Entrada:** executar a rotina aprovada.
- **Resultado:** nome e telefone ausentes em todas; visitas agregadas mantidas; novo uso recusado.
- **Auditoria:** a própria operação auditada, sem os dados. **Histórico:** pseudonimizado.
- **Perfis:** a definir. **Negação:** demais perfis: 42501. **Depende de:** E-09.

## 3. Plano da REL-02

**Objetivo:** criar o lugar do contexto histórico antes que exista a primeira função que grava reservas. Sem tela, sem função de negócio nova.

**Pré-requisitos:** ratificação de P1 e P2; E9-1 a E9-3.

**Escopo (migration incremental nova; as 41 não mudam):**
1. `reservas.apto_reserva` e `reservas.codigo_hospedagem` (text, nulos).
2. CHECKs: só em `natureza = 'reserva'`; quando presentes, `btrim <> ''`.
3. F02: respeitar `tipo_cliente` informado na inserção (cadastro só se omitido). A recusa `RS006` na atualização e a recaptura na troca de titular **não mudam** nesta fatia.
4. G06: incluir `tipo_cliente` na lista de colunas do gatilho.
5. F32: apto e código vêm da reserva, no mesmo formato de resposta.

**Fora:** busca, F20, F21, titular, `principal_id`, visitas, indicadores, permissões novas, RS016, anonimização.

**Por que a busca fica na FF2 [recomendação]:** só tem uso quando se cria reserva; entregar antes seria função sem consumidor. `principal_id` vai junto da função que o grava (FF3); a busca da FF2 já deve ser escrita prevendo-o.

**Ordem:** testes que falham (REL-AC-01, 11, 12, 13) → colunas e CHECKs → F02 e G06 → F32 → suíte cumulativa → manifesto, rastreabilidade e evolução E2 em arquivo próprio (a matriz histórica não muda; as colunas aparecem como acréscimo).

**Evidências:** fail-before/after em PostgreSQL 17; replay; suítes S2.3–S2.5 e FF1; detector Vitest; hashes da cadeia e da EEP.

**Rollback:** antes de integrar, descartar a branch. Depois de integrar e sem dados reais, migration reversora (restaurar F02, G06 e F32; remover as colunas) em PR próprio. Com dados nas colunas, **não remover**: apenas voltar as funções.

| Risco | Mitigação |
|---|---|
| testes anteriores afirmam F02 e F32 atuais | inventariar antes; ajuste só onde o contrato ratificado muda, listado no relatório, sem afrouxar asserções |
| F32 passa a devolver apto nulo | a base nova não está em uso; o aplicativo atual continua na base atual |
| mais dado pessoal no log imutável | E9-1/E9-2 antes; nenhum dado real |
| F02 aceitar tipo informado | tabelas fechadas; só funções gravam; teste de negação |
| contrato ainda sem consumidor | manter a fatia mínima |

## 4. Dependências da FF2
F25, F20, F34, F04 (plano S2.5) mais: REL-02 integrada; busca de clientes; F36 chamada dentro da F20; trava do hóspede `FOR SHARE` e recusa de anonimizado; contexto e tipo confirmados no pedido e no hash idempotente; teste das duas operações de auditoria na mesma transação; decisões P2 e P5.
