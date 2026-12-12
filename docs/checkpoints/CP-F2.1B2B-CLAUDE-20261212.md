# CP F2.1b.2b — Claude — 2026-12-12

Branch: `claude/f2-1b2b-replay-catalogo` (PR #34, draft). Base: `33f542f7b9c61a5a52499d61783dd3fde759132e` (main homologada, PR #31 integrado). Estado: aguardando_aceite (implementada e testada; revisão independente e autorização de integração pendentes).
Escopo autorizado (proprietário, 2026-12-12): F2.1b.2b exclusivamente em PostgreSQL descartável. Proibido: consultar o Supabase hospedado, executar SQL histórico, alterar migrations, harness compartilhado, PR #10 ou PR #33, alterar evidências anteriores, iniciar 2c-parcial/F2.1b.3/F4.1, merge ou deploy.

## Feito
- `scripts/f2-1b2/catalogo-captura.mjs`: consulta de catálogo (somente leitura, mesma forma e atributos da coleta F2.1b.1) e `capturarCatalogo`, que **recusa** replay incompleto/vazio/com falha sem emitir consulta alguma e roda em transação `read only` com `rollback`. Bloco extra `dependencias_stub` (só do replay).
- `scripts/f2-1b2/catalogo-comparacao.mjs`: comparação nominal em memória por categoria (tabelas, colunas, constraints, índices, funções, triggers, views, políticas, grants, extensões, realtime): presentes nos dois (atributos iguais), só replay, só hospedado, atributos divergentes, atributos não coletados (lista por categoria), influência dos stubs (categoria inteira ou referência a objeto stub) e comparações inconclusivas. Nunca declara equivalência.
- `scripts/f2-1b2/replay-catalogo.mjs`: orquestração. Consome `executarReplayCompartilhado` (X6) com `onAntesDaLimpeza = capturarCatalogo` e os stubs/`temTransacaoPropria` exportados por `replay-historico.mjs`; **não duplica o laço de replay** e não altera `scripts/pg-harness/`. Confere o `manifest.sha256` completo da coleta e da revisão 2a antes de usar os insumos; exige `--modo-privado`, `--coleta`, `--pareamento`, `--saida`; recusa saída dentro de repositório/projeto, symlink ou insumo; não sobrescreve; `resultado.json` determinístico (`privado: true`), `execucao.json` com metadados variáveis, `resumo-publico.json` só com contagens; console só com status, SHA e contagens. Saídas: 0 concluído, 21 replay incompleto (nada capturado), 13 infraestrutura/limpeza não comprovada.
- `scripts/f2-1b2/fixtures-catalogo.mjs` (sintéticas), `testes-catalogo.mjs` (11 testes, sem Docker, incluídos em `npm run test:f2-1b2`, agora 45) e `testes-replay-pg.mjs` (3 testes contra PostgreSQL 17 descartável real, em `npm run test:f2-1b2:diferencial`, agora 10, no workflow `f2-1b2-diferencial`). Pequeno ajuste em `pareamento.mjs`: exporta `existeEntrada` e `gravarSemSeguirLink` (reuso, sem mudança de comportamento).
- Cobertura dos testes pedidos: captura após replay completo; recusa após replay parcial (com cliente falso e com Docker real); objetos ausentes e divergentes; atributos não coletados; influência dos stubs; determinismo (comparação, resultado e duas execuções reais); proteção contra exposição das evidências privadas (modo privado, saída externa, symlink, console e resumo sem nomes); limpeza comprovada (0 contêiner e 0 rede restantes).

## Evidências
- Execução real em diretório externo (código `c033079b842fe3572bb53c5d375a154895f384ba`, base `33f542f7…`): **20/20 migrations aplicadas** (replay completo) em PostgreSQL 17.12 (imagem fixada por digest; coleta hospedada informou 17.6); captura após o replay completo; **limpeza comprovada** (0 recursos restantes; `docker ps -a` vazio). Duas execuções reais geraram `resultado.json` idêntico (SHA-256 `98f8b93e…` com commit fictício de teste; a evidência final tem SHA-256 `a528d060…`).
- Contagens (11 categorias comparadas, 0 não comparadas): replay 292 itens, hospedado 393; nos dois com atributos iguais 290; atributos divergentes 2 (ambos em colunas); só no replay 0; só na coleta hospedada 101 (colunas 8, constraints 1, funções 1, índices 2, views 1, extensões 3, grants 85); influenciados por stubs 139; comparações inconclusivas 88 (grants 85, extensões 3). Tabelas (8/8), triggers (7/7), políticas (11/11) e realtime (4/4) coincidem nominalmente nos atributos coletados. Pareamento 2a preservado: 3 `identico_L1` e 3 `inconclusivo` (nenhum resolvido).
- Evidência privada (repositório privado, nova revisão append-only, branch `revisao/f2-1b2b-replay-catalogo-claude-20261212`, commit `c12a5607dbe0c64caac82cd3e103e3195518cce6`, pasta `evidencias/revisoes/20261212_F2.1b2b_replay_catalogo_claude/`: README, resultado, execução, resumo público e `manifest.sha256`). Coleta e revisões anteriores intactas (apenas arquivos adicionados, conferido por `git diff --name-status`).
- Não executado: consulta ao Supabase hospedado, SQL histórico, qualquer alteração de migrations/harness, 2c-parcial.

## Limitações da comparação
- A coleta hospedada cobre só o schema `public`, sem definições, expressões, corpos de funções, papéis/predicados de policies, EXECUTE nem proprietários; esses atributos não são comparados (lista por categoria no resultado).
- Sem snapshot comum entre catálogo e histórico. Ausência na coleta não é ausência comprovada no banco; objetos "só na coleta" podem vir de fora das migrations locais, dos stubs ou de histórico sem arquivo local — **não foram investigados nem explicados** nesta fase.
- Stubs (papéis, schemas `auth`/`extensions`, publicação) influenciam grants, extensões, realtime e objetos que referenciam `auth.*`: tais diferenças são inconclusivas, não divergências comprovadas.
- Dados, backfills e sequências não fazem parte do catálogo. Configuração histórica (GUC) não verificada. Nenhuma equivalência estrutural, funcional ou histórica é declarada.

## Pendências e riscos
- Revisão independente do ChatGPT e autorização do proprietário para integração; o `vitest` segue com as 29 falhas conhecidas (baseline inalterado).
- O novo teste real roda no workflow não obrigatório `f2-1b2-diferencial`.

## Próxima ação exata
Revisão independente do PR #34 e decisão do proprietário. Sem merge automático; 2c-parcial só com autorização própria.
