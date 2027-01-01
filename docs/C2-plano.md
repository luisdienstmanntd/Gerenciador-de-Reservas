# C2 — motor transacional de criação de reservas: análise e plano

**Situação (2027-01-01):** análise e planejamento, revisão 2, com as 12 ressalvas da auditoria do head `eb37de5` (PR #60). **A C2 não está implementada nem autorizada.** Nenhuma migration, código ou suíte foi criado ou alterado. Base analisada: `main` em `62b8f82a00bbe54db31e330d7065bcb684a14922` (43 migrations, C1 integrada).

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

**Fora, conforme o [roteiro](PIL-00-caminho-critico.md) §2:**

| Fatia | Conteúdo que fica fora da C2 |
|---|---|
| C3a | leitura, grade e avisos (login e perfis, calendário, F32, sinais, F33) |
| C3b | busca básica de clientes (FF2) e cadastro e criação pela interface; chave de idempotência no aplicativo |
| C4 | edição, movimentação, cancelamento, restauração e desbloqueio na tela (F21–F24, F34 na interface), linhas extras na tela e consulta da auditoria |
| C5 | mesa física (F29), chegada e no-show manual |
| C6–C8 | financeiro, API (inclusive o papel `api_servidor`) e provedor de pagamento |

Também ficam fora F37, a confirmação de presença (FF4) e a interface pública.

## 2. Estado atual comprovado

- Não há função de criação na base nova. A F04 existente é a antiga (`security invoker`, sem `EXECUTE` para papéis de API). Não há F20, F25 nem F34.
- Já existem e serão reaproveitados: F30 (travas ordenadas, `RS009`, `RS013`), F31 (auditoria) com a verificação diferida F19, G06 (`RS002` e `RS015`), índice único de posição I01, G07 e G11, G02 (categoria e modalidade), F36, `grade_bloco`, a tabela fechada `chaves_idempotencia` e o gatilho de notificação.
- F26 usa a trava do dia; F27 e F28 usam a trava global exclusiva. Logo, a criação precisa só da trava global compartilhada, da trava do dia e da linha de `config_dia`; travar `horarios_servico` e `config_sistema` serializaria datas diferentes sem necessidade.
- No aplicativo atual, o grupo grande é tratado **depois** de gravar a reserva, em chamadas separadas: se uma linha seguinte estiver ocupada, a reserva é criada assim mesmo e só há um aviso.

## 3. Regras de negócio

### 3.1 Entrada da F20

`p_dados` aceita **somente** as chaves abaixo. Qualquer outra, tipo errado ou campo fora do seu `tipo`: `22023`.

| Campo | `reserva` | `bloqueio_manual` | Regra |
|---|---|---|---|
| `tipo` | obrigatório | obrigatório | `reserva` ou `bloqueio_manual` |
| `data`, `horario` | obrigatórios | obrigatórios | data ≥ dia operacional (`RS005`); horário desativado: `RS015`; não cadastrado (avulso): 1 linha |
| `posicao` | opcional | opcional | §3.2; `original_base` é derivado do horário |
| `hospede_id` **ou** `hospede` | exatamente um | proibido | `hospede` usa as chaves da F36: `nome`, `apto`, `codigo_reserva`, `telefone`, `tipo` |
| `tipo_cliente` | opcional | proibido | `hospede`, `externo`, `passante`, `cortesia`; omitido, usa o cadastro |
| `modalidade` | obrigatório | proibido | `salao` ou `room_service`; sem padrão presumido |
| `paxs`, `chd` | obrigatórios | proibidos | inteiros ≥ 0; no bloqueio são gravados como 0 |
| `mesa_identificador` | opcional | proibido | §3.6; decisão D11 |
| `obs` | opcional | opcional | gravada como enviada |
| `avulsa`, `menu_degustacao` | opcionais | proibidos | campos operacionais que o aplicativo já envia |
| `pagamento` | opcional | proibido | somente o marcador legado `pago`, `pendente` ou `direto` (EEP §8.4); não é valor nem prova de pagamento (D10) |
| `apto_reserva`, `codigo_hospedagem` | opcionais | proibidos | contexto da ocasião |
| `solicitante` `{nome, contato}` | opcional | proibido | `nome` obrigatório se o objeto vier; sem cadastro; não entra em busca nem em visita |
| `bloqueado`, `somente_hospedes` | proibidos | ao menos um verdadeiro | `bloqueado` = indisponível; `somente_hospedes` = reservada para hóspedes; ambos ocupam a linha |

**Presença** não é campo de entrada: enviar `presenca_titular` é `22023`, e toda reserva nasce `nao_confirmada`.

**Proibidos, entre outros:** `id`, `original_base`, `natureza`, `fora_grade_roomservice`, `bloqueio_origem_id`, `status_recepcao`, `no_show_em`, `inicio_mesa`, `fim_mesa`, `cancelado_em`, `deposito_retido`, `origem_dados`, `confiavel_para_tempo`, `obs_atendimento`, `versao`, `ultima_operacao_id`, `operacao_id`, autor, perfil, `linhas_extras`, datas de criação, valores monetários, token e dado de provedor. `tipo_cliente` igual a `roomservice` ou `nao_informado` é recusado.

**Ocupar uma linha bloqueada** continua em dois passos, como hoje: primeiro a F34 libera, depois a F20 cria. A F20 nunca converte um bloqueio em reserva.

### 3.2 Capacidade e composição

- Linhas do bloco: base (3, ou 1 no avulso) mais extras do dia. A F20 **nunca** acrescenta linha; a falta é `RS002`, com a quantidade que falta.
- Cada linha atende 2 adultos: derivadas = `max(0, adultos ÷ 2 − 1)`, divisão inteira. 4 e 5 adultos pedem 1 derivada; 6 e 7, duas. Crianças não contam.
- Grupo é **tudo ou nada**: principal e derivadas consecutivas, na mesma transação. Se não couberem, nada é gravado (decisão D1).
- Posição informada é usada exatamente; se ocupada, `RS002`, sem realocar em silêncio. Sem posição, o servidor escolhe a primeira sequência livre (decisão D3).
- `room_service` não consome linha, não gera derivada e não aplica capacidade de grade.

**Opção operacional × garantia pública (D2).** São duas coisas distintas:

- `config_sistema.bloqueio_automatico = false` é uma **opção operacional interna**: a criação da recepção grava só a linha principal, como o aplicativo faz hoje.
- A **reserva pública futura** deve garantir todas as linhas do grupo **independentemente dessa opção**, como já faz a consulta pública (`js/core/disponibilidadePublica.js`). O núcleo recebe a exigência como parâmetro: a F20 passa o valor da configuração; a C6 passará sempre "exigir".
- Limite da garantia: um grupo interno criado com a opção desligada ocupa uma linha só, e as linhas restantes continuam vendáveis ao público. Se isso for inaceitável quando houver venda online, a opção precisa ser revista antes da C8.

### 3.3 Bloqueio semanal (PIL-H03)

- O núcleo materializa os bloqueios pendentes da data **na mesma transação e sob a mesma trava, antes de procurar posição**. Vale para a F20 e, no futuro, para a movimentação e restauração (C4) e o pagamento (C6).
- Preservado da regra atual: quantidade limitada a 3, só posições base livres, `bloqueado = true`, observação "somente hóspedes", uma vez por data, sem marcar a data quando o dia da semana não tem regra.
- Acréscimo necessário: pular horário desativado e posição fora das linhas. Sem isso, G06 faria a criação em **outro** horário da mesma data falhar (D4).
- Se a criação falhar, a materialização também é desfeita; a tentativa seguinte a refaz.
- Bloqueio removido pela F34 não renasce, porque a data fica marcada.

**Consequência da reativação (D4).** Se o horário estava desativado quando a data foi marcada e for reativado depois, **aquela data não recebe o bloqueio semanal dele**: as linhas ficam livres para a recepção e, no futuro, para a venda pública. Datas ainda não materializadas recebem o bloqueio normalmente. O mesmo vale para posição que não existia na materialização e passou a existir. Contorno: a recepção cria bloqueios manuais na data. Não se propõe desmarcar a data, porque isso faria renascer bloqueios removidos de propósito. Um aviso na reativação pode ser avaliado na C3a ou C4.

### 3.4 Duplicidade e idempotência

- Escopo `criar_reserva` + autor + chave; o hash cobre o conteúdo normalizado (EEP §5.14), incluindo categoria, modalidade, contexto e solicitante.
- Mesma chave e mesmo conteúdo: devolve o resultado original, sem reserva, log, notificação ou sinal novos. Conteúdo diferente: `RS014`.
- A consulta da chave ocorre **depois das travas** e **antes das validações que dependem do momento** (data passada, horário desativado, capacidade). Assim, a repetição de uma resposta perdida devolve o resultado original mesmo que as condições tenham mudado.
- Chave nova: inserir a linha com `on conflict do nothing`, com `reserva_id` e `operacao_id` gerados no servidor, e completar `resultado` ao final. Se outra transação tiver a mesma chave em aberto (datas diferentes), a inserção espera no índice único, já com as travas adquiridas; se ela confirmar, compara o hash; se abortar, segue.
- Chaves diferentes para a mesma pessoa, data e horário **não** são bloqueadas: nada é associado por nome ou telefone, e duplicados se resolvem no agrupamento (PIL-H02, REL-AC-42; D5).
- Quem chama precisa manter a chave entre tentativas (C3b).

**Garantia a provar: nenhuma chave confirmada com resultado incompleto ou sem reserva.**

1. Tudo ocorre numa única transação; não há `commit` intermediário nem `exception` que engula erro.
2. Reforço estrutural (D12): gatilho de restrição **diferido** em `chaves_idempotencia`, que no commit relê a linha e exige `resultado` completo e coerente com `reserva_id` e `operacao_id`, a reserva existente com essa operação e o cabeçalho no log. Caso contrário, `RS011` e nada persiste.
3. O gatilho age só na criação ou alteração da chave. Não há FK para `reservas`: um bloqueio manual pode ser removido depois pela F34, e a repetição continua devolvendo o resultado original.
4. Testes: falha induzida em cada passo; tentativa de confirmar chave com resultado provisório; e verificação, após cada cenário, de que não existe chave incompleta.

### 3.5 Cadastro e corrida com o cliente

- Cadastro existente: `FOR SHARE` depois das travas, relendo `anonimizado_em` e `principal_id`; anonimizado ou secundário: `RS006`.
- Cadastro novo: F36 dentro da F20, duas operações de auditoria distintas (a comprovar). Qualquer falha desfaz cadastro, reserva, derivadas, materialização, log e chave, sem `exception` que engula o erro.

### 3.6 Mesa (I09)

- **Atribuição antecipada** (`mesa_identificador` na criação) não é exclusiva: várias reservas podem apontar para a mesma mesa, e a F20 não as recusa.
- **Ocupação efetiva** só existe com `inicio_mesa` preenchido e sem `fim_mesa`; é o que a I09 restringe. A F20 nunca preenche `inicio_mesa`, `fim_mesa` ou `status_recepcao`, e não gera `RS007`.
- A mesa informada precisa existir e estar ativa (`22023`). O aviso de reutilização (`conflito_mesa`) é da F29 (C5).

## 4. Desenho

### 4.1 Ordem dentro da transação

1. Exigir `READ COMMITTED` (`RS009`), antes de qualquer leitura ou gravação.
2. Sessão e perfil (`42501`); validação de forma dos campos (`22023`).
3. F30, na ordem ratificada (EEP §6.3): global compartilhada → dia → mesa, se houver → `config_dia`.
4. Chave de idempotência: consultar; repetição retorna aqui; senão, inserir.
5. Cadastro existente: `FOR SHARE` e releitura, em instrução posterior às travas (posição do cadastro na ordem: por último, REL §6).
6. Validações dependentes do momento; materialização do bloqueio semanal.
7. Cálculo das posições e gravação: cadastro novo, principal, derivadas.
8. F31: operação `CRIAR` (reserva e derivadas); materialização em operação `CONFIG` própria.
9. Resultado (`reserva_id`, `versao`, `operacao_id`, derivadas) gravado na chave e devolvido; F19 e a verificação da chave conferem no commit.

Nenhuma trava de ordem inferior é pedida depois de uma superior. O índice único da chave não é uma trava nova do protocolo: é o conflito previsto na própria EEP F20, alcançado já com as travas da F30.

**Repetição automática:** somente `40P01`, `40001` e `RS013`, até 3 vezes, com recuo curto, pelo **chamador** e com a **mesma chave e conteúdo**. A F20 não repete internamente. `RS001`, `RS002`, `RS014`, `23505` e os demais não são repetidos automaticamente. Resultado desconhecido (queda de conexão): repetir com a mesma chave.

### 4.2 Núcleo reutilizável pela C6

O núcleo recebe dados já normalizados e o identificador da operação; presume as travas adquiridas; **não** lê `auth.uid()`, não trata perfil, idempotência nem regras comerciais públicas (antecedência, janela, limite de pessoas). Falta de vaga é sinalizada por `RS002` ou `RS015`, distinguíveis de falha técnica.

Assim a futura `criar_reserva_paga` chama o mesmo núcleo, dentro de um bloco que captura só esses dois códigos para registrar a ocorrência (RO-13, N2 e N4), com idempotência própria por pagamento. **A C2 não cria nada da C6**; apenas prova que o núcleo desfeito em subtransação não deixa resíduo no ledger de auditoria.

Ponto que a C6 terá de decidir, e que a C2 só registra: um webhook não tem usuário, e a auditoria de origem `usuario` exige um.

### 4.3 Migration

- Uma migration (44ª), atômica por **um único bloco `DO`**, sem `BEGIN`/`COMMIT`, como na 43ª.
- **Primeiro as travas, depois a verificação:** no início do bloco, trava global **exclusiva** pela F30 e, em seguida, `lock table public.reservas in access exclusive mode`. Só então, em instrução posterior, verifica se há reserva real. Sem isso, uma criação concorrente poderia surgir entre a verificação e a alteração. As travas duram até o fim do bloco.
- Conteúdo: pré-condições; colunas e CHECKs; ajuste de G02 para o padrão de presença; F04 substituída; núcleo, F25, F20 e F34; verificação da chave (D12); revogações e concessões explícitas; verificação final. Qualquer falha desfaz tudo.
- Colunas propostas (D7): `presenca_titular` (`nao_confirmada`, `confirmada`, `ausente`; obrigatória em reserva, nula nas demais; `confirmada` só com chegada e salão), `solicitante_nome`, `solicitante_contato` (só em reserva, não vazios quando presentes).
- Pré-condição: abortar se houver reserva real, em vez de preencher presença por `UPDATE` (a base nova não tem dados; D8).
- Depois de integrada, a reversão é por migration nova; não há ambiente hospedado nem consumidor.
- **Preservação:** os hashes das 43 migrations anteriores, os manifestos históricos, a EEP congelada, os documentos com hash e todas as asserções de integridade e segurança ficam intactos. O manifesto da C2 é um arquivo novo.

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
| linha bloqueada é desbloqueada antes de receber reserva | igual (F34, depois F20) |
| opção de desligar o bloqueio automático | preservar (D2) |
| bloqueio semanal "somente hóspedes", uma vez por data | igual, com o acréscimo da D4 |
| room service fora da grade | igual, agora pela `modalidade` |
| notificação de reserva de hoje no salão | igual, pelo gatilho existente, sem duplicar |
| reserva real nunca é excluída nem vira bloqueio | igual (G07, G11) |
| cancelar, mover ou reduzir libera derivadas | igual (gatilho existente) |

### 5.1 Decisões ratificadas mantidas

- **G07:** reserva real nunca é excluída. **G11:** reserva real não muda de natureza nem perde o hóspede. Violação: `RS006`. A F34 só remove linhas sem cliente, e a F20 nunca converte linha existente.
- **C1 (D1–D6):** categoria e modalidade separadas; categoria por ocasião, com o cadastro como sugestão, e recaptura na troca de titular; modalidade imutável em reserva existente (`RS006`); `RS016` preservado; V02 pela categoria da reserva. A C2 não altera nenhuma delas.
- **RO-13 (I1–I5):** nenhuma retenção de mesa; intenção sem pagamento verificado não cria linha; capacidade nunca excedida; pagamento aprovado sem reserva gera ocorrência. A C2 entrega o núcleo com a trava por data; as demais invariantes são da C6 em diante, e a comprovação integral de F5a não é declarada por esta fatia.

## 6. Testes previstos

Suíte nova `scripts/c2-motor/`, em PostgreSQL 17 descartável, com dados sintéticos, prova de falha antes da migration e concorrência com conexões reais (barreira para garantir a sobreposição).

| Grupo | Casos |
|---|---|
| Criação | salão e room service; as 4 categorias; cadastro existente e novo; solicitante; mesa; avulso; bloqueio manual; retorno sem dados de cadastro |
| Composição | 1, 3, 4, 5, 6 e 7 adultos; crianças não contam; grupo com e sem espaço; derivadas consecutivas; bloqueio automático desligado |
| Capacidade | 4ª linha sem extra; com extra; `RS015`; data passada; posição ocupada informada |
| Última vaga (duas conexões) | F20 × F20; grupo × avulsa; F20 × F26; F20 × F27; F20 × F04; última linha com materialização pendente. Sempre um só vencedor e nada fora das linhas |
| Bloqueio semanal | data nunca aberta no limite; F04 duas vezes; F04 concorrente; horário desativado na regra; falha da criação desfaz a materialização |
| Idempotência | repetição; conteúdo diferente; simultâneas com a mesma data e com datas diferentes; primeira abortada; mesma chave em outro autor; resposta perdida; repetição após data passada, horário desativado ou bloqueio removido; chave incompleta recusada no commit; invariante "nenhuma chave sem resultado e reserva" |
| Campos | cada chave permitida e proibida, por `tipo`; presença enviada |
| Mesa | atribuição antecipada repetida; mesa inativa ou inexistente; nenhum campo de ocupação preenchido |
| Repetição | somente `40P01`, `40001`, `RS013`; demais não repetidos |
| Cadastro | REL-AC-15, 16, 17, 40, 42 a 47 e 55 |
| F34 | cada natureza permitida; reserva e derivada recusadas; versão; `RS013`; não rematerializa |
| Segurança | matriz por perfil e papel; `anon`; internas negadas; escrita direta negada; `search_path`; níveis de isolamento |
| Rollback e auditoria | falha induzida em cada passo sem resíduo em tabelas, log, ledger, notificação e chave; `RS011`; núcleo em subtransação desfeita |
| Migration | aplicação única, atomicidade, pré-condição, reaplicação recusada; transação concorrente aberta: a migration espera e só depois verifica |
| Regressão | todas as suítes atuais, replay, Vitest sem diferença do baseline |

AC da EEP a rastrear: AC-CAP-01, 02, 03, 05, 10; AC-CFG-02; AC-CON-01, 02, 03, 06, 08; AC-IDE-01 a 05; AC-OPS (bloqueio manual); AC-HOR; AC-LIN; AC-LOG-13 e 15; AC-SEC-09.

### 6.1 Ajustes exatos em testes antigos

| Arquivo | Trecho | Ajuste |
|---|---|---|
| `scripts/ff1/testes-ff1.mjs` (N00) | `const ATUAL = … 'docs/C1-MOD-manifesto-cadeia.json'` e o comentário acima | apontar para o manifesto novo da C2 |
| `scripts/rel-02/testes-rel-02.mjs` (N00) | lista usada por `exatamenteACadeia`, lida do manifesto da C1 | apontar para o manifesto novo da C2 |
| `scripts/c1-mod/testes-c1-mod.mjs` (N00) | `exatamenteACadeia` compara o diretório com o manifesto da C1 | comparar com o da C2 e **acrescentar**: o manifesto da C1 é prefixo do da C2, e os hashes de todas as migrations conferem |

Nenhuma verificação é removida ou enfraquecida: os manifestos anteriores continuam conferidos por hash, e os intrusos continuam recusados. Fora das suítes: passo novo e caminhos no workflow `pg-harness.yml` e script no `package.json`.

**Por leitura do código, sem execução:** as suítes `s2-3a` a `s2-4b` montam a cadeia a partir dos próprios manifestos, a `s2-5` compara só as 37 homologadas e `test-integridade-sql.mjs` lista arquivos históricos pelo nome; por isso as asserções sobre a F04 antiga não veem a migration 44. As suítes genéricas (harness, replay, diferencial) leem o diretório inteiro e não exigem ajuste previsto. Isso ainda precisa ser confirmado por execução.

**Qualquer ajuste além dos três da tabela exige autorização própria:** se surgir, paro e peço.

## 7. Riscos

| Risco | Mitigação |
|---|---|
| F19 rejeitar a transação com cadastro, materialização, reserva e notificação juntos | provar cedo, em protótipo |
| Ordem cadastro × reserva causar deadlock com F36 | ordem única (cadastro por último) e teste REL-AC-17 |
| Chave inserida antes das travas gerar espera inesperada | é o primeiro passo, sem outra trava retida; testar |
| Suíte antiga quebrar apesar da análise por leitura | rodar todas no primeiro passo; parar e pedir decisão |
| Liberar linha e criar são duas transações; com venda online, a linha pode ser ocupada entre elas | registrar para C4 e C6; a C2 preserva o fluxo atual |
| Aplicativo atual não chamar as funções | nada muda em produção; adaptação na C3b |
| Núcleo não servir à C6 | contrato do §4.2 e teste em subtransação; sem antecipar estrutura financeira |
| Auditoria da materialização gerar falha só em data nunca aberta | caso dedicado |

## 8. Dependências

| Item | Efeito |
|---|---|
| C1 integrada | atendida |
| E-07, S2.4b, F30, F31, F36, T13 | atendidas |
| E-09 (retenção, inclui chaves e solicitante) | antes de qualquer dado real |
| E-01 (Power BI) | não bloqueia a C2 |
| C3a, C3b, C4 | leitura; criação pela interface; edição e desbloqueio (§1) |
| C6, C7, C8 | reutilizam o núcleo; ficam fora desta fatia |

### 8.1 LAB-INT-01 (Codex) — referência futura, **não verificada**

O laboratório **não foi disponibilizado a este ambiente**. Os temas abaixo foram informados pelo proprietário; não li relatório, código nem resultados, não os declaro verificados e eles não alteram o desenho da C2.

| Tema informado | Fatia onde avaliar |
|---|---|
| recuperação de sessão | C3a/C3b e C7 |
| checkout sem cobrança | C7 e C8 |
| idempotência financeira (distinta da T13) | C6 |
| múltiplas abas | C7 |
| timeouts | C7 e C8 |
| respostas fora de ordem | C6 e C8 |

Antes de planejar C6, C7 e C8, o relatório e as evidências precisam estar disponíveis para conferência.

## 9. Decisões pendentes do proprietário

| ID | Decisão | Recomendação |
|---|---|---|
| D1 | Grupo sem linhas suficientes: recusar tudo (EEP e PIL-00) ou gravar e avisar (hoje) | recusar; a recepção libera linha extra antes |
| D2 | Manter a opção interna que desliga as derivadas, sem efeito sobre a garantia pública futura (§3.2) | manter, com a exigência pública independente dela |
| D3 | Posição informada e ocupada: recusar ou realocar (hoje) | recusar; sem posição, o servidor escolhe |
| D4 | Bloqueio semanal em horário desativado: pular e marcar a data, ciente do efeito na reativação (§3.3) | pular e marcar |
| D5 | Avisar ou bloquear possível reserva duplicada | não bloquear na C2; avaliar aviso na C3b |
| D6 | Linha derivada não pode ser liberada isoladamente | recusar; ajusta-se o número de adultos (C4). Até lá não há como liberar |
| D7 | Nomes das colunas de solicitante e presença | os do §4.3 |
| D8 | Pré-condição de base sem reserva real | abortar, sem converter |
| D9 | Os três ajustes de teste do §6.1 | autorizar junto com a implementação, e nada além |
| D10 | F20 aceitar o marcador legado `pagamento` | aceitar, para preservar o lançamento atual; sem valor nem lógica financeira |
| D11 | Mesa conforme a modalidade: salão só mesa numerada; room service `ROOM` ou nenhuma | adotar; a recepção já grava `ROOM` no room service |
| D12 | Gatilho diferido em `chaves_idempotencia` (§3.4) | incluir |

## 10. Sequência proposta (após autorização)

1. Protótipo descartável: F19 com a transação composta, verificação da chave e todas as suítes antigas.
2. Testes que falham sem a migration.
3. Migration única: colunas, F04, núcleo e F25, F20, F34.
4. Concorrência, idempotência, rollback e permissões.
5. Regressão completa, documentação e PR draft para auditoria.

Estimativa de complexidade: **alta** (a maior fatia até aqui em concorrência). Sem deploy, sem ambiente hospedado, sem merge sem autorização.
