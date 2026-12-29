# PIL-00 — Integração das reservas online

Análise e planejamento (Claude, 2026-12-29). **Revisão 2**, após esclarecimento do proprietário. **Documento proposto, sem efeito até auditoria e decisão.** Base: main `93e00d14346107dbae729443e0e4b60879eb54ec`; PR #52 em `f74bbcb` (42ª migration, não integrada); PR #53 em `4f4fbd5`. Nada hospedado ou planilha foi consultado; nada foi implementado. Contrato: [PIL-00-contrato-api-publica](PIL-00-contrato-api-publica.md). Sequência: [PIL-00-caminho-critico](PIL-00-caminho-critico.md).

## 0. Premissas esclarecidas (2026-12-29)

1. A recepção registra as reservas reais no **Google Planilhas**, fonte oficial, a preservar integralmente.
2. O aplicativo com o Supabase atual é usado **só para testes**; o banco atual é descartável, sem obrigação de preservar registros. Deve ser tratado como contendo dados pessoais.
3. Descartável **não** é autorização para apagar.
4. A meta é o aplicativo substituir a planilha, integrado à landing page e ao Mercado Pago.

Isso substitui a leitura da revisão 1 e do PR #53 de que a recepção opera o aplicativo.

## 1. Recomendação

**Alternativa C: adaptar o aplicativo à base reconstruída em fatias verticais, priorizando o que o piloto exige.** Sem operação real no aplicativo, a vantagem principal de adaptar o banco atual (acrescentar pouco sem parar ninguém) deixa de existir, e tudo o que fosse construído sobre ele seria refeito. A recomendação anterior (banco atual) fica **retirada**.

## 2. Funcionamento atual do aplicativo

| Assunto | Como é hoje (evidência no código) |
|---|---|
| Arquitetura | Site estático (`firebase.json`) que fala direto com o Supabase (`supabase-js`). Não há servidor próprio |
| Login | `signInWithPassword`. Políticas do banco: qualquer usuário autenticado lê e escreve (`20260709135200_rls_policies.sql`) |
| Criação | `salvarReserva` (`service.js`): acha ou cria o cadastro em `hospedes`, calcula a posição livre no navegador, insere em `reservas`; em colisão (`23505`) recalcula e tenta de novo |
| Edição | `atualizarReserva`: atualiza o cadastro e a reserva em chamadas separadas |
| Movimentação | `salvarApenasHorario`, `alterarData`: avisa quando não há linha e, se confirmado, **usa posição além do limite sem registrar linha extra** |
| Cancelamento | Lógico (`cancelado_em`, `deposito_retido` manual); restauração recalcula a posição. Também existe exclusão definitiva |
| Bloqueios | Manual; automático para 4+ adultos (segunda linha, gravada em chamada separada e desligável); semanal, criado quando a data é aberta (`aplicar_bloqueios_semanais`, exige usuário) |
| Horários | 20:00 a 23:00 de 30 em 30 min, fixos em `state.js`. Outros horários têm 1 linha |
| Capacidade | 3 linhas por horário mais `config_dia.linhas_extras`. **Calculada só no navegador** |
| Tempo real | `postgres_changes` em `reservas`, `config_dia`, `config_sistema`, `notificacoes`; a tela refaz a consulta. Sessão aberta recebe reserva inserida por servidor |
| Notificação e log | Gatilho notifica só reservas do próprio dia; o log (`reservas_log`) é gravado pelo navegador |
| Proteção no banco | Índice único `reservas_posicao_ativa_unica` (data, bloco, posição) |

## 3. Última disponibilidade

### 3.1 Experimento (PostgreSQL 17 descartável, dados sintéticos)

Aplicadas as 20 migrations históricas; duas linhas ocupadas às 20:00; site e recepção disputando a terceira em duas conexões.

| Cenário | Resultado |
|---|---|
| Banco atual: recepção tenta a mesma posição 2 | espera e é recusada pelo índice único |
| Banco atual: recepção repete na posição 3, como o aplicativo faz | **aceita: 4 reservas num horário de 3 linhas** |
| Com protótipo de gatilho (limite + trava por dia): posição 3 | recusada; ficam 3 |
| Protótipo, com linha extra registrada em `config_dia` | posição 3 aceita |

O protótipo foi descartado e não está no repositório. O índice único sozinho **não** impede excesso de reservas. É prova do princípio, não homologação: faltam os cenários de §3.3.

### 3.2 Proteção necessária na alternativa A

1. **Trava por data** (`pg_advisory_xact_lock`) tomada por todo escritor que muda ocupação: gatilho em `reservas` e em `config_dia`, e a função do pagamento.
2. **Limite no banco**: posição nova precisa ser menor que linhas-base (3 nos horários do serviço, 1 nos demais, lidas de uma tabela) mais extras de `config_dia`.
3. **Só ocupação nova** (inserção, mudança de data/bloco/posição, restauração, desbloqueio invertido). Check-in e edição de linhas já existentes além do limite continuam funcionando.
4. **Redução de linhas** abaixo da maior posição ocupada é recusada.
5. **Função do pagamento** (`criar_reserva_paga`): com a trava, semeia o bloqueio semanal pendente, revalida antecedência, janela e capacidade, grava cadastro, reserva(s), linha de 4 adultos, vínculo financeiro, log e notificação **numa transação**. Falta de vaga não grava reserva.
6. **Aplicativo**: antes de abrir linha além do limite, gravar o extra em `config_dia`; tratar o código de erro novo. Sem isso, a proteção recusaria o "abrir nova linha" atual.

### 3.3 Cenários obrigatórios de aceite (todas as alternativas)

Dois pagantes, uma vaga. Site contra criação, movimentação e restauração da recepção. 4 adultos com uma e com duas linhas livres. Recepção removendo linha enquanto o pagamento confirma. Bloqueio semanal ainda não semeado. Webhook repetido e concorrente. Falha no meio da transação sem resíduo. Room service não consome linha.

### 3.4 Na base reconstruída

Grande parte já existe: tabelas sem escrita direta, verificação de linhas no banco (F15/G06, erro `RS002`), limite e redução de linhas controlados por F26/F27, travas ordenadas (F30), índice único e auditoria obrigatória. Falta a criação (F20), que adquire as travas e revalida, e a função do pagamento, que usa **o mesmo núcleo interno** da F20: recepção e site disputam pela mesma porta. O G06 sozinho não serializa; a garantia vem de travas e índice juntos e precisa de teste com duas conexões.

## 4. Incompatibilidades com a base reconstruída

| Na base reconstruída | Efeito no aplicativo atual |
|---|---|
| `reservas`, `hospedes`, `reservas_log`, `notificacoes` sem acesso direto (S2.4) | Todas as leituras e escritas acima param |
| Leitura por F32/F33; escrita por funções com versão e auditoria | Reescrever a camada de dados e a interface |
| Realtime por `sinais_realtime` | Trocar as assinaturas |
| Perfis obrigatórios (`perfis_funcionario`) | Provisionar usuários e perfis |
| Log imutável gravado só no servidor; exclusão real proibida | Remover gravação pelo navegador e exclusões |

### O que a base reconstruída já entrega e o que falta

Prontas nas 41 migrations: F32, F33, F05, F35, F36, F26–F28, F41, F39, F40, F11a/c, F30, F31, verificação de linhas, proteção do histórico, sinais de tempo real e perfis. A 42ª (PR #52) acrescenta apartamento e código por reserva e `principal_id`.

**Faltam:** F04 na forma nova (a existente é a antiga e está sem permissão de execução; a revisão 1 a listou como pronta, **por engano**), F11b, F12, F13, F14a–d, F20–F25, F29, F34, F37, a adaptação do aplicativo, o motor de pagamento, a API e o provisionamento.

## 5. Comparação das alternativas

- **A** — adaptar a arquitetura histórica (20 migrations) para receber pagamentos.
- **B** — completar na base reconstruída só as funções indispensáveis e então adaptar o aplicativo.
- **C** — mesma base e mesmo escopo de B, entregues em fatias verticais (função + tela), com o site ligado cedo.

| Critério | A | B | C |
|---|---|---|---|
| Reaproveita | Aplicativo inteiro, índice único, módulos JS, protótipo | 41+1 migrations, suítes, módulos JS, protótipo, telas do app | O mesmo de B |
| Falta | Proteção de capacidade, perfis e fechamento de acesso, motor, API | F04, F20–F25, F34, adaptação integral do app, motor, API | O mesmo de B |
| Dependências indispensáveis | Conferir o banco hospedado, F2.0, endurecer políticas, E-09 | Decisão sobre #52, adendo à EEP para o pagamento, perfis, projeto novo, E-09 | Iguais às de B |
| Complexidade | Menor até o piloto; alta no total | Alta, com uma adaptação grande do app | Média a alta; mesma soma de B, em partes menores |
| Retrabalho | **Alto**: motor, segurança e tela refeitos na migração | Baixo | Baixo; telas ficam parcialmente desligadas durante a transição (só em teste) |
| Segurança | **Maior risco**: políticas liberam tudo a autenticados; log gravado pelo navegador | Menor: acesso só por funções, auditoria obrigatória | Igual a B |
| Regressão | Baixa no início; alta na migração posterior | Alta: tudo muda de uma vez, erro aparece tarde | Média: cada fatia é testada ao entrar |
| Mercado Pago | Compatível, sobre função nova | Compatível; reaproveita travas, auditoria e idempotência | Igual a B, testado mais cedo |
| Histórico de clientes | Não tem: cadastro deduplicado e alterado a cada reserva | Compatível (REL: `principal_id`, contexto por reserva) | Igual a B |
| Telefone internacional | Exige corrigir a máscara atual | Banco aceita texto livre; corrigir na tela | Igual a B, na fatia de criação |
| Fatias até o piloto (Claude) | ~6, mais ~10 depois para chegar à base nova | ~9 | ~8 (7 se atendimento de mesa ficar para depois) |
| Primeiro teste integrado | ~3ª fatia | ~7ª fatia | ~4ª fatia |
| Evolução | Duas migrações: agora e depois para a base nova | Uma, direta | Uma, direta |

As quantidades são estimativas de planejamento (uma fatia = um PR), sem prazo.

## 6. Da planilha ao aplicativo

**Regra:** em cada momento existe **uma única fonte de disponibilidade**. O site nunca abre enquanto a planilha for a fonte oficial, e não há sincronização permanente entre as duas.

| Etapa | Fonte oficial | O que se faz | Saída |
|---|---|---|---|
| T0 Construção | Planilha | Aplicativo e site só em ambiente de teste, **dados sintéticos** | Cenários aprovados |
| T1 Ensaio | Planilha | Recepção treina com serviços fictícios, inclusive concorrência, cancelamento e linha extra | Aceite da recepção |
| T2 Preparação | Planilha | E-09 aprovada, projeto novo, acessos; definir data de corte | Autorizações específicas |
| T3 Carga e conferência | Planilha, com registro pausado na janela | Lançar no aplicativo só as reservas **futuras** (digitação ou importação autorizada); conferir por data e horário quantidade, pessoas e bloqueios, e assinar | Zero divergência |
| T4 Virada interna | **Aplicativo** | Planilha passa a somente leitura, preservada; site ainda fechado; dias de operação assistida | Operação estável |
| T5 Abertura pública | Aplicativo | Site aberto com limites e responsável | Decisão do proprietário |

- **Reversão antes de T5:** voltar à planilha, lançando nela o que foi criado no aplicativo, a partir de um relatório.
- **Reversão depois de T5:** primeiro desligar novas intenções; pagamentos em trânsito continuam sendo tratados no aplicativo; a volta à planilha exige conferir reservas pagas. Não é simples.
- O histórico da planilha não precisa ser importado para o piloto. Se for, é especificação própria (categoria "não informado" quando não houver evidência).

## 7. E-09, segurança, privacidade e operação

- **E-09** (decisão do proprietário: antes de dados reais, portanto antes de T3): campos coletados, guarda de intenções não pagas, reservas e avisos do provedor, exclusão/anonimização e responsável. A EEP a fixa "antes da F4"; começar o motor com dados sintéticos antes da aprovação precisa de decisão (D3).
- Aviso de privacidade e ciência na página; nenhum dado pessoal em URL ou log; ao provedor só o necessário.
- **Banco atual:** por conter dados pessoais, conferir agora cadastro público e acesso anônimo (F2.0), com autorização própria, e decidir depois o descarte.
- Tabelas de pagamento fechadas; credenciais só no servidor; limite de taxa e tamanho; só a origem do site.
- Plano que não pause o projeto, backup conferido, alerta de ocorrência financeira, contato de atendimento, chave para desligar novas intenções.
- Texto de cancelamento e estorno aprovado antes de T5.

## 8. Riscos

| # | Risco | Tratamento |
|---|---|---|
| R1 | Aplicativo adaptado não funciona no banco atual | Não publicar a versão adaptada sobre ele |
| R2 | Recepção sem o aplicativo pronto para tudo o que a planilha faz | Listar o uso real da planilha antes de T1 (D2) |
| R3 | Dupla digitação ou duas fontes na virada | Janela de corte e conferência assinada (§6) |
| R4 | Sem retenção, dois clientes pagam pela última vaga (RO-13) | Ocorrência, aviso e estorno manual |
| R5 | Cookie de recuperação entre domínios diferentes | Mesmo domínio ou revisar a decisão D5 da F4–F7 |
| R6 | Mercado Pago confirmado só por resumos de busca | Ler a documentação e testar antes da fatia do provedor |
| R7 | PR #52 não integrado muda a base da primeira fatia | Decidir o #52 antes |

## 9. Decisões do proprietário

| # | Decisão | Recomendação |
|---|---|---|
| D1 | Alternativa A, B ou C | **C** |
| D2 | O que a planilha faz hoje e é indispensável no primeiro dia (mesas, chegada, cronômetro?) | Listar; o que a planilha não faz fica para depois |
| D3 | Iniciar o pagamento (F4) com dados sintéticos antes de concluir a S2 e de aprovar a E-09 | Sim, mantendo E-09 obrigatória antes de dados reais |
| D4 | Integrar o PR #52 antes da primeira fatia | Sim, após a auditoria |
| D5 | Mesmo domínio para a API ou revisão do cookie | Mesmo domínio, se possível |
| D6 | Validade técnica do link/PIX (não retém mesa) | Curta, ex.: 30 min |
| D7 | Aviso de "pago sem reserva" | Proprietário e financeiro, fora do sino geral |
