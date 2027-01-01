# Reserva pública e evolução durante o uso

Prioridade do proprietário em 28/12/2026. Meta do piloto: o cliente encontra um horário, entende o sinal, paga pelo Mercado Pago e recebe uma resposta coerente com a única reserva que a recepção vê na grade em uso. Esta fila organiza o trabalho. Cada liberação exige autorização própria. [RO-13](RO-13-reserva-sem-retencao-impacto.md), [segurança](F2-plano-seguranca.md), [motor](F4-F7-proposta-motor-transacional.md) e [REL](REL-01-aceite-e-plano.md) continuam valendo.

**Premissa atualizada pelo proprietário (PIL-00, 29/12/2026):** a planilha é a fonte oficial; o aplicativo e banco atuais são de teste. O destino continua sendo a grade do Gerenciador-de-Reservas da Osteria, mas somente após a transição autorizada para fonte única de disponibilidade. Preservar a planilha e seu histórico; não manter sincronização permanente nem abrir o site enquanto ela for oficial. Banco descartável não autoriza exclusão. Ver [PIL-00](PIL-00-caminho-critico.md). Nenhum acesso hospedado, à planilha, deploy ou cobrança autorizado.

## Fila inicial e divisão proposta

| ID | Responsável proposto | Entrega e condição de aceite | Estado |
|---|---|---|---|
| PIL-00 | Claude Code (planejamento); ChatGPT (auditoria) | Mapear o aplicativo realmente usado, a escrita, leitura e atualização da grade, bloqueios, linhas extras, alterações e cancelamentos. Comparar com a nova base e identificar o menor caminho seguro até F5a. Documentar contrato comum e exemplos sintéticos para a página. | Integrado pelo PR #54 (`bf7dae4`); alternativa C aprovada |
| PIL-01 | Codex | Finalizar a experiência em [work/osteria-publica](../work/osteria-publica/README.md). Reutilizar as telas, imagens, fontes, validadores e simulador. Entregar testes e capturas sem dados reais. | Integrado pelos PRs #55 e #56; pendências no [checkpoint](../work/osteria-publica/CP-PIL-01B.md) |
| PIL-02 | Claude Code | Implementar por fatias autorizadas o motor, integração interna, API e pagamento. Demonstrar idempotência, confirmação, conciliação e tratamento de exceções em ambiente isolado. | C1 integrada (#57, #58); C2 em planejamento ([plano](C2-plano.md)). |
| PIL-03 | Codex | Conectar somente o adaptador da página à API de teste aprovada e comprovar o percurso completo com a equipe da recepção. | Depende de PIL-01, API autorizada, F5a integral e F2.5/F6 |
| PIL-04 | Proprietário e recepção | Decidir piloto supervisionado com escopo, responsáveis, suporte, horário, limites, contingência e interrupção definidos. | Bloqueado até homologação e autorização |

Um PR por entrega independente. Conferir main, PRs e responsáveis antes de assumir. Não editar o PR #52 nem o #10. Codex cuida da interface pública e testes sob work/osteria-publica. Claude cuida do contrato interno, banco e servidor quando autorizados. Compartilhar o contrato por PR versionado. Até o aceite, usar o adaptador simulado existente. Uma pessoa por vez edita contratos comuns, workflows e manifestos. Usar checkpoints distintos, reconciliar o painel e preservar os registros dos dois agentes. Revisão independente antes de integrar. Sem alterações concorrentes no mesmo arquivo.

## Como chegar à grade atual

1. Identificar a versão do aplicativo em uso, qual é a fonte oficial de vagas e como uma reserva aparece após recarregar. O repositório contém escritas diretas em [service.js](../js/features/reservas/service.js). Não presumir que a instalação em uso corresponde à main nem que aceita a cadeia nova.
2. Reproduzir localmente com dados fictícios a última vaga disputada entre recepção e site. Ambos precisam passar pela mesma regra transacional, inclusive para mudanças de configuração, ocupação e bloqueios. Se o aplicativo contornar o motor, identificar as adaptações mínimas do caminho interno e decidir a transição antes de conectar o pagamento. Evitar duas grades independentes ou cópia assíncrona como garantia de vaga.
3. Respeitar a estratégia de reconstrução aprovada. Manter o ambiente atual intacto. Registrar quais partes de S2, MOD, FF2 e demais dependências são indispensáveis, com critério e evidência. Adiar melhorias independentes do piloto sem dispensar segurança, histórico ou integridade. F4.1/F4.2 exigem a base validada. F5a antes do fluxo integrado. F2.5 antes da API pública. F6 isolada, F8/F9 de teste, F11 e F12 antes de público. F7 segue retirada. E-09 antes de qualquer dado real.
4. Provar que a recepção vê uma única reserva no dia, horário e quantidade corretos, com identificação do cliente e situação do sinal conforme o perfil. Verificar atualização em sessão já aberta, recarga, bloqueio refletido no site e ausência de duplicidade após queda e retomada. Não publicar dados de clientes como evidência.

## Cenários obrigatórios de aceitação

- Celular e desktop, teclado, foco, erros legíveis, rede lenta, voltar, recarregar e toque duplo. Revisão mostra data, hora, pessoas, sinal e condições aprovadas. Manter explícito o modo de simulação ou teste. Remover controles de demonstração do artefato público futuro.
- RO-13: pré-verificação imediatamente antes do pagamento. Sem retenção nem cronômetro de mesa. Informar e colher ciência de que pagamento pendente não garante vaga. PIX e cartão de crédito em testes. Rever valor e política antes da abertura.
- Servidor calcula o valor e vincula referência única à intenção. Nunca confiar na URL de retorno, comprovante ou estado do navegador. Validar notificação conforme a documentação oficial vigente do produto escolhido, consultar o provedor pelo servidor e conferir conta, ambiente, identificação, moeda, valor e estado. Credenciais somente no servidor. Sem dados de cartão, segredos ou dados pessoais em logs públicos.
- Confirmar comercialmente e revalidar capacidade dentro da transação. Reenvios, notificações repetidas ou fora de ordem, demora, retorno sem webhook e retomada após falha não podem duplicar cobrança, reserva ou estorno. Conciliar pendências e sinalizar pagamentos divergentes para atendimento.
- Pendente não ocupa a grade. Recusa permite nova tentativa controlada. Aprovação sem vaga gera pago_sem_disponibilidade, aviso imediato, atendimento humano e ocorrência de estorno integral manual rastreável. Nunca prometer mesa ou estorno concluído sem evidência. Testar dois pagantes para uma vaga.
- Antes de clientes reais, homologar avisos, suporte, privacidade, retenção, permissões, monitoramento, conciliação e reversão. Prever suspensão de novas intenções sem abandonar pagamentos em trânsito. Sandbox usa identidades fictícias. Teste com cliente identificado ou dinheiro real exige autorização específica.

## Pedidos durante a operação

O proprietário pode descrever o pedido em linguagem comum, por exemplo “quero avisar a recepção quando um pagamento ficar pendente por muito tempo”. O agente procura itens existentes e registra uma única entrada aqui. Nunca incluir nomes reais, contatos, comprovantes ou credenciais.

| ID | Problema e perfil | Resultado observável | Prioridade | Dependências e risco | Responsável, branch e PR | Estado e evidências |
|---|---|---|---|---|---|---|
| EVO-nnn | Situação e impacto | Dado, quando, então | A definir | Dados, operação, segurança e reversão | Um responsável | Solicitado |

Usar o próximo número livre. Estados: solicitado → analisado → autorizado → em desenvolvimento → em validação → integrado → liberado → verificado. Registrar bloqueio e próximo passo quando necessário. Separar pedido de autorização. Priorizar incidentes de cobrança, perda de dados ou excesso de reservas, depois impedimentos do piloto, depois melhorias.

Para cada alteração em uso, preservar compatibilidade com sessões abertas e reservas existentes, testar regressão do fluxo crítico, planejar liberação gradual e como desativar a novidade sem perder pagamentos ou histórico. Registrar SHA, testes, responsável, pendências e aceite operacional. Atualizar productlog e checkpoint. Só marcar liberado após publicação autorizada e verificado após conferência operacional. O proprietário pode mudar a fila a qualquer momento.