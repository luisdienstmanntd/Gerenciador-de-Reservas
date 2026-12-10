# CP F3.0c.3 — Claude — 2026-12-09 (America/Sao_Paulo)

Branch: `feat/f3-0c3-pagamento-simulado`. Base: `d9b4dc1e82c61356bf16d5bc52bdc4a870d92cdb` (merge do PR #22). Estado: ajustes da revisão independente publicados (2026-12-10); aguardando revisão final. Sem autorização de merge.
Escopo autorizado: pelo proprietário em 2026-12-09, após revisão independente do PR #22 (SHA `fc252d9`): merge do PR #22 e F3.0c.3 em branch independente, só com dados sintéticos e memória. Proibido: merge do novo PR, deploy, migrations, acesso ao Supabase hospedado ou ao Mercado Pago, credenciais, dados reais, mudança no sistema administrativo, na publicação do Firebase ou em hospedagem, PR #10 e F2.1a.

## Feito

- PR #22 integrado com merge commit, sem bypass; árvore da main idêntica ao SHA aprovado. CI da main (`d9b4dc1`): `regressions`, `isolated-checks` e `installation-windows` aprovados (manifesto de 709); `vitest` vermelho pelas 29 falhas conhecidas.
- Servidor simulado, tela da reserva temporária, contagem, pagamento, desistência, expiração, conciliação e controles da demonstração em `work/osteria-publica/reserva/`. `adaptador-pagamento.js` removido (substituído pelo servidor). `js/` e `firebase.json` sem alteração.

## Decisões (para revisão)

1. Reserva e pagamento são situações separadas; "confirmada" só vem do servidor.
2. *(revista em 2026-12-10)* A chave de idempotência fica presa ao conteúdo quando há resultado sob ela: reserva criada, `indisponivel` ou abandono. Recusas que só dependem do pedido e do relógio (dados inválidos, fora do período, atendimento manual) não prendem a chave. Contrato completo em `docs/F3.0c3-contrato-idempotencia.md`.
3. Desistir de chave desconhecida a marca como abandonada.
4. Sair da revisão ou alterar o pedido depois de um envio sem resposta desiste do pedido e usa chave nova.
5. Se a linha estiver ocupada no momento da aprovação, a reserva não é confirmada, abre `sem_linha_na_confirmacao` e a página não oferece pagar nem desistir.
6. Com o pagamento pendente é permitido desistir; uma aprovação posterior vai para conciliação.
7. Nada é guardado: recarregar apaga a demonstração; há aviso `beforeunload` enquanto a mesa está separada.
8. A página consulta o servidor a cada 3 s enquanto aguarda, ao voltar para a aba e quando a contagem zera.
9. *(2026-12-10)* Cada clique em "Pagar" tem identidade própria (`tentativa`), distinta da chave da reserva; repetir a mesma não cobra de novo; só uma recusa dessa tentativa libera uma nova. O servidor exige a identidade e só cobra quando toda cobrança anterior foi recusada.
10. *(2026-12-10)* Pedir a desistência não é cancelar: a página só diz "cancelado" quando o servidor confirma e não pede reserva nova antes disso; uma chamada por chave de cada vez.
11. *(2026-12-10)* Cada reserva aberta é uma sessão isolada; operação, mensagem, relógio e consulta de uma sessão anterior nunca tocam a tela da atual.
12. *(2026-12-10)* Reserva encerrada com cobrança já feita continua sendo conferida (a cada 5 intervalos) enquanto a página estiver aberta, para mostrar aprovação tardia; nenhuma ocorrência é ocultada e todo motivo conhecido tem texto próprio. A conciliação é do servidor, também com a página fechada; não há monitoramento externo nem estorno automático.
13. *(2026-12-10)* Toda resposta sobre a reserva é conferida contra o que foi pedido (identidade, data, horário, grupo, sinal), quanto à coerência e quanto à evolução (nunca volta atrás). Reserva confirmada aceita ocorrência financeira posterior sem perder a confirmação.

## Testes alterados (mesma identidade)

Nenhum teste removido ou renomeado. Mudaram porque o comportamento final da F3.0c.2 ("concluir demonstração") foi substituído por este escopo:

- "percorre as três etapas…": o final espera a tela da reserva com identificador, não a mensagem de demonstração concluída.
- "conferência antiga respondida depois da nova…": idem; a contagem de chamadas é a mesma.
- "a chave da tentativa se mantém…": o pagamento de teste passa a falhar nas duas primeiras vezes; as verificações das chaves não mudaram.
- "a interface não conhece o simulador…": passou a incluir mais dois módulos.
- Apoio: `montar` usa o servidor simulado; `passar` espera várias voltas encadeadas (a espera fixa de 5 ms ficava instável com duas operações em sequência).

47 testes novos (23 em `servidor.test.js`, 24 em `reserva.test.js`). Manifesto: 709 → 756.

## Evidências

- Testes do servidor escritos antes (falharam por módulo inexistente). Três testes de tela escritos primeiro continham erro de montagem e foram corrigidos; os ajustes de "pagamento em conferência" e do aviso de falha foram vistos falhar antes da correção.
- Local (antes da revisão): 756 testes, 727 aprovados, 29 falhas conhecidas; detector `ok`; `detector-checks` 29, `runtime-checks` 5 e sintéticos aprovados.
- Mutações: 24 no servidor, tela e estado; 2 sobreviveram, ganharam teste e passaram a ser detectadas.
- Homologação em Chrome (1440, 834, 390 e 320 px): sem falhas, sem requisições externas, sem armazenamento; capturas em `work/osteria-publica/capturas/reserva-4…10`. Uma execução anterior acusou contraste em um botão durante a transição de cor; o fluxo da reserva passou a ser medido sem transições.
- CI do PR: ver o PR.
- Não executado: aparelhos reais, Safari, Firefox, leitor de tela; API, banco, provedor real; concorrência entre navegadores.

## Revisão independente do PR #23 (SHA revisado `7db1464b2e5e7dbcf59036b6eb1bf1c9d26243ca`)

Autorizado pelo proprietário em 2026-12-10: apenas ajustes no PR; sem merge, deploy, migration, Mercado Pago, Supabase hospedado, API ou motor transacional. Todos os pontos foram reproduzidos com teste antes da correção (nenhuma observação deixou de ser reproduzível).

| Ponto | Reprodução (antes) | Correção |
|---|---|---|
| P1 idempotência financeira | `pagar` só conhecia a chave da reserva: pedido repetido depois da recusa criava outra cobrança; aprovação tardia de cobrança antiga com a linha tomada deixava criar cobrança nova | identidade de tentativa por clique, exigida e guardada pelo servidor; cobrança nova só se toda anterior foi recusada; pendente/aprovado bloqueia; página reaproveita a identidade até saber da recusa dela |
| P2 desistência | falha na desistência não impedia nova reserva; liberações simultâneas chamavam o servidor duas vezes | `liberarAbandonadas` com uma chamada por vez, devolve se tudo foi liberado; `concluir` não pede reserva nova antes; mensagens "Cancelando…" e "foi cancelado" só após confirmação |
| P3 sessões | mensagem, `ocupado`, `consultando`, `finally` e `aoMudar` eram do módulo, não da sessão | estado por sessão; operação guarda a sessão e só mexe na tela se ela ainda for a atual; relógio por sessão |
| P4 acompanhamento | encerrada com cobrança recusada deixava de ser conferida; seis motivos de conciliação apareciam como texto genérico | encerrada com cobrança é conferida mais devagar; texto próprio para os dez motivos; aviso de que a conciliação é do servidor |
| P5 validação | `visaoValida` não conferia identidade, grupo, valor, quantidade, ocorrências nem coerência | `visaoValida(resposta, esperado)` e `transicaoValida(anterior, nova)`; resposta de outra reserva ou que desfaz o que já se sabia vira falha |
| Complementar | `sem_linha_na_confirmacao`: já bloqueava cobrança nova no caso simples, mas não a desistência; com várias cobranças a última recusada permitia cobrar | servidor recusa cobrança e desistência com pagamento aprovado sem mesa; `situacao` mostra `estornado` quando não há aprovado |

Contrato definitivo de idempotência: `docs/F3.0c3-contrato-idempotencia.md`. A decisão 2 foi revista: `indisponivel` passa a ficar registrado sob a chave (repetir devolve o mesmo); a página já usa chave nova ao perder o horário.

Evidências desta rodada (SHA do commit final no PR):
- 20 testes escritos e vistos falhar no código revisado (commit `a832cdb`, "vermelho antes das correções"); os demais 18 foram acrescentados depois (sobreviventes de mutação, contrato de idempotência) e verificados por mutação. Total: 38 testes novos (manifesto 756 → 794; 709 → 794 em relação à main).
- Local: 794 testes, 765 aprovados, 29 falhas conhecidas idênticas; detector `ok` (29 conhecidas, 0 acrescentadas fora do manifesto, 0 resolvidas, 0 removidas); `detector-checks` 29/29, `runtime-checks` 5/5, sintéticos aprovados.
- Mutações manuais: 28; 6 sobreviveram na primeira passagem, 5 ganharam teste e foram detectadas, 1 é equivalente (reordenação sem efeito observável).
- Homologação em Chrome (1440, 834, 390, 320 e 844 px): sem falhas, sem requisições externas, sem armazenamento, sem violações de acessibilidade medidas. Mudou o texto da reserva encerrada: capturas `reserva-10-pago-apos-prazo-*` regeneradas; as demais mudaram só na data exibida e não foram substituídas.
- Não executado: aparelhos reais, Safari, Firefox, leitor de tela; concorrência real entre navegadores; API, banco, provedor.

## Pendências e riscos

- Real: retenção das chaves de idempotência e das identidades de tentativa; transação no servidor para separar e confirmar linhas; sistema interno precisa enxergar reservas temporárias; webhook verificado; guardar resumo (não os dados) para comparar a chave; recuperação da reserva após recarregar; limite de reservas temporárias por visitante (abuso).
- Decisões do proprietário: estorno e conciliação (quem trata e em que prazo), privacidade e retenção.
- O PR #10 conflita em `IA_ESTADO.md` e no manifesto.

## Próxima ação exata

Revisão final do PR #23 com os ajustes P1 a P5; merge só com autorização. Depois, desenhar a API de reservas e o banco descartável para o Mercado Pago Sandbox (sem aplicar em ambiente hospedado).
