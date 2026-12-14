# S1 — Definição dos requisitos da nova base de dados

Relatório único da S1 (documental). Base: main `8e2c99d9d5859b55596b30416788d9ae883a4290` (PR #38 integrado; CI pós-merge run 49193410844; baseline 889/860/29). Estratégia C → B aprovada (D1–D6, A01–A07, B01–B05). Sem consulta ao hospedado, SQL histórico executado, migration, replay novo, código funcional ou alteração do baseline. Nomes dos objetos hospedados sem origem local **não** são publicados: os itens usam os identificadores S1-01 a S1-13, mapeados na revisão privada (commit `35859aa9504ba682b8df0ca0e26b5c6c4f0c078a`, pasta `evidencias/revisoes/20261214_S1_requisitos_13_itens_claude/`, manifesto SHA-256 `9030b2c6827f6cb95a7db961c6244d93022f489a1568a4a0f7e5afa7ce6d661a`). O status de recepção já consta do código público e é citado pelo nome.

Companheiro: `docs/S1-EEP-rastreabilidade.md` (especificação preliminar do esquema pretendido e matriz de rastreabilidade).

**Revisão 2 (2026-12-14):** consolida os ajustes C01–C08 da auditoria independente do ChatGPT (seção 9). As propostas de negócio (D-S1-1 a D-S1-7) foram **ratificadas pelo proprietário na revisão 3**. A divisão incremental da S2 está na seção 10; nada dela está implementado nem autorizado.

**Revisão 3 (2026-12-14) — encerramento documental:** registra fielmente as **sete decisões ratificadas pelo proprietário** (D-S1-1 a D-S1-7, seção 6) e incorpora os ajustes finais D01–D05 da auditoria e as garantias adicionais para a S2 (seções 9, 10 e 11). Detalhes operacionais **não** ratificados permanecem listados como indefinidos e **não** são presumidos. Resumo do escopo da S2.1, para autorização posterior, na seção 12. A S2 e suas fatias **não** estão autorizadas.

## 1. Fontes e método
Código (`js/`, `work/`), testes (inclusive `scripts/`), as 20 migrations, documentação e evidências privadas já coletadas (atributos nominais do catálogo hospedado e as 6 entradas do histórico recuperado, lidas como texto). Cada item registra o que **existe** de evidência; onde não há evidência, está dito. Não se inventa definição nem funcionalidade, e nada é descartado só por não aparecer no código.

Resumo das decisões (após a ratificação): **incorporar** 7 (S1-01, S1-02 e, como requisito ratificado pela D-S1-2, S1-03 a S1-07, com os objetos definidos na S2.1 e **sem presumir equivalência** com os objetos hospedados), **substituir** 1 (S1-13) e **adiar** 5 (S1-08 a S1-12, com identificação das dependências do Power BI e decisão sobre os contratos existentes **durante a S2, antes do seu encerramento**). Nenhum item é descartado.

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
- **Decisão (após D-S1-2 ratificada): incorporar o requisito** — **uma notificação por reserva**, para recepção e gerência, com **registro de resolução**, **sem estorno ou retenção automática**. Os objetos (colunas, tipo, índices) são **definidos na S2.1 a partir desse requisito**, não copiados do hospedado. **Indefinido, não presumido:** valores do tipo, texto da notificação, prazo/regra de resolução, instante de no-show em reservas (o log já guarda a ação com horário do servidor), predicado e necessidade do índice de pendentes. Estes devem ser respondidos pelo proprietário antes do congelamento da EEP.
- **Justificativa:** a única evidência é nominal e inferencial; criar objetos sem definição seria inventar requisito, e descartá-los apagaria possível funcionalidade.
- **Testes necessários (se incorporados):** unicidade por reserva, criação do aviso no fechamento, marcação de resolvida, consulta de pendentes, idempotência da rotina, visibilidade por perfil e Realtime.
- **Incertezas:** existência, semântica, valores de `tipo`, valor padrão, predicado e colunas dos índices, e se o gatilho hospedado preenche o tipo.

### Grupo C — Vista de pagamentos por dia e suas 4 colunas (S1-08 a S1-12)
- **Finalidade (inferência):** contagem diária por situação de pagamento (sinal pago, sinal pendente, pagamento direto), espelhando os três valores do campo de pagamento da reserva; possivelmente consumida pelo Power BI.
- **Evidência:** contrato nominal coletado (uma data e três contagens inteiras longas; sem `security_invoker`); o valor "direto" só existe a partir da migration local de 2026-11-05, o que sugere criação posterior; sem uso no código, testes, migrations ou histórico recuperado. Definição da consulta, proprietário, privilégios e consumidores **não coletados**.
- **Dependências:** reservas (campo de pagamento); Power BI (não verificado); F2.3/F10 (painel financeiro).
- **Impacto da ausência:** nenhum no aplicativo; se o Power BI a usa, o relatório correspondente quebra. Desconhecido.
- **Decisão: adiar (D-S1-3 ratificada).** **Preservar os indicadores existentes**; **identificar as dependências do Power BI e decidir sobre os contratos existentes durante a S2, antes do seu encerramento**; os **novos indicadores financeiros são desenvolvidos na F10**. Não substituir por uma vista financeira sem verificar finalidade, contrato, consumidores e requisitos de BI (A06). Se estiver em uso, **recriar** com o contrato de 4 colunas e leitura pelo papel de BI, com a forma de controle de acesso da seção 4.1 e a semântica (cancelamentos, cortesia) confirmada pelo proprietário.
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

| Item | Classificação (conforme as decisões ratificadas) | Bloqueia o início da S2? | Bloqueia o encerramento da S2? | Decisão |
|---|---|---|---|---|
| S1-01, S1-02 | Incorporar | Não (entram na S2.3) | Sim (PEN-05) | D-S1-1 |
| S1-03 a S1-07 | Incorporar como requisito (objetos definidos na S2.1) | Não | Sim (PEN-04) | D-S1-2 |
| S1-08 a S1-12 | Adiar: dependências do Power BI e decisão sobre contratos **durante a S2** | Não | **Sim** (D01) | D-S1-3 |
| S1-13 | Substituir | Não | Sim (PEN-16: teste de catálogo) | — |

## 4. Matriz de acesso (princípios ratificados; detalhes a definir na S2.1; nada implementado)
Princípios (ratificados em D-S1-4, no nível de princípio): **privilégio mínimo; uma unidade operacional inicialmente; separação financeira; proibição de exclusão operacional do histórico**. RLS em toda tabela pública; **anônimo sem acesso a nenhuma tabela** (D-S1-6; não há exceção para o pulso na base homologada); servidor da API em papel próprio nunca exposto ao cliente; separação das interfaces pública e administrativa (**F2.5 permanece gate obrigatório da API pública**); nenhum dado pessoal para BI. Operações derivadas das funções existentes do aplicativo. **Recepção** vê a situação do pagamento sem acessar a informação financeira completa; **financeiro não altera reservas**; **Osteria** acessa só o necessário à operação.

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

**Detalhes de D-S1-4 ainda indefinidos (não presumidos; o proprietário os responde antes do congelamento da EEP):** quais campos a recepção corrige; se o financeiro vê o nome do cliente; se a Osteria edita observações; escopo por data (a unidade é única inicialmente); se há perfil só de leitura; quem decide o estorno; escopo mínimo da F2.4 para a F10 (PEN-19). As células da matriz que dependem desses detalhes valem como **proposta**; as demais refletem os princípios ratificados.

### 4.1 Camadas de controle de acesso (C03)
Quatro camadas **distintas**, nenhuma substitui as outras:
1. **RLS por tabela:** limita as linhas que um papel enxerga ou altera. Toda tabela pública a habilita e declara as políticas na própria migration.
2. **Privilégios (GRANT/REVOKE):** limitam operações e colunas por papel em cada relação (tabela, vista, função). Sem privilégio, a RLS nem chega a ser avaliada; com privilégio excessivo, a RLS é a única barreira. Menor privilégio por papel e por coluna sensível.
3. **Vistas e `security_invoker`:** uma vista sem `security_invoker` executa com os privilégios do **proprietário** da vista e pode contornar a RLS das tabelas subjacentes; com `security_invoker` executa com os do **chamador**, e a RLS e os privilégios da tabela subjacente passam a valer. **Isoladamente, nenhuma das duas formas elimina vazamento:** o conjunto de colunas da vista, os privilégios sobre a própria vista e as políticas das tabelas subjacentes decidem o que sai. O recurso `security_invoker` depende da versão do PostgreSQL (15 ou superior); confirmar a versão do harness local e do projeto novo antes de depender dele.
4. **Acesso dedicado ao BI:** papel próprio, somente leitura, com privilégio apenas sobre vistas agregadas aprovadas, sem dados pessoais e sem privilégio direto sobre tabelas-base. Se a vista usar `security_invoker`, o papel precisaria de privilégio nas tabelas subjacentes, o que conflita com "sem acesso às tabelas"; se não usar, a proteção passa a ser a lista de colunas e a propriedade da vista. A escolha é feita na S2 (fatia de RLS e privilégios) com o inventário do consumo (F2.3a), e não presumida aqui.

**Esclarecimento (D04):** habilitar RLS numa tabela **não** torna segura uma vista que a consulta; a segurança da vista é definida pelo conjunto de colunas, pelos privilégios sobre a própria vista, pelo proprietário e pelo uso (ou não) de `security_invoker`, e pelos privilégios e políticas das **relações subjacentes**. `security_invoker` **não** é imposto indiscriminadamente: a escolha é por vista, na S2.4, justificada e testada.

**Teste futuro dos privilégios efetivos (não implementado):** para cada papel (anônimo, autenticado por perfil, BI, servidor), executar no harness consultas reais de negação e permissão sobre cada tabela, vista e função, **e** verificar as relações subjacentes das vistas (`has_table_privilege`, `has_column_privilege`, execução efetiva sob o papel); comprovar que o papel de BI não alcança dados pessoais por nenhuma via e que o resultado independe de a vista usar `security_invoker`.

### 4.2 Histórico de reservas, exclusão e eliminação legal (C01)
- **Preservar o histórico das reservas reais futuras:** o fluxo operacional usa **cancelamento lógico** (data/instante de cancelamento), **correção auditada** (motivo, usuário, antes/depois) e **restauração**. Não há exclusão física operacional por nenhum perfil, nem pela gerência.
- **Eliminação legalmente necessária de dados pessoais** (pedido do titular, obrigação legal) é um **processo excepcional distinto**, não uma permissão de perfil: depende da **política de retenção e eliminação de dados pessoais aprovada** (D-S1-7), preferindo **anonimização/minimização** dos campos pessoais, preservando o registro operacional e financeiro que a lei exigir manter, com registro auditável do pedido, da decisão e da execução, e sem uso de privilégio de perfil operacional.
- **Privilégios excessivos de exclusão (D02):** o aplicativo atual possui a função de exclusão de reserva (`js/core/database.js`, `.delete()` em reservas) e de recriação a partir do log, e a migration existente `20260709140241_grants_authenticated.sql` concede `delete` ao papel autenticado em hóspedes, mesas, reservas, configuração do dia e notificações. **Correção editorial (S2.1):** para o **log de auditoria**, a migration posterior `20261103120000_log_auditoria.sql` já **revoga `update` e `delete`** do papel autenticado e do anônimo; o risco remanescente sobre o log é a função privilegiada de limpeza de logs antigos (`limpar_logs_antigos`), executável pelo papel autenticado e **não usada pelo aplicativo**, cujo `EXECUTE` deve ser revogado. **A remoção desses privilégios é obrigatória antes da homologação definitiva da S2**, por migration incremental (as migrations históricas ficam preservadas). **O log deve ficar protegido contra exclusão e alteração indevidas** (inserção só pelo servidor, F2.4b). Se retirar a exclusão exigir adequar o aplicativo, planeja-se na **S2.4** uma **adequação funcional restrita, com autorização separada** (substituir a exclusão física por cancelamento lógico e correções auditadas); essa adequação **não** está autorizada agora. Uma exceção temporária durante a S2 só vale como registro com prazo; **não constitui conformidade definitiva** e **não pode ser transportada, silenciosamente, para o novo ambiente hospedado** (seção 11).

### 4.3 Acesso anônimo e o heartbeat (C02, D03; D-S1-6 ratificada)
- **Leitura do estado atual (2026-12-14, via API do GitHub, somente leitura):** o workflow `Supabase Heartbeat` está **`disabled_inactivity`**; as execuções recentes listadas terminam em **falha** (as cinco mais recentes são de setembro de 2026; o `IA_ESTADO.md` registra 21 execuções disponíveis, todas em falha). O arquivo do workflow escreve e **apaga** registros da tabela de pulso por chamada anônima (a migration existente `20260710120000_heartbeat.sql` concede `select`, `insert` e `delete` ao anônimo nessa tabela), com URL e chave publicável embutidas (o identificador do projeto não é reproduzido aqui).
- **Decisão ratificada (D-S1-6):** **não manter acesso anônimo à tabela de pulso na nova base homologada.** A **necessidade do serviço** de pulso é avaliada no **provisionamento** (o plano de hospedagem pode eliminá-la).
- **Ajuste D03:** o acesso anônimo ao pulso **deve ser removido antes da homologação da S2**, por **migration incremental** (a migration histórica do pulso permanece intacta, e a cadeia das 20 migrations é preservada). O workflow antigo **não é reativado nem modificado**; um mecanismo novo, se necessário, é definido no provisionamento, com autorização específica. O teste de privilégios (S2.4) não admite nenhuma exceção anônima.
- **Não ratificado/indefinido:** o desenho do mecanismo de pulso, se vier a ser necessário.

## 5. Checklist objetivo de entrada na S2 (revisão 3)
Entrada **na S2** (não implica autorização das fatias; cada fatia exige autorização específica do proprietário):
- [x] PR #39 integrado pelo ChatGPT, com autorização do proprietário (S1 encerrada; main `2fb15ec1a47955bcf01f0783ab2e4bc1ab76e3a6`; ver `docs/S2.1-relatorio.md`).
- [x] **D-S1-1 a D-S1-7 ratificadas** (seção 6), com os detalhes indefinidos listados; os que a EEP exige são respondidos **antes do congelamento da S2.1** (seção 12).
- [ ] Classificação dos 13 itens conforme as decisões ratificadas (seção 3) e fase-limite, responsável e critério de encerramento dos itens adiados (seção 10.1).
- [ ] EEP preliminar (`docs/S1-EEP-rastreabilidade.md`) com o **protocolo de independência** (seção 5 da EEP) aceito: especificação congelada **antes** da implementação e da captura E2, revisão por hash.
- [ ] Checklist de configuração (7.3 da revisão estratégica) aprovado.
- [ ] Baseline 889/860/29 inalterado como referência; nenhum teste removido.
- [ ] Sem projeto hospedado novo e **sem consulta ao hospedado** (D-S1-5).
- [ ] **Registro de exceções temporárias** de segurança aberto, vazio e com a regra de que nenhuma exceção é transportada silenciosamente ao ambiente hospedado (seção 11).
- [ ] Autorização expressa por fatia (seção 10), com escopo e critério de saída.

## 6. Decisões ratificadas pelo proprietário (2026-12-14)
**Nota (S2.1):** vários detalhes listados como indefinidos foram resolvidos pelas decisões complementares S2-D01 a S2-D10 (`docs/S2.1-relatorio.md`, seção 2); permanecem indefinidos os itens E-01 a E-09 de `docs/S2.1-EEP.md` (seção 10).
Registro fiel do que o proprietário ratificou. **Detalhes operacionais não mencionados abaixo continuam indefinidos e não são presumidos.**

| Decisão | Ratificado | Indefinido / não presumido |
|---|---|---|
| **D-S1-1** | Valores `aguardando`, `chegou` e `no_show` (padrão `aguardando`). **Fechamento automático à meia-noite, horário de Brasília (`America/Sao_Paulo`)**, com **correção auditada pela gerência**. | Elegibilidade exata (hoje: sem cancelamento, sem mesa iniciada, com hóspede), forma de execução (servidor/rotina), registro de log e notificação por fechamento; a S2.1 propõe a partir do comportamento atual e o proprietário confirma. A garantia de idempotência e a concorrência com a chegada são requisitos de planejamento (seção 11). |
| **D-S1-2** | **Uma notificação por reserva**, para **recepção e gerência**, com **registro de resolução**. **Sem estorno ou retenção automática.** | Valores do tipo, texto, regra/prazo de resolução, instante de no-show em reservas, índice de pendentes. |
| **D-S1-3** | **Preservar os indicadores existentes.** Verificar as dependências do Power BI **durante a S2** (antes do seu encerramento) e decidir sobre os contratos existentes. **Novos indicadores financeiros na F10.** | Semântica da vista de pagamentos (cancelamentos, cortesia, sinal) e se o Power BI a usa. |
| **D-S1-4** | **Privilégio mínimo; uma unidade operacional inicialmente; separação financeira; proibição de exclusão operacional do histórico.** | Campos corrigíveis pela recepção, nome do cliente para o financeiro, observações da Osteria, escopo por data, perfil só de leitura, quem decide estorno, escopo mínimo da F2.4 para a F10. |
| **D-S1-5** | **Sem consultas adicionais ao Supabase hospedado** sem autorização específica. | Qualquer consulta pontual só será proposta (escopo mínimo, justificativa, texto) se uma dependência indispensável persistir. O arquivo privado "NÃO EXECUTAR" permanece sem execução. |
| **D-S1-6** | **Sem acesso anônimo à tabela de pulso na nova base homologada.** Necessidade do serviço avaliada no provisionamento. | Mecanismo de pulso, se necessário. |
| **D-S1-7** | **Preservar o histórico operacional.** Política de **retenção e anonimização** de dados pessoais definida **antes da F4**, observando obrigações legais. | Prazos, critérios de anonimização, tratamento de pedidos de titulares, registro dos pedidos. |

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
| PEN-04 | D-S1-2 ratificada (uma notificação por reserva, resolução registrada); **encerra** quando os objetos forem definidos na S2.1, implementados e testados. |
| PEN-17 | D-S1-3 ratificada; **encerra** com a identificação das dependências do Power BI e a decisão sobre os contratos existentes durante a S2, antes do seu encerramento. |
| PEN-16 | Decisão "substituir" (controle explícito + teste de catálogo); **encerra** quando o teste existir e a verificação no projeto novo for feita. |
| PEN-03 | A EEP preliminar inicia o E2 independente; segue aberta até a captura E2 local. |
| Demais | Inalteradas em relação à revisão estratégica. |

## 8. Limitações
Sem definições, valores padrão, predicados, privilégios e corpos do hospedado; inferências marcadas como tais; a aplicação histórica do status de recepção só tem evidência textual; a funcionalidade dos grupos B e C não está comprovada; a matriz de acesso (seção 4) fixa princípios ratificados e, em seus detalhes, foi consolidada na S2.1 (`docs/S2.1-EEP.md` seção 8); o escopo de metadados (D-S1-5) está apenas proposto e **não** foi executado.

## 9. Ajustes da auditoria independente (C01–C08 e D01–D05)
| Ajuste | Tratamento | Onde |
|---|---|---|
| C01 | Exclusão física removida da matriz para todos os perfis; histórico por cancelamento lógico, correção auditada e restauração; eliminação legal de dados pessoais como processo excepcional | seções 4 e 4.2 |
| C02 | Estado do workflow lido (desativado por inatividade, execuções em falha; migration e arquivo conferidos); workflow não alterado | seção 4.3 |
| C03 | RLS, privilégios, vistas e papel de BI separados; teste futuro de privilégios efetivos incluindo relações subjacentes | seção 4.1; EEP seção 2 |
| C04 | Protocolo de independência da EEP; S2 separada em especificação, implementação e comparação E2 | EEP seção 5; seção 10 |
| C05 | Itens adiados/incorporados com fase-limite, responsável e critério de encerramento | seção 10.1 |
| C06 | Status do pagamento, dados financeiros, conciliação e estorno separados | seção 4 |
| C07 | Referências aos PRs #38 e #39 atualizadas | `IA_ESTADO.md` |
| C08 | Commit privado publicado em duas branches: explicado e verificado | seção 9.1 |
| **D01** | Prazo do Power BI harmonizado: dependências identificadas e decisão sobre os contratos existentes **durante a S2, antes do seu encerramento**; novos indicadores financeiros na F10 | seções 2 (grupo C), 3, 6, 10, 10.1; EEP |
| **D02** | Remoção dos privilégios de exclusão **obrigatória antes da homologação definitiva da S2**; adequação funcional restrita planejada na S2.4 com autorização separada; log protegido; exceção temporária não é conformidade definitiva | seções 4.2, 10, 11 |
| **D03** | Acesso anônimo ao pulso removido antes da homologação da S2, por migration incremental; histórico e workflow antigo preservados | seção 4.3, 10 |
| **D04** | Referências residuais corrigidas (RLS de tabela ≠ segurança de vista); privilégios efetivos, relações subjacentes e papel de BI definidos; `security_invoker` **não** imposto indiscriminadamente | seção 4.1; EEP; nota na revisão estratégica |
| **D05** | Descrição do PR #39 atualizada com as sete decisões, C01–C08 e D01–D05 | PR #39 |

### 9.1 C08 — commit privado publicado em duas branches
- **Causa:** ao criar a branch privada da S1 a partir da referência remota da revisão anterior, o `git checkout -B` falhou porque essa referência não existia localmente; o commit foi criado sobre a branch ativa (a da F2.1b.2c) e depois publicado também na branch própria da S1.
- **Natureza:** avanço **fast-forward** apenas; nenhum commit removido; sem force push nem reescrita de histórico.
- **Verificação (2026-12-14, somente leitura):** as duas branches apontam para `35859aa9504ba682b8df0ca0e26b5c6c4f0c078a`, cujo único pai é `d7a92c7c35b2da2d0b8c567159d72b381cdbf10c`, preservado como ancestral. A diferença entre eles contém **somente 4 arquivos adicionados** na pasta da S1; nada anterior foi modificado ou removido. Os 7 manifestos SHA-256 foram conferidos com `sha256sum -c` a partir do commit remoto: **0 divergências** (F2.1b.2c `fb86e768…`; S1 `9030b2c6…`). As demais branches e a main privada não foram tocadas. Nenhuma correção posterior sem autorização.

## 10. Preparação da S2 — divisão incremental (não implementada, não autorizada)
Cada fatia exige **autorização específica** do proprietário, entra por PR draft e deixa checkpoint. Nenhuma fatia consulta o hospedado, executa SQL histórico, altera as 20 migrations existentes (só **adiciona** migrations de ajuste), altera o baseline ou toca em F4/F5a. **Condições de encerramento da S2 (D01–D03):** (i) privilégios excessivos de exclusão removidos e log protegido; (ii) acesso anônimo ao pulso removido; (iii) dependências do Power BI identificadas e decisão sobre os contratos existentes registrada; (iv) nenhuma exceção temporária aberta (seção 11).

| Fatia | Entrada | Entrega | Critério de saída | Não faz |
|---|---|---|---|---|
| **S2.1 Especificação independente e verificável** | PR #39 integrado; autorização da S2.1; respostas do proprietário aos detalhes da seção 12 | EEP final por objeto (definição verificável + teste de aceite), congelada com hash, a partir de requisitos, código, testes e decisões — **não do catálogo** | revisão independente aprovada; todo objeto com teste de aceite nomeado; hash registrado | não cria migration, não captura catálogo |
| **S2.2 Reconstrução local com as 20 migrations preservadas** | S2.1 congelada | reconstrução do zero no harness e execução dos testes existentes; lista de **diferenças em relação à EEP congelada**, sem corrigir a EEP | 20/20 migrations aplicam; baseline 889/860/29 preservado | não altera migrations; não usa o catálogo para especificar |
| **S2.3 Migrations incrementais de ajuste** | S2.2 | deltas: status de recepção (S1-01/02), objetos da notificação de no-show (S1-03 a S1-07 conforme a EEP), fechamento automático à meia-noite de Brasília idempotente; correção do script que usa `CONFIRMADA` | cada delta com teste que falha antes e passa depois | não reescreve migrations existentes; não altera funcionalidade do aplicativo |
| **S2.4 RLS e privilégios mínimos** | S2.3; matriz detalhada na S2.1 | migrations de privilégios (**remoção dos privilégios de exclusão e proteção do log; remoção do acesso anônimo ao pulso**); papel de BI e vistas conforme 4.1; teste de catálogo "toda tabela pública tem RLS"; teste de privilégios efetivos (inclui relações subjacentes); **inventário das dependências do Power BI e decisão sobre os contratos existentes (D01)**; se necessário, **plano da adequação funcional restrita** (exclusão física → cancelamento lógico e correção auditada) | matriz de negação aprovada; zero exceções anônimas; zero exclusão operacional; exceções temporárias vazias ou com prazo vencendo antes da homologação | não altera o aplicativo **sem autorização separada** da adequação funcional; não impõe `security_invoker` indiscriminadamente |
| **S2.5 Comparação estrutural E2** | S2.1 e S2.4 | captura do catálogo reconstruído e comparação com a EEP **congelada**; diferenças classificadas (defeito / emenda justificada) | zero diferenças não explicadas; emendas só com justificativa e revisão independente | **não deriva o esperado do catálogo validado** |
| **S2.6 Testes funcionais E3 da base existente** | S2.4 | testes SQL/harness da matriz da EEP, incluindo **concorrência das reservas existentes**, idempotência do fechamento de no-show, concorrência chegada × fechamento, unicidade da notificação e resolução sem efeito financeiro | testes novos verdes; E3 financeiro/concorrência financeira **fora** (F4.1, F4.2, F5a) | não implementa estruturas financeiras |
| **S2.7 CI de reconstrução do zero** | S2.6 | check de CI que reconstrói e testa (autorização de workflow à parte) | check verde reproduzível; detector compara identidades | não altera os checks obrigatórios existentes sem autorização |

Salvaguardas: RO-13 e **F2.5 como gate obrigatório da API pública** preservados; proteção da main intacta; a S2 não encerra enquanto as condições (i)–(iv) e os itens da seção 10.1 não estiverem satisfeitos.

### 10.1 Classificação com fase-limite, responsável e critério de encerramento (C05, D01)
Responsável pela decisão: **proprietário**. Execução: o agente designado na autorização da fatia. Auditoria: ChatGPT. Nenhum item crítico é omitido para liberar a homologação; fase-limite vencida **bloqueia** a fase seguinte e é registrada no `IA_ESTADO.md`.

| Item | Descrição (sanitizada) | Classificação | Fase-limite | Critério de encerramento |
|---|---|---|---|---|
| S1-03 | Coluna de instante de no-show em reservas | Incorporar como requisito | definição na S2.1; implementação na S2.3 | existe necessidade justificada (o log já registra horário do servidor) ou descarte registrado; delta testado se mantida |
| S1-04 | Coluna de tipo, obrigatória, em notificações | Incorporar como requisito | S2.1 / S2.3 | valores do tipo definidos na EEP; inserção compatível com o aplicativo ou ajuste funcional planejado |
| S1-05 | Coluna de instante de resolução em notificações | Incorporar como requisito | S2.1 / S2.3 | resolução registrada (quem e quando) e **sem efeito financeiro** |
| S1-06 | Índice único em notificações (uma por reserva) | Incorporar como requisito | S2.1 / S2.3 | teste de unicidade e de idempotência |
| S1-07 | Índice não único em notificações (consulta de pendentes) | Incorporar se justificado | S2.1 / S2.3 | definição e uso justificados na EEP, ou descarte registrado |
| S1-08 | Vista de pagamentos por dia | Adiar (D-S1-3) | **durante a S2, antes do encerramento** | dependência do Power BI identificada; contrato mantido, recriado ou substituído com migração do consumidor, por decisão registrada |
| S1-09 | Coluna de data da vista (dia) | idem | idem | contrato de data e agrupamento diário testados |
| S1-10 | Coluna de contagem de sinal pago | idem | idem | contagem com teste sintético |
| S1-11 | Coluna de contagem de sinal pendente | idem | idem | contagem com teste sintético |
| S1-12 | Coluna de contagem de pagamento direto | idem | idem | contagem com teste sintético; semântica de cancelamentos e cortesia aprovada |

## 11. Garantias adicionais para a S2 (requisitos de planejamento; nada implementado)
1. **Concorrência das reservas existentes** testada na S2.6; os testes de **concorrência financeira** permanecem nas F4.1, F4.2 e F5a.
2. **Idempotência do fechamento automático de no-show:** reexecutar não altera o resultado nem duplica log ou notificação (S2.3/S2.6).
3. **Concorrência entre a chegada do cliente e o fechamento automático:** o resultado final é determinístico e auditado; uma chegada registrada antes do fechamento nunca vira `no_show` (S2.6).
4. **Unicidade da notificação de no-show** por reserva, sob concorrência (S2.3/S2.6).
5. **A resolução de notificações não provoca operações financeiras** (nenhum gatilho, função ou privilégio liga resolução a pagamento, retenção ou estorno; teste de negação na S2.4/S2.6).
6. **Independência da EEP e revisão por hash:** especificação congelada antes da implementação; emendas só com justificativa e revisão independente (EEP seção 5).
7. **Exceções temporárias de segurança não são transportadas silenciosamente para o ambiente hospedado:** existe um **registro de exceções temporárias** (descrição, motivo, prazo, responsável) mantido em cada fatia; o checklist de provisionamento hospedado **bloqueia** se houver exceção aberta, e a lista é conferida e citada explicitamente antes de qualquer aplicação da cadeia ao hospedado.
8. Dados de teste ≠ dados pessoais ≠ dados operacionais; nenhum dado pessoal em artefatos públicos.

## 12. Resumo do escopo da S2.1, para autorização posterior
**Objetivo:** produzir e congelar a especificação independente e verificável do esquema pretendido (EEP final), sem implementar nada.
**Inclui:** (a) coletar do proprietário os detalhes indefinidos da seção 6 que a especificação exige; (b) definir, por objeto, atributos, tipos, restrições, padrões, privilégios, predicados e o **teste de aceite**, a partir de requisitos, código, testes, migrations existentes como decisões documentadas e decisões ratificadas; (c) especificar status de recepção, fechamento automático à meia-noite de Brasília, notificação única por reserva com resolução, matriz de privilégios mínimos (unidade única), proteção do log, remoção da exclusão operacional e do acesso anônimo ao pulso, papel e contrato de BI; (d) registrar o **registro de exceções temporárias** vazio e as condições de encerramento (seção 10); (e) congelar a EEP com hash e submeter à revisão independente.
**Não inclui:** migrations, código, alteração de workflows ou do aplicativo, captura de catálogo, consulta ao hospedado, SQL histórico, reconstrução, F4/F5a, Mercado Pago.
**Entrada:** PR #39 integrado; autorização expressa da S2.1.
**Critério de saída:** EEP congelada com hash; todo objeto com definição e teste de aceite; pendências restantes com fase-limite; revisão independente aprovada.
**Responsável proposto:** a definir na autorização (Claude ou Codex), com auditoria do ChatGPT e ratificação do proprietário.
