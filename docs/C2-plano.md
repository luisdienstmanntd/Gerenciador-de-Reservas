# C2 — motor transacional de criação de reservas: análise e plano

**Situação (2027-01-01):** análise e planejamento, autorizados pelo proprietário. **A C2 não está implementada nem autorizada.** Nenhuma migration, código ou suíte foi criado ou alterado. Base analisada: `main` em `62b8f82a00bbe54db31e330d7065bcb684a14922` (43 migrations, C1 integrada).

Fontes: [EEP](S2.1-EEP.md) (§5.3, §5.14, §6.3, §6.5, §8.3; congelada), [PIL-00](PIL-00-caminho-critico.md), [integração](PIL-00-integracao-sistema-atual.md), [RO-13](RO-13-reserva-sem-retencao-impacto.md), [adendo da REL](REL-adendo-proposto.md), [aceite da REL-01](REL-01-aceite-e-plano.md), [relatório da C1](C1-MOD-relatorio.md), migrations e `js/features/reservas/service.js`.

## 1. Objetivo e escopo

Criar no banco a **única porta de criação** de reservas e bloqueios, transacional, com um núcleo interno que o pagamento (C6) reutilize.

| Entrega | Papel | Acesso proposto |
|---|---|---|
| F20 `criar_reserva(p_dados, p_chave)` | reserva ou bloqueio manual | recepção e gerência |
| F04 `aplicar_bloqueios_semanais(p_data)` nova | materializa o bloqueio semanal da data | recepção e gerência |
| F34 `remover_linha_sem_cliente(p_id, p_versao_esperada)` | remove bloqueio ou linha sem cliente | recepção e gerência |
| F25 (interna) | linhas derivadas de grupo grande | sem `EXECUTE` de API |
| Núcleo interno de criação (nome a definir) | posição, capacidade, bloqueio semanal e gravação | sem `EXECUTE` de API |
| Colunas de solicitante e presença | previstas na REL para a FF2 | escrita só pela F20 |

**Fora:** busca de clientes (restante da FF2), edição, cancelamento, movimentação e restauração (F21–F24, F29, C3a), F37, confirmação de presença (FF4), exibição na F32, aplicativo, interface pública, API, pagamento (C6–C9) e o papel `api_servidor`.

## 2. Estado atual comprovado

- Não há função de criação na base nova. A F04 existente é a antiga (`security invoker`, sem `EXECUTE` para papéis de API). Não há F20, F25 nem F34.
- Já existem e serão reaproveitados: F30 (travas ordenadas, `RS009`, `RS013`), F31 (auditoria) com a verificação diferida F19, G06 (`RS002` e `RS015`), índice único de posição I01, G07 e G11, G02 (categoria e modalidade), F36, `grade_bloco`, a tabela fechada `chaves_idempotencia` e o gatilho de notificação.
- F26 usa a trava do dia; F27 e F28 usam a trava global exclusiva. Logo, a criação precisa só da trava global compartilhada, da trava do dia e da linha de `config_dia`; travar `horarios_servico` e `config_sistema` serializaria datas diferentes sem necessidade.
- No aplicativo atual, o grupo grande é tratado **depois** de gravar a reserva, em chamadas separadas: se uma linha seguinte estiver ocupada, a reserva é criada assim mesmo e só há um aviso.

## 3. Regras de negócio

### 3.1 Entrada

- `tipo`: `reserva` ou `bloqueio_manual`.
- `data` igual ou posterior ao dia operacional. A criação retroativa não entra na F20.
- Horário desativado: `RS015`. Horário não cadastrado (avulso): 1 linha, como hoje.
- Reserva: `hospede_id` existente **ou** dados de cadastro novo (pela F36, na mesma transação). Categoria da ocasião (`hospede`, `externo`, `passante`, `cortesia`), com o cadastro como sugestão; `modalidade` (`salao` ou `room_service`); adultos e crianças não negativos; mesa, observação, apartamento e código da ocasião opcionais; solicitante opcional.
- Presença enviada à F20: `22023`. Toda reserva nasce `nao_confirmada`.
- Nenhum valor monetário, token ou pagamento é aceito.

### 3.2 Capacidade e composição

- Linhas do bloco: base (3, ou 1 no avulso) mais extras do dia. A F20 **nunca** acrescenta linha; a falta é `RS002`, com a quantidade que falta.
- Cada linha atende 2 adultos: derivadas = `max(0, adultos ÷ 2 − 1)`, divisão inteira. 4 e 5 adultos pedem 1 derivada; 6 e 7, duas. Crianças não contam.
- Grupo é **tudo ou nada**: principal e derivadas consecutivas, na mesma transação. Se não couberem, nada é gravado (decisão D1).
- Posição informada é usada exatamente; se ocupada, `RS002`, sem realocar em silêncio. Sem posição, o servidor escolhe a primeira sequência livre (decisão D3).
- `room_service` não consome linha, não gera derivada e não aplica capacidade de grade.
- `config_sistema.bloqueio_automatico = false`: hoje o aplicativo não cria derivadas (decisão D2).

### 3.3 Bloqueio semanal (PIL-H03)

- O núcleo materializa os bloqueios pendentes da data **na mesma transação e sob a mesma trava**, antes de procurar posição. Vale para a F20 e, no futuro, para C3a e C6.
- Preservado da regra atual: quantidade limitada a 3, só posições base livres, `bloqueado = true`, observação "somente hóspedes", uma vez por data, sem marcar a data quando o dia da semana não tem regra.
- Acréscimo necessário: pular horário desativado e posição fora das linhas. Sem isso, G06 faria a criação em **outro** horário da mesma data falhar (decisão D4).
- Se a criação falhar, a materialização também é desfeita; a tentativa seguinte a refaz.
- Bloqueio removido pela F34 não renasce, porque a data fica marcada.

### 3.4 Duplicidade e idempotência

- Escopo `criar_reserva` + autor + chave; o hash cobre o conteúdo normalizado (EEP §5.14), incluindo categoria, modalidade, contexto e solicitante.
- Mesma chave e mesmo conteúdo: devolve o resultado original, sem reserva, log, notificação ou sinal novos. Conteúdo diferente: `RS014`.
- Duas chamadas simultâneas com a mesma chave e datas diferentes não são serializadas pela trava do dia. Proposta: como **primeiro passo**, inserir a linha da chave com `on conflict do nothing`, com `reserva_id` e `operacao_id` gerados no servidor, e completar `resultado` ao final. A segunda chamada espera no índice; se a primeira confirmar, compara o hash; se abortar, segue. A falha desfaz a chave junto. Não cria nível novo na ordem de travas.
- Chaves diferentes para a mesma pessoa, data e horário **não** são bloqueadas: nada é associado por nome ou telefone, e duplicados se resolvem no agrupamento (PIL-H02, REL-AC-42). Decisão D5.
- Quem chama precisa manter a chave entre tentativas (adaptação na C3a).

### 3.5 Cadastro e corrida com o cliente

- Cadastro existente: `FOR SHARE` depois das travas, relendo `anonimizado_em` e `principal_id`; anonimizado ou secundário: `RS006`.
- Cadastro novo: F36 dentro da F20, duas operações de auditoria distintas (a comprovar). Qualquer falha desfaz cadastro, reserva, derivadas, materialização, log e chave, sem `exception` que engula o erro.

## 4. Desenho

### 4.1 Ordem dentro da transação

1. Sessão e perfil (`42501`); validação de forma (`22023`).
2. Chave de idempotência (repetição retorna aqui).
3. F30: global compartilhada → dia → mesa, se houver → `config_dia` → cadastro.
4. Releitura do cadastro, em instrução posterior às travas.
5. Materialização do bloqueio semanal pendente.
6. Cálculo das posições e gravação: cadastro novo, principal, derivadas.
7. F31: operação `CRIAR` (reserva e derivadas); materialização em operação `CONFIG` própria.
8. Resultado (`reserva_id`, `versao`, `operacao_id`, derivadas) gravado na chave e devolvido; F19 confere no commit.

### 4.2 Núcleo reutilizável pela C6

O núcleo recebe dados já normalizados e o identificador da operação; presume as travas adquiridas; **não** lê `auth.uid()`, não trata perfil, idempotência nem regras comerciais públicas (antecedência, janela, limite de pessoas). Falta de vaga é sinalizada por `RS002` ou `RS015`, distinguíveis de falha técnica.

Assim a futura `criar_reserva_paga` chama o mesmo núcleo, dentro de um bloco que captura só esses dois códigos para registrar a ocorrência (RO-13, N2 e N4), com idempotência própria por pagamento. **A C2 não cria nada da C6**; apenas prova que o núcleo desfeito em subtransação não deixa resíduo no ledger de auditoria.

Ponto que a C6 terá de decidir, e que a C2 só registra: um webhook não tem usuário, e a auditoria de origem `usuario` exige um.

### 4.3 Migration

- Uma migration (44ª), atômica por **um único bloco `DO`**, sem `BEGIN`/`COMMIT`, como na 43ª. As 43 anteriores ficam intactas.
- Conteúdo: colunas e CHECKs; ajuste de G02 para o padrão de presença; F04 substituída; núcleo, F25, F20 e F34; revogações e concessões explícitas; verificação final.
- Colunas propostas (nomes a ratificar, D7): `presenca_titular` (`nao_confirmada`, `confirmada`, `ausente`; obrigatória em reserva, nula nas demais; `confirmada` só com chegada e salão), `solicitante_nome`, `solicitante_contato` (só em reserva, não vazios quando presentes).
- Pré-condição proposta: abortar se houver reserva real na base, em vez de preencher presença por `UPDATE` (a base nova não tem dados; D8).
- Rollback: a transação única desfaz tudo em caso de falha. Depois de integrada, a reversão é por migration nova; não há ambiente hospedado nem consumidor.

### 4.4 Permissões

`anon` e `PUBLIC`: nada. F04, F20 e F34: `EXECUTE` a `authenticated`, com perfil conferido dentro (recepção e gerência); Osteria, financeiro, sem perfil e inativo: `42501`. F25 e núcleo: sem `EXECUTE` para papel de API. Tabelas seguem fechadas; nenhum privilégio novo fora desses três.

### 4.5 Erros

`42501`, `22023`, `RS002` (posição), `RS005` (data passada), `RS006`, `RS009`, `RS011`, `RS014`, `RS015`, `RS001` e `RS013` (F34). Repetição automática só para `40P01`, `40001` e `RS013`, até 3 vezes. Um `23505` de outro índice não é tratado como "indisponível".

## 5. Preservação das regras anteriores

| Regra atual | Na C2 |
|---|---|
| 3 linhas por horário, 1 no avulso, extras somam | igual (G06, `grade_bloco`) |
| 1 linha a mais por 2 adultos a partir de 4 | igual |
| grupo sem espaço: grava e avisa | **muda:** recusa (D1) |
| recepção desbloqueia linha derivada e vende a posição | **muda:** F34 recusa derivada com `RS006` (D6) |
| opção de desligar o bloqueio automático | preservar (D2) |
| bloqueio semanal "somente hóspedes", uma vez por data | igual, com o acréscimo da D4 |
| room service fora da grade | igual, agora pela `modalidade` |
| notificação de reserva de hoje no salão | igual, pelo gatilho existente, sem duplicar |
| reserva real nunca é excluída nem vira bloqueio | igual (G07, G11) |
| cancelar, mover ou reduzir libera derivadas | igual (gatilho existente) |

## 6. Testes previstos

Suíte nova `scripts/c2-motor/`, em PostgreSQL 17 descartável, com dados sintéticos, prova de falha antes da migration e concorrência com conexões reais (barreira para garantir a sobreposição).

| Grupo | Casos |
|---|---|
| Criação | salão e room service; as 4 categorias; cadastro existente e novo; solicitante; mesa; avulso; bloqueio manual; retorno sem dados de cadastro |
| Composição | 1, 3, 4, 5, 6 e 7 adultos; crianças não contam; grupo com e sem espaço; derivadas consecutivas; bloqueio automático desligado |
| Capacidade | 4ª linha sem extra; com extra; `RS015`; data passada; posição ocupada informada |
| Última vaga (duas conexões) | F20 × F20; grupo × avulsa; F20 × F26; F20 × F27; F20 × F04; última linha com materialização pendente. Sempre um só vencedor e nada fora das linhas |
| Bloqueio semanal | data nunca aberta no limite; F04 duas vezes; F04 concorrente; horário desativado na regra; falha da criação desfaz a materialização |
| Idempotência | repetição; conteúdo diferente; simultâneas com a mesma data e com datas diferentes; primeira abortada; mesma chave em outro autor; resposta perdida |
| Cadastro | REL-AC-15, 16, 17, 40, 42 a 47 e 55 |
| F34 | cada natureza permitida; reserva e derivada recusadas; versão; `RS013`; não rematerializa |
| Segurança | matriz por perfil e papel; `anon`; internas negadas; escrita direta negada; `search_path`; níveis de isolamento |
| Rollback e auditoria | falha induzida em cada passo sem resíduo em tabelas, log, ledger, notificação e chave; `RS011`; núcleo em subtransação desfeita |
| Migration | aplicação única, atomicidade, pré-condição, reaplicação recusada |
| Regressão | todas as suítes atuais, replay, Vitest sem diferença do baseline |

AC da EEP a rastrear: AC-CAP-01, 02, 03, 05, 10; AC-CFG-02; AC-CON-01, 02, 03, 06, 08; AC-IDE-01 a 05; AC-OPS (bloqueio manual); AC-HOR; AC-LIN; AC-LOG-13 e 15; AC-SEC-09.

**Ajustes necessários em suítes antigas (pedem autorização):** o limite da cadeia em `scripts/ff1/`, `scripts/rel-02/` e o caso N00 de `scripts/c1-mod/`; manifesto novo; passo no workflow e script no `package.json`. Há ainda asserções sobre a F04 antiga em `scripts/s2-3e/`, `scripts/s2-4/` e `scripts/test-integridade-sql.mjs`; **não verifiquei** se continuam válidas com a F04 nova. O primeiro passo da implementação é rodar as suítes antigas contra um protótipo e, se alguma quebrar, parar e pedir decisão.

## 7. Riscos

| Risco | Mitigação |
|---|---|
| F19 rejeitar a transação com cadastro, materialização, reserva e notificação juntos | provar cedo, em protótipo |
| Ordem cadastro × reserva causar deadlock com F36 | ordem única (cadastro por último) e teste REL-AC-17 |
| Chave inserida antes das travas gerar espera inesperada | é o primeiro passo, sem outra trava retida; testar |
| F04 nova quebrar suítes que esperam a antiga | protótipo e decisão antes de codificar |
| Aplicativo atual não chamar as funções | nada muda em produção; adaptação na C3a |
| Núcleo não servir à C6 | contrato do §4.2 e teste em subtransação; sem antecipar estrutura financeira |
| Auditoria da materialização gerar falha só em data nunca aberta | caso dedicado |

## 8. Dependências

| Item | Efeito |
|---|---|
| C1 integrada | atendida |
| E-07, S2.4b, F30, F31, F36, T13 | atendidas |
| E-09 (retenção, inclui chaves e solicitante) | antes de qualquer dado real |
| E-01 (Power BI) | não bloqueia a C2 |
| C3a | adapta o aplicativo, guarda a chave e expõe os campos novos |
| C6, C7, C8 | reutilizam o núcleo; ficam fora desta fatia |
| **LAB-INT-01 (Codex)** | **não analisado.** O pacote não está no repositório, nas branches remotas nem no ambiente desta sessão. Suas evidências não foram consideradas e nada foi presumido sobre elas. Para entrar no planejamento de C6, C7 e C8, o proprietário ou o Codex precisa disponibilizar o relatório e os resultados |

## 9. Decisões pendentes do proprietário

| ID | Decisão | Recomendação |
|---|---|---|
| D1 | Grupo sem linhas suficientes: recusar tudo (EEP e PIL-00) ou gravar e avisar (hoje) | recusar; a recepção libera linha extra antes |
| D2 | Manter a opção que desliga as linhas derivadas | manter; quando desligada, o grupo ocupa só a linha principal |
| D3 | Posição informada e ocupada: recusar ou realocar (hoje) | recusar; sem posição, o servidor escolhe |
| D4 | Bloqueio semanal em horário desativado ou sem linha: pular e marcar a data | pular; um horário reativado não recebe o bloqueio daquela data |
| D5 | Avisar ou bloquear possível reserva duplicada | não bloquear na C2; avaliar aviso na C3a |
| D6 | Linha derivada não pode ser liberada isoladamente | recusar; ajusta-se o número de adultos (C3a). Até lá não há como liberar |
| D7 | Nomes das colunas de solicitante e presença | os do §4.3 |
| D8 | Pré-condição de base sem reserva real | abortar, sem converter |
| D9 | Ajustes em suítes antigas do §6 | autorizar junto com a implementação |

## 10. Sequência proposta (após autorização)

1. Protótipo descartável: F19 com a transação composta e suítes antigas contra a F04 nova.
2. Testes que falham sem a migration.
3. Migration única: colunas, F04, núcleo e F25, F20, F34.
4. Concorrência, idempotência, rollback e permissões.
5. Regressão completa, documentação e PR draft para auditoria.

Estimativa de complexidade: **alta** (a maior fatia até aqui em concorrência). Sem deploy, sem ambiente hospedado, sem merge sem autorização.
