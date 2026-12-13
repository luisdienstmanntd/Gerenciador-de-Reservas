# CP RO-13 F3 (implementação funcional no protótipo isolado) — Claude — 2026-12-13

Branch: `claude/ro13-f3-implementacao` (PR #35, draft). Base: main `0bd3b5733e7b3619e9c11eec1d095e3dc0a9c60e`. Estado: implementação concluída, aguardando CI e revisão independente do ChatGPT; **merge/deploy não autorizados**.
Escopo autorizado: o proprietário autorizou, em 2026-12-13, a "Implementação funcional da RO-13 — F3" no motor puro, contrato de pagamento, servidor simulado e protótipo público isolado. Proibido: Mercado Pago real/Sandbox, migrations, Supabase hospedado, permissões/workflows/infraestrutura, PR #10, F2.1b.2c, F2.1b.3, F4.1, F5a, evidências privadas da F2.1b.2b, publicação, merge e deploy. Nada disso foi tocado.

## Regra implementada
O cliente paga, o pagamento é verificado, a disponibilidade é revalidada e somente então a reserva é efetuada. Não existe reserva temporária: removidos retenção de mesas, prazo de 15 min (`prazoPagamentoMinutos`), cronômetro, "Mesa separada", expiração, desistência ligada à liberação de mesa e redução de disponibilidade por pendentes.

## Feito
- Motor (`js/core/disponibilidadePublica.js`): sem `seguraLinhas`/temporárias; `revalidarReservaPublica` devolve motivo `capacidade|antecedencia`.
- Contrato (`js/core/contratoReservaPublica.js`): consulta não vinculante (`preVerificarReserva`), intenção de pagamento independente da reserva, cartão/PIX, estados pendente/aprovado/recusado, `processarPagamento` idempotente (confirmar, sem_disponibilidade, duplicada, desatualizada, conciliar, rejeitada), ocorrência financeira rastreável e encerrável, estorno integral manual simulado. Config sem prazo (`configuracaoPublica.js`).
- Servidor simulado, telas e controles do protótipo (`work/osteria-publica/reserva/*`, `reserva.html`): avisos obrigatórios + "li e entendi" antes do pagamento, pré-verificação refeita ao pagar, tela "Pagamento aprovado, reserva não efetuada" com orientação de atendimento humano, `beforeunload` só com pagamento pendente ou estorno manual a fazer, recarregamento sem reserva. Fluxos internos não foram alterados.
- Ordem: testes de contrato e do servidor foram escritos e commitados antes das implementações correspondentes. Em `validacao.js`/`acompanhamento.js`/`controles-demo.js` a implementação precedeu os testes de UI na mesma fatia (registrado por honestidade).
- README do protótipo, roteiro `ferramentas/homologar.cjs` e capturas atualizados; capturas antigas (contagem, desistência, expirada, pago após prazo) removidas.

## Mapeamento aos 15 testes obrigatórios
1 pendente não ocupa: contrato, disponibilidade, servidor. 2 recusado não cria reserva: contrato, servidor, UI. 3 aprovado cria uma reserva: idem. 4 aprovado sem disponibilidade → ocorrência: idem. 5 dois pagamentos na última vaga: contrato, servidor, UI. 6 mudança entre pré-verificação e confirmação: contrato, servidor. 7 notificação duplicada; 8 reprocessamento idempotente; 9 valor/identidade/moeda incompatível; 10 fora de ordem: contrato e servidor. 11 recarregamento: UI. 12 ausência de cronômetro/retenção: UI e roteiro visual. 13 avisos antes do pagamento: UI. 14 preservação dos fluxos internos: describe em `reserva.test.js` e suíte existente (`js/features/reservas`). 15 regressões de disponibilidade/bloqueios/linhas extras/grupos: `disponibilidadePublica.test.js` preservado.

## Evidências reais
- `node scripts/ci/run-vitest.mjs` (cópia local, mesmo caminho da CI) em 7841e0c+: 801 testes, 772 aprovados, 29 falhas; **as 29 falhas são idênticas às do baseline** (comparação de identidades arquivo+nome).
- Manifesto `scripts/ci/baseline-main.json` atualizado (794→801): removidas 156 identidades e adicionadas 163, todas nos quatro arquivos de teste reescritos (`js/core/contratoReservaPublica.test.js`, `js/core/disponibilidadePublica.test.js`, `work/osteria-publica/reserva/reserva.test.js`, `work/osteria-publica/reserva/servidor.test.js`); o detector não foi alterado e não há outras identidades removidas. A revisão deve conferir essa troca (os testes removidos cobriam a retenção/expiração/desistência revogadas). `node scripts/ci/detect-regressions.mjs` com o novo manifesto: ok, `added`, `removed` e `changedErrors` vazios. `node --test scripts/ci/detector-checks.mjs`: 29/29. `node scripts/ci/run-synthetic.mjs`: exit 0.
- Homologação visual `ferramentas/homologar.cjs` (Chromium, desktop 1440x900, tablet, celular 390x844, 320x640): sem falhas, axe sem violações, sem rolagem horizontal; fluxo cartão (recusa → nova tentativa → aprovação), PIX, duplicidade, sem disponibilidade com estorno manual. Capturas em `work/osteria-publica/capturas/reserva-*`.
- Não executado: CI do GitHub no head final (ver PR #35), `runtime-checks`, `test:sql`, `test:f2-1b2` localmente (não afetados); Safari/aparelhos reais/leitor de tela.

## Pendências e limites
- Concorrência é só simulação de contrato em memória; proteção real pertence a F4/F5a. Estorno é manual e simulado; sem Mercado Pago.
- A reprodução das evidências privadas da F2.1b.2b continua pendente (fora desta atividade).
- Docs históricos (F3.0b, F3.0c3, F3.0-mapa, F4-F7) mantêm o aviso RO-13 já existente; não foram reescritos.

## Próxima ação exata
Aguardar CI do PR #35 e a revisão independente do ChatGPT; integração somente com autorização específica do proprietário. Instruções de visualização local: `work/osteria-publica/README.md`.
