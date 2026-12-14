# Revisão estratégica — banco de dados descartável (proposta para auditoria independente)

Documento **somente de proposta**, sem efeito normativo. Base: main `6838d5c190b3906a291f990e3cad1a4e6caf45e9` (PR #37 integrado; baseline de referência 889 testes / 860 aprovados / 29 falhas conhecidas, preservado). Nada aqui altera o roadmap vigente, autoriza fase, migration, consulta ao hospedado, criação ou exclusão de projeto, reset, deploy ou merge. Sem nomes de objetos privados nem identificadores do ambiente hospedado.

## 0. Premissa nova e o que ela muda (e não muda)

**Declaração do proprietário (2026-12-14):** o sistema está em desenvolvimento, não atende reservas reais e os dados atuais do banco são de teste.

| Muda | Não muda |
|---|---|
| Não é preciso preservar registros nem o *estado* do projeto hospedado atual. | Todos os **requisitos** estruturais e funcionais (grade, bloqueios, cronômetro, log, cortesia, pagamento direto, BI, notificações, recepção/no-show). |
| Alinhar o histórico hospedado (F2.1c) e restaurar o hospedado (F2.1b.3) perdem o propósito original. | RO-13 (sem reserva temporária, pagamento verificado no servidor, revalidação transacional), F5a, F6, F8/F9, F10, F2.5 como gate da API pública. |
| A coleta ampla de metadados (X2/X3) deixa de ser *pré-requisito de equivalência*. | Critérios de segurança, privacidade, concorrência e integridade financeira; reprodutibilidade integral antes da ativação comercial. |
| A "fonte de verdade" pode ser definida pelo repositório, não pelo hospedado. | A preservação do histórico de reservas **reais futuras**. |

Ressalva obrigatória: descartar dados fictícios **não** autoriza descartar objetos só porque faltam nas migrations locais (seção 3.4). A declaração deve ficar registrada pelo proprietário (inclusive que não há dados pessoais reais no banco atual), pois o relatório F2.1b.1 já classificou como provável dado pessoal a cópia de backup existente no hospedado.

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
| Vantagens | Menor custo; mesmas URL e chaves; sem mudança de configuração do aplicativo | Elimina resíduos (privilégios padrão, extensões, objetos de plataforma, cópia de backup, usuários de teste); referência preservada; rollback trivial (voltar à URL antiga); sem operação destrutiva | Prova a reprodutibilidade **antes** de tocar o hospedado; roda em CI; permite E2/E3 completos; custo hospedado só no fim |
| Desvantagens | **Destrutiva e irreversível**; mantém resíduos de configuração não versionada; derruba o aplicativo publicado até recompor; perde a referência para os 13 objetos só do hospedado | Custo de segundo projeto; reconfigurar Auth/Realtime/chaves; mudança de configuração do front; esforço de conferir equivalência de plataforma | Esforço inicial maior; plataforma (Auth, Realtime, extensões) não é totalmente simulável localmente |
| Riscos | Perda de requisitos não documentados; configuração de plataforma residual desconhecida; sem retorno; uso do Auth antigo | Custo duplicado; esquecer de desativar o antigo; chaves antigas no front | Divergência local × hospedado de plataforma (mitigada por checklist e, depois, por B) |
| Custo hospedado | Nenhum adicional | Plano/projeto adicional (**valor a confirmar pelo proprietário com o plano contratado**) | Projeto novo só ao final (igual a B), por menos tempo ocioso |
| Dependências | Autorização de reset; backup da referência | Autorização de criação de projeto; decisão de plano; novas chaves | As de B mais ampliar o harness (captura E2 local) |
| Complexidade | Baixa a média (mas com risco alto) | Média | Média (maior no início, menor depois) |
| Impacto no código | Nenhum | Mudança de configuração do cliente (URL/chave hoje fixas no código, em momento próprio) | Idem B, depois da validação |
| Esforço (estimativa, em fatias de trabalho; não é compromisso) | ~3 a 4 | ~5 a 6 | ~6 a 8, porém reaproveitado por F4/F5a/CI |

**Recomendação: C como método, concluindo em B.** Reconstruir e validar localmente (cadeia versionada + decisões sobre os 13 objetos + testes), e só depois, com autorização, provisionar um **novo** projeto hospedado a partir da cadeia validada, mantendo o atual intacto até decisão posterior de descarte. A é a única alternativa que exige operação destrutiva e deixa configuração residual desconhecida, sendo a menos segura por desacoplar o ganho de custo do risco. A estratégia C reaproveita integralmente o que já foi construído (replay, harness, 20 migrations, protótipo RO-13).

## 3. Nova estrutura oficial: fonte de verdade versionada

### 3.1 Princípios
1. O repositório define o banco: migrations ordenadas + decisões de configuração de plataforma versionadas (Auth, Realtime, extensões) + dados sintéticos de semente.
2. Reconstrução **do zero** automatizada e comparável: aplicar a cadeia em PostgreSQL descartável e capturar o catálogo (já existe para E1; estender para definições, E2).
3. Privilégios e RLS **explícitos desde o baseline** (nenhuma tabela nasce com acesso herdado).
4. Cada requisito funcional liga a um objeto e a um teste.

### 3.2 Aproveitamento das 20 migrations e baseline consolidado
- **Manter as 20 migrations sem reescrita** e acrescentar migrations de *delta* (requisitos hoje só no hospedado, p.ex. status de recepção) — risco zero de regressão no que já é testado (replay 20/20).
- **Não consolidar em baseline único agora.** Consolidar muda a cadeia testada e perde o rastro de decisões. Reavaliar a consolidação **após** F4.1/F5a estáveis e antes da ativação comercial, com prova de igualdade de catálogo (E2) entre cadeia longa e baseline em PostgreSQL descartável. O histórico no Git preserva a rastreabilidade.
- Como o projeto novo não tem histórico a alinhar, a diferença de versão de uma migration local frente ao hospedado deixa de importar.

### 3.3 Mapa de elementos

| Elemento | Situação | Proposta |
|---|---|---|
| Tabelas, colunas, constraints, índices, funções, triggers | 20 migrations cobrem o replay (292 itens nominais); 13 itens conclusivos só no hospedado | Manter; decidir cada um dos 13 (3.4); ampliar captura para definições |
| RLS e privilégios | Hospedado: políticas "qualquer autenticado" e 85 privilégios amplos para papéis de API | Revogar tudo e conceder o mínimo por papel e operação; teste de matriz de negação (anônimo/autenticado/perfis) no CI; também valem para tabelas da F4.1 |
| Auth e perfis | Configuração não verificada; sem modelo de perfis | Checklist de Auth versionado (cadastro público/anônimo desligados, MFA para privilegiados, sessão, senha) e modelo mínimo de perfis (F2.4a) no baseline; arquivo de configuração versionado |
| Realtime | Publicação criada por migration; propriedades não coletadas | Publicação declarada em migration e teste de catálogo; **intenções de pagamento fora da publicação** |
| Vistas e Power BI | 5 vistas locais sem `security_invoker` em parte; 1 vista só no hospedado | Criar vistas com `security_invoker`, papel de leitura dedicado para BI (F2.3b); decidir a vista financeira com F10 |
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
| 1 vista e 4 colunas (5 itens) | Sem uso no código; possível consumo do BI | Perguntar ao proprietário se o Power BI a usa; senão substituir pela vista financeira da F10 |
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
| PEN-08 X3 schema de cópia de backup | **C** | Existe só no projeto antigo; não é recriado em B/C. Encerra com a declaração de dados de teste e a decisão de descarte do projeto antigo; em A exigiria exclusão. |
| PEN-09 F2.5 separação público/administrativo | **M** | Gate obrigatório da API pública, conforme a decisão do proprietário. |
| PEN-10 F2.3 vistas e Power BI | **R** | Vistas nascem com `security_invoker` e papel de BI dedicado; inventário do consumo continua necessário. |
| PEN-11 F2.1b.3 ensaio de recuperação | **R** | Divide-se: (a) reconstrução do zero em CI (rotina, substitui a restauração hospedada); (b) restauração de backup/PITR da produção futura, antes da ativação (F13). |
| PEN-12 Propriedades da publicação Realtime | **S** | Substituída por publicação declarada em migration e teste de catálogo; intenções fora dela. |
| PEN-13 3 extensões só no hospedado | **C** | Declarar explicitamente as necessárias; encerra se nenhuma migration ou código depender (nenhuma referência local). |
| PEN-14 Versão do PostgreSQL | **C** | Fixar a versão do projeto novo e do harness e registrar. |
| PEN-15 Sem snapshot comum / dados fora do catálogo | **C** | Sem hospedado a preservar; sementes sintéticas versionadas encerram. |
| PEN-16 Função sem origem | **R** | Verificar no projeto novo se é de plataforma; documentar. |
| PEN-17 Vista sem origem | **S** | Substituída pela vista financeira da F10/F2.3b, após resposta do proprietário sobre o Power BI. |
| PEN-18 Configuração léxica histórica | **C** | Sem alinhamento com o histórico hospedado, o pareamento textual perde o propósito; manter só como registro. |
| PEN-19 Escopo mínimo da F2.4 para F10 | **M** | Decisão do proprietário, independente da estratégia; perfis entram no baseline. |

Resumo: M 2, R 7, C 6, S 4 (total 19). **X2:** não mais necessária para equivalência; reduzida à eventual leitura de metadados dos 5+5 itens de 3.4, se o proprietário preferir não decidir às cegas. **X3:** dispensável (candidata a encerramento com PEN-08). **F2.1b.3:** reformulada (PEN-11). **F2.1c:** obsoleta em qualquer alternativa. Nada disso substitui a revisão independente nem altera o roadmap.

## 5. Roadmap revisado (proposta)

### 5.1 Comparação

| Roadmap vigente | Roadmap proposto |
|---|---|
| Aceite F2.1b → baseline hospedado (PEN-02) → F4.1 → F4.2 → F5a → F6 → F8/F9 → F10 → F11 → F12; F2.1b.3/F2.1c/X2/X3 no entorno | S0 decisão de estratégia → S1 requisitos dos 13 itens → S2 baseline local e captura E2 → F4.1 → F4.2 → F5a → **provisionamento do projeto novo** → F2.5 → F6 → F8/F9 → F10 → F11 → F12 |

### 5.2 Novo caminho crítico e gates
1. **S0** Aprovação desta estratégia (gate de entrada: revisão do ChatGPT + decisão do proprietário, incluindo a declaração de dados de teste).
2. **S1** Decisão item a item dos 13 itens (saída: lista de requisitos aprovada).
3. **S2** Baseline local: deltas aprovados, captura E2, privilégios explícitos, CI "reconstruir do zero" (saída: catálogo reconstruído igual ao pretendido; 889/860/29 preservado).
4. **F4.1/F4.2/F5a** sobre o baseline (entrada: S2 e autorização por fatia).
5. **P1 hospedado:** novo projeto, aplicar a cadeia, checklist de Auth/Realtime, comparar catálogo (entrada: autorização de criação de projeto e decisão de plano).
6. **F2.5** (gate da API pública) → **F6** → **F8/F9** (Sandbox) → **F10** → **F11** → **F12**. Ativação (F13) exige ainda restauração de backup/PITR testada.

### 5.3 Simplificações, paralelização e economia
- Simplificadas/removidas: F2.1c; pareamento L2 e X3 como pré-requisito; ensaio de recuperação hospedada antes da F4; reconciliação de 101 itens por origem.
- Paralelizáveis (sujeito a autorização): desenho da matriz de privilégios e do modelo de perfis; checklist de Auth; desenho da F2.5; contratos de API da F6; conta e credenciais Sandbox do Mercado Pago pelo proprietário; conteúdo da página (F11).
- Economia estimada: da ordem de **3 a 5 fatias** (≈30–40% do esforço restante de fundação). É estimativa, não compromisso.

### 5.4 Testes e prevenção de regressões
Baseline 889/860/29 intacto e detector sem alteração; novos testes SQL no harness descartável: reconstrução do zero, equivalência de catálogo (E2), matriz de privilégios e RLS por papel, suíte de concorrência (capacidade, unicidade de posição, locks), idempotência de pagamentos e avisos, e teste de que intenções não aparecem em Realtime/vistas públicas. Dados apenas sintéticos.

### 5.5 Riscos residuais
Configuração de plataforma fora do SQL (mitigação: config versionada e checklist); URL/chave fixas no cliente (mudança de código em momento próprio); funcionalidade escondida nos 13 itens (mitigação: decisão de 3.4); consumo desconhecido do Power BI; custo de dois projetos; declaração de "dados de teste" precisa ser registrada pelo proprietário; descarte do projeto antigo só com autorização (operação destrutiva).

## 6. Critérios de segurança preservados
Nenhuma simplificação reduz: RLS e privilégios mínimos; cadastro público/anônimo desligado; separação público/administrativo antes da API pública (F2.5); preço e disponibilidade validados no servidor; concorrência e idempotência; pagamento verificado antes de reservar; privacidade e retenção aprovadas; auditoria; reprodução integral testada antes da ativação comercial; histórico de reservas reais futuras preservado (cancelamento lógico, log append-only, backup/PITR testado).

## 7. Decisões necessárias do proprietário
1. Aprovar a alternativa (recomendação: C concluindo em B) e registrar a declaração de dados de teste.
2. Decidir os itens de 3.4, em especial se autoriza leitura de **metadados** dos 5+5 itens ou prefere decidir sem ela.
3. Plano/custo do segundo projeto hospedado e momento de criação.
4. Destino do projeto atual após a migração (referência temporária; descarte somente com autorização expressa).
5. Escopo mínimo da F2.4 para a F10 (PEN-19) e se o Power BI usa a vista financeira atual.
6. Quais paralelizações da seção 5.3 autoriza.

## 8. Limitações desta análise
Sem consulta ao hospedado, SQL histórico, migration ou código alterado; estimativas de esforço e economia são aproximações; custos de plano não foram verificados; comportamento exato dos 13 itens (exceto o status de recepção, inferido do código) permanece não verificado; a declaração de dados de teste é do proprietário e não foi comprovada tecnicamente.
