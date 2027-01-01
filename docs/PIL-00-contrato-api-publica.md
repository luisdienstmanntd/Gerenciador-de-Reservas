# PIL-00 — Contrato proposto da API pública

**Proposta (Claude, 2026-12-29), revisão 3; nada implementado.** Espelha o adaptador que a página já usa (`work/osteria-publica/reserva/servidor-simulado.js`) e as funções de `js/core`, para o Codex trocar só o adaptador. Todos os exemplos são sintéticos. Mudanças deste contrato passam por PR versionado. Versão: `v1`.

## 1. Regras gerais

- JSON, HTTPS, somente a origem do site. Sem login do cliente. CORS não é autenticação; proteger contra abuso, CSRF nas operações mutáveis e limitar taxa/tamanho. Dados financeiros e segredos só no servidor.
- Regra de negócio responde **200** com `situacao`. HTTP de erro só para falha técnica ou abuso: 400 (corpo ilegível), 405, 413, 429, 500, 503.
- `chaveIdempotencia`: 128 bits aleatórios gerados pela página; segue no cabeçalho `Idempotency-Key`, nunca na URL. O servidor guarda só o hash.
- O servidor decide valor, disponibilidade e estado. Retorno do provedor e navegador não provam pagamento.
- A resposta nunca traz linhas, chave nem dados pessoais. Consultas de intenção exigem prova de posse; resposta e logs não devem expor a chave. Preservar D5 da proposta F4–F7: recuperação por cookie seguro, HttpOnly, Secure, SameSite, temporário, com proteção CSRF. Harmonizar o cabeçalho do adaptador simulado com o cookie no contrato definitivo antes da C7; não persistir segredo em URL, localStorage ou log. Decidir domínio antes da integração.

## 2. Operações

| Adaptador | HTTP | Observação |
|---|---|---|
| `obterRegras()` | `GET /v1/regras` | |
| `consultarDisponibilidade()` | `GET /v1/disponibilidade?data&adultos&criancas` | informativa |
| `preVerificar()` | `POST /v1/pre-verificacao` | imediatamente antes de pagar |
| `iniciar()` | `POST /v1/intencoes` | não ocupa mesa |
| `consultar(chave)` | `GET /v1/intencoes/atual` | chave no cabeçalho |
| `pagar(chave, tentativa, opcoes)` | `POST /v1/intencoes/atual/pagamentos` | devolve o redirecionamento |
| (provedor) | `POST /v1/webhooks/mercadopago` | não é usado pela página |

### 2.1 Regras e disponibilidade

```json
{ "maximoPessoas": 4, "sinalCentavos": 20000, "dataMinima": "2030-01-10", "dataMaxima": "2030-02-09" }
```

`GET /v1/disponibilidade?data=2030-01-15&adultos=2&criancas=0`

```json
{ "situacao": "ok", "data": "2030-01-15",
  "horarios": [ { "horario": "20:00", "disponivel": true }, { "horario": "20:30", "disponivel": false } ],
  "garantida": false }
```

`situacao`: `ok`, `desativado`, `dados_invalidos`, `atendimento_manual`, `fora_do_periodo`, `indisponivel`.

### 2.2 Pré-verificação

```json
{ "data": "2030-01-15", "horario": "20:00", "adultos": 2, "criancas": 0 }
```

```json
{ "situacao": "ok", "disponivel": true, "garantida": false,
  "avisos": [
    "Pagamento pendente não reserva mesa: a disponibilidade não é separada enquanto você paga.",
    "A reserva só existe depois que o pagamento for verificado e o servidor confirmar a reserva.",
    "Outro atendimento pode ocupar este horário antes da confirmação; nesse caso o valor pago é estornado integralmente." ] }
```

Os textos vêm do servidor. Também: `fora_da_configuracao`.

### 2.3 Intenção

```json
{ "pedido": { "data": "2030-01-15", "horario": "20:00", "adultos": 2, "criancas": 0 },
  "cliente": { "nomeCompleto": "Pessoa Sintetica", "whatsapp": "+5554900000000",
               "email": "teste@example.com", "observacoes": "" } }
```

```json
{ "situacao": "ok",
  "intencao": { "id": "INT-EXEMPLO1", "estado": "aberta", "data": "2030-01-15", "horario": "20:00",
    "adultos": 2, "criancas": 0, "valorCentavos": 20000,
    "pagamento": { "situacao": "nenhum", "metodo": null, "quantidade": 0 },
    "historico": [], "ocorrencias": [], "estorno": null } }
```

Mesma chave e mesmo conteúdo: mesma resposta. Conteúdo diferente: `{ "situacao": "chave_divergente" }`. Outros: `dados_invalidos` e as situações comerciais. `whatsapp` em E.164, de qualquer país (`+` e código do país; sem `+`, é tratado como brasileiro): a página deve orientar o estrangeiro. A tela interna precisa aceitar e exibir esses números antes do piloto.

### 2.4 Pagamento

Cabeçalho `Idempotency-Key`; corpo:

```json
{ "tentativa": "c3ludGV0aWNhLXRlbnRhdGl2YS0x", "metodo": "pix", "avisoCiente": true }
```

```json
{ "situacao": "ok",
  "redirecionamento": { "url": "https://provedor.example/checkout/SINTETICO" },
  "intencao": { "id": "INT-EXEMPLO1", "estado": "aberta", "pagamento": { "situacao": "nenhum", "metodo": "pix", "quantidade": 0 } } }
```

(intenção abreviada no exemplo; a resposta real traz todos os campos). **Única diferença para o simulador:** `redirecionamento.url`, porque o pagamento acontece na página do provedor (Checkout Pro). `metodo` é `pix` ou `cartao_credito` e restringe o checkout. Repetir a mesma `tentativa` devolve a mesma URL, sem nova cobrança.

Erros:

```json
{ "situacao": "aviso_obrigatorio" }
```

`tentativa_invalida`, `metodo_invalido`, `nao_permitido` (já há pagamento pendente ou aprovado), `indisponivel` (não gera cobrança), `inexistente`.

### 2.5 Consulta após o retorno

A página consulta até o estado deixar de ser provisório, com intervalo crescente e limites de taxa. Contrato ainda proposto: antes da C7, especificar autoridade de versão, recuperação durável, mapeamento do estado `pago_sem_reserva` para a ocorrência RO-13 `pago_sem_disponibilidade` (estado e motivo distintos), e ocorrências posteriores à confirmação; testar repetição/concorrência/falha intermediária. Não considerar o exemplo uma especificação financeira completa.

| `estado` | `pagamento.situacao` | O que a página diz |
|---|---|---|
| `aberta` | `nenhum`, `pendente` | Aguardando confirmação do pagamento; a mesa **não** está reservada |
| `aberta` | `recusado` | Recusado; permitir nova tentativa |
| `confirmada` | `aprovado` | Reserva confirmada |
| `pago_sem_reserva` | `aprovado` | Sem vaga: estorno integral manual e contato do atendimento |
| `pago_sem_reserva` | `estornado` | Estorno registrado |
| `pago_a_processar` | `aprovado` | Pagamento recebido, confirmação em processamento |

```json
{ "situacao": "ok",
  "intencao": { "id": "INT-EXEMPLO2", "estado": "pago_sem_reserva", "data": "2030-01-15", "horario": "20:00",
    "adultos": 2, "criancas": 0, "valorCentavos": 20000,
    "pagamento": { "situacao": "aprovado", "metodo": "pix", "quantidade": 1 },
    "historico": ["pendente", "aprovado"], "ocorrencias": ["sem_disponibilidade"], "estorno": "manual_pendente" } }
```

Falha de rede: repetir a mesma chamada com a mesma chave e tentativa.

### 2.6 Erros técnicos

```json
{ "erro": { "codigo": "indisponivel_temporario", "mensagem": "Tente novamente em instantes." } }
```

## 3. Mercado Pago

### 3.1 Checkout Pro ou Bricks

| Critério | Checkout Pro | Checkout Bricks (Payment Brick) |
|---|---|---|
| Experiência | Redireciona para o provedor e volta | Formulário incorporado |
| PIX e cartão | Sim | Sim |
| Dados de cartão | Ficam no provedor | Componentes do provedor na nossa página; mais cuidados de segurança |
| Esforço | Menor | Maior (front, estados, erros) |
| Decisão anterior | D7 da F4–F7, mantida na RO-13 | |

**Hipótese a verificar (não ratificada): Checkout Pro com a Orders API** (`POST /v1/orders`, que devolve `checkout_url`), só PIX e cartão de crédito. A busca indica que é o caminho recomendado hoje e que a API de Preferências é o fluxo anterior.

**A validar antes da fatia do provedor**, na documentação e no ambiente de teste: como restringir os meios de pagamento na Orders API (boleto, débito e saldo em conta), PIX em teste e sua validade, tópico e formato do webhook de pedido, estados do pedido e do pagamento, estorno de pedido e criação de usuários de teste. A referência externa teria no máximo 64 caracteres. Se a restrição de meios não for possível pela Orders API, usar Preferências é a alternativa, com decisão registrada.

Validade técnica proposta do link ou PIX: **30 minutos** (decisão D6), se o provedor permitir. Não retém mesa nem é cronômetro de reserva; aprovação fora do prazo segue a mesma revalidação.

### 3.2 Confirmação pelo servidor

1. Referência externa = identificador público da intenção (nunca a chave).
2. Webhook: validar `x-signature` (HMAC-SHA256 sobre `id:…;request-id:…;ts:…;`), comparação em tempo constante; inválida: 401.
3. Gravar o aviso (único) e responder 200 rápido (o provedor espera 22 s e reenvia a cada 15 min).
4. Consultar o pagamento/pedido no provedor; conferir conta, ambiente, referência, moeda, valor e estado. O corpo do webhook não vale como prova.
5. Aplicar `processarPagamento`; aprovado chama `criar_reserva_paga`.

| Situação | Tratamento |
|---|---|
| Aviso repetido ou fora de ordem | Versão única por pagamento; mais antigo é ignorado |
| Webhook não chega | Conciliação periódica das intenções abertas, por referência externa, e ao consultar |
| Segundo pagamento aprovado | Ocorrência `pagamento_duplicado`; estorno manual |
| Pendente | Não ocupa mesa |
| Recusado | Nova tentativa controlada |
| Aprovado sem vaga | `pago_sem_reserva`, aviso imediato na página, ocorrência financeira, aviso aos responsáveis, aviso operacional restrito à recepção, acompanhamento e registro do estorno integral manual |
| Falha ao revalidar | `pago_a_processar`; reprocessar, nunca tratar como falta de vaga |
| Estorno | Manual pelo painel do provedor no piloto; registrado quando o provedor notifica. Prazo e endpoint para pedidos da Orders API a confirmar (há fontes com 90 e com 180 dias) |
| Contestação | Ocorrência para pessoa |

Testes: credenciais de teste e usuários de teste; o fluxo de PIX em teste não foi confirmado.

### 3.3 Fontes e grau de confiança

A sessão não alcança `mercadopago.com.br` para leitura. O conteúdo acima vem de **resumos de busca** e precisa ser conferido nas páginas antes da implementação:

- <https://www.mercadopago.com.br/developers/en/reference/online-payments/checkout-pro-orders/overview>
- <https://www.mercadopago.com.br/developers/en/docs/checkout-pro-orders/create-order>
- <https://www.mercadopago.com.br/developers/en/docs/your-integrations/notifications/webhooks>
- <https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks>
- <https://www.mercadopago.com.br/developers/en/docs/checkout-pro/additional-settings/payment-methods>
- <https://www.mercadopago.com.br/developers/en/reference/online-payments/checkout-api-payments/create-refund/post>

## 4. Para o Codex

Sem esperar o backend: manter o simulador; prever `redirecionamento.url` e a tela de retorno que consulta a intenção; tratar todas as `situacao` acima; exibir os avisos recebidos; remover controles de demonstração do artefato público; não guardar dados pessoais no navegador; não pôr chave na URL. A recuperação entre o redirecionamento e o retorno deve preservar D5 anterior (cookie seguro e temporário); domínio e contrato definitivo são pendências antes da C7. Não implementar esta hipótese sem autorização e validação dos gates.
