# Harness F4.0 — PostgreSQL 17 descartável

Prova, em banco real e concorrente, as técnicas da proposta F4–F7 (`docs/F4-F7-proposta-motor-transacional.md`, §3 e §7). **Não** é o esquema do aplicativo, **não** contém migrations e **não** acessa nada hospedado.

```
npm run test:pg          # experimentos + cenários negativos; escreve saida/relatorio.json
npm run test:pg:replay   # replay informativo das migrations existentes; escreve saida/replay-historico.json
npm run test:pg:limpar   # remove contêineres/redes sobrados (ex.: após kill -9)
node scripts/pg-harness/executar.mjs --so=T3-2-ordem-deterministica   # um experimento
```

Requisitos: Docker e Node 24 (`npm ci --ignore-scripts`). A imagem fica em `imagem.json`, fixada por digest; a primeira execução a baixa.

## Garantias do ambiente
- Contêiner efêmero (`--rm`, dados em tmpfs) numa rede Docker `--internal` (sem saída para a internet), sem portas publicadas, `cap-drop ALL`, `no-new-privileges`, senha aleatória por execução.
- Dados exclusivamente sintéticos; nenhuma credencial real.
- Sincronização por **condição** (`pg_stat_activity`), nunca por espera arbitrária. Timeouts: por conexão (`lock_timeout`, `statement_timeout`, `idle_in_transaction_session_timeout`), por teste (30 s) e por execução (4 min).
- Limpeza em `finally`, em `SIGINT/SIGTERM`, no tempo máximo e, no pior caso (`kill -9`), por `test:pg:limpar` (rótulo `osteria.f4=harness`; a CI executa sempre).

## Estrutura
| Arquivo | Papel |
|---|---|
| `harness.mjs` | contêiner, conexões, barreiras, timeouts, lock por data |
| `executar.mjs` | executa `experimentos/*.mjs` e grava o relatório |
| `modelos.mjs` | estruturas **experimentais** descartáveis; o índice único real é extraído da migration (sem segunda fonte de verdade) |
| `experimentos/` | H0 harness · T2 janela · T3 locks · T5 relógio · C corridas · T6 insuficiência do gatilho |
| `replay-historico.mjs` | replay das migrations, **separado** do harness mínimo; não corrige nada |

Cada experimento prova a técnica correta **e** uma implementação incorreta (cenário negativo): o teste só passa se o defeito for detectado. PGlite (`npm run test:sql`) e o Vitest permanecem como estão.
