# CP S2.4 — Claude — 2026-12-16

Branch: `claude/s2-4-seguranca-e07-20261216`. Base: main `59512bf5cf8c4460657d583d4d7f239cb1b17156`. Estado: aguardando_aceite (PR draft; auditoria independente e nova autorização pendentes).
Escopo autorizado: **exclusivamente a S2.4** (privilégios efetivos, RLS, funções, P01/T12, prova técnica E-07 como protótipo descartável, E-16, E-15; autorização do proprietário em 2026-12-16). Não feito (proibido): deploy; acesso ao Supabase hospedado; alteração das 32 migrations, da EEP, da rastreabilidade ou do adendo H06; remoção de estruturas legadas (vistas, índice `notificacoes_reserva_unica`, colunas, tabelas, overloads); ativação de G09; F19/F31 definitivas e funções dependentes; F04, F11b, F12–F14, F20–F29, F34–F37, F41; AF-01–AF-12; frontend; financeiro; Mercado Pago; landing; dados reais; credenciais; acesso do Power BI (`bi_leitura`: nada concedido); merge; etapa posterior.

## Checkpoint pós-merge do PR #46
PR #46 (head `e717c49d5ac8a640577ff14879635a3312f804cb`) integrado pelo proprietário; **main `59512bf5cf8c4460657d583d4d7f239cb1b17156`**; cadeia de 32 `b26930a2c52a458920b72fd2fc3354621b89dee36d75ada6ac5d5021218f543f`. CI pós-merge conforme verificado em 2026-12-16: Quality run `49798762661` (push na main; conclusão `failure` = vitest do baseline conhecido 889/860/29), PostgreSQL harness run `49798762717` (success); diferencial pré-merge run `49797449211` (success, 13/13, evento `pull_request` em `e717c49`; **não executou no push pós-merge**, não registrado como execução do push). G09/F18 segue desativado (índice legado `notificacoes_reserva_unica`).

## Feito
- 2 migrations incrementais não destrutivas: `20261216110000_s2_4_privilegios_rls_funcoes.sql` (privilégios efetivos, RLS/políticas, privilégios padrão futuros, EXECUTE) e `20261216110100_s2_4_realtime_p01.sql` (P01). Cadeia de 34 `f79dc0fe7f95376aa5d80c28715ad3c6b2c7cbd049b3f9ca8393aec7097b4634`; hashes 20/24/25/26/28/32 preservados (`docs/S2.4-manifesto-cadeia.json`).
- `scripts/s2-4/testes-s2-4.mjs` + `npm run test:s2-4` (38/38) no passo cumulativo de `.github/workflows/pg-harness.yml` (paths incluídos; sem `continue-on-error`); `scripts/s2-4/prototipo-e07.sql` (somente teste; nunca migration); `scripts/s2-4/inspecao-e15.mjs`.
- Ajuste mínimo no teste 21 da S2.3e (contagem do diretório considera só a cadeia até a última migration da S2.3e); asserção de igualdade com as 32 mantida.
- `docs/S2.4-relatorio.md`; `IA_ESTADO.md`; `productlog.md` (PL-037); correção da referência de verificação do hash da cadeia de 32 em `docs/S2.3e-relatorio.md`.

## Evidências (local; commit-base `59512bf` + alterações da S2.4; CI do SHA final: ver PR)
`test:pg` 20/20; harness 33/33; S2.3a 15; 3b 9; 3c 13; 3d 11; 3e 22; **S2.4 38/38**; f2-1b2 56/56; diferencial 13/13; `test:sql` ok; replay 34/34 `aprovado_com_ressalvas` (hash = manifesto S2.4); Vitest 889/860/29; detector 29/29; `sha256sum -c docs/S2.1-EEP.sha256` ok. E-07: AC-LOG-07/10..15 comprovados **no protótipo**. Não executado localmente: `installation-windows`, `isolated-checks` em contêiner, `regressions` (CI do PR).

## Revisão H01–H06 (auditoria independente do SHA `c5a1d45`; mesmo PR #47)
Autorizado exclusivamente investigar/reproduzir/corrigir H01–H06 no PR #47. Corrigidos o protótipo de teste (`scripts/s2-4/prototipo-e07.sql`) e a migration 33 (não integrada); 32 migrations, EEP, rastreabilidade e adendo H06 intactos. H01: constraint trigger do ledger em INSERT **e UPDATE**. H02: `dados_depois` obrigatório e igual ao estado persistido. H03: derivadas atribuídas pela reserva de origem. H04: validação integral do cabeçalho e da autoria. H05: GUCs fixados e chaves por tipo. H06: `service_role` sem SELECT em `sinais_realtime`. Novos testes (EH01/EH03/EH04/EH05, E3 reescrito, 05/05b/06/11) detectam as falhas no código anterior (fail-before registrado em `docs/S2.4-relatorio.md` §8.1). Bateria cumulativa local repetida (ver relatório §14). **Não feito:** merge, deploy, acesso ao hospedado, remoção de legados, funções dependentes de E-07.

## Revisão complementar H07–H09 (segunda auditoria independente do SHA `0009e7f`; mesmo PR #47)
H01–H06 confirmados e preservados. H07: exceção de atendimento em curso restrita a F14c/F14d/F37 (perfis, transições e campos; `excecao_atendimento` no protótipo; EH07 + E9 corrigido para `obs_atendimento`). H08: E10 reescrito com fixture determinística (sem retorno antecipado), derivada criada e resolvida na mesma transação passa a exigir log de entidade (EH08). H09: cobertura comportamental de `config_sistema`, `horarios_servico` e `mesas` (EH09; detecta mutações). Migrations 33/34 e a cadeia (hash `f79dc0fe…`) inalteradas. Detalhes e fail-before: `docs/S2.4-relatorio.md` §8.2. **Não feito:** merge, deploy, hospedado, remoção de legados, F14/F37/F19/F31 definitivas.

## Verificação residual H08.1 (terceira auditoria independente do SHA `6a9efbe`; mesmo PR #47)
Confirmado e corrigido no protótipo E-07: `dados_antes` do registro de resolução de notificação derivada criada por outra operação da mesma transação = estado imediatamente anterior à resolução (antes saía nulo); criada e resolvida na mesma operação segue nulo. EH08 (4) reforçado (declaração em A, registro próprio em B, antes/depois, hash/autoria/cabeçalho, ausência/adulteração ⇒ `RS011`, rollback). Migrations e cadeia inalteradas. Detalhes: relatório §8.3.

## Pendências e riscos
Autorizar (ou não) F19/F31 definitivas com o mecanismo aprovado; substituto do keep-alive de `heartbeat`; transição do aplicativo legado (sem deploy); reverter `REPLICA IDENTITY FULL` de `reservas`/`notificacoes` (adiado); E-01 BI, E-06, E-08, E-09, E-13, E-14 e provisionamento E-15 hospedado pendentes; entrega real do Realtime/RLS e privilégios padrão de outros proprietários só se verificam no hospedado.

## Transferência
Nenhuma operação em andamento. Docker: 0 contêineres; 12 volumes preexistentes preservados; `dockerd` iniciado por esta sessão e encerrado ao final.

## Próxima ação exata
Auditoria independente do ChatGPT e nova autorização expressa do proprietário. **Não iniciar funções dependentes de E-07 nem etapa posterior.**
