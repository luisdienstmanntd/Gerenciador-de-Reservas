# F4–F7 — Proposta técnica do motor transacional de reservas (MVP com Mercado Pago Sandbox)

**Proposta para decisão; nada implementado.** Sem migration executável, sem acesso ao Supabase hospedado, sem Mercado Pago, sem credenciais, sem deploy. Base: main `c8a06f1`. Não repete inventários: usa `docs/F3.0-mapa-motor-reservas.md`, `F3.0b-contrato-reserva-publica.md`, `F3.0c3-contrato-idempotencia.md`, `F0.2*`, `F1.5A.1-integridade-transacional.md` e `F2-plano-seguranca.md`. O trabalho do Codex (F2.1a, branch `audit/f2-1a-migration-inventory`, `8c96a3f`) foi lido só em leitura: hoje contém apenas o checkpoint inicial, sem inventário.

## Fatos do banco que a proposta usa (do repositório; o hospedado não foi tocado)

- Uma reserva, bloqueio ou "somente hóspedes" ativo por `(data, original_base, posicao)`: índice único parcial `reservas_posicao_ativa_unica`.
- O banco **não** limita o número de linhas por horário nem aplica bloqueios de grupo e semanais na gravação: quem escreve (app interno, hoje) decide, em chamadas separadas.
- O app interno grava direto em `reservas` pelo cliente Supabase (RLS "qualquer autenticado"; F2.4 troca por perfis). Não existe camada de servidor.
- Os contratos puros em `js/core/` já recebem `reservasTemporarias` como fonte de ocupação e já implementam planejamento de linhas, expiração e a máquina de estados do pagamento.

## 1. Arquitetura recomendada (resumo)

Uma **API pública em ambiente separado** (F6) executa os módulos puros de `js/core/` **dentro de uma transação PostgreSQL** (conexão direta, papel de banco próprio e mínimo; nunca `service_role` no navegador). O banco é o juiz final: índice único, gatilho e restrições garantem a regra mesmo se o código da API errar. Uma só implementação das regras (JS), com os mesmos vetores de teste rodando contra o banco.

Alternativa descartada: reimplementar `processarPagamento` e o planejamento em plpgsql (duas fontes de verdade, risco de divergência). Só reconsiderar se a API não puder abrir transação direta no ambiente escolhido (decisão D9).

## 2. Respostas às perguntas

**Centralizar a disponibilidade.** Fonte única no servidor: `disponibilidade(data, adultos, crianças)` lê `reservas`, bloqueios semanais, linhas extras e retenções ativas e chama `consultarDisponibilidadePublica`. O app interno continua com `core/disponibilidade.js` para desenhar a grade, alimentado também pela view das retenções (§5); os dois usam os **mesmos vetores de teste** (arquivos de caso gerados dos testes atuais) para não divergirem.

**Proteger linhas por transação.** Criar retenção = uma transação: `pg_advisory_xact_lock` por data → ler o dia → `planejarReservaPublica` → gravar retenção com posições explícitas → gravar idempotência → commit. Um lock por data serializa tudo que mexe no dia (baixa contenção: dezenas de operações por dia) e evita deadlock por ordem de lock única.

**Impedir concorrência entre site e recepção.** Retenções ficam em tabela própria (`linha_retida`: data, original_base, posição, reserva_publica, `expira_em`), **sem alterar `reservas`**. Um gatilho `BEFORE INSERT/UPDATE` em `reservas` toma o mesmo lock por data e recusa a gravação se existir retenção ativa naquela posição (erro com código próprio). Quem chegar primeiro ao lock vence; o outro recebe "linha reservada temporariamente". Sem retenções, o gatilho não tem efeito. A confirmação revalida as linhas sob o mesmo lock; se a recepção tomou a linha enquanto o prazo corria, aplica-se `sem_linha_na_confirmacao` (já especificado e testado na F3.0c.3).

Alternativa considerada: gravar a retenção como linha em `reservas` com estado novo. Usa o índice existente, mas todo consumidor atual (grade, indicadores, views do Power BI, log, notificações, Realtime) passaria a ver um estado que não conhece. Risco de regressão maior; por isso não recomendada.

**Representar reservas temporárias.** Ver §3 (tabelas). Prazo original (`expira_em`) é gravado na criação e **imutável** (gatilho recusa UPDATE); o estado tem `versao` crescente gerada pelo servidor, e a página só aceita versões maiores (substitui a validação de evolução feita hoje no cliente).

**Expirar sem depender do navegador.** A expiração é **lógica**: toda consulta e todo gatilho tratam `expira_em <= now()` como liberado (relógio do banco, `America/Sao_Paulo` para datas). Um varredor (`pg_cron` se disponível no ambiente, ou tarefa agendada da API) só **materializa** o estado `expirada`, notifica e fecha retenções; a correção nunca depende dele. O varredor não exclui dados (compatível com a regra de nenhuma exclusão automática antes da política de retenção).

**Tornar visível ao sistema administrativo.** View de leitura `retencoes_ativas` (data, horário, posições, `expira_em`, sem dados pessoais) publicada no Realtime; a grade interna a soma às ocupações como "aguardando pagamento (site)". Fica em fatia própria (F5), primeiro só leitura. Até lá, o gatilho já impede a colisão; a recepção só vê o erro.

**Persistir idempotência.** Tabela com `chave_hash` único (nunca a chave em claro), assinatura do conteúdo normalizado (hash, sem dados pessoais), resultado (`criada`, `indisponivel`, `abandonada`) e referência. Gravada **na mesma transação** da retenção; `INSERT … ON CONFLICT` decide corridas. Contrato de resultados: `F3.0c3-contrato-idempotencia.md`. Tentativas de pagamento: ver §3.

**Separar reservas, pagamentos, tentativas e notificações.** Quatro responsabilidades, quatro conjuntos de tabelas (§3). A reserva definitiva continua em `reservas` e só nasce na confirmação, na mesma transação que muda o estado.

**Recuperar operações interrompidas.**

| Interrupção | Recuperação |
|---|---|
| Resposta perdida ao criar retenção | `consultar(chave)`; repetir `iniciar` com a mesma chave é seguro (idempotência persistida) |
| Falha entre gravar a tentativa e chamar o provedor | Tentativa grava-se antes (`iniciando`) e o provedor recebe a **identidade da tentativa** como chave de idempotência; o varredor reenvia a mesma chave ou consulta o provedor pela `external_reference` |
| Webhook recebido e processo caiu | Aviso entra numa caixa de entrada persistida (id do evento único) antes de ser processado; processamento repetível e idempotente |
| Página recarregada | Página reabre por `consultar(chave)`; onde guardar a chave é a decisão D5 |
| Aprovação depois de expirar/cancelar | `conciliacao` (motivos já definidos), sem estorno automático |
| Divergência com o provedor | Conciliação diária compara pagamentos do provedor (Sandbox) com o banco e abre ocorrências |

**Preparar a API pública.** Endpoints com o mesmo formato dos adaptadores que a página já usa (`disponibilidade.obterRegras/consultarDisponibilidade`, `pagamento.iniciar/consultar/pagar/desistir`) mais o webhook: a troca no front é `principal.js` e o `connect-src` do CSP. Sem acesso anônimo direto a tabelas. Limite por IP e por chave, teto de retenções abertas por visitante/contato e global, CORS estrito, validação de tamanho; captcha conforme D4. Ambiente separado, nunca o hospedado atual (F6).

**Testar concorrência em PostgreSQL descartável.** PGlite (já usado em `test:sql`) serve a restrições e lógica de banco, mas é conexão única e **não prova concorrência**. Concorrência exige PostgreSQL real com várias conexões: serviço de contêiner na CI, na versão maior do Supabase (a confirmar na F2.1a), job novo não obrigatório até estabilizar. Matriz mínima: duas retenções pela última linha; retenção × gravação da recepção nas duas ordens; mesma chave em paralelo; clique duplo em pagar; aviso duplicado e fora de ordem; confirmar × expirar no instante exato (relógio controlado por parâmetro de teste); `sem_linha_na_confirmacao`; 50 pedidos paralelos para 3 linhas (exatamente 3 vencem). Os vetores vêm dos testes da F3.0b/F3.0c.3.

**Integrar o Mercado Pago Sandbox (F8/F9, depois).** Pagamento criado só no servidor, com a identidade da tentativa como chave de idempotência e a reserva como `external_reference`. Webhook: verificar assinatura **e** buscar o pagamento no provedor pelo id (não confiar no corpo), então chamar `processarPagamento` com `verificadoNoServidor: true`. Credenciais só em segredos do ambiente da API; dados sintéticos; usuários de teste do provedor. Forma de pagamento: decisão D7.

**Evitar regressões no sistema interno.** Só mudanças aditivas: tabelas novas, nenhuma coluna alterada em `reservas`, views existentes e Power BI intactos (a reserva confirmada aparece como reserva externa comum). O gatilho novo é a única mudança no caminho interno: sem retenção ativa, não age. `config_publica.ativo` permanece `false` até a homologação. Cada PR roda suíte completa, detector, `test:sql` e uma bateria de regressão do fluxo interno (criar, editar, cancelar, bloqueio de grupo e semanal, Realtime) sobre o banco descartável com o gatilho instalado. F5 (alterações no app interno) em PRs separados e só leitura primeiro.

## 3. Modelo (esboço, não migration)

| Conjunto | Conteúdo essencial |
|---|---|
| `reserva_publica` | id, código público, data, horário, adultos, crianças, posições, valor, moeda, `criada_em`, `expira_em` (imutável), `estado`, `versao`, `pagamento_principal`, contato mínimo (retenção por D6), `reserva_id` (definitiva, após confirmar) |
| `linha_retida` | (data, original_base, posição) por retenção ativa; único entre retenções ativas |
| `idempotencia_reserva` | `chave_hash` único, assinatura, resultado, referência, retenção |
| `tentativa_pagamento` | id, `reserva_publica`, `identidade_hash` único por reserva, estado local (`iniciando`, `enviada`, `desconhecida`, `falhou`), id externo |
| `pagamento` | id externo único, tentativa, estado, valor, moeda, `atualizado_em` do provedor |
| `aviso_provedor` | id do evento único, assinatura verificada, resumo do corpo, processado em/resultado (caixa de entrada, só cresce) |
| `conciliacao` | reserva, pagamento, motivo (lista do contrato), aberta/resolvida em, responsável, resolução |

Requisitos obrigatórios da F3.0c (identidade persistente das tentativas, versão autoritativa, prazo imutável, conciliação posterior à confirmação, idempotência persistente, atomicidade, recuperação, proteção contra abuso) mapeiam respectivamente para `tentativa_pagamento`, `versao`, `expira_em` imutável, `conciliacao` + `pagamento`, `idempotencia_reserva`, transação única + lock por data, caixa de entrada + varredor + consulta por chave, tetos e limites da API.

## 4. Sequência mínima e dependências reais

| # | Fatia | Entrega | Depende de |
|---|---|---|---|
| 0 | Decisões D1–D10 | respostas do proprietário | — |
| 1 | F4.0 Harness | PostgreSQL descartável na CI, vetores de conformidade extraídos dos testes, replay das migrations atuais | nada do Codex; versão do PostgreSQL do hospedado (F2.1a) pode ser assumida e depois conferida |
| 2 | F4.1 Esquema | arquivos de migration das tabelas, gatilho e view, **testados só no descartável, não aplicados** | F4.0; **F2.1a/F2.1b** (base reconciliada e numeração); mapeamento de reserva externa → `reservas`/`hospedes` (primeiro item da fatia) |
| 3 | F4.2 Serviço transacional | reter, confirmar, expirar, aplicar aviso, idempotência, suíte de concorrência | F4.1 |
| 4 | F5 App interno | view de retenções na grade e mensagem do gatilho, só leitura | F4.2; decisão sobre o PR #10 (mesmo padrão transacional da F1.5A.1) |
| 5 | F6 Ambiente e API | ambiente separado, API, limites, CSP, papel de banco mínimo | F4.2; **F2.0** (Auth), **F2.2** (privilégios), F2.5 (superfícies separadas) |
| 6 | F7 Página | cliente da API no lugar do simulado, reabertura após recarregar, tetos | F6, D4, D5 |
| 7 | F8/F9 Mercado Pago Sandbox | pagamento, webhook, conciliação | F6, D7 |

Dependência real do Codex: **F2.1a/F2.1b só bloqueiam a fatia 2 em diante e qualquer aplicação hospedada**; a fatia 1 e o desenho podem seguir sem elas. F2.0 e F2.2 bloqueiam exposição pública (fatia 5). Nada disso exige tocar o trabalho do Codex nem o PR #10.

## 5. Decisões do proprietário

| # | Decisão | Recomendação |
|---|---|---|
| D1 | A recepção pode derrubar uma retenção do site? | Não; esperar expirar ou o visitante desistir. Se precisar, ação explícita e registrada que gera conciliação |
| D2 | Retenção em tabela própria ou em `reservas` | Tabela própria (§2); informar-se do custo: a grade precisa da view (F5) |
| D3 | Tolerância depois do prazo para pagamento já iniciado | Nenhuma (regra atual: pagou depois → conciliação) |
| D4 | Tetos e captcha: retenções abertas por visitante/contato e globais; captcha sim/não | 2 por contato e por IP; teto global por dia; captcha no pedido de retenção |
| D5 | Recarregar a página: guardar a chave no navegador ou enviar link por e-mail/WhatsApp | Guardar a chave só da reserva ativa, com prazo; link por mensagem em fatia posterior |
| D6 | Retenção de contato, chaves e avisos (LGPD) | Prazo curto para chaves e contato de retenções não confirmadas; avisos financeiros conforme obrigação contábil |
| D7 | Forma de pagamento do Sandbox (Pix, cartão, Checkout Pro) | Checkout Pro hospedado (sem dados de cartão no nosso sistema) |
| D8 | Política de estorno e conciliação (pendente desde RO-09) | A decidir antes da F9 |
| D9 | Onde roda a API (Edge Function do Supabase ou serviço próprio) e se haverá projeto Supabase separado para homologação | Projeto separado; escolha do hospedeiro conforme custo e suporte a transação direta |
| D10 | Ordem do PR #10 (alternativa B da F1.5A.1: integridade antes) | B, pois compartilha o padrão transacional |

Pendências técnicas sem decisão do proprietário: versão do PostgreSQL e disponibilidade de `pg_cron` no hospedado (F2.1a / F0.2B), mapeamento exato de reserva externa para `reservas`/`hospedes`, e se o varredor de expiração é permitido pela regra "nenhum agendamento antes da política de retenção" (aqui ele não exclui nada; confirmar).

## 6. Próxima ação exata

Revisão desta proposta e respostas D1–D10 (a bloqueante para a fatia 1 é D2; D9 é necessária antes da fatia 5). Depois, com autorização, F4.0 (harness e vetores de conformidade), sem migrations nem acesso hospedado.
