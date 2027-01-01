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
1. **Execução fora de transação.** Como as demais, a migration não tem `BEGIN/COMMIT` próprio. Ela só é atômica se o executor aplicar o arquivo numa transação e parar no primeiro erro (`psql -1 -v ON_ERROR_STOP=1`, ou o harness). Em `psql` sem isso, o `LOCK TABLE` falharia, mas comandos seguintes poderiam ser aplicados. O comportamento do executor hospedado **não foi verificado**; aplicação hospedada exige autorização e conferência próprias.
2. **Deadlock na aplicação.** Uma edição de cadastro simultânea (F36) pode formar ciclo com as travas; um dos lados é desfeito. Aplicar sem escritores.
3. **Categoria na troca de titular** continua sendo recapturada do cadastro (REL-AC-13): uma categoria informada junto com a troca é substituída. A imutabilidade em qualquer caso vale para a modalidade.
4. `hospede.tipo` na F32 continua sendo o do cadastro atual (C3a).
5. Reserva de salão na mesa `ROOM` segue possível (regra da F29, C5).
6. O aplicativo atual não conhece `modalidade`; funciona no banco atual, que não muda. Adaptação na C3.
7. REL-AC-52 **parcial**; E-01 **aberta**.
8. O harness PostgreSQL não é check obrigatório: conferir antes do merge.

## 4. Arquivos
Migration; `scripts/c1-mod/testes-c1-mod.mjs`; uma linha em `scripts/ff1/testes-ff1.mjs` e em `scripts/rel-02/testes-rel-02.mjs`; `package.json`; `.github/workflows/pg-harness.yml`; `docs/C1-MOD-{manifesto-cadeia.json,evolucao-e2.json,rastreabilidade.md,relatorio.md}`; `docs/REL-adendo-proposto.md` (§12); `IA_ESTADO.md`; `productlog.md`; checkpoint.
