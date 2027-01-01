# C1 — MOD: categoria e modalidade (análise e plano)

Claude, 2026-12-31; revisão 2 em 2027-01-01 (ressalvas do proprietário); revisão 3 em 2027-01-01 (ratificação de D1–D6, V02 definitiva e correção sobre G11). Base: main `bf7dae4ef618fff0586a5ca0788abec84272edf1`. **Proposta. Implementação não autorizada.** Contrato de origem: [adendo REL §5](REL-adendo-proposto.md), [REL-AC-41, 51, 52, 53](REL-01-aceite-e-plano.md), [caminho crítico](PIL-00-caminho-critico.md). Nada foi executado em banco; nenhum ambiente hospedado, planilha ou provedor foi acessado.

## 0. Estado conferido

| Item | Situação |
|---|---|
| Integrados | #50 (FF1), #51 (REL-01), #52 (REL-02), #53, #54. Cadeia: 42 migrations |
| Abertos | #55 e #56 (Codex, interface pública), #10. A C1 não toca os arquivos deles |
| CI pós-merge de `bf7dae4` | `regressions`, `isolated-checks`, `installation-windows` aprovados; detector vazio; Vitest 889/860/29 |
| Proteção da main (leitura) | PR obrigatório, sem force push nem exclusão, branch atualizada, três checks obrigatórios, conversas resolvidas |
| Atenção | `vitest` e o harness PostgreSQL (onde rodam as suítes de banco) **não** são checks obrigatórios: conferir manualmente antes de qualquer merge |

## 1. O problema

`tipo_cliente` mistura quem é o cliente (hóspede, externo, passante, cortesia) com como é servido (`roomservice`). A MOD separa:

- `reservas.tipo_cliente`: **categoria**, sem `roomservice`; idem `hospedes.tipo`.
- `reservas.modalidade`: **serviço**, `salao` ou `room_service`; obrigatória em reserva real, nula nas demais linhas.
- `fora_grade_roomservice`: derivada **somente** da modalidade.

Uma única migration (a 43ª), sem período com duas fontes. Nenhuma função de reserva é criada.

## 2. O que a migration muda

| Objeto | Mudança |
|---|---|
| Travas e pré-condições | Travam antes de verificar e abortam sem alterar nada (§4, D1) |
| `reservas` | Coluna `modalidade`; CHECK de domínio; CHECK `(natureza='reserva') = (modalidade is not null)`; CHECK de `fora_grade_roomservice` passa a usar a modalidade |
| Domínios de categoria | CHECKs de `reservas.tipo_cliente` e `hospedes.tipo` recriados sem `roomservice` (troca de restrição; nenhum dado ou coluna removido) |
| F02 | Deriva `fora_grade_roomservice` da modalidade; sem valor padrão; `RS006` ao alterar categoria ou modalidade de reserva existente |
| G06 | `modalidade` entra na lista de colunas; função inalterada |
| F06 e F11a | Excluem room service por modalidade (mantida a exclusão por mesa `ROOM`) |
| F32 | Expõe `modalidade` (D3) |
| F36 | Lista de tipos sem `roomservice` (`22023`); **ramo `RS016` permanece no código** |
| V02 | Recalculada por categoria e modalidade (D4) |
| Sem mudança | Índices I01/I09, F26/F27, restrição de no-show de room service (usam a derivada), tabelas de auditoria, concessões, V01/V03/V04/V05 |

Regra de imutabilidade da modalidade: em linha que **já é reserva**, qualquer mudança do valor (inclusive para nulo) é `RS006`, **mesmo que o titular também mude**.

**Proteção do histórico, inalterada (G07 e G11, função F16):** uma reserva real **nunca** é excluída nem deixa de ser reserva; `natureza` não sai de `'reserva'`, `hospede_id` não é anulado e `bloqueio_origem_id` não muda. A saída de uma reserva é o **cancelamento lógico**, que preserva a linha, o histórico e a auditoria. Só o sentido linha sem cliente → reserva continua possível. A migration não toca em G07, G11 nem na F16. A revisão anterior citava a conversão inversa, **por engano**.

## 3. Achados da análise

1. **Osteria e financeiro perderiam a indicação de room service.** A F32 não lhes entrega `fora_grade_roomservice` nem a categoria da reserva; hoje só deduzem por `hospede.tipo`, que deixa de poder ser `roomservice`. Sem expor `modalidade`, a tela da cozinha não distinguiria o serviço (D3).
2. **A V02 ficaria errada em silêncio.** `qtd_roomservice` vem de `hospedes.tipo` (pela V01) e passaria a ser sempre zero. A especificação também pede a categoria **da reserva**, não a do cadastro (D4).
3. **Preencher reservas existentes esbarra na auditoria.** Um `UPDATE` de preenchimento exigiria o protocolo de auditoria (G10, `RS011`) dentro da migration (D1).
4. **A troca do teste `RS016` pode ser aditiva.** As suítes FF1 e REL-02 aplicam só a própria cadeia; continuam provando `RS016` sem alteração. A suíte nova prova o substituto na cadeia completa (D2).
5. **Duas asserções antigas precisam mudar.** FF1 e REL-02 exigem que a pasta de migrations contenha exatamente a cadeia mais recente que conhecem. Cada fatia atualiza esse limite; é alteração de teste e precisa constar da autorização.

## 4. Decisões ratificadas, com ressalvas

O proprietário **ratificou** D1 a D6 após a segunda auditoria do ChatGPT. Isso não autoriza implementar. Alternativas preteridas: preencher reservas como salão (D1); editar as asserções `RS016` antigas (D2); modalidade só para recepção e gerência, ou adiada (D3); contar categorias nas duas modalidades, não tocar na V02 ou alterar a V01 (D4); criar `nao_informado` já (D5); padrão `salao` (D6).

### D1 — Abortar, sem converter

A migration aborta, numa só transação, se existir **qualquer** linha de `reservas` com `natureza='reserva'` (inclusive passada ou cancelada), qualquer `roomservice` em `hospedes.tipo` ou `reservas.tipo_cliente`, ou `fora_grade_roomservice` verdadeiro. Não apaga, não converte e não preenche. É mais restritiva que o texto do adendo, que só cita `roomservice`.

**Proteção contra concorrência**, na mesma transação e **antes** das verificações:

1. Exigir `READ COMMITTED`, para a verificação enxergar o que foi confirmado durante a espera.
2. `lock_timeout` curto: falhar é preferível a ficar na fila.
3. Trava consultiva global exclusiva do protocolo F30 (`rs:global`), que segura as funções que a adquirem em modo compartilhado.
4. `LOCK TABLE public.reservas, public.hospedes IN ACCESS EXCLUSIVE MODE`, pois nem todo escritor usa a trava consultiva (a F36, por exemplo).
5. Só então verificar e alterar. As travas valem até o fim da transação.

Pode haver deadlock com uma edição de cadastro que consulte reservas: o banco desfaz um dos lados; se for a migration, nada muda e ela é repetida. Aplicação futura em ambiente hospedado exige autorização própria, base sem escritores e conferência prévia.

### D2 — `RS016` preservado, substituto na suíte nova

Os testes históricos `RS016` de FF1 e REL-02 e o ramo da F36 ficam como estão até a FF3. Equivalência comprovada na cadeia completa: `roomservice` deixa de ser tipo (`22023` na F36, CHECK na tabela) e a modalidade de reserva existente é imutável (`RS006`).

Nas suítes anteriores, **o único ajuste permitido** é nas asserções que limitam a cadeia de migrations da pasta (FF1 e REL-02), que passam a apontar para o manifesto novo. Se outra asserção antiga falhar, a implementação para e pede autorização.

### D3 — Modalidade na F32 (matriz H06)

Chave `modalidade` acrescentada no nível da reserva. **As linhas que cada perfil enxerga não mudam**, nem as demais chaves, filtros ou concessões.

| Perfil | Linhas (inalteradas) | Retorno |
|---|---|---|
| gerência | todas do período | atual + `modalidade` |
| recepção | todas do período | atual + `modalidade` |
| Osteria | só reservas reais não canceladas, de hoje em diante ou com atendimento em curso | atual + `modalidade` |
| financeiro | só reservas reais (`natureza='reserva'`), inclusive canceladas | atual + `modalidade` |
| sem perfil, inativo, anônimo, `service_role` | nenhuma | acesso negado, como hoje |

Em bloqueios e linhas sem cliente (vistos por recepção e gerência), `modalidade` é nula. A atualização da matriz entra como adendo no `REL-adendo-proposto.md`; a EEP congelada e o `S2.3e-adendo-H06.md` (com hash registrado) não são editados.

### D4 — V02 com o contrato preservado

Só a V02 é recriada (`create or replace view`). **Nomes, ordem e tipos** permanecem: `data`, `ano`, `mes`, `dia_semana_num`, `dia_semana_nome`, `total_reservas`, `total_pax`, `qtd_hospede`, `qtd_externo`, `qtd_passante`, `qtd_roomservice`, `total_bloqueios`, `total_cancelamentos`, `qtd_cortesia`, `pax_cortesia`. Filtros (`eh_reserva_real`, `eh_bloqueio`, `eh_cancelada`), agrupamento por data, totais e nulos continuam vindo da V01; a junção 1:1 com `reservas` só fornece categoria e modalidade.

| Linha | Onde conta |
|---|---|
| Reserva real no salão | `total_reservas`, `total_pax` e a coluna da categoria |
| Cortesia no salão | totais, `qtd_cortesia` e `pax_cortesia` |
| Room service de **qualquer categoria, inclusive cortesia** | totais e `qtd_roomservice`; **não** entra em `qtd_cortesia` nem `pax_cortesia` |
| Cancelada (qualquer) | somente `total_cancelamentos` |
| Bloqueio | `total_bloqueios` |

Assim, as cinco colunas de tipo continuam exclusivas e somam `total_reservas`, como hoje.

**Decisão definitiva do proprietário:** a V02 usa a categoria **registrada na reserva**, conforme a EEP, e não a do cadastro no momento da consulta. Mudança cadastral posterior **não altera indicadores históricos**. O contrato da V02 (nomes, ordem, tipos, filtros e totais) é preservado. A D1 exige base sem reservas, portanto nenhum número existente muda.

A **E-01 continua aberta**: nenhuma concessão ao BI, V01/V03/V04/V05 intactas, Power BI atual lendo a base atual, que a C1 não altera.

### D5 — `nao_informado` adiado

Não é criado na C1; o banco o recusa. Fica para a importação histórica (H1). **REL-AC-52 terá cobertura parcial**: a migração não presumir categoria é provada; a aceitação de `nao_informado` com `origem_dados='importacao'` **não** é. O critério não será declarado homologado por inteiro, e a rastreabilidade o marcará como parcial.

### D6 — Modalidade obrigatória, sem padrão

Em reserva real, modalidade ausente ou fora de `salao`/`room_service` é recusada (`23514`). Fora de reserva real, qualquer valor é recusado. Nenhum padrão é definido na coluna nem em gatilho.

## 5. Garantias

- **Histórico:** `reservas_log` não é reescrito; nenhuma linha é convertida; identidade do cliente e contexto da REL-02 inalterados.
- **Integridade:** G07, G11 e `RS006` preservados; restrições no banco, derivada calculada só pelo servidor, fonte única na mesma transação.
- **Permissões:** nenhuma concessão nova; funções recriadas mantêm dono, `SECURITY`, `search_path` e ACL, comprovado por comparação de catálogo; a F32 só muda conforme D3.
- **Auditoria:** F19/F31/G10 inalteradas; o registro de reserva passa a incluir a modalidade.
- **Atomicidade:** migration numa transação; falha em qualquer ponto não deixa objeto alterado.
- **Reversão:** antes do merge, descartar a branch; depois, migration corretiva em PR próprio. Não há dados a recuperar.

## 6. Testes

Suíte nova `scripts/c1-mod/testes-c1-mod.mjs`, PostgreSQL 17 descartável e dados sintéticos: cadeia de 42, comportamento anterior, migration e novo comportamento. Os cenários de preservação comparam dois bancos descartáveis: a cadeia de 42 e a de 43, com fixtures equivalentes. Fail-before por `C1_MOD_SEM_MIGRATION=1`.

| Id | Prova |
|---|---|
| N00 | 42 migrations íntegras por hash, documentos congelados, uma migration nova, manifesto coerente |
| REL-AC-41 | F36 com `roomservice`: `22023`, cadastro e reservas iguais, sem registro de auditoria |
| REL-AC-51 | Quatro categorias × duas modalidades; só room service fora da grade; a capacidade o ignora; categoria `roomservice`: `23514` |
| REL-AC-52 (parcial) | `nao_informado` recusado; nada é presumido. Metade de importação registrada como não coberta |
| REL-AC-53 | Sem troca de titular, alterar ou anular categoria ou modalidade: `RS006`. Modalidade: `RS006` também junto com troca de titular. Categoria informada (ou anulada) junto com troca de titular é descartada: recaptura do cadastro do novo titular, auditada (EEP, REL-02; ratificado em 2027-01-01). Gravar a derivada é recusado; recusas sem registro; papéis de API: `42501` |
| D1 abortos | Um caso por condição (reserva real ativa, passada e cancelada; room service em cadastro e em reserva): aborta; dados e catálogo idênticos antes e depois |
| D1 concorrência | Escrita não confirmada de outra conexão: a migration espera e então aborta. Inserção durante a migration: espera e segue as regras novas. Trava não obtida no prazo: aborta sem efeito. Isolamento diferente de `READ COMMITTED`: recusa |
| D6 | Reserva sem modalidade, com valor inválido ou vazio: `23514`; modalidade em linha que não é reserva: `23514`; coluna sem padrão no catálogo |
| Conversão | Linha sem cliente vira reserva, com modalidade obrigatória |
| G07/G11 | Em reserva ativa e cancelada, nas duas modalidades: excluir; mudar só `natureza`; voltar a linha sem cliente anulando titular e modalidade; anular só o titular; mudar `bloqueio_origem_id`. Tudo `RS006`, também pelo proprietário do banco; linha idêntica e nenhum registro novo; definição de gatilhos e F16 inalterada no catálogo |
| Cancelamento lógico | Cancelar mantém linha, categoria, modalidade e histórico, com auditoria; a posição é liberada |
| Grade | G06, I01, I09, F26 e F27 nas duas modalidades; disputa da mesma posição com duas conexões |
| Avisos e rotina | F06 não avisa room service; F11a não o conta |
| D3 positivos | Chaves exatas da F32 por perfil: as de antes mais `modalidade`; mesmos identificadores de linha antes e depois |
| D3 negativos | Sem perfil, inativo, anônimo e `service_role` negados; Osteria não recebe passadas encerradas, canceladas nem bloqueios; financeiro não recebe bloqueios; `SELECT` direto de `reservas.modalidade` negado a todos os papéis de API; concessões de `EXECUTE` inalteradas |
| D4 | V02 idêntica entre as duas cadeias para fixtures equivalentes, incluindo cancelados, bloqueios, dia só com cancelamento, cortesia e room service; nomes, ordem e tipos por catálogo; colunas de tipo somam o total; mudar o tipo no cadastro depois da reserva não altera nenhuma coluna da V02; `bi_leitura` e papéis de API sem `SELECT` |
| D2 | Ramo `RS016` presente na F36; suítes FF1 e REL-02 verdes com o diff restrito ao limite da cadeia |
| Auditoria e atomicidade | Modalidade no registro; falha injetada no fim da migration desfaz tudo |

**Sem regressão:** todas as suítes anteriores (S2.3a a REL-02, harness, replay das 43, diferencial), detector sem mudança e baseline 889/860/29. A matriz E2 e os manifestos antigos não são reescritos.

## 7. Plano de execução (após autorização)

1. Testes novos falhando sobre a cadeia atual.
2. Migration.
3. Ajuste do limite de cadeia em FF1 e REL-02.
4. `docs/C1-MOD-manifesto-cadeia.json`, evolução E2 e rastreabilidade próprias, script em `package.json`, passo no workflow do harness.
5. Suítes cumulativas; um PR draft; auditoria do ChatGPT; autorização no SHA.

**Arquivos previstos:** 1 migration, 1 suíte, 2 testes antigos (só a asserção de limite da cadeia), adendo H06 e documentos da fatia, `package.json`, `.github/workflows/pg-harness.yml`, painel e checkpoint. **Fora:** aplicativo, `work/`, baseline, F20 e demais funções, E-09, ambiente hospedado. O aplicativo atual continua usando `roomservice` no banco atual; o mapeamento na tela é da C3.

## 8. Continuidade

Reconciliados nesta revisão, só em documentos e sem tocar nos registros dos outros agentes: `IA_ESTADO.md`, `productlog.md`, caminho crítico e análise da PIL-00 e a fila do piloto. Os checkpoints anteriores ficam como registro da época.

Seguem pendentes, para depois da C1: adendo H06; REL-AC-52 parcial até a H1; E-01 aberta; mapeamento de `roomservice` na tela (C3); `RS016` até a FF3.

## 9. Riscos restantes

- Room service não está nos requisitos do primeiro dia; confirmar se a planilha o controla (pendência já aberta).
- Nada impede hoje uma reserva de salão na mesa `ROOM`; a regra pertence à atribuição de mesa (F29, C5).
- `hospede.tipo` na F32 continua sendo o do cadastro atual, não a categoria da reserva; tratar na C3a.

## 10. Próximo passo

Autorização expressa do proprietário para implementar a C1: migration, suíte nova, ajuste só do limite de cadeia em FF1 e REL-02, `package.json`, workflow do harness e documentos.

Não há autorização para implementar, criar ou executar migration, alterar testes funcionais, usar banco hospedado, mudar permissões, publicar, integrar ou iniciar outra fase.
