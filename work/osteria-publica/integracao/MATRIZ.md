# PIL-01B · contrato público proposto v1

Referência #54 fa2ff47, revisão 3. Exemplos sintéticos em exemplos-v1.json. Usar uma instância por sessão. O chamador injeta transporte compatível com Response e origens HTTPS exatas, sem barra final. A lista começa vazia. A demonstração não importa o adaptador, continua com connect-src 'none' e não navega para pagamentos.

|Operação|Verbo e caminho|Entrada|Saída e estado|Recusas|Teste e pendência|
|---|---|---|---|---|---|
|obterRegras|GET /v1/regras|sem corpo|regras, datas e sinal em centavos|técnica|V1, confirmar calendário C7|
|consultarDisponibilidade|GET /v1/disponibilidade|query data, adultos, criancas|agenda com garantida=false|comerciais|V1, capacidade C2|
|preVerificar|POST /v1/pre-verificacao|pedido com horário|previa com avisos, sem retenção|comerciais e fora_da_configuracao|V1 e recusas, textos C7|
|iniciar|POST /v1/intencoes|entrada e chave|inicio, intenção aberta|comerciais, chave_divergente|V1 e conteúdo, deduplicação C6|
|pagar|POST /v1/intencoes/atual/pagamentos|pagamento e chave|checkout com intenção completa e redirecionamento.url|aviso_obrigatorio, tentativa_invalida, metodo_invalido, nao_permitido, indisponivel, inexistente|V1, recusas e destinos, provedor C8|
|consultar|GET /v1/intencoes/atual|chave|consulta, exemplo independente de pagamento aprovado sem vaga|inexistente|V1 e retorno, recuperação C7|

Chave somente em Idempotency-Key. Gerar com 128 bits aleatórios na página. Confirmar codificação e comprimentos com Claude antes da ligação. A validação local de formato não prova entropia. Repetir chave e tentativa após incerteza, consultar antes de tentar de novo. O servidor precisa assegurar unicidade mesmo entre abas. A consulta do exemplo usa outro ID, não é continuação do checkout.

Comerciais em 200 incluem desativado, dados_invalidos, atendimento_manual, fora_do_periodo e indisponivel. Erros técnicos 400/405/413/429/500/503 não entregam o corpo à interface. Em timeout ou quebra de conexão, preservar a incerteza. Descartar leitura superada. Testes de transporte e leitura atrasada em contrato-v1.test.js.

## Compatibilidade e continuidade para Claude

- Confrontar os exemplos com os testes da C7 usando dados sintéticos. Retornar JSON completo, sem chave, linhas internas ou dados pessoais. Antes da criação ler regras. No checkout, o exemplo abreviado do #54 indica método escolhido com quantidade zero. O validador da PIL-01 exige método nulo para nenhum pagamento. Aceitamos a seleção correspondente nessa resposta e a normalizamos para nulo. Definir representação única na C7.
- A demonstração reaproveita os avisos homologados. O adaptador exige a mesma lista na pré-verificação. Versionar alterações de texto antes da ligação. Privacidade, cancelamento e atendimento precisam de aprovação. E-09 antes de dados reais.
- Em C7 definir origem, cookie e recuperação segura. Nunca confiar em status da URL. A volta funciona em memória, recarga perde a intenção. Em C8 validar origens e rota de checkout. Em PIL-03 ligar a navegação, retirar controles de demonstração e rever CSP separadamente.
- Conservar E.164 na tela interna. Confirmar operação financeira e estorno manual sem promessa de prazo. Nenhuma cobrança aqui.

## Evidência

Rodar npx --no-install vitest run work/osteria-publica na raiz com dependências instaladas. No navegador usar reserva.html?simular=falha-retorno para consultar novamente após fechar o checkout, e reserva.html?status=approved para o retorno sem sessão.

|Cenários|Cobertura|
|---|---|
|01–06|Simulador anterior, PIX, cartão, recusa, pendência, aprovado sem vaga e estorno manual. V1 também valida consulta sem vaga.|
|07–12|Suíte anterior e testes de contrato com indisponibilidade, clique duplo, perda, atraso, repetição e conteúdo inválido. Disputa real depende de C2/C7.|
|13–15|Chromium e teste sem sessão. Consulta na volta e repetição em memória, sem recuperação persistente.|
|16|Sem prazo de expiração definido no formato v1. Timeout HTTP não expira pagamento.|
|17–19|Colagem e correção com Brasil, Argentina, Uruguai e exemplo +1.|
|20|Homologação Chromium do protótipo e retorno offline em 390 e 1440 px.|
