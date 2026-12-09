# CP F1.5C.3 — Claude — 2026-12-09 (America/Sao_Paulo)

Branch: `fix/f1-5c3-home-dados-desatualizados`. Base: `f6b967cbb6c87f929fbffcf8e128f61d72428a12`. PR #18 (draft). Estado: aguardando_aceite. Commit funcional atual: `56a6b44a3d412518a401baae3f9a821950dbff57`.
Escopo autorizado pelo proprietário em 2026-12-09: integrar o PR #17 no SHA revisado; implementar e testar a regra aprovada para F13-003, reconciliando somente essa falha, em PR draft; comparar o PR #5 com a main somente em leitura. Proibidos: merge do PR #18, deploy, migration, escrita hospedada, alterações administrativas, PR #10, branch F2.1a, fechar ou alterar o PR #5.

## Regra aprovada
Em perda de conexão ou falha de atualização, preservar os últimos dados válidos do período selecionado, com aviso visível de desatualização; horário da última atualização; novas tentativas automáticas; aviso removido só após atualização válida; traços sem dados válidos; descarte de consultas invalidadas; dia anterior nunca apresentado como atual; indicadores desatualizados não confirmam disponibilidade. Critérios comerciais inalterados.

## Feito
- Integração do PR #17 por merge commit, no SHA revisado `acd4edb6c1d0aff90e7f7c8dbebfe6e6800cec0d` (execução 48402544229, checks obrigatórios aprovados). Nova main `f6b967c`; execução 48404100639 com os três obrigatórios aprovados e `vitest` falho como esperado; local 361/331/30 e detector aprovado.
- Caracterização antes da implementação: já existiam preservação dos dados na falha, traços sem dados, remoção do aviso só com dados válidos, novas tentativas e descarte de respostas antigas. Lacunas (11 testes reprovando): horário, ressalva de disponibilidade, evento `offline`, volta à Home sem conexão, dia anterior após a meia-noite e consulta sem resposta.
- `js/features/home.js`: aviso com horário e ressalva; aviso no evento `offline`; última leitura válida em memória, usada só em falha e no mesmo dia; troca de dia detectada antes de aceitar resposta, falha, desconexão ou mudança de configuração; data do cabeçalho atualizada junto.
- `js/core/database.js`: limite de 30 s na consulta por período (usada pela Home).
- `css/analytics.css`: o aviso não é mais comprimido pelo layout flex.
- Testes: `js/features/home.desatualizado.test.js` (15), um novo em `qa-analytics-read-audit.test.js`; A9 reescrito com o mesmo nome conforme a regra; em um teste existente, só a forma de aguardar a fila assíncrona mudou.
- Manifesto: reconciliada somente F13-003; 361→377 testes, 331→348 aprovados, 30→29 falhas; 16 testes novos; nenhum removido, ignorado ou falha nova.

## Ajustes após a revisão independente (SHA revisado `2d9407a`)
Autorizados pelo proprietário em 2026-12-09 somente no PR #18 (P1 a P3), com análise do Heartbeat em leitura (P4) e PR #5 mantido aberto (P5).

- **P1, cancelamento.** O cliente Supabase 2.110.2 repete leituras internamente; só descartar a resposta deixava a requisição viva (os testes novos reproduziram duas abertas ao mesmo tempo). Agora cada leitura por período tem `AbortController`, ligado a `abortSignal` em todas as páginas, abortado por tempo (30 s) ou ao suspender a assinatura. A corrida de tempo foi mantida para o caso de algo anterior ao HTTP não observar o sinal. Serialização e recuperação preservadas. O sinal é opcional: os demais consumidores não mudam.
- **P2, sessão.** O botão de sair já recarrega a página. O encerramento sem recarga (expiração, saída em outra aba, troca de identidade) não limpava a Home: lacuna confirmada e corrigida com `definirSessaoHome`, chamada por `index.html` antes de qualquer recarga. Erro de permissão ou token recusado também descarta os dados, inclusive os guardados. Nada é gravado em armazenamento persistente; o service worker não guarda respostas de outra origem. A recuperação entre telas na mesma sessão foi preservada.
- **P3, virada do dia.** Temporizador na meia-noite de São Paulo, verificação periódica mantida e revalidação em `visibilitychange`, `focus`, `pageshow` e `resume`; também cobre falha de inicialização.
- Testes novos: `js/core/database.cancelamento.test.js` (7), `js/features/home.sessao.test.js` (11), `js/features/home.virada.test.js` (12). Em `qa-live-auth.test.js` mudou só a lista de dependências injetadas (o detector apontou a falha nova antes do ajuste); nome e expectativas iguais.
- Manifesto: 377→407 testes, 348→378 aprovados, 29 falhas inalteradas; somente F13-003 reconciliada em relação à main.

## Evidências
### Confirmadas pela CI
- `56a6b44`, execução 48414241678: `installation-windows`, `isolated-checks` e `regressions` aprovados; `vitest` falho como esperado (407/378/29).
- Anteriores: `b2b69af` (48408027843) e `2d9407a` (48408820976), obrigatórios aprovados, 377/348/29.

### Locais (não substituem a CI)
- Em `56a6b44`: 407/378/29; detector ok; `detector-checks` 29/29; `runtime-checks` 5/5; `run-synthetic` e `npm run test:sql` aprovados. Cobertura de linhas: total 56,36%; `home.js` 80,71%; `database.js` 50,19%.
- Antes da implementação, 20 dos 28 primeiros testes de P1 a P3 reprovavam.
- Mutação manual dos ajustes: 16 proteções retiradas, todas detectadas (uma só após acrescentar o teste que faltava). Uma checagem redundante, que nenhum teste distinguia, foi removida. A primeira rodada da fatia detectou 12 de 12.
- Navegador (Chrome isolado, rede externa bloqueada, sem banco hospedado), sem falhas: computador, tablet e celular; virada do dia com e sem conexão; relógio avançado sem disparar temporizadores; fim e troca de sessão; e cancelamento com o cliente Supabase real e rede interceptada (`net::ERR_ABORTED`). Roteiro e capturas ficaram fora do repositório.

Não executado: banco hospedado a partir da aplicação, rede real instável, aparelhos físicos, suspensão real de aba pelo navegador. Artefatos da CI não baixados (recusados pela rede do ambiente; não contornado).

## Heartbeat (P4, somente leitura; nada reativado, executado ou escrito)
- Finalidade: evitar a pausa por inatividade do plano gratuito, com um registro às segundas e quintas e limpeza de registros antigos.
- Histórico disponível: 21 execuções de 2026-07-10 a 2026-09-17, **todas com falha**. Até 08-17 o servidor respondeu com erro HTTP; de 08-20 em diante o endereço não foi resolvido. A causa desse segundo período não foi determinada.
- Catálogo e agregados: a tabela de heartbeat está vazia; o papel usado pelo workflow não tem permissão sobre a sequência do identificador. Causa provável das falhas HTTP (inferência; nenhuma gravação foi testada). Reativar sem corrigir não funcionaria.
- Situação do projeto: ativo e saudável; atividade registrada pelo sistema em 25 dos últimos 30 dias, inclusive hoje.
- Segurança: o workflow grava e apaga usando a chave pública; rever essa permissão junto do plano F2.
- Recomendação: não reativar a versão atual. O uso diário tende a manter o projeto ativo, sem garantia; o risco aparece em período parado de uma semana. Alternativas, cada uma exigindo autorização: monitor somente leitura que falhe de forma visível; plano pago (sem pausa por inatividade, segundo a documentação do Supabase); depois, remover o workflow e a tabela por PR e migration próprios.

## Parecer sobre o PR #5 (somente leitura, head `f3db419`)
Todo o comportamento útil está na main ou foi substituído:
- remoção do botão, da nota e do resumo na Home; atualização automática; reaproveitamento da assinatura; gráficos não recriados; leituras agrupadas e sem paralelismo; recuperação de falhas de leitura e de inicialização; giro pelo relógio; troca de dia: presentes na main;
- preservação dos dados na falha: presente na main; os dois testes correspondentes (um deles o A9) entram pelo PR #18 em versão mais rigorosa;
- cenários de teste restantes: presentes na main, alguns com outro nome;
- única diferença de regra: o PR #5 filtra os indicadores por `reservaAtiva`; a main usa `reservaOperacional` (exclui no-show), evolução posterior.

Parecer: encerrar sem merge; integrar reintroduziria o filtro antigo e conflita com a main. Se a prioridade for não perder cobertura, encerrar depois da integração do PR #18. Nada foi alterado no PR #5.

## Pendências e riscos
- Com a aba suspensa ou o aparelho dormindo, o navegador não executa temporizadores: a tela antiga pode ser vista até o retorno, quando é revalidada.
- Algo anterior ao HTTP que nunca termine (por exemplo, renovação de sessão presa) não é abortável; a fila é liberada, mas essas promessas podem ficar pendentes.
- Perda de autorização que o banco responda como lista vazia, sem erro, aparece como zero.
- Revisar, em fatia própria, a limpeza das demais telas quando a sessão termina sem recarga (fora do escopo desta).
- A última leitura válida não sobrevive a recarregar a página. O horário aparece só no aviso.
- PR #18 e PR #10 alteram o mesmo manifesto: quem integrar depois reconcilia.
- Webhooks do repositório não puderam ser consultados neste ambiente.
- PR #5: manter aberto até a aprovação e integração do PR #18.

## Próxima ação exata
Revisão independente do PR #18 no SHA final; merge e encerramento do PR #5 exigem autorizações específicas.
