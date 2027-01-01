# C1 — MOD: relatório da implementação

Claude, 2027-01-01. Base: main `341fec166180c3e328b1cefaa2335726f9972aa9`. Autorização: somente a C1, conforme o [plano ratificado](C1-MOD-plano.md). PR em draft; **aguarda auditoria independente e autorização para merge**. Nada hospedado, planilha ou dado real foi acessado.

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
| `test:c1-mod` | 27/27, duas execuções |
| Fail-before (`C1_MOD_SEM_MIGRATION=1`) | 24 falham, 2 passam (N00, N01), 1 pulado (N02). Várias falhas decorrem de a coluna não existir, e não de uma asserção de comportamento |
| S2.3a, S2.3b, S2.3c, S2.3d, S2.3e | 15, 9, 13, 11, 22: todos aprovados |
| S2.4, S2.4b, S2.5 | 38, 50, 51: todos aprovados |
| FF1, REL-02 | 23/23, 14/14 |
| F2.1b2 e diferencial | 56/56, 13/13 |
| Harness e experimentos | 33/33, 20/20 |
| Replay | 43/43, `APROVADO_COM_RESSALVAS` (a ressalva é de migration antiga com BEGIN/COMMIT próprio) |
| `test:sql` | aprovado |
| Vitest | 889 testes, 860 aprovados, 29 falhas (baseline). A comparação de identidades é feita pelo job `regressions` |

## 3. Riscos residuais
1. **Execução sem transação e sem parada no erro** deixa estado parcial (§5). O executor hospedado **não foi verificado**.
2. **Deadlock na aplicação.** Uma edição de cadastro simultânea (F36) pode formar ciclo com as travas; um dos lados é desfeito. Aplicar sem escritores.
3. **Categoria na troca de titular** é recapturada do cadastro; há divergência com uma linha do plano e decisão pendente (§6).
4. `hospede.tipo` na F32 continua sendo o do cadastro atual (C3a).
5. Reserva de salão na mesa `ROOM` segue possível (regra da F29, C5).
6. O aplicativo atual não conhece `modalidade`; funciona no banco atual, que não muda. Adaptação na C3.
7. REL-AC-52 **parcial**; E-01 **aberta**.
8. O harness PostgreSQL não é check obrigatório: conferir antes do merge.

## 4. Arquivos
Migration; `scripts/c1-mod/testes-c1-mod.mjs`; uma linha em `scripts/ff1/testes-ff1.mjs` e em `scripts/rel-02/testes-rel-02.mjs`; `package.json`; `.github/workflows/pg-harness.yml`; `docs/C1-MOD-{manifesto-cadeia.json,evolucao-e2.json,rastreabilidade.md,relatorio.md}`; `docs/REL-adendo-proposto.md` (§12); `IA_ESTADO.md`; `productlog.md`; checkpoint.

## 5. Atomicidade: garantias e limites
**Executor usado em todos os testes:** o harness (`begin`, arquivo inteiro, `commit`; `rollback` em erro), também no replay. A migration, como as demais desta fatia em diante, não traz `BEGIN/COMMIT` próprio. A tabela resume uma reprodução em bancos descartáveis (cadeia de 42, dados sintéticos; `psql` 17 do contêiner), com três bases: limpa, com cadastro room service e com reserva real.

| Forma de execução | Base limpa | Bases que devem abortar | Observação |
|---|---|---|---|
| harness (`begin`/`commit`) | aplica tudo | nada muda | erro `P0001` |
| uma consulta simples, sem `begin` | aplica tudo | nada muda | transação implícita do protocolo |
| `psql -1 -v ON_ERROR_STOP=1` | aplica tudo | nada muda | saída 3 no aborto |
| `psql -v ON_ERROR_STOP=1`, sem `-1` | **nada aplica** | nada muda | para no `LOCK TABLE`; saída 3 |
| `psql -1`, sem `ON_ERROR_STOP` | aplica tudo | nada muda | **saída 0 mesmo no aborto** |
| `psql` sem nenhum dos dois | aplica tudo, **sem travas** | **estado parcial** | grave |

Estado parcial observado: com cadastro room service, entram a coluna, F02, F36 e V02, mas não a restrição do cadastro. Com reserva real, a coluna **não** é criada, mas F02 e F36 são substituídas e a restrição do cadastro muda: a F02 passa a referir uma coluna inexistente, o que quebra a escrita de reservas.

**Garantia:** há atomicidade quando o executor envolve o arquivo numa transação ou o envia numa única consulta. **Não há** garantia contra um executor que envie comando a comando sem transação e siga após erros. **Não verificados:** Supabase CLI, painel, API de migrations e qualquer ambiente hospedado.

**Procedimento para uma futura aplicação (que exige autorização própria):** `psql -1 -v ON_ERROR_STOP=1`, sem escritores, e conferência do estado depois, sem confiar só no código de saída.

**Decisão possível (não aplicada):** incluir `begin;` e `commit;` no arquivo. Uma variante de análise assim ficou atômica nos 18 cenários. Custos: muda a migration auditada, o replay passa a registrar mais uma ressalva, e o comportamento num executor que já abra transação precisa ser conferido. **Recomendação:** adotar antes do merge, por ser uma defesa que não depende do operador; exige sua autorização e nova auditoria.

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

**Divergência a reconhecer:** a linha de teste do plano §6 promete `RS006` também para a categoria junto com troca de titular. Isso **não está implementado nem testado**, e o relatório anterior não apontou a divergência com essa linha. A suíte da REL-02 afirma o contrário (recaptura).

**Decisões possíveis (nenhuma aplicada):**
1. **Recomendada:** manter o comportamento e corrigir a linha do plano. Sem mudança de código.
2. Recusar com `RS006` uma categoria diferente informada na troca: muda a F02 e exige alterar uma asserção antiga da REL-02.
3. Preservar a categoria na troca de titular: contraria a EEP.

**Consequência para a V02:** editar o cadastro não altera indicadores; uma troca de titular recaptura a categoria e pode alterá-los. Hoje só há escrita interna (papéis de API: `42501`). A função futura de alteração (F21, FF3) deve confirmar essa regra.

## 7. Sincronização com a main (2027-01-01)
Merge convencional `bf87cb1` (pais `5c081f3` e `bf8f68d`), sem conflitos. O `git patch-id` das mudanças da C1 é o mesmo antes e depois (`d24024cdf5f55b63ceded99597ab1408f5e9cc36`); `work/` e o plano ficam idênticos à main.

Reexecução em `bf87cb1`: todas as suítes de §2 com os mesmos resultados, inclusive fail-before (24 falhas, 2 aprovados, 1 pulado) e replay 43/43. Vitest: **905 testes, 876 aprovados, 29 falhas** (os 16 a mais vêm dos PRs #55 e #56). O baseline original 889/860/29 e o arquivo de baseline não mudaram.
