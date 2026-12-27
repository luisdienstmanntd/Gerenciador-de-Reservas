# FF1 — primeira fatia funcional pós-E-07: cadastros, sessão e configurações

F35, F36, F41, F26, F27, F28 e a CHECK de room service. Base: main `fba433bdefd960731af39e6c1860baa26092fda1`. Branch `claude/ff1-cadastros-sessao-config-20261226`. Nada foi aplicado em ambiente hospedado; só dados sintéticos em PostgreSQL 17 descartável.

## 1. Entregas

| Item | Onde |
|---|---|
| Migrations 38–41 | `supabase/migrations/20261226100{000,100,200,300}_ff1_*.sql` |
| Suíte cumulativa (23 testes) | `scripts/ff1/testes-ff1.mjs` (`npm run test:ff1`), passo novo no `pg-harness` |
| Manifesto da cadeia de 41 | `docs/FF1-manifesto-cadeia.json`, hash `d158713e4ac42049e491d1447b0078e07911120025ce1bb4089932a76a2e5776` |
| Evolução das pendências E2 | `docs/FF1-evolucao-e2.json` (conferido pela suíte) |
| Rastreabilidade incremental | `docs/FF1-rastreabilidade.md` |

As 37 migrations, a EEP, a rastreabilidade congelada e a matriz E2 de 500 itens não mudaram. Alteração em teste existente: a asserção N00 de `test:s2-4b` comparava o diretório inteiro com a cadeia de 37; agora compara as migrations até a última da S2.4b (mesmo critério já usado na S2.3e).

## 2. Contratos implementados

Todas as funções públicas: `SECURITY DEFINER`, `search_path` vazio, `EXECUTE` só para `authenticated`, identidade por `auth.uid()`/`perfil_atual()`, F30 antes de ler o que vão alterar, auditoria F31 na mesma transação.

| Função | Perfis | Travas | Auditoria | Erros |
|---|---|---|---|---|
| F35 `registrar_evento_sessao(text) → void` | todo perfil ativo | global compartilhada (dentro da F31) | LOGIN/LOGOUT, origem `sessao_cliente` | 42501, 22023 |
| F36 `salvar_hospede(uuid, jsonb, bigint=null) → jsonb` | recepção, gerência | global; dias e reservas do hóspede se o tipo muda; linha do hóspede | HOSPEDE | 42501, 22023, RS001, RS016, RS006 |
| F41 `administrar_mesa(text, text, bigint=null) → jsonb` | gerência | global; mesa; linha `mesas` | MESA | 42501, 22023, RS001, RS007 |
| F26 `alterar_config_dia(date, jsonb, bigint) → jsonb` | recepção, gerência | global; dia; `config_dia` | CONFIG | 42501, 22023, RS005, RS001, RS017, RS003 |
| F27 `alterar_horario_servico(time, integer, boolean, bigint) → jsonb` | gerência | global exclusiva; `horarios_servico` | CONFIG | 42501, 22023, RS001, RS003 |
| F28 `alterar_config_sistema(jsonb, bigint) → jsonb` | gerência | global exclusiva; `config_sistema` | CONFIG | 42501, 22023, RS001, RS003 |

Internas, sem `EXECUTE` para papéis de API: `posicoes_ocupadas(time, date, date)` e `bloqueios_semanais_validos(jsonb)`.

Dependências incluídas porque os contratos exigem:
- **G01 em `mesas`** (decisão já ratificada S2-D24). Sem ela `versao` não incrementava e a F41 não teria controle de versão. A matriz E2 não tinha item para essa falta: é uma omissão do diagnóstico da S2.5.
- **`ler_reservas` (F32)**: `conflito_mesa` passa a marcar reservas de hoje em diante, sem atendimento, atribuídas a mesa desativada. Assinatura e privilégios inalterados.

## 2.1 Revisão final (2026-12-27)

Fail-before no commit `5dadd9c` (4 testes vermelhos em PG 17); correção em `698109a`, nas migrations ainda não integradas.

| Item | Defeito confirmado | Correção e prova |
|---|---|---|
| REL-Q1 | F36 editava cadastro anonimizado | `RS006` para todo perfil, após as travas; nada muda (dados, versão, log); concorrência com anonimização simulada; `anonimizado_em` no pedido continua 22023; cadastro normal e novo seguem livres |
| FF1-02 | F28 ignorava atendimento em curso iniciado em dia anterior | conta as posições que ele ocupa além das linhas base; encerrado não conta; F26 já recusava data passada e F27 já considerava o atendimento |
| FF1-02 | F27 e F28 usavam a data do início da transação: após esperar na virada, o dia anterior encerrado ainda bloqueava | o dia é apurado depois das travas nas três funções (teste simula o atraso substituindo `dia_operacional()`) |
| FF1-03 | um `.sql` fora do padrão `20261226…_ff1_` passava pela suíte | N00 exige o diretório exatamente igual ao manifesto (demonstrado com arquivo intruso: a suíte anterior passava, a nova falha) |

`config_sistema.capacidade` e `mesas` continuam sem regra comercial. Um atendimento esquecido aberto segue contando como ocupação até ser encerrado.

## 3. Correção da CHECK de room service

`reservas_fora_grade_roomservice_check`, validada. A migration aborta se achar linha incompatível e não corrige dado algum. Fail-before (N01): a F02 recusa a alteração direta (RS006), mas com o gatilho desligado, em transação desfeita, a linha incoerente era aceita. Depois (RS01): 23514 nesse caso; room service, hóspede comum, externo, bloqueio, linha sem cliente e troca de `hospede_id` seguem coerentes. Reservas existentes não são reclassificadas quando `hospedes.tipo` muda.

## 4. Fail-before e fail-after

N01, sobre a cadeia de 37: as seis funções não existem; a CHECK não existe e a incoerência é aceita com o gatilho desligado; `mesas.versao` não incrementa; mesa desativada não é sinalizada. N02: a CHECK recusa base incompatível e as quatro migrations se desfazem por inteiro. N03: aplicam sobre base com dados sem alterar linha. Os demais testes cobrem o comportamento depois.

## 5. Permissões efetivas (teste PERM, chamada real)

| Função | gerência | recepção | osteria | financeiro | sem perfil / inativo / sem identidade | anon | service_role |
|---|---|---|---|---|---|---|---|
| F35 | sim | sim | sim | sim | 42501 | 42501 | 42501 |
| F36, F26 | sim | sim | 42501 | 42501 | 42501 | 42501 | 42501 |
| F41, F27, F28 | sim | 42501 | 42501 | 42501 | 42501 | 42501 | 42501 |

Sem `EXECUTE` para PUBLIC nem `rotina_no_show`; nenhuma escrita direta nas tabelas operacionais; `aud_interno` sem `USAGE`; financeiro não lê mesas nem configurações (FF1-D2).

## 6. Concorrência, atomicidade e auditoria

- Duas conexões, com espera em trava observada em `pg_stat_activity`: F36, F41, F26, F27 e F28 com a mesma versão (uma vence, a outra recebe RS001, ou 22023 na criação duplicada de mesa); F36 esperando reserva ainda não confirmada e então RS016; F28 esperando F26 e então enxergando os extras confirmados (RS003).
- Falha induzida em `reservas_log` (teste ATOM): as seis funções propagam o erro e nada do negócio permanece.
- F19 continua recusando alteração sem log (RS011); o log continua imutável (RS006). Cada operação grava cabeçalho e linha da entidade, com autor, perfil, `dados_antes`, `dados_depois` e `versao`.

## 7. Suítes

Executadas localmente no commit `698109a` (PostgreSQL 17.12 em Docker): `test:pg`, `test:pg:harness` 33/33, S2.3a–e 15, 9, 13, 11 e 22, `test:s2-4` 38/38, `test:s2-4b` 50/50, `test:s2-5` 51/51, `test:ff1` 23/23, `test:f2-1b2` 56/56, diferencial 13/13, `test:sql`, replay 41/41 `APROVADO_COM_RESSALVAS`. Vitest 889, 860 aprovados, 29 falhas; detector: 0 novas, 0 removidas, 0 alteradas. Vitest local rodou fora do contêiner isolado da CI. O resultado da CI do SHA final fica registrado no PR.

## 8. Pendências E2

Resolvidas: `CHK:reservas:7`, `FUN:F26`, `F27`, `F28`, `F35`, `F36`, `F41`; L-11 decidida (FF1-D2). Remanescentes: as demais funções pendentes (F04, F11b, F12–F14, F20–F25, F29, F34, F37), G09, `bi_leitura`, `api_servidor`, colunas de V01/V04, o legado de notificação (FF1-D1), as demais lacunas e as 23 divergências sem ratificação.

## 9. Decisões técnicas e pontos para o proprietário

Escolhas conservadoras feitas onde a EEP é omissa ou ambígua; cada uma pode ser revista por migration incremental.

1. **RS003 só de hoje em diante e atendimentos em curso.** A leitura literal ("qualquer posição ocupada") faria reservas passadas bloquearem para sempre.
2. **Posições derivadas contam** (`paxs/2 − 1`), mesmo com `bloqueio_automatico` desligado.
3. **F28 e capacidade:** não há regra no banco que ligue `capacidade` ou `mesas` às reservas (S2-D11), então não há incompatibilidade a calcular para esses campos. A única rejeição é o limite técnico abaixo dos extras em uso, com RS003, código que a lista de erros da F28 na EEP não cita.
4. **F41:** identificador novo apenas numérico (1 a 9999); `ROOM` não pode ser criada, ativada nem desativada; duplicado, inexistente ou já na situação pedida retornam 22023.
5. **F35:** ação inválida retorna 22023 (a EEP só lista 42501).
6. **F26:** a data é comparada ao relógio de `America/Sao_Paulo` depois das travas, para a espera não atravessar a meia-noite.
7. **F36 em hóspede anonimizado:** resolvido por REL-D6 (`RS006`).

Aprovados pelo proprietário em 2026-12-27: mesas numeradas de 1 a 9999, proteção da `ROOM`, 22023 para ação inválida na F35 e 42501 para falta de autorização. Relacionamento com clientes: `docs/REL-cliente-relacionamento.md` e `docs/REL-adendo-proposto.md`.

## 10. Limitações e impacto na próxima fatia

- **F20/F21 devem travar a linha do hóspede (`FOR SHARE`) antes de o tipo ser lido.** A F02 copia `tipo_cliente` antes da trava da chave estrangeira; sem isso, uma troca de tipo concorrente da F36 pode deixar a reserva nova com o tipo anterior. O teste atual cobre a ordem em que a reserva foi inserida primeiro.
- Mudanças em `mesas`, `horarios_servico` e `hospedes` não emitem sinal Realtime (P01 publica `config_dia`, `config_sistema` e `sinais_realtime`): desativar mesa não avisa os clientes abertos.
- AC que dependem de F12, F14, F20–F24 e F29 ficam parciais (`docs/FF1-rastreabilidade.md`).
- Nenhum teste contra o hospedado; proprietário efetivo das funções definer no hospedado segue pendente (decisão S2.4b D2).
