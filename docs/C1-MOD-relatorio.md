# C1 — MOD: relatório da implementação

Claude, 2027-01-01. Base: main `341fec166180c3e328b1cefaa2335726f9972aa9`. Autorização: somente a C1, conforme o [plano ratificado](C1-MOD-plano.md). PR em draft; **aguarda auditoria independente e autorização para merge**. Nada hospedado, planilha ou dado real foi acessado.

**Estado vigente: revisão corretiva (§8), aceita tecnicamente pelo proprietário, e sincronização final (§9).** §7 registra a sincronização anterior.

## 1. Entrega
Uma migration, a 43ª (`20270101100000_c1_mod_categoria_modalidade.sql`):
- travas antes das verificações (READ COMMITTED, `lock_timeout` 5 s, trava global F30, `ACCESS EXCLUSIVE` em `reservas` e `hospedes`);
- aborto com qualquer reserva real ou room service; nenhum `UPDATE`, `DELETE`, padrão ou concessão;
- `reservas.modalidade`, seus dois CHECKs; domínios de categoria sem `roomservice`; derivada `fora_grade_roomservice` pela modalidade;
- F02 (`RS006` para modalidade de reserva existente), gatilho G06 (lista de colunas), F06, F11a, F32, F36 e V02.

Os corpos das funções foram gerados a partir das definições vigentes, com substituições pontuais. G07, G11, F16, F19/F31/G10 e o ramo `RS016` não mudam, o que o teste N02 confere no catálogo.

Suítes antigas: uma linha em FF1 e uma em REL-02 (limite da cadeia, que passa a apontar para `C1-MOD-manifesto-cadeia.json`).

## 2. Resultados (locais, PostgreSQL 17.12 descartável, dados sintéticos)
| Verificação | Resultado |
|---|---|
| `test:c1-mod` | 52/52 (27 anteriores e 25 novos, §8) |
| Fail-before (`C1_MOD_SEM_MIGRATION=1`) | 47 falham, 4 passam (N00, N01, Forma, Falha injetada, que não dependem de a suíte aplicar a migration), 1 pulado (N02). Várias falhas decorrem de a coluna não existir |
| S2.3a, S2.3b, S2.3c, S2.3d, S2.3e | 15, 9, 13, 11, 22: todos aprovados |
| S2.4, S2.4b, S2.5 | 38, 50, 51: todos aprovados |
| FF1, REL-02 | 23/23, 14/14 |
| F2.1b2 e diferencial | 56/56, 13/13 |
| Harness e experimentos | 33/33, 20/20 |
| Replay | 43/43, `APROVADO_COM_RESSALVAS` (a ressalva é de migration antiga com BEGIN/COMMIT próprio) |
| `test:sql` | aprovado |
| Vitest | 905 testes, 876 aprovados, 29 falhas conhecidas (baseline original 889/860/29, inalterado). Identidades conferidas pelo job `regressions` |

## 3. Riscos residuais
1. **Executor hospedado não verificado.** A compatibilidade do bloco `DO` com Supabase CLI, painel, API de migrations ou qualquer ambiente hospedado não foi testada (§5).
2. **Deadlock na aplicação.** Uma edição de cadastro simultânea (F36) pode formar ciclo com as travas; um dos lados é desfeito. Aplicar sem escritores.
3. **Categoria na troca de titular** é recapturada do cadastro atual do novo titular, podendo mudar os indicadores da V02 (§6; ratificado).
4. `hospede.tipo` na F32 continua sendo o do cadastro atual (C3a).
5. Reserva de salão na mesa `ROOM` segue possível (regra da F29, C5).
6. O aplicativo atual não conhece `modalidade`; funciona no banco atual, que não muda. Adaptação na C3.
7. REL-AC-52 **parcial**; E-01 **aberta**.
8. O harness PostgreSQL não é check obrigatório: conferir antes do merge.

## 4. Arquivos
Migration; `scripts/c1-mod/testes-c1-mod.mjs`; uma linha em `scripts/ff1/testes-ff1.mjs` e em `scripts/rel-02/testes-rel-02.mjs`; `package.json`; `.github/workflows/pg-harness.yml`; `docs/C1-MOD-{manifesto-cadeia.json,evolucao-e2.json,rastreabilidade.md,relatorio.md}`; `docs/REL-adendo-proposto.md` (§12); `IA_ESTADO.md`; `productlog.md`; checkpoint.

## 5. Atomicidade (solução vigente: um único bloco `DO`)
O arquivo inteiro é um comando, `do $c1_mod$ begin … end $c1_mod$;`, sem `BEGIN/COMMIT` e sem tratamento de exceção. Em relação ao arquivo auditado em `633c9bc`, mudam só o invólucro, os dois blocos `DO` internos (viram sub-blocos), o `SELECT` da trava consultiva (vira `PERFORM`) e três linhas de comentário; ordem das travas, pré-condições, corpos e DDL são os mesmos.

| Prova (suíte da C1, catálogo completo e dados comparados) | Resultado |
|---|---|
| 3 bases (limpa, reserva real, room service) × 6 executores | aplica tudo ou nada nos 18 cenários |
| Falha injetada antes de cada DDL e antes do fim do bloco (10 pontos), em consulta simples e em `psql` sem parada no erro | nada muda |
| Falha real de catálogo no meio (restrição duplicada) | `42710`, nada muda |
| Transação externa: sucesso e falha posterior; falha dentro do bloco | a migration não a encerra; `ROLLBACK` desfaz tudo; `COMMIT` de transação abortada vira `ROLLBACK` |
| Escrita concorrente com o arquivo executado sozinho | espera, reconfirma e aborta |

Os mesmos testes, contra o arquivo anterior, acusam 8 falhas (estado parcial em `psql` sem transação). O código de saída não basta: `psql` sem `ON_ERROR_STOP` sai com 0 mesmo quando o bloco aborta. Uma futura aplicação, que exige autorização própria, deve usar `ON_ERROR_STOP` e conferir o catálogo depois.

**`BEGIN/COMMIT` (descartado):** medido em cópia descartável, o `COMMIT` interno encerrava uma transação externa (a migration permanecia aplicada após falha posterior e `ROLLBACK`) e a suíte antiga `testes-harness.mjs` falhava (32/33), por só admitir uma migration com transação própria. Com o bloco `DO` esse risco não existe, a suíte fica intacta (33/33) e o replay mantém apenas a ressalva antiga.

## 6. Categoria na troca de titular
| Fonte | O que diz |
|---|---|
| EEP (F02, regra 8) | categoria copiada do cadastro na criação e quando `hospede_id` muda; reclassificar reserva só com novo titular (F21), que recaptura |
| REL-01, plano da REL-02 | "`RS006` e a recaptura na troca de titular não mudam" |
| REL-AC-13 | na inserção, o tipo informado prevalece; sem tipo, o do cadastro |
| REL-AC-53 | alterar categoria ou modalidade sem a função própria: `RS006` |
| Plano da C1 §2 e §4 | imutabilidade "mesmo que o titular também mude" dita **só da modalidade** |
| Plano da C1 §6, linha REL-AC-53 | "categoria ou modalidade: `RS006`, inclusive junto com troca de titular" |

**Comportamento observado (reproduzido):**

| Escrita interna em reserva existente | Resultado |
|---|---|
| só categoria; só modalidade | `RS006` |
| modalidade junto com troca de titular | `RS006` |
| categoria arbitrária junto com troca de titular | aceita a troca; **o valor informado é descartado** e vale o do cadastro do novo titular |
| trocar o titular e depois voltar, com o cadastro alterado no meio | a categoria passa a ser a **atual** do cadastro |

A **recaptura autorizada** é derivada pelo servidor a partir do novo titular, e fica auditada (antes e depois). A **alteração arbitrária**, escolhida por quem escreve, nunca persiste. Para a modalidade não há recaptura: ela nunca muda.

**Decisão do proprietário (2027-01-01):** manter a recaptura. A linha REL-AC-53 do plano foi corrigida (ela prometia `RS006` também para a categoria junto com a troca) e dois testes novos cobrem recaptura, descarte do valor arbitrário ou nulo, modalidade preservada, auditoria (antes, depois e autor), efeito na V02 e ausência de efeito da edição isolada do cadastro. A F02 não mudou.

**Consequência para a V02:** editar o cadastro não altera indicadores; uma troca de titular recaptura a categoria e pode alterá-los. Hoje só há escrita interna (papéis de API: `42501`). A função futura de alteração (F21, FF3) deve confirmar essa regra.

## 7. Sincronização com a main (2027-01-01)
Merge convencional `bf87cb1` (pais `5c081f3` e `bf8f68d`), sem conflitos. O `git patch-id` das mudanças da C1 é o mesmo antes e depois (`d24024cdf5f55b63ceded99597ab1408f5e9cc36`); `work/` e o plano ficam idênticos à main.

Reexecução em `bf87cb1`: todas as suítes de §2 com os mesmos resultados, inclusive fail-before (24 falhas, 2 aprovados, 1 pulado) e replay 43/43. Vitest: **905 testes, 876 aprovados, 29 falhas** (os 16 a mais vêm dos PRs #55 e #56). O baseline original 889/860/29 e o arquivo de baseline não mudaram.

## 8. Revisão corretiva (2027-01-01)
Autorizada pelo proprietário sobre `633c9bc`. Commit de código `5273c6b`: migration em bloco `DO`, hash dela e do conjunto no manifesto (`c7a4b32b…`; os 42 anteriores inalterados), linha REL-AC-53 do plano e a suíte da C1. Suítes antigas, workflow, `package.json` e `work/` sem mudança.

**25 testes PostgreSQL novos:** 1 de forma, 18 da matriz de atomicidade, 1 de falhas injetadas, 1 de falha de catálogo, 1 de transação externa, 1 de concorrência e 2 de categoria na troca de titular.

**Ajuste de infraestrutura na suíte nova:** com os cenários adicionais, os clones acumulados derrubaram o PostgreSQL descartável (1 GB em memória, 60 conexões) e 7 testes seguintes falharam por perda de conexão. Cada clone passa a ser descartado ao fim do seu teste; nenhuma asserção foi alterada ou retirada.

Reexecução local em `5273c6b`: S2.3a–S2.5, FF1, REL-02, C1 (52/52), F2.1b2 e diferencial, harness (33/33), experimentos (20/20), replay (43/43), SQL e Vitest (905/876/29).

## 9. Sincronização final com a main (2027-01-01)
Merge convencional `93afb8e` (pais `0cb2e3c` e `0f8779f`, PR #59 do Codex), sem conflitos, rebase ou force push. Em relação ao SHA auditado `0cb2e3c`, `supabase/`, `scripts/`, `docs/`, `package.json` e `.github/` não mudaram; o `git patch-id` da C1 contra a base é o mesmo antes e depois (`0be27710b9dd058185bf02f22130ee02e82bbc38`); `work/` é idêntico à main. Migration 43: `ca40d2bc…`; os 42 hashes anteriores e o manifesto são conferidos pelo N00.

Reexecução local em `93afb8e`: S2.3a a S2.5, FF1, REL-02, C1 (52/52), fail-before (47 falhas, 4 aprovados, 1 pulado), F2.1b2 e diferencial, harness (33/33), experimentos (20/20), replay (43/43, ressalva antiga), SQL e Vitest **910/881/29**. O baseline original 889/860/29 não mudou. Depois deste commit só há documentos; a CI do head é registrada no PR.
