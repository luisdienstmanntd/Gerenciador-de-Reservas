# PIL-00 — Integração das reservas online ao sistema atual

Análise e planejamento (Claude, 2026-12-29). **Documento proposto, sem efeito até auditoria e decisão do proprietário.** Base: main `93e00d14346107dbae729443e0e4b60879eb54ec`. Lidos também `docs/PILOTO-E-EVOLUCAO.md` no PR #53 (head `4f4fbd5`). Nada hospedado foi consultado; nada foi implementado. Contrato: [PIL-00-contrato-api-publica](PIL-00-contrato-api-publica.md). Sequência: [PIL-00-caminho-critico](PIL-00-caminho-critico.md).

## 1. Recomendação

Levar o piloto **sobre o esquema do banco atual** (cadeia histórica de 20 migrations), com um acréscimo pequeno e isolado: proteção de capacidade no banco, tabelas fechadas de pagamento, uma função transacional e uma API de servidor. A base reconstruída continua depois do piloto e recebe o motor já provado.

Isso **contraria a estratégia aprovada** (C → B; PR #38 e roadmap da S1: F4.1 só depois da S2) e a orientação do PR #53 de manter o ambiente atual intacto. Só vale com decisão expressa do proprietário (D1, §8). A alternativa que respeita a estratégia está em §4 e é bem mais longa.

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

## 3. Última disponibilidade: falha atual e proteção

### 3.1 Experimento (PostgreSQL 17 descartável, dados sintéticos)

Aplicadas as 20 migrations históricas; duas linhas ocupadas às 20:00; site e recepção disputando a terceira em duas conexões.

| Cenário | Resultado |
|---|---|
| Banco atual: recepção tenta a mesma posição 2 | espera e é recusada pelo índice único |
| Banco atual: recepção repete na posição 3, como o aplicativo faz | **aceita: 4 reservas num horário de 3 linhas** |
| Com protótipo de gatilho (limite + trava por dia): posição 3 | recusada; ficam 3 |
| Protótipo, com linha extra registrada em `config_dia` | posição 3 aceita |

O protótipo foi descartado e não está no repositório. O índice único sozinho **não** impede excesso de reservas. É prova do princípio, não homologação: faltam os cenários de §3.3.

### 3.2 Proteção proposta

1. **Trava por data** (`pg_advisory_xact_lock`) tomada por todo escritor que muda ocupação: gatilho em `reservas` e em `config_dia`, e a função do pagamento.
2. **Limite no banco**: posição nova precisa ser menor que linhas-base (3 nos horários do serviço, 1 nos demais, lidas de uma tabela) mais extras de `config_dia`.
3. **Só ocupação nova** (inserção, mudança de data/bloco/posição, restauração, desbloqueio invertido). Check-in e edição de linhas já existentes além do limite continuam funcionando.
4. **Redução de linhas** abaixo da maior posição ocupada é recusada.
5. **Função do pagamento** (`criar_reserva_paga`): com a trava, semeia o bloqueio semanal pendente, revalida antecedência, janela e capacidade, grava cadastro, reserva(s), linha de 4 adultos, vínculo financeiro, log e notificação **numa transação**. Falta de vaga não grava reserva.
6. **Aplicativo**: antes de abrir linha além do limite, gravar o extra em `config_dia`; tratar o código de erro novo. Sem isso, a proteção recusaria o "abrir nova linha" atual.

### 3.3 Cenários obrigatórios de aceite

Dois pagantes, uma vaga. Site contra criação, movimentação e restauração da recepção. 4 adultos com uma e com duas linhas livres. Recepção removendo linha enquanto o pagamento confirma. Bloqueio semanal ainda não semeado. Webhook repetido e concorrente. Falha no meio da transação sem resíduo. Room service não consome linha.

## 4. Incompatibilidades com a base reconstruída

| Na base reconstruída | Efeito no aplicativo atual |
|---|---|
| `reservas`, `hospedes`, `reservas_log`, `notificacoes` sem acesso direto (S2.4) | Todas as leituras e escritas acima param |
| Leitura por F32/F33; escrita por funções com versão e auditoria | Reescrever a camada de dados e a interface |
| Realtime por `sinais_realtime` | Trocar as assinaturas |
| Perfis obrigatórios (`perfis_funcionario`) | Provisionar usuários e perfis |
| Log imutável gravado só no servidor; exclusão real proibida | Remover gravação pelo navegador e exclusões |

Funções já existentes lá: F32, F33, F35, F36, F26–F28, F41, F04, F05, F11a/c, F39, F40. **Faltam**: F11b, F12, F13, F14a–d, F20–F25, F29, F34, F37, além da adaptação do frontend, MOD e provisionamento. Para o piloto seriam indispensáveis F14, F20–F25, F29, F34, F04 ajustada, F12, o frontend inteiro e só então o motor de pagamento.

## 5. Indispensável, adiável e reaproveitamento (rota recomendada)

**Indispensável antes de dados e dinheiro reais:** proteção de capacidade; tabelas de pagamento fechadas; função transacional; API; integração Mercado Pago com webhook e conciliação; verificação somente leitura do esquema hospedado; F2.0 (Auth: cadastro público e anônimo desligados) e correção do que ela revelar; requisitos de §6; homologação e roteiro de operação.

**Pode vir durante o uso:** S2 restante, MOD, FF2–FF4, REL (histórico de clientes, inclusive o PR #52, que não é pré-requisito), F5b, estorno automático, painel financeiro completo, cadastro de regras comerciais na tela.

**Já pronto e reaproveitável:**

| Item | Uso |
|---|---|
| `js/core/disponibilidadePublica.js`, `disponibilidade.js`, `configuracaoPublica.js` | Consulta e pré-verificação no servidor |
| `js/core/contratoReservaPublica.js`, `telefonePublico.js` | Validação e máquina de estados do pagamento (conferir execução fora do navegador: importam `bi.js` e `validators.js`) |
| `work/osteria-publica/` (Codex) | Interface e adaptador simulado que já define o contrato |
| Testes `*.test.js` desses módulos e do protótipo | Cenários de referência para a API e a função SQL |
| `scripts/pg-harness/` | PostgreSQL descartável e concorrência |
| Desenho de F30/F15 (EEP 6.3) | Ordem de travas e "só ocupação nova" |
| RO-13, F3.0c.3 | Regras e idempotência |

A função SQL repete regras hoje em JavaScript; os mesmos cenários devem rodar nos dois para detectar divergência.

**Cuidado com a cadeia:** as migrations do piloto **não** podem entrar em `supabase/migrations/`, cuja lista é conferida pelos testes da base reconstruída. Propõe-se `supabase/piloto/` com manifesto próprio, aplicado sobre a cadeia histórica.

## 6. Mínimos de E-09, segurança, privacidade e operação

- **E-09**: a EEP fixa a aprovação "antes da F4" e o proprietário a exige antes de dados reais. Mínimo: campos coletados (nome, WhatsApp, e-mail, observação), prazo de guarda de intenções não pagas (pendência P4), de reservas e de avisos do provedor, procedimento de exclusão/anonimização e responsável.
- Aviso de privacidade e ciência na página; nenhum dado pessoal em URL ou log de servidor; ao provedor só o necessário.
- Tabelas novas com RLS **sem política** e sem privilégio para `anon`/`authenticated`; como as políticas atuais liberam tudo a autenticados, isso precisa de teste explícito.
- Credenciais só em segredos do servidor. API valida entrada, limita taxa e tamanho, aceita só a origem do site (F2.5).
- Plano de hospedagem que não pause o projeto (há um workflow de heartbeat; webhook perdido por pausa é risco), backup conferido, alerta de ocorrência financeira, responsável e contato de atendimento, chave para desligar novas intenções sem perder pagamentos em trânsito.
- Texto de cancelamento e estorno aprovado antes de abrir ao público.

## 7. Riscos e bloqueadores

| # | Risco ou bloqueador | Tratamento |
|---|---|---|
| R1 | O hospedado pode divergir do repositório (F2.1b: objetos só no hospedado, histórico não alinhado) | Conferência somente leitura, com autorização, antes de aplicar qualquer coisa |
| R2 | Acesso amplo de qualquer autenticado no banco atual | F2.0 obrigatória; perfis ficam para a base nova |
| R3 | **Premissa sobre dados**: a declaração de 14/12 diz que não há reservas reais; o PR #53 trata o aplicativo como o usado pela recepção | Proprietário confirma (D2) |
| R4 | Sem retenção, dois clientes podem pagar pela última vaga (RO-13) | Ocorrência, aviso e estorno manual; monitorar frequência |
| R5 | Cookie de recuperação (decisão D5 da F4–F7) não funciona de forma confiável entre o domínio do site e o da API | Publicar a API sob o mesmo domínio ou revisar D5 (D4) |
| R6 | Número estrangeiro é deformado pela máscara da tela interna | No piloto, só número brasileiro, ou corrigir a máscara (D5) |
| R7 | Log e cadastro do aplicativo em chamadas separadas (não atômicos) | Não afeta a reserva online, gravada numa transação; permanece na recepção |
| R8 | Exclusão definitiva na recepção de uma reserva paga | Vínculo financeiro com `on delete restrict`: excluir passa a falhar; usar cancelamento |
| R9 | Pontos do Mercado Pago confirmados só por resumo de busca | Ler a documentação antes da implementação (rede da sessão bloqueia o domínio) |
| R10 | Rework ao levar o motor para a base nova | Contrato da API estável; só a função SQL é reescrita |

## 8. Decisões do proprietário

| # | Decisão | Recomendação |
|---|---|---|
| D1 | Rota: piloto sobre o banco atual, ou só na base reconstruída | Banco atual, como exceção registrada |
| D2 | Há hoje reservas ou dados reais no sistema? | Confirmar antes de qualquer aplicação |
| D3 | Ambiente: aplicar no projeto atual ou em cópia nova criada da cadeia histórica | Ensaiar em cópia; decidir a aplicação no atual depois da conferência de R1 |
| D4 | Mesmo domínio para a API ou revisão do cookie | Mesmo domínio, se a hospedagem permitir; senão revisar D5 |
| D5 | Telefone estrangeiro no piloto | Fora do piloto, com atendimento manual |
| D6 | Validade técnica do link/PIX (não retém mesa) | Curta (ex.: 30 min), para reduzir pagamento tardio |
| D7 | Como a recepção é avisada de "pago sem reserva" | Aviso ao proprietário e ao financeiro, fora do sino geral |
