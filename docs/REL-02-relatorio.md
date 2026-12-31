# REL-02 — contexto histórico da reserva e estrutura de identidade

2026-12-29. Base: main `93e00d1` (PR #51 integrado). Autorização exclusiva do proprietário. PR em draft; aguarda auditoria independente.
Especificação: `REL-adendo-proposto.md` e `REL-01-aceite-e-plano.md` §3 (mais H12). PostgreSQL 17 descartável, só dados sintéticos; nenhum ambiente hospedado.

## 1. Decisões ratificadas (2026-12-29)
REL-01, REL-H01..H12 e os 58 critérios aprovados. Registro completo no adendo §11.

## 2. Migration
`20261229100000_rel02_contexto_identidade.sql` (sha256 `3ecf102becc9ac05c9966d994418461b98c80e97ea3d150c3f4c61553a121cc8`). Uma só, atômica; as 41 anteriores não mudam. Cadeia de 42: `f240beef54d26e47b56e00761d835cb9ee9cf1e4fb2012d11cb75496ffd959bf` (`REL-02-manifesto-cadeia.json`).

| Objeto | Mudança |
|---|---|
| `reservas.apto_reserva`, `codigo_hospedagem` | text, nulos; só em reserva real; recusam vazio e qualquer texto só de espaços em branco (mais estrito que `btrim`) |
| `hospedes.principal_id` | nulo; FK sem cascata (`on delete restrict`); diferente de `id`; nenhuma função o lê ou grava |
| F02 | na inserção, o `tipo_cliente` informado prevalece; `NULL` ou omitido usa o cadastro (o gatilho não distingue os dois); inválido: CHECK `23514` |
| G06 | `tipo_cliente` na lista de colunas; função inalterada |
| F32 | `apto` e `codigo_reserva` vêm da reserva; mesmas chaves, perfis e concessões |
| F36 | devolve exatamente `id, nome, apto, codigo_reserva, telefone, tipo, versao` |

Sem backfill, concessão, função nova ou alteração do mecanismo de auditoria.

## 3. Critérios de aceite
| Critério | Resultado na base de 41 | Na cadeia de 42 |
|---|---|---|
| REL-AC-01 | falha: coluna ausente | passa |
| REL-AC-11 | falha: coluna ausente | passa |
| REL-AC-12 | falha de comportamento: F32 devolve o apto do cadastro | passa |
| REL-AC-13 | falha de comportamento: tipo informado sobrescrito | passa |
| REL-AC-38 | falha: coluna ausente | passa |
| REL-AC-58 | falha de comportamento: F36 devolve a linha inteira | passa |

## 4. Fail-before e fail-after
- **Reproduzir:** `REL02_SEM_MIGRATION=1 npm run test:rel-02` roda os cenários sobre as 41: 3 passam, 10 falham, 1 é pulado. `npm run test:rel-02`: 14/14.
- **Ausência estrutural esperada:** AC-01, 11, 38, concorrência com contexto, auditoria do contexto e evolução E2.
- **Defeito de comportamento:** AC-12, 13, 58 e G06.
- **Controle já válido:** disputa de versão na F36; `RS006` do F02.
- O teste N01 fixa, na CI, o comportamento anterior.
- **Depende de etapa futura:** com o F02 real, a alteração isolada da categoria é recusada (`RS006`) antes do G06, antes e depois. A ligação do G06 é provada com um F02 provisório dentro de transação revertida; hoje ela não muda nenhum comportamento observável.

## 5. Suítes (commit do código; ver o checkpoint)
| Suíte | Resultado |
|---|---|
| test:pg | 20/20 experimentos |
| test:pg:harness | 33/33 |
| s2-3a, 3b, 3c, 3d, 3e | 15/15, 9/9, 13/13, 11/11, 22/22 |
| s2-4, s2-4b, s2-5 | 38/38, 50/50, 51/51 |
| ff1 | 23/23 (em cópia temporária sobre a cadeia de 42, com um passo a mais que aplica a migration: 24/24) |
| rel-02 | 14/14 |
| f2-1b2, diferencial | 56/56, 13/13 |
| test:sql | aprovado |
| replay | `APROVADO_COM_RESSALVAS`, 42/42 (ressalva anterior, do arquivo legado com transação própria) |
| Vitest | 889 / 860 / 29, igual à base; o detector roda na CI |

## 6. Testes anteriores adaptados (só `scripts/ff1/testes-ff1.mjs`)
| Teste | Antes | Depois | Motivo |
|---|---|---|---|
| N00 | diretório = cadeia de 41 | cadeia de 41 é prefixo do manifesto REL-02 e o diretório é exatamente este | S2-D23; a detecção de intrusos, ausências e alterações continua |
| F36 hóspede | lia `anonimizado_em` no retorno | lê o estado persistido | H12 |

## 7. Segurança e privilégios
- `reservas` e `hospedes` seguem sem concessão a `anon`, `authenticated` e `service_role`; as colunas novas não têm privilégio algum.
- DEFINER/INVOKER, `search_path`, dono, assinatura e ACL das três funções iguais aos anteriores (N02).
- F36 recusa `principal_id` (inclusive `null`) com `22023`; `RS001`, `RS006`, `RS016` e `42501` preservados.
- F32 não expõe campo novo, frequência ou classificação.

## 8. Concorrência, atomicidade e auditoria
- Duas edições da mesma versão: a segunda espera e recebe `RS001`; se a primeira reverte, a segunda aplica, sem log órfão.
- Inserção de reserva durante a troca de categoria do cadastro: espera e mantém o que foi informado.
- As colunas novas entram em `dados_antes`/`dados_depois` e no hash sem mudar F19/F31. Sem registro: `RS011`; falha induzida: nada persiste.
- G10 cobre o contexto de data passada: sem `CORRECAO`, `RS005`.
- **Privacidade:** o log passa a guardar apartamento, código de hospedagem e `principal_id`. Sem exceção ao G08; a E-09 é obrigatória antes de dados reais (D6).

## 9. Invariantes que dependem de etapas futuras
Um só nível e ausência de ciclos em `principal_id`; secundário sem reserva nova; anonimizado fora de agrupamento; travas nos dois cadastros (FF3). Índice em `principal_id` fica para quando houver consulta.

## 10. Reversão
Antes de integrar: descartar a branch. Depois: migration nova que restaure F02, G06 e F32. **Não restaurar o retorno `to_jsonb` da F36**, que exporia colunas internas. Colunas com dados não são removidas.

## 11. Compatibilidade
- **MOD:** o F02 já separa informado de omitido; a lista do G06 receberá `modalidade`.
- **FF2:** F20 deve informar categoria e contexto confirmados; a busca respeitará `principal_id`.
- **FF3:** remover a recaptura do F02 antes da função de titular; `RS016` segue até substituta testada (D7).
- **FF4:** sem impacto.

## 12. Limitações e pontos a decidir
- Na F32, `hospede.tipo` (única categoria vista por Osteria e financeiro) continua sendo a **atual do cadastro**, não a da reserva. O contrato REL-02 não mandou mudar; decidir na MOD.
- D5 inclui a **última visita** no futuro adendo H06; P8 e REL-AC-08 a excluíam. Vale D5; o critério será revisto quando o adendo for redigido.
- A F32 não tem consumidor de tela na base nova.
