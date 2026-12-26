# CP S2.4b — Claude — 2026-12-20

Branch: `claude/s2-4b-auditoria-definitiva-20261220`. Base: `main` `f9c9eebc77feac126cb1de97f5e537d410d50a05`. Estado: aguardando_aceite (PR draft; aguarda auditoria independente e nova autorização).
Escopo autorizado (proprietário, 2026-12-20): **exclusivamente** a implementação definitiva do mecanismo de auditoria F19/F31 (G10) a partir da prova E-07 homologada, com migrations incrementais posteriores às 34, testes, CI e documentação. Proibidos: merge, deploy, acesso ao Supabase hospedado, alteração das 34 migrations/EEP/rastreabilidade/adendo H06, remoção de estruturas legadas, ativação de G09, funções de negócio (F04, F11b, F12, F13, F14a–d, F20–F29, F34–F37, F41), frontend, AF-01..AF-12, financeiro, Mercado Pago, landing page, credenciais, início de etapa posterior, force push, alteração da proteção da main.

## Checkpoint pós-merge do PR #47 (S2.4)
PR #47 integrado pelo ChatGPT com autorização do proprietário: main `f9c9eebc77feac126cb1de97f5e537d410d50a05` (merge do head `b69ce7271c40ce06a04520dd7735d2fca67b5115`); 34 migrations (hash `f79dc0fe7f95376aa5d80c28715ad3c6b2c7cbd049b3f9ca8393aec7097b4634`); EEP `66674a17…`; rastreabilidade `7b6abbff…`. CI pós-merge verificada: `regressions`, `installation-windows`, `isolated-checks`, `pg-harness` com sucesso (inclui `test:s2-4` 38/38); Vitest vermelho = baseline conhecido 889/860/29 (não é regressão). S2.4 homologada como protótipo descartável E-07 (H01–H09/H08.1 aceitos).

## Feito
* 2 migrations: `20261220100000_s2_4b_ledger_captura.sql` (schema `aud_interno`, ledger, guarda, limpeza segura, captura nas 7 entidades, guarda de TRUNCATE, 2 índices em `reservas_log`) e `20261220100100_s2_4b_registro_verificacao.sql` (F31 `registrar_auditoria`, F19 `verificar_entidade`/`verificar_log`/`validar_correcao_retroativa`, constraint triggers diferidos).
* Suíte `scripts/s2-4b/testes-s2-4b.mjs` (`npm run test:s2-4b`, 38 testes na entrega original; 47 após a revisão S24B) e passo na CI cumulativa (`.github/workflows/pg-harness.yml`); manifesto `docs/S2.4b-manifesto-cadeia.json` (cadeia de 37 `a6fef02d817cb440e7c1615d4d19383bf1648664f0af9f097918ae84a072e952`); relatório `docs/S2.4b-relatorio.md`.
* Prova histórica preservada: `scripts/s2-4/prototipo-e07.sql` e `test:s2-4` (38/38) intactos; migrations sem `e07`/`f19`/`f31` nos nomes.

## Evidências (local, container descartável; commit testado = árvore desta fatia antes do commit; SHA final e CI: ver PR)
`npm run test:pg` 20/20; `test:pg:harness` 33/33; `test:s2-3a` 15/15; `3b` 9/9; `3c` 13/13; `3d` 11/11; `3e` 22/22; `test:s2-4` 38/38; **`test:s2-4b` 38/38**; `test:f2-1b2` 56/56; `:diferencial` 13/13; `test:sql` aprovado; `test:pg:replay` APROVADO_COM_RESSALVAS 37/37 (hash do conjunto = manifesto; ressalva histórica de atomicidade em 1 arquivo); Vitest 889/860/29 (baseline); detector 29/29; `sha256sum -c docs/S2.1-EEP.sha256` OK. Docker encerrado ao final (0 contêineres; 12 volumes preexistentes preservados).
Não executado: deploy, banco hospedado, funções públicas de negócio, E-09.

## Pendências e riscos
Divergência justificada: F19 como DEFINER (EEP lista invoker) — relatório §2.2. Limites: proprietário/superusuário não alcançado; hash cobre colunas voláteis; E-09 (retenção) pendente; funções dependentes seguem não implementadas.

## Próxima ação exata
Aguardar a auditoria independente do ChatGPT e a nova autorização expressa do proprietário. Não iniciar etapa posterior, merge ou deploy.

## Revisão corretiva S24B-01..04 (2026-12-22, PR #48, mesma branch; sem nova branch/PR)
* **Feito:** migrations 35 e 36 ajustadas (coluna `declarada_explicita`; `declarar_efeito_derivado`, `op_efetiva_derivada`, `registrar_evento_sessao`, `checar_execucao`; `checar_autoria`, `verificar_log`, `verificar_entidade` e F31 revisadas; assinatura de F31 inalterada). 34 migrations da `main` e migration 37 byte a byte; EEP/rastreabilidade intactas. Manifesto regenerado: cadeia de 37 `344fd88ef6eab88b491485507e193f2a86b205335534e5ea6612af24b1580bff`. Testes: 47 (9 novos: S24B-01a, 01, 02a, 02, 03, 04a–d; E4/E9/EH07/EH04 passaram a usar execuções sintéticas reais; EH04 aceita também a nova mensagem de `sessao_cliente` com ação de negócio). Adendo proposto: `docs/S2.4b-adendo-proposto-F19-definer.md` (NÃO ratificado).
* **Fail-before:** commit `e24c4d0` (só testes) — CI PG 17 (run `51206462705`): 47 testes, 4 falhas (S24B-01, S24B-02a, S24B-02, S24B-03), 43 aprovados; S24B-04a–d e S24B-01a são evidência/caracterização (verdes antes e depois).
* **Código testado:** commit `62c876c` — CI: PostgreSQL harness run `51206982971` sucesso (`test:s2-4b` 47/47; `test:s2-4` 38/38; `s2-3a..e` 15/9/13/11/22; replay APROVADO_COM_RESSALVAS 37/37 com o novo hash); Quality run `51206982977` (installation-windows, isolated-checks e regressions: sucesso; vitest vermelho = baseline 889/860/29); differential run `51206983263` sucesso. Local (PG 16 descartável, só para iteração): 47/47. Docker não pôde baixar imagens aqui; a CI é a fonte autoritativa.
* **Não executado:** reprodução com evidências privadas; hospedado; deploy; merge; F11b, F35 e funções públicas.
* **Pendências:** decisões do relatório §9.1. **Próxima ação exata:** aguardar a nova auditoria independente do ChatGPT; PR #48 permanece em draft.

## Revisão corretiva final S24B-05..07 (2026-12-24, PR #48, mesma branch)
* **Feito:** só a migration 36 (ação `NOSHOW` única na rotina; `checar_finalidade_rotina`; derivadas da rotina restritas; F31 como única escritora, inclusive sessão); testes S24B-05/06, S24B-04b reescrito (INVOKER com leitura mínima) e S24B-04e; controles da rotina passam a fechar reservas reais; adendo F19 atualizado (hipótese de escrita no ledger refutada; segue NÃO ratificado). Cadeia de 37 `6b20200014a2c231905cd5ac66e302eb6ddf2b1b443f34dc2e684a7fe449f799`.
* **Fail-before:** `6745a58`, CI PG 17 run `51703814379`: 45/49 (4 falhas).
* **Código testado:** `bbdaef1` — harness run `51704215362` (2ª tentativa; a 1ª caiu no download da imagem Docker): harness 33/33, `3a..e` 15/9/13/11/22, `s2-4` 38/38, `s2-4b` 50/50, replay APROVADO_COM_RESSALVAS 37/37 (PG 17.12); diferencial run `51704215342` sucesso; Quality run `51704215305` (installation-windows, isolated-checks, regressions: sucesso; vitest 889/860/29 = baseline). Local (PG 16 descartável): `s2-4b` 50/50, `3a..e`, `s2-4` 38/38, `f2-1b2` 56/56, `test:sql`, replay 37/37, Vitest 889/860/29, `sha256sum -c` da EEP OK.
* **Não executado localmente:** `test:pg` e `test:pg:harness` (dependem de Docker) e diferencial (exige PG 17) — só na CI. Sem hospedado, deploy, merge ou funções públicas.
* **Próxima ação exata:** aguardar a auditoria independente do ChatGPT e nova autorização; PR #48 permanece em draft.
