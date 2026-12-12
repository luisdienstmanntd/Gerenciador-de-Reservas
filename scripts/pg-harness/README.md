# Harness F4.0 — PostgreSQL 17 descartável

Prova, em banco real e concorrente, as técnicas da proposta F4–F7 (`docs/F4-F7-proposta-motor-transacional.md`, §3 e §7). **Não** é o esquema do aplicativo, **não** contém migrations e **não** acessa nada hospedado.

```
npm run test:pg          # experimentos + cenários negativos; escreve saida/relatorio.json
npm run test:pg:harness  # testes do próprio harness (falhas do Docker, catálogo, isolamento, timeouts, limpeza)
npm run test:pg:replay   # replay informativo das migrations existentes; escreve saida/replay-historico.json
node scripts/pg-harness/executar.mjs --so=T3-2-ordem-deterministica   # um experimento (id precisa existir)
node scripts/pg-harness/limpar.mjs --execucao=<id>    # limpeza EXPLÍCITA (sem argumentos não remove nada)
```

Requisitos: Docker e Node 24 (`npm ci --ignore-scripts`). A imagem fica em `imagem.json`, fixada por digest; a primeira execução a baixa.

## Plataformas
| Ambiente | Situação |
|---|---|
| Linux (Docker Engine) | **homologado** (desenvolvimento: Linux 6.x, Docker 29, Node 22/24) |
| GitHub Actions `ubuntu-24.04`, Node 24.23.0 | **homologado** (job `PostgreSQL harness`) |
| Docker Desktop (Windows/macOS), WSL com Docker Desktop | **não homologado**: o harness conecta pelo IP interno do contêiner, que nesses ambientes não é alcançável pelo host. O harness recusa executar fora do Linux (`OSTERIA_PG_PLATAFORMA_NAO_HOMOLOGADA=1` ignora a trava, sem garantia). Não se publicam portas para contornar isso. |

## Códigos de saída
`test:pg` — 0 aprovado · 1 experimento reprovado ou limpeza não comprovada · 2 falha de infraestrutura (Docker indisponível, comando travado, imagem, saída inesperada) · 3 seleção/catálogo inválido (antes de tocar no Docker) · 4 execução interrompida (isolamento entre experimentos não garantido, sinal SIGINT/SIGTERM/SIGHUP, tempo máximo ou exceção não tratada; o relatório fica com status `interrompida` e o banco é descartado). Se a limpeza não puder ser comprovada (ex.: Docker some depois de criar recursos), o relatório traz `limpeza.comprovada:false` e o `execucaoId`, e a saída orienta `limpar.mjs --execucao=<id>`.
`test:pg:replay` — 0 `aprovado_integral` ou `aprovado_com_ressalvas` · 10 parcial · 11 reprovado · 12 interrompido (sinal, tempo máximo ou exceção) · 13 falha de infraestrutura · 14 só com `--estrito`: aprovado **com ressalvas** (arquivo com BEGIN/COMMIT próprio; o estrito não aceita atomicidade não garantida). **Código 0 só significa "todas aplicadas"; leia o `status` em `saida/replay-historico.json` e a ressalva impressa.**

## Garantias do ambiente
- Contêiner efêmero (`--rm`, dados em tmpfs) numa rede Docker `--internal` (sem saída para a internet), sem portas publicadas, `cap-drop ALL`, `no-new-privileges`, senha aleatória por execução.
- Dados exclusivamente sintéticos; nenhuma credencial real.
- Sincronização por **condição** (`pg_stat_activity`), nunca por espera arbitrária. Timeouts: por conexão (`lock_timeout`, `statement_timeout`, `idle_in_transaction_session_timeout`), por teste (30 s) e por execução (4 min).
- Cada execução tem identificação própria (`osteria.run`, `osteria.pid`, `osteria.host`, `osteria.pidns`, `osteria.criado`). A limpeza de uma execução remove **somente** os recursos dela (por nome e rótulo do id) e só afirma sucesso se a ausência foi **comprovada** consultando o Docker.
- Limpeza em `finally`, em `SIGINT/SIGTERM` e no tempo máximo. Após `kill -9` os recursos sobram: `limpar.mjs --orfaos` remove só execuções com idade mínima (padrão 30 min) e cujo processo dono não existe mais neste host; `--tudo-do-harness` remove tudo e só roda em runner GitHub-hosted (`GITHUB_ACTIONS=true`, `RUNNER_ENVIRONMENT=github-hosted`, `GITHUB_RUN_ID`, `GITHUB_REPOSITORY`); em qualquer outro ambiente é negado com saída 2.
- Um recurso só é considerado órfão com **todos** os metadados de propriedade (pid, host, namespace de PID, criação) e com a morte do dono **comprovada** (ESRCH) no mesmo host e namespace de PID. Host diferente, namespace diferente ou desconhecido, PID inválido, metadados ausentes ou divergentes, dono vivo ou morte não comprovada ⇒ **preservar**. Redes sem contêiner usam os rótulos da própria rede.
- Todo comando Docker tem limite de tempo (versão 15 s, listar/inspecionar 20 s, criar 30 s, executar 90 s, remover 30 s, baixar 10 min).
- Timeout de experimento: o `Promise.race` não cancela a operação, então o runner cancela de fato (nega novas conexões, termina os backends) e exige que o experimento termine; conexão fora do controle ou experimento que não termina **interrompem a execução** (saída 4) e descartam o banco.
- O catálogo completo é conferido contra `catalogo-esperado.json`; seleção `--so` vazia, duplicada ou inexistente é rejeitada; todo experimento precisa de ao menos um cenário negativo detectado.

## Contrato do replay compartilhado

- O gancho `onAntesDaLimpeza` só é chamado quando há pelo menos uma migration e todas foram aplicadas, sem falhas. Replay vazio ou parcial retorna normalmente com `resultadoReplay: 'incompleto'` e não chama o gancho; assim, o replay informativo conserva seu status e código de saída existentes.
- Durante o gancho, a conexão PostgreSQL permanece aberta para leitura do catálogo, e `progresso.replayCompleto` é `true`. Falhas de migration impedem a chamada; falha do gancho define `captura.status: falhou` e propaga a exceção após tentar limpeza.
- Depois que o banco é iniciado, a função fecha a conexão e tenta executar a limpeza após sucesso, falha do gancho ou erro de infraestrutura. Se a inicialização falhar, preserva eventual evidência de limpeza fornecida pelo harness. `limpeza.tentada` registra a tentativa; `limpeza.comprovada` só é verdadeira com confirmação do harness e zero recursos restantes. `limpeza.ok` só é verdadeira quando a limpeza foi comprovada como concluída.
- Se o gancho e a limpeza falharem, a exceção original do gancho permanece a exceção propagada; `captura.erro` registra sua mensagem, e o estado do replay, id da execução e diagnósticos/estado de tentativa e comprovação da limpeza ficam anexados para investigação. A tentativa de limpeza não significa que os recursos foram removidos.

## Estrutura
| Arquivo | Papel |
|---|---|
| `harness.mjs` | contêiner, conexões, barreiras, timeouts, lock por data |
| `executar.mjs` | executa `experimentos/*.mjs` e grava o relatório |
| `modelos.mjs` | estruturas **experimentais** descartáveis; o índice único real é extraído da migration (sem segunda fonte de verdade) |
| `experimentos/` | H0 harness · T2 janela · T3 locks · T5 relógio · C corridas · T6 insuficiência do gatilho |
| `replay-historico.mjs` | CLI do replay informativo; status explícito, SHA-256 dos SQL e dos stubs, `--estrito` |
| `replay-compartilhado.mjs` | função reutilizável que aplica stubs e migrations locais, retorna o resultado por migration e oferece captura assíncrona antes de fechar a conexão e limpar o banco |
| `testes-harness.mjs` | testes do próprio harness |

Cada experimento prova a técnica correta **e** uma implementação incorreta (cenário negativo): o teste só passa se o defeito for detectado. PGlite (`npm run test:sql`) e o Vitest permanecem como estão.
