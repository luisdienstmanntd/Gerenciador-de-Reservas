# F4–F7 — Proposta técnica do motor transacional de reservas (MVP com Mercado Pago Sandbox)

> **Regra vigente RO-13 — decisões P1–P11 aprovadas pelo proprietário.** Reserva só após pagamento verificado e revalidação transacional da capacidade; pagamento pendente não ocupa mesa. Não há cronômetro comercial. A pré-verificação antes do pagamento é obrigatória e não retém disponibilidade. O aviso de risco ao cliente vem antes do pagamento. Sem disponibilidade após pagamento aprovado: ocorrência financeira, aviso imediato na página, atendimento humano e estorno integral inicialmente manual. Só cartão de crédito e PIX. F7 retirada sem renumeração; F5a é requisito de proteção transacional das operações internas que afetam capacidade, e F5b é complementar e adiável. Intenções pendentes só podem aparecer no painel financeiro autorizado. O conteúdo histórico abaixo fica preservado e é superado onde divergir. Esta atualização é exclusivamente documental; nada foi implementado.

**Proposta revisada em 2026-12-10 (decisões D1–D10 do proprietário e ajustes T1–T8 da revisão independente); nada implementado.** Sem migration executável, sem acesso ao Supabase hospedado, sem Mercado Pago, sem credenciais, sem deploy. Base: main `c8a06f1`; revisão do SHA `e9dfc11`. Não repete inventários: usa `docs/F3.0-mapa-motor-reservas.md`, `F3.0b-contrato-reserva-publica.md`, `F3.0c3-contrato-idempotencia.md`, `F0.2*`, `F1.5A.1-integridade-transacional.md` e `F2-plano-seguranca.md`. O trabalho do Codex (F2.1a, branch `audit/f2-1a-migration-inventory`, `8c96a3f`) foi lido só em leitura: hoje contém apenas o checkpoint inicial, sem inventário.

## Fatos do banco que a proposta usa (do repositório; o hospedado não foi tocado)

- Uma reserva, bloqueio ou "somente hóspedes" ativo por `(data, original_base, posicao)`: índice único parcial `reservas_posicao_ativa_unica`.
- O banco **não** limita o número de linhas por horário nem aplica bloqueios de grupo e semanais na gravação: quem escreve (app interno, hoje) decide, em chamadas separadas.
- O app interno grava direto em `reservas` pelo cliente Supabase (RLS "qualquer autenticado"; F2.4 troca por perfis). Não existe camada de servidor.
- Os contratos puros em `js/core/` já recebem `reservasTemporarias` como fonte de ocupação e já implementam planejamento de linhas, expiração e a máquina de estados do pagamento.

## 1. Arquitetura recomendada (resumo)

Uma **API pública em ambiente separado** (F6) executa os módulos puros de `js/core/` **dentro de uma transação PostgreSQL** (conexão direta, papel de banco próprio e mínimo; nunca `service_role` no navegador). O banco é o juiz final: restrições e gatilho garantem a regra mesmo se o código da API errar. Uma só implementação das regras (JS), com os mesmos vetores de teste rodando contra o banco. Reimplementar `processarPagamento` e o planejamento em plpgsql foi descartado (duas fontes de verdade); só reconsiderar se a hospedagem escolhida (D9) não permitir transação direta.

## 2. Decisões do proprietário (2026-12-10)

| # | Decisão | Consequência no desenho |
|---|---|---|
| D1 | Recepção não cancela normalmente retenção do site; intervenção gerencial só excepcional, explícita, auditada e tratada financeiramente | Função própria, só perfil gerencial (F2.4), grava evento de auditoria e `conciliacao`; pagamento posterior vira ocorrência para estorno manual (D8) |
| D2 | Retenções em tabela própria, separada de `reservas` | §3 |
| D3 | Nenhuma tolerância após a expiração; pagamento tardio gera conciliação | Já é o comportamento do contrato |
| D4 | Uma retenção ativa por contato; limites configuráveis por visitante, IP e capacidade global; avaliar CAPTCHA antes de criar a retenção; sem bloquear às cegas redes compartilhadas | §3 (limites) |
| D5 | Recuperar a reserva por cookie seguro, `HttpOnly`, `Secure` e temporário; avaliar domínio e CSRF; chave nunca em URL nem em log | §4 |
| D6 | Política de retenção pendente | Só dados sintéticos até decidir; prazos ficam configuráveis |
| D7 | Checkout Pro hospedado pelo Mercado Pago; contrato e endpoints oficiais a validar na F8 | §5 |
| D8 | Conciliação manual e estorno autorizado, inicialmente; política comercial e legal pendente antes de operar de verdade | Nenhum estorno automático |
| D9 | Supabase independente para homologação; hospedagem da API a definir (suporte transacional, segurança, custo) | Critérios na fatia 5 |
| D10 | Alternativa B: integridade transacional antes de integrar o PR #10 | Trilha própria, fora do caminho crítico de F4.0–F4.2 |

## 3. Banco: retenções, unicidade, locks e relógio

**Modelo (esboço, não migration).**

| Conjunto | Conteúdo essencial |
|---|---|
| `reserva_publica` | id, código público, data, horário, adultos, crianças, posições, valor, moeda, `criada_em`, `expira_em` (imutável por gatilho), `estado`, `versao` (autoritativa, crescente), `pagamento_principal`, contato mínimo, `contato_hmac`, `reserva_id` (definitiva, após converter) |
| `linha_retida` | uma linha por posição retida: data, original_base, posição, `retencao`, `janela` (`tstzrange`); histórico nunca apagado |
| `idempotencia_reserva` | `chave_hash` único, assinatura (hash, sem dados pessoais), resultado (`criada`, `indisponivel`, `abandonada`), referência |
| `tentativa_pagamento` | id, reserva, identidade única por reserva, estado local (`iniciando`, `enviada`, `desconhecida`, `falhou`), id externo |
| `pagamento` | id externo **único globalmente**, tentativa, estado, valor, moeda, `atualizado_em` do provedor |
| `aviso_provedor` | id do evento único, assinatura verificada, resumo do corpo, resultado do processamento (caixa de entrada, só cresce) |
| `conciliacao` | reserva, pagamento, motivo (lista do contrato), aberta/resolvida em, responsável, resolução |
| `limite_abuso` | limites configuráveis (não constantes no código) |

**T2 — Unicidade com expiração, sem `now()` em índice.** Índice parcial não pode depender do relógio. Em vez disso, `linha_retida` usa uma **restrição de exclusão** `EXCLUDE USING gist (data WITH =, original_base WITH =, posicao WITH =, janela WITH &&)` (extensão `btree_gist`, a confirmar disponível). A janela é `[criada_em, fim)` com `fim = expira_em`; desistência, conversão ou intervenção **encurtam** o fim, nunca apagam a linha. Uma retenção nova começa depois do fim da antiga, então linhas expiradas são reutilizadas **sem varredor** e o histórico fica. O mesmo recurso garante "uma retenção ativa por contato" (D4) sobre a janela de `reserva_publica` com `contato_hmac`.

**T3 — Protocolo de locks.** Um único tipo de lock: `pg_advisory_xact_lock` por data. Regras: (1) o lock é adquirido num comando próprio e **antes** de qualquer leitura de decisão (em `READ COMMITTED` cada comando seguinte enxerga o que o dono anterior confirmou); (2) operação que toca várias datas (mover de data, lote) trava as datas **distintas em ordem crescente**, antes de qualquer trava de linha (`FOR UPDATE` por id crescente); (3) o gatilho em `reservas` trava só a data de `NEW`; gravação em lote multi-data direta não é suportada e deve passar por função que ordena as datas; (4) `lock_timeout` curto e `statement_timeout`; estouro (`55P03`) volta como "tente de novo", **sem retry automático** em operação interna que não é idempotente; na API, repetir é seguro porque a chave de idempotência está persistida. Mudança de data, horário ou posição de uma reserva existente é tratada pelo gatilho na posição de destino.

**T5 — Relógio autoritativo.** `now()` é o início da transação e fica velho depois de esperar um lock. Toda decisão de expiração e de antecedência usa o instante lido **depois** de obter o lock (`clock_timestamp()` por uma função única `osteria.agora()`); `criada_em` e `expira_em` nascem desse instante. Teste obrigatório: B espera o lock de A por mais que o tempo que falta para a retenção expirar e, ao entrar, enxerga a linha livre. O relógio de teste é obtido **substituindo `osteria.agora()` apenas no banco descartável**; não há desvio de relógio no código de produção.

**T4 — Conversão sem janela e sem bypass.** `confirmar_retencao` roda numa só transação com o lock da data: (1) revalida capacidade e linhas; (2) **encurta a janela** da própria retenção (fim = agora) e marca `convertida`; (3) insere a reserva definitiva em `reservas`; (4) atualiza `reserva_publica` (estado, `versao`, `reserva_id`, `pagamento_principal`). O gatilho **não tem exceção nem variável de sessão**: como a janela já foi encerrada no passo 2, o INSERT do passo 3 passa pela mesma regra de qualquer um. Nenhum outro processo entra entre os passos (espera o lock) e qualquer falha desfaz tudo. A função só tem `EXECUTE` para o papel da API; o navegador nunca a alcança.

**Impedir site × recepção.** O gatilho `BEFORE INSERT/UPDATE` em `reservas` toma o lock da data e recusa a posição se houver `linha_retida` com janela contendo o instante autoritativo; sem retenções ativas não age. Quem chega primeiro ao lock vence.

**T6 — Caminhos internos que alteram disponibilidade** (inventário de `js/features/reservas/service.js` e `js/core/database.js`; o hospedado não foi consultado):

| Caminho | Como altera a ocupação | Coberto só por gatilho em INSERT/UPDATE de `reservas`? |
|---|---|---|
| `salvarReserva` (criar/editar) | calcula posição no cliente a partir de leitura do bloco e grava; depois cria bloqueios de grupo em gravações separadas | Posição sim (gatilho recusa); grupo não: várias gravações independentes, falha parcial é preexistente |
| `excluirReserva`, `cancelarReserva` | apagam ou marcam `cancelado_em`; um gatilho do banco limpa bloqueios | Libera linha: nada a proteger, mas deve encerrar a janela de retenção só se for do site (não é) |
| `restaurarReserva` (desfazer cancelamento), recriar a partir do log | reocupa uma posição antiga; pode colidir com retenção criada enquanto estava cancelada | Só se o gatilho tratar a transição `cancelado_em` → nulo como ocupação (**deve**) |
| `salvarApenasHorario`, `alterarData` | movem reserva (horário/data), recalculam posição no cliente | Sim, na posição de destino; leitura prévia do cliente fica velha (corrida preexistente) |
| `desbloquearReserva`, `atualizarBloqueio` | bloqueios individuais | Sim (são linhas de `reservas`) |
| Bloqueio de grupo (`_verificarBloqueioAutomatico`, `_reconciliar…`) | várias gravações para as linhas seguintes | Cada gravação é checada; o conjunto não é atômico |
| `aplicarBloqueiosSemanais` (RPC) | semeia bloqueios em transação | Sim, linha a linha; **precisa** do lock por data para não competir |
| `removerLinhaDoBloco`, `limparFantasmasDoDia` | apagam e **deslocam posições** em laço (`posicao - 1`) | Não: laço de várias gravações pode esbarrar numa retenção no meio e ficar pela metade |
| `config_dia.linhas_extras` (upsert) e `config_sistema` | mudam a **capacidade**, não gravam em `reservas` | **Não**: nenhum gatilho em `reservas` vê. Retenção em linha extra continua válida até expirar; a confirmação revalida a capacidade e, se faltar, aplica `sem_linha_na_confirmacao` |
| Configuração de horários | fixa no código (`getHorariosPadrao`) | Fora do banco; mudança exige rever os vetores de teste |
| Atender, mesa, observações | não alteram disponibilidade | Não se aplica |

Conclusão: o gatilho cobre as colisões de **posição**; não cobre capacidade (config), grupos em várias gravações nem laços de deslocamento. Tratamento: (a) capacidade é revalidada na confirmação; (b) a F5 move grupo, deslocamento e semeadura para funções transacionais sob o mesmo lock, uma de cada vez, com testes de regressão do comportamento atual antes de mudar; (c) até lá, o erro do gatilho aparece à recepção com mensagem própria e as operações multi-gravação mantêm a não atomicidade preexistente (documentada, não piorada).

**Expiração sem navegador.** É lógica: toda consulta e todo gatilho usam a janela e o instante autoritativo. Materializar `estado = expirada` e notificar é **opcional** e idempotente, feito sob demanda pela API ao ler a reserva ou por tarefa agendada da API. Evidência histórica de 2026-12-07 (F0.2B, resumo público): extensões de agendamento e rede não estavam instaladas; a versão do PostgreSQL foi registrada como 17 no relatório privado da F0.2 (o resumo público não a traz). **Configuração atual não verificada** e o hospedado não foi acessado nesta fatia; reconfirmar antes de aplicar qualquer coisa. Por isso nada do desenho depende de `pg_cron`/`pg_net`.

**Visível ao sistema administrativo (T1).** Postgres Changes não publica views. Opções: (a) publicar a tabela `linha_retida` (sem dados pessoais) com RLS de leitura só para a equipe; (b) **recomendada**: Broadcast privado do Realtime como sinal de invalidação (sem payload), seguido de nova consulta à view `retencoes_ativas`. Como a expiração não gera evento, a grade agenda uma nova consulta para o menor `expira_em` visível, ao voltar a aba e em intervalo, e calcula a janela com o relógio do servidor. Escolha final e RLS do canal validadas na F5, em ambiente de homologação.

## 4. API, abuso e recuperação

- **Endpoints** com o formato dos adaptadores que a página já usa (`disponibilidade.*`, `pagamento.iniciar/consultar/pagar/desistir`) mais o webhook; a troca no front é `principal.js` e o `connect-src` do CSP. Sem acesso anônimo direto a tabelas.
- **Abuso (D4):** uma retenção ativa por contato (exclusão por `contato_hmac`); limites por visitante, IP e globais lidos de `limite_abuso`; CAPTCHA antes de criar a retenção, de forma progressiva e não como bloqueio por IP isolado, para não punir redes compartilhadas; limites por IP mais folgados que por contato; valores definidos na implementação e fora do repositório público.
- **Recuperação por cookie (D5):** cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite`, `Max-Age` igual ao prazo restante, sem a chave em URL, corpo de log ou erro. Exige API no **mesmo site** da página (subdomínio do mesmo domínio); fora disso `SameSite=None` enfraquece a proteção e deve ser evitado. CSRF: método não seguro exige cabeçalho próprio e checagem de `Origin`, além de `SameSite`. A arquitetura de domínio entra na decisão D9.
- **Hash:** chaves de reserva têm 128 bits aleatórios: SHA-256 basta para guardá-las. Dados de baixa entropia usados em limites (contato, IP) usam HMAC com segredo do servidor, para não gravar nem permitir recuperar o valor.

## 5. Pagamentos, recuperação e Mercado Pago (T7)

- **Tentativa persistente:** a linha de `tentativa_pagamento` é gravada e **confirmada antes** de qualquer chamada de rede; nenhuma transação nem lock fica aberto durante chamada ao provedor. Depois da resposta, uma segunda transação registra o resultado. Resultado desconhecido (timeout) fica `desconhecida` e é resolvido por consulta ao provedor e conciliação, nunca por nova cobrança presumida.
- **Unicidade global** do id externo de pagamento; id repetido em outra reserva abre ocorrência. Avisos entram na caixa de entrada com id de evento único e são processados de forma idempotente (o contrato já ignora versão repetida e ordena por `atualizadoEm`).
- **Idempotência do provedor não é presumida.** Com Checkout Pro, o que se cria primeiro é uma *preferência*, não uma cobrança; o valor só é cobrado quando o comprador paga. Se isso se confirmar na documentação oficial, uma preferência duplicada por resposta perdida não duplica cobrança, e a duplicidade de pagamento continua tratada por `pagamento_duplicado`. A garantia de idempotência de cada endpoint (preferência, consulta de pagamento, estorno) será conferida na F8 contra a documentação oficial; até lá é hipótese.
- Webhook: verificar a assinatura **e** buscar o pagamento no provedor pelo id; só então chamar `processarPagamento` com `verificadoNoServidor: true`. Credenciais só em segredos do ambiente da API; dados sintéticos; usuários de teste do provedor.

## 6. Segurança (T8, sem detalhes exploráveis)

Tabelas das fatias novas com RLS ligada e **sem política** para `anon`/`authenticated`; privilégios dessas tabelas só para o papel da API, que recebe apenas `EXECUTE` nas funções necessárias e nenhum privilégio amplo; funções `SECURITY INVOKER` sempre que possível e, se alguma precisar privilégio, `search_path` fixo, dono mínimo e `EXECUTE` revogado do público. Privilégios padrão de novos objetos (achado da F0.2B) devem ser tratados antes (F2.2) ou revogados na própria migration, com teste da matriz. Webhook autenticado por assinatura; endpoints gerenciais exigem perfil (F2.4). A superfície pública fica em destino e papel próprios (F2.5), sem código administrativo. Nenhum segredo, valor de limite ou endpoint é publicado neste repositório.

## 7. F4.0 — Harness de PostgreSQL descartável (detalhe)

**Objetivo:** provar técnicas e medir a base atual, **sem** criar o esquema da F4.1 e sem segunda fonte de verdade.

| Item | Especificação |
|---|---|
| Versão e imagem | PostgreSQL **17** (versão histórica do hospedado, a reconfirmar), imagem oficial fixada **por digest** (`postgres:17.x@sha256:…`); o digest é resolvido e conferido ao implementar (`imagetools inspect`) e só muda por PR. Alternativa a avaliar: imagem do Supabase, mais fiel e mais pesada; comparar em PR separado |
| Ambiente efêmero | contêiner `--rm` em rede Docker `--internal` (sem saída para a internet), nome único por execução, senha aleatória por execução; nada hospedado, nenhuma credencial real, dados 100 % sintéticos |
| Fidelidade | só stubs do que é do Supabase (papéis `anon`/`authenticated`/`service_role`, esquema `auth` mínimo); **nenhuma tabela do aplicativo é reescrita** |
| Conexões | várias conexões reais por teste (cliente `pg` do Node; nova dependência de desenvolvimento, com lockfile, a aprovar no PR da F4.0) |
| Determinismo | barreiras por **condição**, não por tempo: A abre transação e toma o lock; o teste espera até `pg_stat_activity` mostrar B em `wait_event_type = 'Lock'`; só então libera A e confere o resultado de B. Sem `sleep` como sincronização |
| Relógio | `osteria.agora()` substituída só no banco descartável por versão controlável; testes de expiração durante espera de lock |
| Tempo máximo | `lock_timeout`/`statement_timeout` por sessão, tempo máximo por teste e por suíte, `timeout-minutes` no job |
| Limpeza | `--rm`, rede e contêiner com nome da execução removidos em `finally` e em etapa `if: always()` da CI |
| Evidência | relatório JSON por execução (versão e digest, ordem dos eventos, tempos, esperas observadas), publicado como artefato; comando único para reproduzir local |
| PGlite | `test:sql` e o PGlite atuais permanecem como estão; o harness é um job novo, **não obrigatório** até estabilizar |

**Dois níveis, separados:**
1. **Replay histórico (informativo):** aplica `supabase/migrations/` na ordem, como estão, em banco descartável e registra por arquivo se executa. É o *baseline do repositório*, **não** equivale ao hospedado (reconciliação é da F2.1a/F2.1b). Falha de replay é reportada como insumo para a F2.1a e **não é corrigida no harness**.
2. **Harness mínimo (o que a F4.0 entrega):** auto-testes do próprio mecanismo (barreira, detecção de espera, relógio, timeouts, limpeza) e experimentos em **esquema temporário descartado ao fim** que provam as técnicas T2–T5 (exclusão por janela com reuso de linha expirada, ordem de locks sem deadlock e a prova do deadlock com ordem inversa, visibilidade após espera, `clock_timestamp()` × `now()`), mais a corrida real que já existe: duas inserções na mesma posição (índice único atual) e restauração × inserção. Esses objetos são experimentos, nunca migrations.

**Fora da F4.0:** tabelas, gatilho, funções e view da F4.1; qualquer migration executável; API; acesso hospedado.

## 8. Sequência mínima e dependências reais (proposta histórica; superada pela seção RO-13 vigente)

| # | Fatia | Entrega | Depende de |
|---|---|---|---|
| 0 | Decisões | D1–D10 respondidas (D6 e D8 com pendências comerciais) | — |
| 1 | F4.0 Harness | §7 | autorização específica; nada do Codex |
| 2 | F4.1 Esquema | arquivos de migration, testados só no descartável, não aplicados | F4.0; **F2.1a/F2.1b** (base reconciliada e numeração); mapeamento de reserva externa → `reservas`/`hospedes`; autorização específica. **Não iniciar antes** |
| 3 | F4.2 Serviço transacional | reter, confirmar, expirar, aplicar aviso, idempotência, suíte de concorrência | F4.1 |
| T | Trilha D10 | integridade transacional (F1.5A.1, alternativa B) antes de integrar o PR #10 | decisão de desenho; independente de F4.0–F4.2 |
| 4 | F5 App interno | funções transacionais para grupo, deslocamento e semeadura; view e sinal de retenções na grade; mensagem do gatilho; regressão do fluxo interno | F4.2; trilha D10 |
| 5 | F6 Ambiente e API | Supabase de homologação, hospedagem da API (D9), limites, CSP, cookie, papel mínimo | F4.2; **F2.0**, **F2.2**, F2.5 |
| 6 | F7 Página | cliente da API no lugar do simulado, recuperação por cookie, tetos | F6 |
| 7 | F8/F9 Mercado Pago Sandbox | Checkout Pro, webhook, conciliação; validar contrato oficial | F6; D7, D8 |

Dependência real do Codex: **F2.1a/F2.1b bloqueiam a F4.1 em diante e qualquer aplicação hospedada**; a F4.0 e este desenho seguem sem elas. F2.0 e F2.2 bloqueiam exposição pública. Nada exige tocar o trabalho do Codex nem o PR #10.

## 9. Pendências

- Do proprietário: política definitiva de retenção (D6), política comercial e legal de estorno (D8), hospedagem da API (D9).
- Técnicas a confirmar: disponibilidade de `btree_gist` e do Broadcast privado no hospedado; versão atual do PostgreSQL e das extensões (histórico: 17, sem `pg_cron`/`pg_net`); mapeamento de reserva externa; garantia de idempotência de cada endpoint do Mercado Pago (F8); digest da imagem (F4.0).

## 10. Próxima ação exata

Revisão final desta proposta. Depois, com autorização específica, F4.0 (harness e experimentos da §7), sem migrations, sem F4.1 e sem acesso hospedado.


## 9. Roadmap vigente após RO-13 (P1–P11 aprovadas)

> **Nota S1 (2026-12-14, sequência da estratégia C → B, PR #38):** a ordem vigente é S0 → S1 → S2 → F4.1 → F4.2 → F5a → provisionamento hospedado → F2.5/F6 → F8/F9 → F10 → F11 → F12 → F13. A F4.1 passa a depender da S2 (baseline local validado) em vez da reconciliação com o hospedado; o escopo das fatias abaixo não muda. Ver `docs/S1-requisitos-nova-base.md` §7.

Este bloco normativo substitui a sequência histórica da seção 8 onde houver divergência. F7 é retirada sem renumerar as fases seguintes.

| Fase/fatia | Escopo vigente | Necessidade para MVP Sandbox |
|---|---|---|
| F4.1 | Esquema para intenção sem retenção, pagamento, idempotência e ocorrência. Sem tabela/janela de retenção de disponibilidade. | Essencial; depende da reconciliação F2 e autorização específica. |
| F4.2 | Pré-verificação obrigatória; iniciar pagamento; verificar aviso e pagamento no servidor; revalidar validade comercial e capacidade transacionalmente; criar reserva ou ocorrência, idempotente. | Essencial. |
| F5a | Operações internas que alterem capacidade/disponibilidade (criar, editar, cancelar ou mover reservas; bloquear/liberar posições; alterar a capacidade/configuração de disponibilidade; abrir, fechar ou alterar linhas extras; semeadura que ocupe posições) usam a mesma proteção transacional e lock/revalidação da confirmação pública. Cobrir a concorrência e regressões. Nenhuma operação que afete capacidade vai para F5b. | **Obrigatória antes do fluxo público integrado.** |
| F5b | Melhorias complementares que não mudam capacidade: ergonomia/observabilidade administrativa e expansão de hardening de caminhos secundários. | Adiável; nunca absorve uma operação que afete capacidade. |
| F6 | API e ambiente isolados, controles de acesso, CSP e recuperação segura de intenção. | Essencial. |
| F7 | Reserva temporária/prazo de pagamento. | **Retirada por RO-13; numeração preservada.** |
| F8/F9 | Checkout Sandbox por cartão de crédito e PIX; webhook verificado; conciliação e ocorrência; estorno integral inicialmente manual. | Essencial. |
| F10 | Painel financeiro mínimo, com intenções pendentes somente para perfis autorizados. | Essencial para operação assistida; BI completo pode ser adiado. |
| F11/F12 | Página com pré-verificação não vinculante e aviso obrigatório antes do pagamento; aviso imediato e atendimento humano se faltar capacidade; homologação integrada com dados sintéticos. | Essencial antes de concluir o MVP Sandbox. |
| F13/F14 | Produção, monitoramento e manutenção. | Fora do MVP Sandbox; dependem de nova autorização e prontidão operacional. |

### Decisões comerciais consolidadas

- Sem cronômetro comercial ou reserva por pagamento pendente. Retenção/purga de dados da intenção é decisão administrativa separada (P4).
- Checar antecedência antes do pagamento e validade comercial novamente na confirmação (P3).
- A prioridade concorrente é da primeira transação válida que obtiver disponibilidade no lock e passar a revalidação; timestamps isolados não garantem lugar (P9).
- Só classificar SQLSTATE 23505 como indisponibilidade se o diagnóstico identificar `reservas_posicao_ativa_unica`; outras violações de unicidade são erros de integridade. O pagamento verificado precisa sobreviver ao rollback da tentativa de reserva; registrar ocorrência idempotente em transação persistente própria e permitir recuperação se a gravação falhar.
- Avisar o cliente antes do pagamento (P5). Se pagamento aprovado não gerar reserva: abrir ocorrência, exibir aviso imediatamente, oferecer atendimento humano e iniciar estorno integral manual (P1/P10).
- Intenções pendentes não aparecem em grade ou consulta pública; somente no painel financeiro autorizado (P7). A pré-verificação é obrigatória e não retém disponibilidade (P8).

### Caminho mínimo do MVP Sandbox

1. Resolver dependências F2 e confirmar autorização própria para a fatia.
2. F4.1/F4.2: implementar e validar em ambiente descartável, com dados sintéticos, sem retenção; confirmação só após pagamento verificado e revalidação transacional.
3. F5a: proteger toda operação interna de capacidade e testar concorrência com o fluxo público.
4. F6: disponibilizar API em ambiente isolado e seguro.
5. F8/F9: integrar cartão e PIX Sandbox, webhooks, ocorrência e procedimento manual de estorno.
6. F10 mínimo, F11 página com todos os avisos e F12 homologação ponta a ponta.
7. F5b, BI completo, política/rotina administrativa de purga e F13/F14 permanecem adiáveis ou posteriores. Este caminho não autoriza implementação nem produção.

