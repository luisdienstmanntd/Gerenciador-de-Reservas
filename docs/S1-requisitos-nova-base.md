# S1 — Definição dos requisitos da nova base de dados

Relatório único da S1 (documental). Base: main `8e2c99d9d5859b55596b30416788d9ae883a4290` (PR #38 integrado; CI pós-merge run 49193410844; baseline 889/860/29). Estratégia C → B aprovada (D1–D6, A01–A07, B01–B05). Sem consulta ao hospedado, SQL histórico executado, migration, replay novo, código funcional ou alteração do baseline. Nomes dos objetos hospedados sem origem local **não** são publicados: os itens usam os identificadores S1-01 a S1-13, mapeados na revisão privada (commit `35859aa9504ba682b8df0ca0e26b5c6c4f0c078a`, pasta `evidencias/revisoes/20261214_S1_requisitos_13_itens_claude/`, manifesto SHA-256 `9030b2c6827f6cb95a7db961c6244d93022f489a1568a4a0f7e5afa7ce6d661a`). O status de recepção já consta do código público e é citado pelo nome.

Companheiro: `docs/S1-EEP-rastreabilidade.md` (especificação preliminar do esquema pretendido e matriz de rastreabilidade).

**Revisão 2 (2026-12-14):** consolida os ajustes C01–C08 da auditoria independente do ChatGPT (seção 9). As propostas de negócio (D-S1-1 a D-S1-7) são **propostas para ratificação do proprietário, não decisões aprovadas**. A divisão incremental da S2 está na seção 10; nada dela está implementado nem autorizado.

## 1. Fontes e método
Código (`js/`, `work/`), testes (inclusive `scripts/`), as 20 migrations, documentação e evidências privadas já coletadas (atributos nominais do catálogo hospedado e as 6 entradas do histórico recuperado, lidas como texto). Cada item registra o que **existe** de evidência; onde não há evidência, está dito. Não se inventa definição nem funcionalidade, e nada é descartado só por não aparecer no código.

Resumo das decisões recomendadas: **incorporar** 2 (S1-01, S1-02), **substituir** 1 (S1-13), **adiar** 10 (S1-03 a S1-12), com decisões do proprietário nomeadas na seção 6. Nenhum item é descartado.

## 2. Os 13 itens

### Grupo A — Status de recepção (S1-01 coluna, S1-02 constraint)
- **Finalidade:** estado de recepção da reserva (`aguardando`, `chegou`, `no_show`). Alimenta a grade, o registro de chegada, o fechamento automático de no-shows após a virada do dia e os indicadores de BI.
- **Evidência:** código `js/core/database.js` (leitura com padrão `aguardando`; atualização validada contra a lista permitida; rotina que fecha reservas antigas ainda `aguardando`, não canceladas, sem início/fim de mesa e com hóspede) e `js/features/reservas/service.js` (chegada); testes `qa-db.test.js`, `qa-audit.test.js`; entrada histórica recuperada (texto, não executado) que cria a coluna obrigatória com valor padrão e a restrição de valores; atributos coletados: texto, obrigatória, restrição validada.
- **Dependências:** diretas — reservas, rotina de no-show, tela de recepção; indiretas — BI/dashboards (no-show), log (`NOSHOW`), o gatilho de integridade (não depende).
- **Impacto da ausência:** a leitura cai no padrão `aguardando` e a atualização falha; a recepção e o no-show deixam de funcionar. Alto.
- **Decisão: incorporar** (migration de ajuste na S2, com valores `aguardando`, `chegou`, `no_show`, obrigatória e padrão `aguardando`).
- **Justificativa:** requisito funcional comprovado por código, testes e texto histórico.
- **Testes necessários:** restrição rejeita outro valor; padrão em inserção sem o campo; rotina de no-show fecha só as reservas elegíveis (inclusive as exclusões: cancelada, com mesa iniciada, sem hóspede) e é idempotente; privilégio de atualização só para os perfis da seção 4. **Correção de teste existente:** o script `scripts/test-integridade-sql.mjs` cria a coluna com padrão `CONFIRMADA`, divergente dos valores do aplicativo; ajustar na S2.
- **Incertezas:** aplicação histórica não comprovada (apenas texto); a lista de valores vem do código e do texto histórico, a confirmar pelo proprietário (decisão D-S1-1). Também há de se confirmar se `no_show` é o único estado terminal automático.

### Grupo B — Possível notificação de no-show (S1-03 a S1-07)
Cinco objetos que parecem formar um conjunto: uma coluna de instante em reservas (S1-03); duas colunas em notificações, uma de tipo obrigatória (S1-04) e uma de instante de resolução anulável (S1-05); dois índices em notificações, um único (S1-06) e um não único (S1-07).
- **Finalidade (inferência a partir dos nomes e do conjunto, não verificada):** notificar o fechamento de no-show, uma vez por reserva (índice único), com marcação de resolução e consulta eficiente das pendentes. **Não há prova de que a funcionalidade existe ou como se comporta.**
- **Evidência:** atributos nominais coletados (tipos, obrigatoriedade, unicidade do índice); ordinais de coluna sugerem criação depois de 2026-10-21, fora da cadeia versionada; o `productlog.md` registra que a produção tinha, em 2026-11-04, "ajustes de BI/no-show" ausentes da main. Nenhum uso em código, testes, migrations ou histórico recuperado. Colunas e predicados dos índices, valores padrão e a lógica do gatilho de notificação hospedado **não foram coletados**.
- **Dependências:** notificações (sino), gatilho de nova reserva, rotina de no-show, Realtime de notificações; indiretas — F5a e a retenção.
- **Impacto da ausência na nova base:** o código atual não os usa (a inserção de notificação não informa o tipo), portanto **nada atual quebra**. Se a funcionalidade existir no hospedado e for desejada, ela não existirá na nova base. Médio, por desconhecimento.
- **Decisão: adiar**, sem bloquear a S2. Decisão do proprietário D-S1-2 (a funcionalidade existiu/é desejada?). Se **sim e ele descrever o comportamento**, projeta-se na EEP e incorpora-se; se **sim e não souber descrever**, usar a consulta de metadados proposta (seção 6); se **não**, descartar com registro.
- **Justificativa:** a única evidência é nominal e inferencial; criar objetos sem definição seria inventar requisito, e descartá-los apagaria possível funcionalidade.
- **Testes necessários (se incorporados):** unicidade por reserva, criação do aviso no fechamento, marcação de resolvida, consulta de pendentes, idempotência da rotina, visibilidade por perfil e Realtime.
- **Incertezas:** existência, semântica, valores de `tipo`, valor padrão, predicado e colunas dos índices, e se o gatilho hospedado preenche o tipo.

### Grupo C — Vista de pagamentos por dia e suas 4 colunas (S1-08 a S1-12)
- **Finalidade (inferência):** contagem diária por situação de pagamento (sinal pago, sinal pendente, pagamento direto), espelhando os três valores do campo de pagamento da reserva; possivelmente consumida pelo Power BI.
- **Evidência:** contrato nominal coletado (uma data e três contagens inteiras longas; sem `security_invoker`); o valor "direto" só existe a partir da migration local de 2026-11-05, o que sugere criação posterior; sem uso no código, testes, migrations ou histórico recuperado. Definição da consulta, proprietário, privilégios e consumidores **não coletados**.
- **Dependências:** reservas (campo de pagamento); Power BI (não verificado); F2.3/F10 (painel financeiro).
- **Impacto da ausência:** nenhum no aplicativo; se o Power BI a usa, o relatório correspondente quebra. Desconhecido.
- **Decisão: adiar.** Não substituir por uma vista financeira sem verificar finalidade, contrato, consumidores e requisitos de BI (A06). Decisão D-S1-3. Se estiver em uso, **recriar** com o contrato de 4 colunas e leitura pelo papel de BI, com a forma de controle de acesso definida na seção 4.1 (`security_invoker` **não** é presumido como suficiente) e a semântica (cancelamentos, cortesia) confirmada pelo proprietário.
- **Testes necessários (se mantida):** contrato de colunas e tipos, contagens com dados sintéticos por situação, exclusão de canceladas conforme a regra, ausência de dados pessoais e de acesso anônimo.
- **Incertezas:** definição, tratamento de canceladas e cortesias, consumidores.

### S1-13 — Função de evento de origem desconhecida
- **Finalidade (parcial):** os atributos coletados mostram uma função **de gatilho de evento** (disparada por DDL), com privilégio elevado e sem argumentos. A hipótese de origem da plataforma (levantada no parecer da F2.1b.1) **não foi verificada**; o nome sugere habilitação automática de RLS em tabelas novas, o que também não está provado.
- **Evidência:** atributos nominais coletados; ausência em código, testes, migrations e histórico recuperado. Corpo, proprietário, privilégio de execução e o gatilho de evento associado **não coletados**.
- **Dependências:** toda tabela criada no futuro, inclusive as da F4.1; interage com a política de RLS.
- **Impacto da ausência:** nenhuma funcionalidade de produto; o risco é uma tabela nova ficar sem RLS se alguém confiar nela. Baixo se o controle for explícito.
- **Decisão: substituir** por controle explícito: toda tabela e vista pública declara RLS/privilégios na própria migration e um teste de catálogo no CI falha se houver tabela do schema público sem RLS. Verificar, no checklist do projeto novo, se a função existe de fábrica e documentá-la, sem depender dela.
- **Justificativa:** a segurança não pode depender de objeto de origem e comportamento desconhecidos.
- **Testes necessários:** teste de catálogo "todas as tabelas públicas têm RLS e nenhum privilégio de papel de API além da matriz"; teste de criação de tabela de exemplo no harness.
- **Incertezas:** comportamento real, se é da plataforma, privilégio de execução.

## 3. Resultado por item

| Item | Decisão | Bloqueia o início da S2? | Bloqueia o encerramento da S2? | Depende de |
|---|---|---|---|---|
| S1-01, S1-02 | Incorporar | Não (entram na S2.3) | Sim (PEN-05) | D-S1-1 |
| S1-03 a S1-07 | Adiar (tratar como crítico até declaração do proprietário) | Não | **Sim**: exige decisão registrada (seção 10.1) | D-S1-2 |
| S1-08 a S1-12 | Adiar | Não | **Sim**: exige decisão registrada (seção 10.1) | D-S1-3 |
| S1-13 | Substituir | Não | Sim (PEN-16: teste de catálogo) | — |

## 4. Matriz de acesso proposta (revisão 2; para ratificação; nada implementado)
Princípios: privilégio mínimo, RLS em toda tabela pública, anônimo sem acesso direto às tabelas (única exceção em análise: seção 4.3), servidor da API em papel próprio nunca exposto ao cliente, separação das interfaces pública e administrativa (**F2.5 permanece gate obrigatório da API pública**), nenhum dado pessoal para BI. Operações derivadas das funções existentes do aplicativo. **Recepção** vê a situação do pagamento sem acessar a informação financeira completa; **financeiro não altera reservas**; **Osteria** acessa só o necessário à operação; **nenhum perfil operacional exclui definitivamente o histórico**.

| Domínio / operação | Recepção | Osteria | Financeiro | Gerência | BI | Servidor da API |
|---|---|---|---|---|---|---|
| Reservas: ler grade/dia (campos operacionais) | sim | sim (campos operacionais) | não | sim | agregado | para revalidação |
| Reservas: criar/editar/mover/transferir mesa | sim | não | **não** | sim | não | criar após pagamento verificado |
| Reservas: cancelar / desfazer cancelamento (**cancelamento lógico**) | sim | não | não | sim | não | não |
| Reservas: correção auditada (motivo, antes/depois no log) | campos definidos em D-S1-4 | não | não | sim | não | não |
| Reservas: **exclusão física do histórico** | **não** | **não** | **não** | **não** | não | **não** |
| Eliminação legal de dados pessoais (seção 4.2) | não | não | não | solicita; execução por rotina excepcional aprovada | não | não |
| Status de recepção (chegou, no-show) e rotina de no-show | sim | não | não | sim (inclui correção auditada) | não | rotina |
| Mesa: início/fim do cronômetro, mesa atribuída | ler | **sim** | não | sim | não | não |
| Bloqueios e linhas extras do dia (config. do dia) | ler | ler | não | **sim** | não | ler |
| Configuração do sistema | não | não | não | **sim** | não | ler |
| Log de auditoria: ler | restrito | não | não | sim | agregado | inserir (eventos gerados no servidor) |
| Log de auditoria: inserir direto pelo cliente | **não** (F2.4b) | não | não | não | não | sim |
| Notificações: ler/marcar lida | sim | sim (operacionais) | não | sim | não | inserir |
| Dados do hóspede (nome, telefone, apto) | mínimo necessário ao atendimento | só o nome na grade | não por padrão (identificador da reserva); nome só se aprovado | sim | **nunca** | gravar |
| **Pagamento: situação** (pago, pendente, direto) | **ler** | não | ler | ler | agregado | gravar (após verificação) |
| **Pagamento: dados financeiros detalhados** (valores, identificadores e eventos do provedor) | **não** | **não** | **ler** | ler (a definir) | agregado sem pessoais | gravar |
| **Conciliação** (conferir, marcar, tratar divergência) | não | não | **tratar** | ler | agregado | registrar avisos do provedor |
| **Autorização de estorno** | não | não | solicita/analisa (a definir) | decide (a definir) | não | executa só ordem autorizada |
| Vistas de BI | não | não | não | sim | **ler** | não |

Pagamentos, conciliação e estorno são princípios de acesso apenas: **nenhum objeto financeiro é especificado ou implementado na S1/S2** (F4.1/F4.2/F5a, F5b). Estorno: quem solicita, quem autoriza e quem executa devem ser papéis distintos; o estorno automático por no-show está **excluído** (D-S1-2).

Decisões abertas (D-S1-4): quais campos a recepção corrige; se o financeiro vê o nome do cliente; se a Osteria edita observações; escopo por data/unidade; se há perfil só de leitura; quem decide o estorno. O modelo final é a F2.4a; o papel de BI depende do inventário do consumo (F2.3a).

### 4.1 Camadas de controle de acesso (C03)
Quatro camadas **distintas**, nenhuma substitui as outras:
1. **RLS por tabela:** limita as linhas que um papel enxerga ou altera. Toda tabela pública a habilita e declara as políticas na própria migration.
2. **Privilégios (GRANT/REVOKE):** limitam operações e colunas por papel em cada relação (tabela, vista, função). Sem privilégio, a RLS nem chega a ser avaliada; com privilégio excessivo, a RLS é a única barreira. Menor privilégio por papel e por coluna sensível.
3. **Vistas e `security_invoker`:** uma vista sem `security_invoker` executa com os privilégios do **proprietário** da vista e pode contornar a RLS das tabelas subjacentes; com `security_invoker` executa com os do **chamador**, e a RLS e os privilégios da tabela subjacente passam a valer. **Isoladamente, nenhuma das duas formas elimina vazamento:** o conjunto de colunas da vista, os privilégios sobre a própria vista e as políticas das tabelas subjacentes decidem o que sai. O recurso `security_invoker` depende da versão do PostgreSQL (15 ou superior); confirmar a versão do harness local e do projeto novo antes de depender dele.
4. **Acesso dedicado ao BI:** papel próprio, somente leitura, com privilégio apenas sobre vistas agregadas aprovadas, sem dados pessoais e sem privilégio direto sobre tabelas-base. Se a vista usar `security_invoker`, o papel precisaria de privilégio nas tabelas subjacentes, o que conflita com "sem acesso às tabelas"; se não usar, a proteção passa a ser a lista de colunas e a propriedade da vista. A escolha é feita na S2 (fatia de RLS e privilégios) com o inventário do consumo (F2.3a), e não presumida aqui.

**Teste futuro dos privilégios efetivos (não implementado):** para cada papel (anônimo, autenticado por perfil, BI, servidor), executar no harness consultas reais de negação e permissão sobre cada tabela, vista e função, **e** verificar as relações subjacentes das vistas (`has_table_privilege`, `has_column_privilege`, execução efetiva sob o papel); comprovar que o papel de BI não alcança dados pessoais por nenhuma via e que o resultado independe de a vista usar `security_invoker`.

### 4.2 Histórico de reservas, exclusão e eliminação legal (C01)
- **Preservar o histórico das reservas reais futuras:** o fluxo operacional usa **cancelamento lógico** (data/instante de cancelamento), **correção auditada** (motivo, usuário, antes/depois) e **restauração**. Não há exclusão física operacional por nenhum perfil, nem pela gerência.
- **Eliminação legalmente necessária de dados pessoais** (pedido do titular, obrigação legal) é um **processo excepcional distinto**, não uma permissão de perfil: depende da **política de retenção e eliminação de dados pessoais aprovada** (D-S1-7), preferindo **anonimização/minimização** dos campos pessoais, preservando o registro operacional e financeiro que a lei exigir manter, com registro auditável do pedido, da decisão e da execução, e sem uso de privilégio de perfil operacional.
- **Risco para a S2 (a registrar, não resolvido aqui):** o aplicativo atual possui a função de exclusão de reserva (`js/core/database.js`, `.delete()` em reservas) e de recriação a partir do log, e a migration existente `20260709140241_grants_authenticated.sql` concede `delete` ao papel autenticado em hóspedes, mesas, reservas, **log de auditoria**, configuração do dia e notificações. O privilégio de exclusão sobre o log contradiz a imutabilidade pretendida (F2.4b) e entra no mesmo registro. Revogar a exclusão exige alterar o aplicativo, o que é **alteração funcional não autorizada**. A migration de ajuste só pode retirar o privilégio quando o aplicativo deixar de depender dele; até lá o privilégio atual consta como **exceção temporária registrada**, com prazo na fase funcional correspondente, nunca como conformidade silenciosa.

### 4.3 Acesso anônimo e o heartbeat (C02)
- **Leitura do estado atual (2026-12-14, via API do GitHub, somente leitura):** o workflow `Supabase Heartbeat` está **`disabled_inactivity`** (desativado por inatividade); as execuções recentes listadas terminam em **falha** (as cinco mais recentes são de setembro de 2026; o `IA_ESTADO.md` registra 21 execuções disponíveis, todas em falha). O arquivo do workflow, na main, escreve e **apaga** registros da tabela de pulso por chamada anônima (a migration existente `20260710120000_heartbeat.sql` concede `select`, `insert` e `delete` ao anônimo nessa tabela), com URL e chave publicável embutidas (a chave publicável não é segredo; o identificador do projeto não é reproduzido neste documento). O workflow **não foi alterado** nem reativado.
- **Contradição resolvida:** o princípio "anônimo sem acesso direto às tabelas" **não** se aplica sem exceção enquanto a cadeia das 20 migrations criar a tabela de pulso aberta ao anônimo. O texto passa a dizer: **anônimo sem acesso a nenhuma tabela, exceto a tabela de pulso, exceção documentada, testada e em revisão; fora do conjunto de dados do negócio.**
- **Tratamento proposto para o novo ambiente (para ratificação, D-S1-6):** (a) o pulso **não é requisito do baseline**; a necessidade nasce do plano de hospedagem do projeto novo (um plano sem pausa por inatividade elimina o requisito), decisão do proprietário no provisionamento; (b) se for mantido, a tabela de pulso fica isolada, **sem dado pessoal**, com **inserção** de formato fixo e **sem leitura nem exclusão pelo anônimo** (a limpeza passa a ser feita no servidor, não por chamada anônima), ou o pulso passa a usar uma credencial dedicada e de menor privilégio guardada como segredo do GitHub, nunca a de um usuário humano; (c) o workflow antigo permanece desativado e aponta para o projeto atual; um workflow novo só é criado com autorização específica na fase de infraestrutura (F6); (d) na S2 a cadeia das 20 migrations é preservada, o teste de privilégios lista a tabela de pulso como a única exceção anônima e qualquer outra falha de acesso anônimo reprova o CI.

## 5. Checklist objetivo de entrada na S2 (revisão 2)
Entrada **na S2** (não implica autorização das fatias; cada fatia exige autorização específica do proprietário):
- [ ] PR #39 auditado e integrado pelo proprietário/ChatGPT (S1 encerrada); 13/13 itens com decisão, justificativa e, nos dez adiados, **fase-limite, responsável e critério de encerramento** (seção 10.1).
- [ ] **D-S1-1 ratificada** (status de recepção e fechamento automático): bloqueia S2.1 e S2.3.
- [ ] **D-S1-4 ratificada** (matriz de acesso revisada, inclusive seção 4.2): bloqueia S2.1 (especificação) e S2.4.
- [ ] D-S1-6 (heartbeat) ratificada ou adiada com fase-limite: bloqueia S2.4, não S2.1/S2.2.
- [ ] D-S1-7 (retenção e eliminação de dados pessoais) com responsável e fase-limite: bloqueia F4/fluxo público; na S2 define o tratamento do privilégio de exclusão (exceção temporária registrada).
- [ ] D-S1-2 e D-S1-3 com fase-limite registrada (não bloqueiam S2.1 a S2.3; bloqueiam o **encerramento** da S2, seção 10.1).
- [ ] EEP preliminar (`docs/S1-EEP-rastreabilidade.md`) com o **protocolo de independência** (seção 5 da EEP) aceito: especificação congelada **antes** da implementação e da captura E2.
- [ ] Checklist de configuração (7.3 da revisão estratégica) aprovado.
- [ ] Baseline 889/860/29 inalterado como referência; nenhum teste removido.
- [ ] Sem dependência de projeto hospedado novo e **sem consulta ao hospedado** (D-S1-5).
- [ ] Autorização expressa por fatia (seção 10), com escopo e critério de saída.

## 6. Decisões do proprietário — **propostas para ratificação** (não são decisões aprovadas)
Nenhuma proposta abaixo foi decidida; elas partem da auditoria e dependem de ratificação expressa do proprietário.

- **D-S1-1 — Status de recepção e no-show automático.** Proposta: manter `aguardando`, `chegou` e `no_show`, padrão `aguardando`. Fechamento automático definido por: **dia operacional da Osteria** (proprietário informa a hora de virada; hoje o aplicativo fecha reservas de datas anteriores), **horário de Brasília** (`America/Sao_Paulo`) com data de corte decidida **no servidor**, **elegibilidade** (status `aguardando`, não cancelada, sem início/fim de mesa, com hóspede, data anterior ao dia operacional corrente), **idempotência** (reexecutar não altera o resultado nem duplica log ou notificação) e **correção auditada** (a gerência reverte `no_show` com motivo e registro antes/depois; nunca automática).
- **D-S1-2 — Notificação de no-show (S1-03 a S1-07).** Proposta: **uma notificação por reserva**, visível à recepção e à gerência, com **resolução registrada** (quem e quando) e **histórico preservado** (resolvida não é apagada). **Nenhuma retenção de valor nem estorno automático.** Se a funcionalidade já existia no hospedado, alinhar o comportamento; se não, tratá-la como requisito novo definido na EEP, não como recriação.
- **D-S1-3 — Vista de pagamentos por dia (S1-08 a S1-12).** Proposta: **preservar os indicadores existentes** e especificar a **nova visão financeira na F10**. Antes de substituir ou remover qualquer contrato, **identificar a dependência do Power BI** (inventário do consumo, F2.3a, e pergunta ao proprietário). Sem recriação na S2 sem essa confirmação.
- **D-S1-4 — Matriz de acesso.** Proposta: a matriz da seção 4 (privilégio mínimo): recepção consulta a **situação** do pagamento sem a informação financeira completa; financeiro **não altera reservas**; Osteria só o operacional necessário; nenhum perfil operacional exclui o histórico definitivamente; consulta de status, dados financeiros, conciliação e estorno **separados** (C06). Pendente: campos que a recepção corrige, escopo por data/unidade, quem decide o estorno, escopo mínimo da F2.4 para a F10 (PEN-19).
- **D-S1-5 — Consultas adicionais ao hospedado: não.** Usar as evidências existentes. Uma consulta pontual só será **proposta** (escopo mínimo, justificativa, texto da consulta) e dependerá de autorização separada **se** uma dependência indispensável permanecer sem solução após D-S1-2 e D-S1-3. O arquivo privado das consultas propostas continua marcado "NÃO EXECUTAR"; nada foi executado.
- **D-S1-6 — Heartbeat e acesso anônimo (novo, C02).** Proposta: seção 4.3 — pulso fora do baseline, decisão no provisionamento (plano de hospedagem); se mantido, inserção de formato fixo, sem leitura/exclusão anônimas e limpeza no servidor; workflow atual intocado e desativado.
- **D-S1-7 — Retenção e eliminação de dados pessoais (novo, C01).** Proposta: o proprietário aprova a política (prazos, anonimização, atendimento a pedido do titular, registro do pedido) antes de qualquer fluxo público e antes da conformidade de exclusão (seção 4.2). Sem política aprovada, nenhuma exclusão física automática ou por perfil.

## 7. Atualização do roadmap (aplicada documentalmente)
Sequência vigente após esta S1 (substitui a anterior onde divergir; registros históricos preservados):
**S0 (encerrada) → S1 → S2 → F4.1 → F4.2 → F5a → provisionamento hospedado → F2.5/F6 → F8/F9 → F10 → F11 → F12 → F13.**
- **F2.5** é gate obrigatório da API pública (F6); F2.0, F2.2, F2.3 e F2.4 viram requisitos do baseline (S2) e do checklist hospedado, conforme a matriz e o checklist.
- **F2.1b.3** reformulada (reconstrução do zero em CI; restauração de backup/PITR antes da F13); **F2.1c** obsoleta; X2/X3 reduzidas à consulta mínima D-S1-5, se necessária.
- **Provisionamento hospedado** só depois de S2, F4.1, F4.2 e F5a validadas localmente, com autorizações específicas e separadas (criação, contratação, aplicação da cadeia).
- RO-13, as 20 migrations, a proteção da main e o histórico de auditorias preservados.
Registro: `IA_ESTADO.md` (§3, §4 e §16), `docs/F4-F7-proposta-motor-transacional.md` (nota no §9) e `docs/F2-plano-seguranca.md` (nota de reformulação).

### 7.1 Pendências afetadas (nenhuma encerrada sem evidência)
| ID | Efeito da S1 |
|---|---|
| PEN-05 | Decisão "incorporar" registrada (S1-01/02); **encerra** somente com a migration de ajuste testada (S2). |
| PEN-04 | Reformulada em D-S1-2; segue aberta. |
| PEN-17 | Reformulada em D-S1-3; segue aberta. |
| PEN-16 | Decisão "substituir" (controle explícito + teste de catálogo); **encerra** quando o teste existir e a verificação no projeto novo for feita. |
| PEN-03 | A EEP preliminar inicia o E2 independente; segue aberta até a captura E2 local. |
| Demais | Inalteradas em relação à revisão estratégica. |

## 8. Limitações
Sem definições, valores padrão, predicados, privilégios e corpos do hospedado; inferências marcadas como tais; a aplicação histórica do status de recepção só tem evidência textual; a funcionalidade dos grupos B e C não está comprovada; a matriz de acesso é proposta e depende de decisões; o escopo de metadados está apenas proposto.

## 9. Ajustes da auditoria independente (C01–C08)
| Ajuste | Tratamento | Onde |
|---|---|---|
| C01 | Exclusão física removida da matriz para todos os perfis; histórico preservado por cancelamento lógico, correção auditada e restauração; eliminação legal de dados pessoais separada (processo excepcional, política D-S1-7); privilégio atual de exclusão registrado como exceção temporária e risco funcional | seções 4 e 4.2 |
| C02 | Estado do workflow lido (desativado por inatividade, execuções em falha, arquivo e migration conferidos); exceção do pulso documentada na regra do anônimo; tratamento proposto sem alterar o workflow | seção 4.3, D-S1-6 |
| C03 | RLS, privilégios, `security_invoker` e papel de BI separados; teste futuro de privilégios efetivos incluindo relações subjacentes | seção 4.1; EEP seção 2 |
| C04 | Protocolo de independência da EEP; S2 separada em especificação, implementação e comparação E2 | EEP seção 5; seção 10 |
| C05 | Tabela dos dez itens adiados com fase-limite, responsável e critério de encerramento; nenhum item crítico omitido para liberar homologação | seção 10.1 |
| C06 | Consulta de status do pagamento, dados financeiros detalhados, conciliação e estorno separados na matriz | seção 4 |
| C07 | Referências ao PR #38 (integrado) e ao PR #39 atualizadas em `IA_ESTADO.md` | `IA_ESTADO.md` |
| C08 | Publicação do commit privado nas duas branches explicada e verificada (a seguir) | seção 9.1 |

### 9.1 C08 — commit privado publicado em duas branches
- **Causa:** ao criar a branch privada da S1 a partir da referência remota da revisão anterior, o `git checkout -B` falhou porque essa referência não existia localmente; o commit foi, então, criado sobre a branch que estava ativa (a da F2.1b.2c) e depois publicado também na branch própria da S1.
- **Natureza:** avanço **fast-forward** apenas; nenhum commit foi removido e não houve force push nem reescrita de histórico.
- **Verificação (2026-12-14, somente leitura, `git ls-remote`, `git fetch` e `git archive` do commit remoto):** as duas branches apontam para `35859aa9504ba682b8df0ca0e26b5c6c4f0c078a`, cujo único pai é `d7a92c7c35b2da2d0b8c567159d72b381cdbf10c` (revisão da F2.1b.2c), preservado como ancestral. A diferença `d7a92c7…` → `35859aa…` contém **somente 4 arquivos adicionados** na pasta nova da S1 (README, itens, consultas propostas marcadas "NÃO EXECUTAR" e manifesto); **nenhum arquivo anterior foi modificado ou removido**. Os 7 manifestos SHA-256 das pastas de revisão (F2.1b.1, F2.1b.2a, correções 2a, replay 2b, reprodução final 2b, F2.1b.2c e S1) foram conferidos com `sha256sum -c` a partir do commit remoto: **0 divergências**; o manifesto da F2.1b.2c segue `fb86e768…` e o da S1, `9030b2c6…`. As demais branches de evidência e a main privada não foram tocadas.
- **Consequência:** o conteúdo da branch da F2.1b.2c passou a incluir a pasta da S1; isso não altera as evidências anteriores, mas essa branch não representa mais só a F2.1b.2c. Nenhuma correção posterior será feita sem autorização.

## 10. Preparação da S2 — divisão incremental (não implementada, não autorizada)
Cada fatia exige **autorização específica** do proprietário, entra por PR draft e deixa checkpoint. Ordem de prioridade; dependências explícitas. Nenhuma fatia consulta o hospedado, executa SQL histórico, altera as 20 migrations existentes (apenas **adiciona** migrations de ajuste), altera o baseline ou toca em F4/F5a.

| Fatia | Objetivo | Entrada | Entrega | Critério de saída | Não faz |
|---|---|---|---|---|---|
| **S2.1 Especificação independente e verificável** | Congelar a EEP (definição verificável por objeto: atributos, tipos, restrições, padrões, privilégios, predicados e o teste que a comprova), a partir de requisitos, código, testes e decisões — **não do catálogo** | D-S1-1, D-S1-4 ratificadas; PR #39 integrado | EEP final versionada com hash; lista de objetos ainda "depende de evidência" resolvida ou adiada com fase-limite | revisão independente aprovada; cada objeto com teste de aceite nomeado | não cria migration, não captura catálogo |
| **S2.2 Reconstrução local com as 20 migrations preservadas** | Reconstruir do zero no harness e rodar os testes existentes, sem alterar nada | S2.1 congelada (ou em paralelo, sem usar o catálogo para especificar) | relatório de aplicação em ordem; lista de **diferenças em relação à EEP congelada**, sem corrigir a EEP | 20/20 migrations aplicam; baseline 889/860/29 preservado | não corrige a EEP com base no catálogo |
| **S2.3 Migrations incrementais de ajuste** | Aplicar apenas deltas aprovados (status de recepção S1-01/02 e o que a EEP exigir) | S2.2; D-S1-1 | migrations novas, nunca reescrevendo as existentes; correção do script que usa `CONFIRMADA` | cada delta com teste que falha antes e passa depois | não incorpora S1-03 a S1-12 sem decisão; não altera funcionalidade |
| **S2.4 RLS e privilégios mínimos** | Aplicar a matriz da seção 4 (RLS explícito, privilégios por papel/coluna, vistas e BI conforme a seção 4.1) e o teste de catálogo "toda tabela pública tem RLS" | S2.3; D-S1-4, D-S1-6 | migrations de privilégios; matriz de negação por papel; teste de privilégios efetivos (inclui relações subjacentes das vistas) | matriz de negação aprovada; a única exceção anônima é a documentada; exceções temporárias (exclusão) registradas | não altera o aplicativo; não revoga exclusão em uso sem adequação funcional autorizada |
| **S2.5 Comparação estrutural E2** | Capturar o catálogo da base reconstruída e **compará-lo** com a EEP **congelada** | S2.1 e S2.4 | relatório de diferenças classificadas (defeito da implementação / emenda da EEP justificada) | zero diferenças não explicadas; emendas da EEP só com justificativa e revisão independente | **não deriva o esperado do catálogo validado** |
| **S2.6 Testes funcionais E3 da base existente** | Provar disponibilidade, posição única, mesas, bloqueios, recepção/no-show, notificações, cortesia, pagamento direto, cancelamento, auditoria e Realtime (matriz da EEP) | S2.4 | testes SQL/harness | testes novos verdes; E3 financeiro/concorrência **fora** (nasce na F4.1/F4.2/F5a) | não implementa estruturas financeiras |
| **S2.7 CI de reconstrução do zero** | Tornar a reconstrução e os testes (S2.2–S2.6) um check de CI | S2.6 | workflow de CI próprio (autorização para workflow à parte) | check verde reproduzível; detector compara identidades | não altera os checks obrigatórios existentes sem autorização |

Salvaguardas: RO-13 e **F2.5 como gate obrigatório da API pública** preservados; proteção da main intacta; a S2 não fecha enquanto os itens da seção 10.1 não estiverem com decisão registrada.

### 10.1 Itens adiados — fase-limite, responsável e critério de encerramento (C05)
Responsável pela decisão: **proprietário**. Responsável pela execução: o agente designado na autorização da fatia. Auditoria: ChatGPT. Os grupos B e C são tratados como **críticos até o proprietário declarar o contrário por escrito**; nenhum será omitido para liberar a homologação.

| Item | Descrição (sanitizada) | Fase-limite | Critério de encerramento |
|---|---|---|---|
| S1-03 | Coluna de instante de no-show em reservas | decisão antes de S2.3; encerramento antes de S2.5 | D-S1-2 ratificada; se incorporada, delta com teste (S2.3); se descartada, registro com justificativa |
| S1-04 | Coluna de tipo, obrigatória, em notificações | idem | idem; valores do tipo definidos na EEP; inserção do app compatível ou ajuste funcional planejado |
| S1-05 | Coluna de instante de resolução em notificações | idem | idem; resolução registrada (quem e quando) |
| S1-06 | Índice único em notificações (possível unicidade por reserva; inferência) | idem | idem; teste de unicidade e idempotência |
| S1-07 | Índice não único em notificações (consulta de pendentes) | idem | idem; definição e uso justificados ou descarte registrado |
| S1-08 | Vista de pagamentos por dia | decisão antes do início da F10; **dependência do Power BI identificada antes do provisionamento hospedado** | D-S1-3 ratificada; consumo do Power BI inventariado (F2.3a); contrato mantido, recriado ou substituído com migração do consumidor |
| S1-09 | Coluna de data da vista (dia) | idem | idem; contrato de data e agrupamento diário testados |
| S1-10 | Coluna de contagem de sinal pago | idem | idem; contagem com teste sintético |
| S1-11 | Coluna de contagem de sinal pendente | idem | idem; contagem com teste sintético |
| S1-12 | Coluna de contagem de pagamento direto | idem | idem; contagem com teste sintético; semântica de cancelamentos e cortesia aprovada |

Se a fase-limite vencer sem decisão, o item **não** é descartado nem presumido: a fase seguinte fica **bloqueada** e o fato é registrado no `IA_ESTADO.md`.

