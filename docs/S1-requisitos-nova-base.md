# S1 — Definição dos requisitos da nova base de dados

Relatório único da S1 (documental). Base: main `8e2c99d9d5859b55596b30416788d9ae883a4290` (PR #38 integrado; CI pós-merge run 49193410844; baseline 889/860/29). Estratégia C → B aprovada (D1–D6, A01–A07, B01–B05). Sem consulta ao hospedado, SQL histórico executado, migration, replay novo, código funcional ou alteração do baseline. Nomes dos objetos hospedados sem origem local **não** são publicados: os itens usam os identificadores S1-01 a S1-13, mapeados na revisão privada (commit `35859aa9504ba682b8df0ca0e26b5c6c4f0c078a`, pasta `evidencias/revisoes/20261214_S1_requisitos_13_itens_claude/`, manifesto SHA-256 `9030b2c6827f6cb95a7db961c6244d93022f489a1568a4a0f7e5afa7ce6d661a`). O status de recepção já consta do código público e é citado pelo nome.

Companheiro: `docs/S1-EEP-rastreabilidade.md` (especificação preliminar do esquema pretendido e matriz de rastreabilidade).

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
- **Decisão: adiar.** Não substituir por uma vista financeira sem verificar finalidade, contrato, consumidores e requisitos de BI (A06). Decisão D-S1-3. Se estiver em uso, **recriar** com o contrato de 4 colunas, `security_invoker` e leitura pelo papel de BI, com a semântica (cancelamentos, cortesia) confirmada pelo proprietário.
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

| Item | Decisão | Bloqueia a S2? | Depende de |
|---|---|---|---|
| S1-01, S1-02 | Incorporar | Não (entra na S2) | D-S1-1 (valores e padrão) |
| S1-03 a S1-07 | Adiar | Não | D-S1-2 |
| S1-08 a S1-12 | Adiar | Não | D-S1-3 |
| S1-13 | Substituir | Não | — |

## 4. Matriz de acesso proposta (para aprovação; nada implementado)
Princípios: privilégio mínimo, RLS em toda tabela pública, anônimo sem acesso direto às tabelas, servidor da API em papel próprio nunca exposto ao cliente, separação das interfaces pública e administrativa (**F2.5 permanece gate obrigatório da API pública**), nenhum dado pessoal para BI. Operações derivadas das funções existentes do aplicativo.

| Domínio / operação | Recepção | Osteria | Financeiro | Gerência | BI | Servidor da API |
|---|---|---|---|---|---|---|
| Reservas: ler grade/dia | sim | sim | resumo | sim | agregado | para revalidação |
| Reservas: criar/editar/mover/transferir mesa | sim | não | não | sim | não | criar após pagamento verificado |
| Reservas: cancelar / desfazer cancelamento | sim | não | não | sim | não | não |
| Reservas: excluir/recriar a partir do log | não | não | não | sim | não | não |
| Status de recepção (chegou, no-show) e rotina de no-show | sim | não | não | sim | não | rotina |
| Mesa: início/fim do cronômetro, mesa atribuída | ler | **sim** | não | sim | não | não |
| Bloqueios e linhas extras do dia (config. do dia) | ler | ler | não | **sim** | não | ler |
| Configuração do sistema | não | não | não | **sim** | não | ler |
| Log de auditoria: ler | restrito | não | não | sim | agregado | inserir (eventos gerados no servidor) |
| Log de auditoria: inserir direto pelo cliente | **não** (F2.4b) | não | não | não | não | sim |
| Notificações: ler/marcar lida | sim | sim | não | sim | não | inserir |
| Dados do hóspede (nome, telefone, apto) | mínimo necessário | mínimo (nome na grade) | mínimo para conciliar | sim | **nunca** | gravar |
| Intenção, pagamento, avisos do provedor, conciliação (F4) | não | não | **ler e tratar** | ler | agregado sem pessoais | gravar |
| Vistas de BI | não | não | não | sim | **ler** | não |

Decisões abertas (D-S1-4): se o financeiro vê o nome do cliente; se a Osteria edita observações; escopo por data/unidade; se há um perfil só de leitura. O modelo final é a F2.4a; o papel de BI depende do inventário do consumo (F2.3a).

## 5. Checklist objetivo de entrada na S2
- [ ] S1 encerrada: 13/13 itens com decisão e justificativa; os adiados têm decisão do proprietário nomeada e prazo (não bloqueiam a S2).
- [ ] D-S1-1 respondida (valores e padrão do status de recepção).
- [ ] EEP preliminar (`docs/S1-EEP-rastreabilidade.md`) revisada de forma independente; linhas "dependem de decisão/evidência" listadas.
- [ ] Matriz de acesso (seção 4) aprovada ou com decisões D-S1-4 registradas.
- [ ] Checklist de configuração (7.3 da revisão estratégica) aprovado.
- [ ] Baseline 889/860/29 inalterado como referência; nenhum teste removido.
- [ ] Autorização expressa da S2 pelo proprietário, com escopo: deltas (status de recepção e o que mais for aprovado), privilégios/RLS explícitos, captura E2 contra a EEP, CI de reconstrução do zero, E3 da base existente.
- [ ] Sem dependência de projeto hospedado novo (D3) e sem consulta ao hospedado, salvo autorização específica da consulta proposta.

## 6. Decisões necessárias do proprietário
- **D-S1-1:** confirmar os valores do status de recepção (`aguardando`, `chegou`, `no_show`), o padrão `aguardando` e que o fechamento automático do no-show continua como hoje.
- **D-S1-2:** a notificação de no-show (S1-03 a S1-07) existiu ou é desejada? Se sim, descrever o comportamento (quem vê, quando resolve, uma por reserva?) ou autorizar a consulta de metadados.
- **D-S1-3:** o Power BI usa a vista de pagamentos por dia? Qual a semântica (cancelamentos, cortesia, sinal)?
- **D-S1-4:** matriz de acesso (seção 4) e o escopo por data/unidade; escopo mínimo da F2.4 para a F10 (PEN-19).
- **D-S1-5 (somente se D-S1-2 ou D-S1-3 não puderem ser respondidas):** autorizar **uma** rodada de consultas somente de metadados. **Escopo mínimo proposto, não executado:** valores padrão e geração de 4 colunas; definição de 2 índices e 1 restrição; definição, proprietário e privilégios de 1 vista (sem ler linhas); corpo, proprietário e execução de 1 função de evento e do gatilho de evento associado; corpo da função do gatilho de nova reserva (para saber se preenche o tipo). Transação somente leitura, sem SELECT em tabelas de dados, sem contagens, sem segredos. Justificativa: são as únicas dúvidas concretas que código, testes, migrations, documentação e evidências privadas não resolvem. As consultas estão na revisão privada (arquivo marcado "NÃO EXECUTAR").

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
