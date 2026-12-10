# CP F3.0c.3 — Claude — 2026-12-09 (America/Sao_Paulo)

Branch: `feat/f3-0c3-pagamento-simulado`. Base: `d9b4dc1e82c61356bf16d5bc52bdc4a870d92cdb` (merge do PR #22). Estado: aguardando_aceite.
Escopo autorizado: pelo proprietário em 2026-12-09, após revisão independente do PR #22 (SHA `fc252d9`): merge do PR #22 e F3.0c.3 em branch independente, só com dados sintéticos e memória. Proibido: merge do novo PR, deploy, migrations, acesso ao Supabase hospedado ou ao Mercado Pago, credenciais, dados reais, mudança no sistema administrativo, na publicação do Firebase ou em hospedagem, PR #10 e F2.1a.

## Feito

- PR #22 integrado com merge commit, sem bypass; árvore da main idêntica ao SHA aprovado. CI da main (`d9b4dc1`): `regressions`, `isolated-checks` e `installation-windows` aprovados (manifesto de 709); `vitest` vermelho pelas 29 falhas conhecidas.
- Servidor simulado, tela da reserva temporária, contagem, pagamento, desistência, expiração, conciliação e controles da demonstração em `work/osteria-publica/reserva/`. `adaptador-pagamento.js` removido (substituído pelo servidor). `js/` e `firebase.json` sem alteração.

## Decisões (para revisão)

1. Reserva e pagamento são situações separadas; "confirmada" só vem do servidor.
2. A chave de idempotência só fica presa a um conteúdo quando uma reserva é criada. Pedido recusado (sem linha, dados inválidos) não cria nada e não consome a chave.
3. Desistir de chave desconhecida a marca como abandonada.
4. Sair da revisão ou alterar o pedido depois de um envio sem resposta desiste do pedido e usa chave nova.
5. Se a linha estiver ocupada no momento da aprovação, a reserva não é confirmada, abre `sem_linha_na_confirmacao` e a página não oferece pagar nem desistir.
6. Com o pagamento pendente é permitido desistir; uma aprovação posterior vai para conciliação.
7. Nada é guardado: recarregar apaga a demonstração; há aviso `beforeunload` enquanto a mesa está separada.
8. A página consulta o servidor a cada 3 s enquanto aguarda, ao voltar para a aba e quando a contagem zera.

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
- Local: 756 testes, 727 aprovados, 29 falhas conhecidas; detector `ok`; `detector-checks` 29, `runtime-checks` 5 e sintéticos aprovados.
- Mutações: 24 no servidor, tela e estado; 2 sobreviveram, ganharam teste e passaram a ser detectadas.
- Homologação em Chrome (1440, 834, 390 e 320 px): sem falhas, sem requisições externas, sem armazenamento; capturas em `work/osteria-publica/capturas/reserva-4…10`. Uma execução anterior acusou contraste em um botão durante a transição de cor; o fluxo da reserva passou a ser medido sem transições.
- CI do PR: ver o PR.
- Não executado: aparelhos reais, Safari, Firefox, leitor de tela; API, banco, provedor real; concorrência entre navegadores.

## Pendências e riscos

- Real: transação no servidor para separar e confirmar linhas; sistema interno precisa enxergar reservas temporárias; webhook verificado; guardar resumo (não os dados) para comparar a chave; recuperação da reserva após recarregar; limite de reservas temporárias por visitante (abuso).
- Decisões do proprietário: estorno e conciliação (quem trata e em que prazo), privacidade e retenção.
- O PR #10 conflita em `IA_ESTADO.md` e no manifesto.

## Próxima ação exata

Revisão independente do PR da F3.0c.3; merge só com autorização. Depois, desenhar a API de reservas e o banco descartável para o Mercado Pago Sandbox (sem aplicar em ambiente hospedado).
