# Revisão estratégica — banco de dados descartável (proposta para auditoria independente)

Documento **somente de proposta**, sem efeito normativo. Revisão 2 (2026-12-14): incorpora as decisões D1–D6 e os ajustes A01–A07 da auditoria independente do PR #38 (head auditado `a282255815fd10eb080e688cd7ce86d58d6de3c2`). Base: main `6838d5c190b3906a291f990e3cad1a4e6caf45e9` (PR #37 integrado; baseline de referência 889 testes / 860 aprovados / 29 falhas conhecidas, preservado). Nada aqui altera o roadmap vigente, autoriza fase, migration, consulta ao hospedado, criação ou exclusão de projeto, reset, deploy ou merge. Sem nomes de objetos privados nem identificadores do ambiente hospedado.

## 0. Premissa nova e o que ela muda (e não muda)

**Declaração do proprietário (2026-12-14):** o sistema está em desenvolvimento, não atende reservas reais e os dados atuais do banco são de teste.

| Muda | Não muda |
|---|---|
| Não é preciso preservar registros nem o *estado* do projeto hospedado atual. | Todos os **requisitos** estruturais e funcionais (grade, bloqueios, cronômetro, log, cortesia, pagamento direto, BI, notificações, recepção/no-show). |
| Alinhar o histórico hospedado (F2.1c) e restaurar o hospedado (F2.1b.3) perdem o propósito original. | RO-13 (sem reserva temporária, pagamento verificado no servidor, revalidação transacional), F5a, F6, F8/F9, F10, F2.5 como gate da API pública. |
| A coleta ampla de metadados (X2/X3) deixa de ser *pré-requisito de equivalência*. | Critérios de segurança, privacidade, concorrência e integridade financeira; reprodutibilidade integral antes da ativação comercial. |
| A "fonte de verdade" pode ser definida pelo repositório, não pelo hospedado. | A preservação do histórico de reservas **reais futuras**. |

Ressalva obrigatória: descartar dados fictícios **não** autoriza descartar objetos só porque faltam nas migrations locais (seção 3.4). **Alcance da declaração do proprietário:** ela afirma que **não há reservas operacionais reais** e que **não há necessidade de preservar os registros de teste**; ela **não** comprova a inexistência de dados pessoais reais, que podem ter sido digitados em testes (seção 7.1). O relatório F2.1b.1 já classificou como provável dado pessoal a cópia de backup existente no hospedado; **esse risco permanece até tratamento e descarte seguros, devidamente comprovados** (não presumidos).

## 1. Auditoria do trabalho existente

Fontes revisadas: `AGENTS.md`, `CLAUDE.md`, `IA_ESTADO.md`, `productlog.md`, `docs/F2-plano-seguranca.md`, `docs/F2.1a`, `docs/F2.1b.1`, `docs/F2.1b.2`, `docs/F2.1b.2c`, `docs/RO-13`, `docs/F4-F7` (§9 roadmap vigente), checkpoints e o inventário de código (`.from()` e `.rpc()` do aplicativo). Não há pasta de ADRs: as decisões estão em `productlog.md`, nas propostas e no painel. Não há `supabase/config.toml`: a configuração de Auth, Realtime e extensões **não está versionada**.

| Etapa | Estado | Continua necessária? | Condicionada à preservação do hospedado? |
|---|---|---|---|
| F0.1/F0.2/F0.2B | Concluídas | Sim (histórico e riscos conhecidos) | Não |
| F1.x (CI, baseline 889/860/29, detector) | Concluídas | **Sim, sem alteração** | Não |
| F2.0 (verificar Auth) | Pendente | Sim, **no projeto que for usar** | Parcial: no projeto antigo perde valor se for descartado |
| F2.1a inventário e F2.1b.1 coleta | Concluídas | Sim (fonte de requisitos) | Não |
| F2.1b.2/2a/X6/2b/2c (replay, pareamento, reconciliação E1) | Concluídas | Sim: o replay das 20 migrations e a ferramenta valem para provar reconstrução | A reconciliação com o hospedado perde peso |
| F2.1b.2 pareamento textual L1/L2 com o histórico hospedado | Concluído parcialmente | Não como pré-requisito | **Sim** |
| X2 (definições do hospedado), X3 (backup) | Adiadas (D7) | Reduzidas (seção 4) | **Sim** |
| F2.1b.3 (ensaio de recuperação) | Não iniciada | Reformulada (seção 4) | Parcialmente |
| F2.1c (alinhar histórico por metadados) | Não iniciada | **Obsoleta** em B/C; em A também (novo histórico nasce limpo) | **Sim** |
| F2.2, F2.3, F2.4, F2.5 | Pendentes | Sim, como **requisitos de projeto do novo baseline** | Não |
| RO-13, F3 (protótipo), F4.0 (harness) | Integradas | Sim, sem alteração | Não |
| F4.1/F4.2/F5a/F6/F8–F12 | Não iniciadas | Sim | F4.1 estava condicionada à "reconciliação" (PEN-01/02) |

Inventário funcional vindo do código (evidência E de **requisito**, não do hospedado): tabelas usadas pelo app — reservas, hóspedes, configuração do dia, log de reservas, notificações, mesas, configuração do sistema; RPCs — marcar notificação como lida e aplicar bloqueios semanais. O aplicativo **usa** o status de recepção (aguardando/chegou/no-show) da reserva, que existe no hospedado mas **não** na cadeia local de 20 migrations: este é o principal exemplo de requisito funcional ausente da fonte versionada.

## 2. Comparação de estratégias

| Critério | A. Reconstrução no projeto existente | B. Novo projeto hospedado (antigo como referência) | C. Reconstrução local descartável, depois nova base hospedada |
|---|---|---|---|
| O que é | Reset/recriação do banco do projeto atual a partir do repositório | Projeto novo criado e populado pela cadeia versionada; antigo preservado temporariamente | Reprodução completa em PostgreSQL local/descartável (harness F4.0 + CI), validada; só então provisionar projeto novo (como B) |
| Vantagens | Menor custo; mesmas URL e chaves; sem mudança de configuração do aplicativo | Elimina resíduos (privilégios padrão, extensões, objetos de plataforma, cópia de backup, usuários de teste); referência preservada; retorno possível conforme a fase (ver nota abaixo da tabela); sem operação destrutiva | Prova a reprodutibilidade **antes** de tocar o hospedado; roda em CI; permite E2/E3 completos; custo hospedado só no fim |
| Desvantagens | **Destrutiva e irreversível**; mantém resíduos de configuração não versionada; derruba o aplicativo publicado até recompor; perde a referência para os 13 objetos só do hospedado | Custo de segundo projeto; reconfigurar Auth/Realtime/chaves; mudança de configuração do front; esforço de conferir equivalência de plataforma | Esforço inicial maior; plataforma (Auth, Realtime, extensões) não é totalmente simulável localmente |
| Riscos | Perda de requisitos não documentados; configuração de plataforma residual desconhecida; sem retorno; uso do Auth antigo | Custo duplicado; esquecer de desativar o antigo; chaves antigas no front | Divergência local × hospedado de plataforma (mitigada por checklist e, depois, por B) |
| Custo hospedado | Nenhum adicional | Plano/projeto adicional (**valor a confirmar pelo proprietário com o plano contratado**) | Projeto novo só ao final (igual a B), por menos tempo ocioso |
| Dependências | Autorização de reset; backup da referência | Autorização de criação de projeto; decisão de plano; novas chaves | As de B mais ampliar o harness (captura E2 local) |
| Complexidade | Baixa a média (mas com risco alto) | Média | Média (maior no início, menor depois) |
| Impacto no código | Nenhum | Mudança de configuração do cliente (URL/chave hoje fixas no código, em momento próprio) | Idem B, depois da validação |
| Esforço (estimativa, em fatias de trabalho; não é compromisso) | ~3 a 4 | ~5 a 6 | ~6 a 8, porém reaproveitado por F4/F5a/CI |

**Retorno (rollback) por fase, para B/C.** Não é "trivial" em toda fase:
- *Desenvolvimento:* voltar à configuração do projeto antigo é simples, desde que o antigo siga intacto e as chaves antigas não tenham sido removidas do cliente.
- *Homologação:* exige manter os dois projetos, registrar qual ambiente cada build usa e descartar dados sintéticos criados no novo; mudança de URL/chave é alteração de código ou configuração.
- *Operação com reservas e pagamentos reais:* **não há retorno simples.** Reservas, pagamentos, avisos do provedor e conciliações criados no projeto novo não existem no antigo; voltar exige plano de migração de dados, conciliação financeira e decisão sobre pagamentos em curso. Por isso o corte para B só ocorre antes da ativação comercial e a produção exige plano de retorno próprio (F13).

**Recomendação: C como método, concluindo em B.** Reconstruir e validar localmente (cadeia versionada + decisões sobre os 13 objetos + testes), e só depois, com autorização, provisionar um **novo** projeto hospedado a partir da cadeia validada, mantendo o atual intacto até decisão posterior de descarte. A é a única alternativa que exige operação destrutiva e deixa configuração residual desconhecida, sendo a menos segura por desacoplar o ganho de custo do risco. A estratégia C reaproveita integralmente o que já foi construído (replay, harness, 20 migrations, protótipo RO-13).

## 3. Nova estrutura oficial: fonte de verdade versionada

### 3.1 Princípios
1. O repositório define o banco: migrations ordenadas + decisões de configuração de plataforma versionadas (Auth, Realtime, extensões) + dados sintéticos de semente.
2. Reconstrução **do zero** automatizada e comparável: aplicar a cadeia em PostgreSQL descartável e capturar o catálogo (já existe para E1; estender para definições, E2).
3. Privilégios e RLS **explícitos desde o baseline** (nenhuma tabela nasce com acesso herdado).
4. Cada requisito funcional liga a um objeto e a um teste.

### 3.2 Aproveitamento das 20 migrations e baseline consolidado
- **Manter as 20 migrations sem reescrita** e acrescentar migrations de *delta* (requisitos hoje só no hospedado, p.ex. status de recepção) — isso **reduz** o risco de regressão ao não reescrever o que já é testado (replay 20/20), mas **não o elimina**: cada delta precisa de testes próprios, do replay completo e do baseline de testes sem novas falhas.
- **Não consolidar em baseline único agora.** Consolidar muda a cadeia testada e perde o rastro de decisões. Reavaliar a consolidação **após** F4.1/F5a estáveis e antes da ativação comercial, com prova de igualdade de catálogo (E2) entre cadeia longa e baseline em PostgreSQL descartável. O histórico no Git preserva a rastreabilidade.
- Como o projeto novo não tem histórico a alinhar, a diferença de versão de uma migration local frente ao hospedado deixa de importar.

### 3.3 Mapa de elementos

| Elemento | Situação | Proposta |
|---|---|---|
| Tabelas, colunas, constraints, índices, funções, triggers | 20 migrations cobrem o replay (292 itens nominais); 13 itens conclusivos só no hospedado | Manter; decidir cada um dos 13 (3.4); ampliar captura para definições |
| RLS e privilégios | Hospedado: políticas "qualquer autenticado" e 85 privilégios amplos para papéis de API | Revogar tudo e conceder o mínimo por papel e operação; teste de matriz de negação (anônimo/autenticado/perfis) no CI; também valem para tabelas da F4.1 |
| Auth e perfis | Configuração não verificada; sem modelo de perfis | Checklist de Auth versionado (cadastro público/anônimo desligados, MFA para privilegiados, sessão, senha) e modelo mínimo de perfis (F2.4a) no baseline; arquivo de configuração versionado |
| Realtime | Publicação criada por migration; propriedades não coletadas | Publicação declarada em migration e teste de catálogo; **intenções de pagamento fora da publicação** |
| Vistas e Power BI | 5 vistas locais sem `security_invoker` em parte; 1 vista só no hospedado | Criar vistas com controle de acesso explícito e acesso de leitura dedicado para BI (F2.3b) — *nota S1 (D04): `security_invoker` não é imposto indiscriminadamente; ver `docs/S1-requisitos-nova-base.md` seção 4.1*; a finalidade da vista só do hospedado **não é presumida** (ver 3.4) |
| Notificações | Trigger de nova reserva, idempotência por reserva; objetos adicionais só no hospedado | Preservar comportamento; decidir objetos adicionais (3.4) |
| Auditoria e histórico | Log de auditoria e de reservas; cancelamento e desfazer | Para reservas reais futuras: sem exclusão física por perfis operacionais, cancelamento lógico, log append-only gerado no servidor (F2.4b), política de retenção aprovada, backup/PITR definido antes da ativação |
| Concorrência e disponibilidade | Índice único de posição ativa, locks por data (F4.0/RO-13) | Manter; definição do índice entra na captura E2 local |
| Pagamentos, idempotência, webhooks | F4.1 | Modelo RO-13 (intenção, tentativa, pagamento, aviso do provedor, conciliação, limite de abuso, idempotência) criado **sobre o novo baseline**, só após autorização |
| Ambientes | Um hospedado + descartável | Local/CI (descartável), homologação (Sandbox, dados sintéticos) e produção separados, com chaves e projetos distintos |

### 3.4 Os 13 itens "só no hospedado" não são descartados por ausência local

| Item | Evidência de requisito | Proposta |
|---|---|---|
| Status de recepção (coluna e CHECK; 2 itens, explicam os 2 divergentes) | **Usado pelo aplicativo** (leitura, gravação, rotina de no-show) | **Incorporar ao baseline** como migration de delta, com teste |
| 3 colunas e 2 índices de reservas/notificações (5 itens) | Sem uso no código; podem sustentar notificação de no-show e resolução de notificações | **Não descartar nem adotar às cegas**: decidir pelo proprietário; leitura *somente de metadados* destes 5 itens é a opção mais barata para não perder funcionalidade (exige autorização específica) |
| 1 vista e 4 colunas (5 itens) | Sem uso no código; possível consumo do BI | Verificar finalidade, contrato (colunas e tipos), consumidores e requisitos de BI **antes** de manter, adaptar, substituir ou descartar; nenhuma substituição presumida. A vista financeira da F10 é um requisito novo, independente |
| 1 função | Hipótese de função de plataforma | Verificar se existe de fábrica no projeto novo; se sim, documentar |

Nenhuma ação sobre esses itens é executada por este documento.

## 4. Reavaliação das 19 pendências

Classes: **M** mantida · **R** reformulada · **C** candidata a encerramento mediante evidência · **S** substituída por novo controle.

| ID | Classe | Justificativa |
|---|---|---|
| PEN-01 Aceite da evidência e autorização da F4.1 | **R** | O aceite E1 foi feito (PR #37). Resta aprovar esta estratégia e autorizar a F4.1 sobre o novo baseline. |
| PEN-02 Estratégia de baseline | **S** | Substituída pela decisão de fonte de verdade desta proposta (seção 3). Encerra com a decisão do proprietário. |
| PEN-03 E2 dos atributos estruturais | **R** | Passa a ser E2 **entre o esquema pretendido e o reconstruído** (captura de definições local). Não depende do hospedado. |
| PEN-04 Origem das colunas/índices só no hospedado | **R** | A pergunta deixa de ser "qual a origem" e vira "é requisito?" (seção 3.4). |
| PEN-05 Status de recepção sem arquivo local | **C** | Requisito confirmado pelo código; encerra com migration de delta testada. |
| PEN-06 F2.0 Auth | **S** | Substituída por checklist de Auth versionado e verificado no projeto novo antes de F6; mantém-se se o projeto atual continuar. |
| PEN-07 F2.2 privilégios | **R** | Deixa de corrigir o existente; vira "privilégios explícitos desde o baseline" com teste de negação. |
| PEN-08 X3 schema de cópia de backup | **C** | Existe só no projeto antigo; não é recriado em B/C. **Não** encerra apenas com a declaração do proprietário (ela não prova a ausência de dados pessoais, seção 7.1): encerra com o tratamento e o descarte seguros do ambiente antigo, comprovados e autorizados expressamente; até lá o risco permanece e as salvaguardas da 7.1 valem. Em A exigiria exclusão. |
| PEN-09 F2.5 separação público/administrativo | **M** | Gate obrigatório da API pública, conforme a decisão do proprietário. |
| PEN-10 F2.3 vistas e Power BI | **R** | Vistas nascem com controle de acesso explícito (privilégios efetivos e relações subjacentes definidos por vista, sem presumir `security_invoker`, S1 §4.1) e papel de BI dedicado; inventário do consumo continua necessário. |
| PEN-11 F2.1b.3 ensaio de recuperação | **R** | Divide-se: (a) reconstrução do zero em CI (rotina, substitui a restauração hospedada); (b) restauração de backup/PITR da produção futura, antes da ativação (F13). |
| PEN-12 Propriedades da publicação Realtime | **S** | Substituída por publicação declarada em migration e teste de catálogo; intenções fora dela. |
| PEN-13 3 extensões só no hospedado | **C** | Declarar explicitamente as necessárias; encerra se nenhuma migration ou código depender (nenhuma referência local). |
| PEN-14 Versão do PostgreSQL | **C** | Fixar a versão do projeto novo e do harness e registrar. |
| PEN-15 Sem snapshot comum / dados fora do catálogo | **C** | Sem hospedado a preservar; sementes sintéticas versionadas encerram. |
| PEN-16 Função sem origem | **R** | Verificar no projeto novo se é de plataforma; documentar. |
| PEN-17 Vista sem origem | **R** | Reformulada: finalidade, contrato, colunas, consumidores e requisitos de BI a verificar (S1); sem substituição presumida pela vista financeira da F10 (A06). |
| PEN-18 Configuração léxica histórica | **C** | Sem alinhamento com o histórico hospedado, o pareamento textual perde o propósito; manter só como registro. |
| PEN-19 Escopo mínimo da F2.4 para F10 | **M** | Decisão do proprietário, independente da estratégia; perfis entram no baseline. |

Resumo (revisão 2): M 2, R 8, C 6, S 3 (total 19). **X2:** não mais necessária para equivalência; reduzida à investigação estrutural direcionada aos 13 itens conclusivos (decisão D2; seção 8), sem nova investigação histórica ampla. **X3:** dispensável (candidata a encerramento com PEN-08). **F2.1b.3:** reformulada (PEN-11). **F2.1c:** obsoleta em qualquer alternativa. Nada disso substitui a revisão independente nem altera o roadmap.

## 5. Roadmap revisado (proposta)

### 5.1 Comparação

| Roadmap vigente | Roadmap proposto |
|---|---|
| Aceite F2.1b → baseline hospedado (PEN-02) → F4.1 → F4.2 → F5a → F6 → F8/F9 → F10 → F11 → F12; F2.1b.3/F2.1c/X2/X3 no entorno | S0 decisão de estratégia → S1 requisitos dos 13 itens → S2 baseline local e captura E2 → F4.1 → F4.2 → F5a → **provisionamento do projeto novo** → F2.5 → F6 → F8/F9 → F10 → F11 → F12 |

### 5.2 Novo caminho crítico e gates
1. **S0** Aprovação desta estratégia (gate de entrada: revisão do ChatGPT + decisão do proprietário, incluindo a declaração de dados de teste).
2. **S1** Decisão item a item dos 13 itens (saída: lista de requisitos aprovada).
3. **S2** Baseline local: deltas aprovados, captura E2, privilégios explícitos, CI "reconstruir do zero" e E3 da base existente (saída: catálogo reconstruído conforme a especificação independente do esquema pretendido, seção 7.2; 889/860/29 como referência atual, sem novas regressões).
4. **F4.1/F4.2/F5a** sobre o baseline (entrada: S2 e autorização por fatia).
5. **Provisionamento hospedado (adiado, D3):** só **depois de concluídas e validadas localmente a S2, a F4.1, a F4.2 e a F5a**: novo projeto, aplicar a cadeia, checklist 7.3, comparar com a EEP. Exige autorizações **específicas e separadas** para criar o projeto, contratar/definir o plano e aplicar a cadeia; o projeto atual segue intacto (D4).
6. **F2.5** (gate da API pública) → **F6** → **F8/F9** (Sandbox) → **F10** → **F11** → **F12**. Ativação (F13) exige ainda restauração de backup/PITR testada.

### 5.3 Simplificações, paralelização e economia
- Simplificadas/removidas: F2.1c; pareamento L2 e X3 como pré-requisito; ensaio de recuperação hospedada antes da F4; reconciliação de 101 itens por origem.
- Paralelizáveis (sujeito a autorização): desenho da matriz de privilégios e do modelo de perfis; checklist de Auth; desenho da F2.5; contratos de API da F6; conta e credenciais Sandbox do Mercado Pago pelo proprietário; conteúdo da página (F11).
- Economia estimada: da ordem de **3 a 5 fatias** (≈30–40% do esforço restante de fundação). É estimativa, não compromisso.

### 5.4 Testes e prevenção de regressões
Baseline **889/860/29 é a referência atual, não um teto permanente**: novos testes ampliam a cobertura, as 29 falhas conhecidas permanecem controladas pelo detector (identidades, sem compensação numérica) e nenhuma nova regressão é aceita; o baseline só muda por atividade própria e justificada, nunca nesta; novos testes SQL no harness descartável: reconstrução do zero, equivalência de catálogo (E2), matriz de privilégios e RLS por papel, suíte de concorrência (capacidade, unicidade de posição, locks), idempotência de pagamentos e avisos, e teste de que intenções não aparecem em Realtime/vistas públicas. Dados apenas sintéticos.

### 5.5 Riscos residuais
Configuração de plataforma fora do SQL (mitigação: config versionada e checklist); URL/chave fixas no cliente (mudança de código em momento próprio); funcionalidade escondida nos 13 itens (mitigação: decisão de 3.4); consumo desconhecido do Power BI; custo de dois projetos; declaração de "dados de teste" precisa ser registrada pelo proprietário; descarte do projeto antigo só com autorização (operação destrutiva).

## 6. Critérios de segurança preservados
Nenhuma simplificação reduz: RLS e privilégios mínimos; cadastro público/anônimo desligado; separação público/administrativo antes da API pública (F2.5); preço e disponibilidade validados no servidor; concorrência e idempotência; pagamento verificado antes de reservar; privacidade e retenção aprovadas; auditoria; reprodução integral testada antes da ativação comercial; histórico de reservas reais futuras preservado (cancelamento lógico, log append-only, backup/PITR testado).

## 7. Decisões do proprietário e ressalvas (auditoria do PR #38)

| Decisão | Teor | Efeito neste documento |
|---|---|---|
| D1 | Estratégia **C como método, concluindo em B**. Declaração: sistema em desenvolvimento e testes, sem reservas reais, sem necessidade operacional de preservar registros atuais. **Ressalva:** a declaração não comprova, por si, a inexistência de dados pessoais reais. | Seção 0 e 7.1 |
| D2 | Investigação estrutural **direcionada aos 13 itens conclusivos**, sem nova investigação histórica ampla. Escopo das consultas de metadados preparado; **não executado**. | Seção 8 |
| D3 | Criação/contratação de novo projeto hospedado **adiada** até a validação da estrutura local. | Seções 5.2 e 10 |
| D4 | Projeto atual **intacto**, como referência temporária. Nenhuma exclusão autorizada. | Seção 7.1 |
| D5 | Matriz mínima de acesso (recepção, Osteria, financeiro, gerência) por operação e escopo; acesso dedicado de leitura para Power BI; sem presumir consumo ou finalidade da vista desconhecida. | Seção 9 |
| D6 | Paralelizações **documentais** independentes, sem execução nesta autorização. | Seção 11 |

### 7.1 Dados de teste, pessoais e operacionais; tratamento do ambiente antigo
Três categorias que não se confundem: **dados de teste** (criados para validar o sistema; podem ou não conter dados pessoais), **dados pessoais** (qualquer informação de pessoa identificável, inclusive nomes, telefones e apartamentos digitados por testadores que usaram dados reais) e **dados operacionais** (reservas reais do hotel; declarados inexistentes). Rótulo "teste" **não** equivale a "sem dado pessoal".
Enquanto o ambiente antigo estiver ativo e como referência (D4):
- não copiar registros, exportações, cópias de backup nem capturas com valores para o repositório, para o ambiente local ou para o novo projeto; o novo ambiente usa **somente dados sintéticos**;
- não ler dados de linhas; qualquer coleta futura é só de metadados (seção 8);
- manter o acesso restrito às pessoas necessárias; não compartilhar chaves nem registrar segredos;
- tratar a cópia de backup interna existente (relatório F2.1b.1) como potencial dado pessoal até decisão de descarte;
- eliminação de dados ou do projeto antigo é decisão futura, com autorização expressa do proprietário, após confirmação de que não há dado real a preservar.

### 7.2 Especificação independente do esquema pretendido (E2 sem circularidade) — A04
Problema: comparar o esquema reconstruído com um "pretendido" **derivado dele mesmo** é circular. Proposta:
1. **Especificação do esquema pretendido (EEP)** escrita *antes* dos deltas e *sem* partir do catálogo capturado, a partir de: requisitos de negócio (RO-13, regras aprovadas), uso real do aplicativo (código e testes), critérios de segurança (F2.2/F2.4), contratos de BI e decisões da S1.
2. A EEP lista, por objeto: tabela, colunas (tipo, nulidade, valor padrão, identidade/geração), constraints (tipo e definição), índices (colunas, método, unicidade, predicado), privilégios por papel e operação, RLS e políticas (comando, papéis, predicado e verificação), funções (assinatura, retorno, segurança, propriedade, `search_path`, privilégio de execução), triggers (evento, momento, função, condição), vistas (colunas, opções de segurança), publicação Realtime.
3. Cada linha da EEP aponta o **requisito de origem** e o **teste** que o cobre (matriz de rastreabilidade); linhas sem requisito são rejeitadas.
4. Níveis separados:
   - **E2 local:** captura de definições do banco *reconstruído* comparada com a EEP; discrepâncias são achados (corrigir a migration ou a EEP, nunca ajustar um para casar com o outro sem registro).
   - **E2 hospedado:** definições do projeto atual (só após autorização separada, seção 8) comparadas com a EEP **apenas como informação**: cada diferença é classificada (incorporar, descartar, substituir, adiar), nunca forçada a igualar.
   - **E3 funcional:** testes de invariantes sobre o banco reconstruído; não deriva do E2. Dois escopos, sem dependência circular:
     - **E3 da S2 (base existente):** invariantes dos requisitos que já existem na base: privilégios e RLS por papel, unicidade de posição ativa, gatilhos de notificação e de integridade de reservas, cancelamento e desfazer, log de auditoria, vistas e Realtime sem vazamento. **Não depende** de objetos da F4.
     - **E3 da F4.1/F4.2/F5a (novos):** idempotência de pagamento e de avisos, concorrência de capacidade após o pagamento, conciliação, integridade financeira e proteção transacional das operações internas. São criados **junto com** essas fatias, sobre a base já validada na S2, e **não** são condição de encerramento da S2.
5. A EEP é revisada por auditoria independente antes da S2 e versionada; a captura estendida do harness (definições) é ferramenta da S2.

### 7.3 Configurações versionáveis localmente × hospedadas — A07
Uma parte (por exemplo parâmetros de Auth, API e Realtime do projeto, quando suportado pelo arquivo de configuração do CLI) pode ser versionada; o restante só se verifica por **checklist**. Nada de segredos: registrar apenas *nomes* de variáveis, onde são guardadas e o estado verificado.

| Item | Versionável localmente | Hospedado: verificação (checklist) | Evidência a registrar |
|---|---|---|---|
| Auth: cadastro público, login anônimo, confirmação de e-mail, provedores, redirecionamentos | Parcial (arquivo de configuração do CLI) | Sim, no painel/projeto novo | Estado de cada opção, data, responsável |
| Auth: MFA, duração de sessão, política e proteção de senha | Parcial | Sim | Idem |
| Realtime: publicação e tabelas, Broadcast privado, políticas | Publicação por migration; Broadcast por checklist | Sim | Lista de tabelas publicadas; teste de que intenções de pagamento não aparecem |
| Extensões | Declaradas em migration | Sim (lista instalada) | Extensões e versões |
| Data API: schemas expostos, limite de linhas, uso de RLS | Parcial | Sim | Schemas expostos e limite |
| Privilégios padrão e grants | Sim (migration) | Sim (catálogo) | Matriz de negação passando |
| Variáveis de ambiente e chaves (anônima, de serviço, do Mercado Pago, segredo de webhook) | Não (apenas o **modelo** com nomes) | Sim | Nomes e local de guarda; **nenhum valor**; rotação planejada |
| SSL obrigatório, rede, backups/PITR, versão do PostgreSQL | Não | Sim | Estado e versão |

## 8. Plano mínimo da S1 (sem executar)
**Objetivo:** decidir, item a item, os 13 itens conclusivos só do hospedado, **priorizando evidências já existentes** antes de qualquer consulta.

**Passo 1 — Evidências existentes (sem acesso ao hospedado).** Para cada item, reunir: (a) uso no código e nos testes; (b) atributos já coletados (tipo, nulidade, ordem, unicidade/validade do índice, tipo e validação da constraint, opções da vista); (c) texto histórico já recuperado e preservado (relevante ao status de recepção); (d) perguntas ao proprietário (a vista é usada pelo Power BI? há notificação de no-show esperada? o que a função faz, se souber).
**Passo 2 — Tabela de decisão.** Para cada item: decisão proposta (incorporar, descartar, substituir, adiar), evidência citada, requisito de origem e responsável.
**Passo 3 — Somente se restar dúvida: consulta de metadados direcionada (preparada, NÃO executada; exige autorização específica separada).**

| Grupo | Itens | Metadados mínimos a ler (somente catálogo) |
|---|---|---|
| Colunas | 8 (status de recepção, 3 em reservas/notificações, 4 de uma vista) | valor padrão, geração/identidade, nulidade, tipo, comentário, ordem |
| Constraint | 1 | definição, validada, deferível |
| Índices | 2 | definição (colunas, método, predicado), unicidade, validade |
| Vista | 1 | definição da consulta, opções de segurança, dependências, proprietário, privilégios; **nenhuma leitura de linhas** |
| Função | 1 | assinatura, linguagem, segurança, propriedade, `search_path`, privilégio de execução, e se é referenciada por gatilho de evento |

Salvaguardas: transação somente leitura; sem SELECT em tabelas de dados e sem contagens de linhas; nenhum valor secreto; schema público e o catálogo estritamente necessário; resultado em revisão privada append-only e relatório público sanitizado; conferência de hashes e revisão independente.

**Critérios de encerramento da S1:** (1) 13/13 itens com decisão e evidência registradas; (2) respostas do proprietário sobre BI e notificações registradas ou itens marcados como adiados com justificativa; (3) se houve consulta de metadados, ela foi autorizada, sanitizada e revisada; (4) nenhuma exclusão presumida por ausência local; (5) auditoria independente aprovou a tabela.
**Critérios de entrada da S2:** S1 encerrada; EEP (7.2) revisada; matriz de acesso (seção 9) aprovada; checklist de configuração (7.3) aprovado; autorização expressa da S2 pelo proprietário; baseline 889/860/29 inalterado como referência; nenhuma dependência de projeto hospedado novo (D3).

## 9. Matriz mínima de acesso proposta (D5) — a validar pelo proprietário
Perfis: **recepção**, **Osteria** (salão/cozinha), **financeiro**, **gerência**; mais um papel dedicado de **leitura para Power BI** e o papel do **servidor da API** (nunca exposto ao cliente). Anônimo: nenhum acesso às tabelas. O desenho final (F2.4a) valida por tela e por operação; abaixo, ponto de partida:

| Domínio | Recepção | Osteria | Financeiro | Gerência | BI (leitura) | Servidor da API |
|---|---|---|---|---|---|---|
| Reservas do dia/futuras | ler, criar, editar, cancelar, registrar chegada/no-show | ler (grade e mesas), cronômetro | ler resumo | tudo, inclusive mover/cancelar | vistas agregadas | criar após pagamento verificado |
| Bloqueios e configuração do dia | ler | ler | — | ler e alterar | — | ler (revalidação) |
| Log de auditoria | ler restrito | — | — | ler | agregado, sem dado pessoal | inserir (eventos gerados no servidor) |
| Notificações | ler/marcar | ler | — | ler | — | inserir |
| Intenções, pagamentos, avisos do provedor, conciliação | — | — | ler e tratar ocorrências | ler | agregado | gravar |
| Dados pessoais de clientes | mínimo necessário | mínimo necessário | mínimo para conciliação | ler | **nunca** (vistas sem identificação) | gravar |
| Configuração do sistema | — | — | — | ler e alterar | — | ler |

A recepção não vê dados financeiros; o financeiro não altera reservas; BI nunca acessa tabelas base nem dados pessoais. Escopo (por data, por unidade) a decidir. O papel de BI depende do inventário real do consumo (F2.3a); nenhuma vista do Power BI é presumida.

## 10. Proposta de atualização normativa do roadmap (NÃO aplicada)
Texto proposto, para aprovação futura e aplicação em PR próprio sobre `IA_ESTADO.md` §3/§4/§16, `docs/F4-F7-proposta-motor-transacional.md` §9 e `docs/F2-plano-seguranca.md`:

| Item | Texto atual | Proposta |
|---|---|---|
| F2.1b.3 | Plano/ensaio de recuperação depois da reconciliação | Reformulada: (a) reconstrução do zero em CI; (b) restauração de backup/PITR antes da F13 |
| F2.1c | Alinhar histórico hospedado por metadados | Obsoleta com C→B (histórico novo nasce limpo) |
| Nova S1 | — | Decisão dos 13 itens (seção 8) |
| Nova S2 | — | Baseline local: deltas aprovados, captura E2 contra a EEP, privilégios/RLS explícitos, CI de reconstrução do zero, E3 da base existente (o E3 financeiro e de concorrência entra com F4.1/F4.2/F5a) |
| F4.1 | Depende da reconciliação F2 e autorização | Depende de S2 encerrada e autorização específica |
| Provisionamento hospedado | — | Novo projeto **somente após** S2, F4.1, F4.2 e F5a concluídas e validadas localmente, com autorizações específicas e separadas para criação, contratação e aplicação da cadeia (D3); antigo intacto (D4) |
| F2.5 | Gate da API pública | **Mantida** como gate obrigatório da API pública |
| RO-13, 20 migrations, histórico do GitHub | Vigentes | **Preservados** |

## 11. Paralelizações documentais independentes (D6) — não iniciadas
Sem redundância com a S1/S2; cada uma só começa com autorização expressa:
1. Matriz de acesso detalhada (F2.2/F2.4a) a partir da seção 9.
2. Checklist de configuração hospedada (7.3) detalhado por item.
3. EEP (7.2), em partes, a começar pelos objetos do caminho crítico (reservas, notificações, pagamentos).
4. Desenho da F2.5 (separação público/administrativo).
5. Contratos documentais da API da F6 a partir do protótipo RO-13.
6. Proprietário: conta e credenciais Sandbox do Mercado Pago (fora do repositório) e insumos da página (F11).
A EEP e a matriz de acesso são pré-requisitos da S2; as demais não bloqueiam a S1.

## 12. Limitações desta análise
Sem consulta ao hospedado, SQL histórico, migration ou código alterado; estimativas de esforço e economia são aproximações; custos de plano não foram verificados; comportamento exato dos 13 itens (exceto o status de recepção, inferido do código) permanece não verificado; a declaração de dados de teste é do proprietário e não foi comprovada tecnicamente.
