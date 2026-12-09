# CP F1.5C.2 — Claude — 2026-12-09 (America/Sao_Paulo)

Branch: `test/f1-5c2-home-realtime-contracts`. PR #17 (draft). Base: `040c4cb19ceb25e9c711ba2194231d4ea443926c`. Estado: aguardando_aceite.
Escopo autorizado: pedido do proprietário em 2026-12-09 (escolher fatia segura, testes, manifesto com justificativa, PR draft). Proibidos: merge, deploy, migration, escrita hospedada, ruleset, PRs #5 e #10.

## Por que esta fatia
F13-002 e F13-004 eram as falhas restantes sem decisão pendente e sem trabalho de outra IA. F13-032/033 estão no PR #10; G1/G3 e F13-003 dependem de decisão; F2.1a está em WIP com o Codex.

## Feito e justificativa do manifesto
| Identidade | Antes | Mudança no teste |
|---|---|---|
| F13-002 (A8) | `callbacks[1] is not a function` | Verifica a reutilização da assinatura no mesmo dia e cria a segunda só após `suspenderHome`; mantém o descarte da resposta antiga. |
| F13-004 | `releases[1] is not a function` | Verifica leituras serializadas, uma única releitura por rajada e nada entregue nem relido após cancelar. O nome histórico foi mantido. |

Oito testes novos (um de leitura REST/repetição, sete em `js/features/home.test.js`), recuperados do PR #5. Um cenário foi reduzido: não fixa se os números antigos permanecem na falha, pois isso é a F13-003. Nenhum código funcional, detector ou workflow alterado.

## PR #5
Linhas adicionadas pelo PR #5 em `index.html` e `js/core/database.js` estão na main. Em `js/features/home.js`, a única diferença é o filtro `reservaAtiva`, depois evoluído na main para `reservaOperacional`. Comparação textual linha a linha, não semântica. O PR não foi alterado; seu destino é decisão do proprietário.

## Evidências
Local, Node 22.23.5, npm 10.9.9 (a CI usa Node 24.23.0):

| | main `040c4cb` | `89633f9` |
|---|---|---|
| Testes / aprovados / falhas | 353 / 321 / 32 | 361 / 331 / 30 |
| Cobertura de linhas total | 54,41% | 55,50% |
| `home.js` linhas | 67,84% | 76,69% |
| `database.js` linhas | 46,15% | 48,98% |

- Detector com o manifesto antigo: só "resolved" das duas identidades; zero removidos, ignorados ou erros alterados. Com o novo: `ok`.
- Detector 29/29, fixtures de runtime 5/5, três scripts sintéticos e `npm run test:sql` aprovados.
- Remoções propositais detectadas (8 de 8): descarte de geração, reutilização de assinatura, serialização, releitura pendente, entrega após cancelar, repetição após erro, repetição da inicialização, troca de dia. Arquivos restaurados.
- CI `89633f9`, execução 48401817088: `installation-windows`, `isolated-checks`, `regressions` aprovados; `vitest` reprovado (esperado).
- Não executado: leitura dos artefatos da CI (download recusado pela rede do ambiente; contagens acima são locais, e o detector aprovado confirma a correspondência com o manifesto), banco hospedado, navegador.

## Pendências e riscos
- PR #10 e PR #17 alteram `scripts/ci/baseline-main.json`; quem integrar depois reconcilia por identidade. `IA_ESTADO.md` do PR #10 já conflita com a main.
- F13-003 continua reprovando de propósito.

## Próxima ação exata
Revisão independente do PR #17. Pergunta ao proprietário (F13-003): sem conexão, a Home deve manter os últimos números com aviso (comportamento publicado) ou apagá-los?
