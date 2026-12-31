# C1 — MOD: categoria e modalidade (análise e plano)

Claude, 2026-12-31. Base: main `bf7dae4ef618fff0586a5ca0788abec84272edf1`. **Proposta. Implementação não autorizada.** Contrato de origem: [adendo REL §5](REL-adendo-proposto.md), [REL-AC-41, 51, 52, 53](REL-01-aceite-e-plano.md), [caminho crítico](PIL-00-caminho-critico.md). Nada foi executado em banco; nenhum ambiente hospedado, planilha ou provedor foi acessado.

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
| Pré-condições | Abortam sem alterar nada (§4, D1) |
| `reservas` | Coluna `modalidade`; CHECK de domínio; CHECK `(natureza='reserva') = (modalidade is not null)`; CHECK de `fora_grade_roomservice` passa a usar a modalidade |
| Domínios de categoria | CHECKs de `reservas.tipo_cliente` e `hospedes.tipo` recriados sem `roomservice` (troca de restrição; nenhum dado ou coluna removido) |
| F02 | Deriva `fora_grade_roomservice` da modalidade; sem valor padrão; `RS006` ao alterar categoria ou modalidade de reserva existente |
| G06 | `modalidade` entra na lista de colunas; função inalterada |
| F06 e F11a | Excluem room service por modalidade (mantida a exclusão por mesa `ROOM`) |
| F32 | Expõe `modalidade` (D3) |
| F36 | Lista de tipos sem `roomservice` (`22023`); **ramo `RS016` permanece no código** |
| V02 | Recalculada por categoria e modalidade (D4) |
| Sem mudança | Índices I01/I09, F26/F27, restrição de no-show de room service (usam a derivada), tabelas de auditoria, concessões, V01/V03/V04/V05 |

Regra de imutabilidade da modalidade: `RS006` quando a linha **era e continua sendo** reserva e o valor muda, **mesmo que o titular também mude**. A conversão entre linha sem cliente e reserva continua possível.

## 3. Achados da análise

1. **Osteria e financeiro perderiam a indicação de room service.** A F32 não lhes entrega `fora_grade_roomservice` nem a categoria da reserva; hoje só deduzem por `hospede.tipo`, que deixa de poder ser `roomservice`. Sem expor `modalidade`, a tela da cozinha não distinguiria o serviço (D3).
2. **A V02 ficaria errada em silêncio.** `qtd_roomservice` vem de `hospedes.tipo` (pela V01) e passaria a ser sempre zero. A especificação também pede a categoria **da reserva**, não a do cadastro (D4).
3. **Preencher reservas existentes esbarra na auditoria.** Um `UPDATE` de preenchimento exigiria o protocolo de auditoria (G10, `RS011`) dentro da migration (D1).
4. **A troca do teste `RS016` pode ser aditiva.** As suítes FF1 e REL-02 aplicam só a própria cadeia; continuam provando `RS016` sem alteração. A suíte nova prova o substituto na cadeia completa (D2).
5. **Duas asserções antigas precisam mudar.** FF1 e REL-02 exigem que a pasta de migrations contenha exatamente a cadeia mais recente que conhecem. Cada fatia atualiza esse limite; é alteração de teste e precisa constar da autorização.

## 4. Decisões pendentes

### D1 — Reservas já existentes na base

| Alternativa | Vantagem | Risco |
|---|---|---|
| **A. Abortar se houver qualquer linha com `natureza='reserva'` ou qualquer `roomservice`** | Nada presumido, sem escrita de dados, sem contornar auditoria | Exige base sem reservas (a reconstruída não tem dados reais nem está provisionada) |
| B. Preencher `salao` nas não room service | Aceita base com dados sintéticos | Precisa de escrita auditada na migration ou de atalho por valor padrão; mais código sem uso |

**Recomendo A.** É mais restritiva que o texto do adendo (que só cita `roomservice`): peço aprovação explícita.

### D2 — Proteção equivalente ao teste `RS016`

Hoje, `RS016` impede que um cadastro vinculado passe a ou deixe de ser room service. Depois, `roomservice` não existe como tipo (`22023` na F36, CHECK na tabela) e a modalidade é imutável (`RS006`). A garantia é mais forte.

| Alternativa | Vantagem | Risco |
|---|---|---|
| **A. Aditiva: REL-AC-41 na suíte nova; asserções `RS016` de FF1 e REL-02 intactas** | Nenhum teste removido; histórico provado; ramo legado preservado | O ramo fica inalcançável na cadeia completa |
| B. Editar as asserções antigas para `22023` | Um só lugar | Aquelas suítes não aplicam a MOD: a edição quebraria o teste |

**Recomendo A**, com um teste que confirme a presença do ramo `RS016` na definição atual da F36 até a FF3 (REL-AC-54).

### D3 — Leitura da modalidade (F32)

| Alternativa | Vantagem | Risco |
|---|---|---|
| **A. Chave `modalidade` para os quatro perfis, só nas linhas que já recebem** | Repõe a informação que já tinham; sem dado pessoal novo | Amplia as chaves de Osteria e financeiro na matriz H06 |
| B. Só recepção e gerência | Matriz intacta nos outros | Osteria deixa de identificar room service |
| C. Adiar para a C3a | Migration menor | Janela com informação perdida e nova recriação da F32 |

**Recomendo A.**

### D4 — V02 e Power BI (E-01)

| Alternativa | Vantagem | Risco |
|---|---|---|
| **A. Recriar só a V02**, mesmas colunas, lendo categoria e modalidade da reserva (junção com `reservas`); colunas por categoria contam só salão; `qtd_roomservice` conta a modalidade | Categorias continuam somando ao total; V01/V04 intactas | Cortesia em room service aparece só em `qtd_roomservice`; categoria passa a ser o retrato da reserva |
| B. Categorias contam as duas modalidades | Mostra a categoria de todo atendimento | Soma maior que o total; muda o significado |
| C. Não tocar na V02 | Menos mudança | Indicador zerado em silêncio |
| D. Também acrescentar `modalidade` à V01 | Útil a relatório detalhado | A V04 não herda a coluna; antecipa decisão que é do E-01 |

**Recomendo A.** Nenhuma concessão ao BI: a E-01 **não bloqueia** a C1 e continua bloqueando acesso e redefinição de V01/V04. O Power BI atual lê a base atual, que a C1 não altera. Na base nova, as vistas continuam sem acesso para os papéis de API.

### D5 — Categoria "não informado" (REL-AC-52, parte de importação)

| Alternativa | Vantagem | Risco |
|---|---|---|
| **A. Não criar agora; provar que é recusada** | Segue a D2 ratificada (aplica-se na importação); sem valor sem escritor | A metade positiva do critério fica para a fatia H1 |
| B. Criar já, permitido só com `origem_dados='importacao'` | REL-AC-52 completo | Valor e regra sem uso até a importação |

**Recomendo A**, registrando REL-AC-52 como atendido apenas na parte da C1.

### D6 — Inserção sem modalidade

**Recomendo** recusar por CHECK, sem padrão `salao` (REL-AC-51). Um padrão facilitaria inserções internas, mas presumiria o serviço.

## 5. Garantias

- **Histórico:** `reservas_log` não é reescrito; nenhuma linha é convertida; identidade do cliente e contexto da REL-02 inalterados.
- **Integridade:** restrições no banco, derivada calculada só pelo servidor, fonte única na mesma transação.
- **Permissões:** nenhuma concessão nova; funções recriadas mantêm dono, `SECURITY`, `search_path` e ACL, comprovado por comparação de catálogo; a F32 só muda conforme D3.
- **Auditoria:** F19/F31/G10 inalteradas; o registro de reserva passa a incluir a modalidade.
- **Atomicidade:** migration numa transação; falha em qualquer ponto não deixa objeto alterado.
- **Reversão:** antes do merge, descartar a branch; depois, migration corretiva em PR próprio. Não há dados a recuperar.

## 6. Testes

Suíte nova `scripts/c1-mod/testes-c1-mod.mjs`, PostgreSQL 17 descartável e dados sintéticos: cadeia de 42, comportamento anterior, migration e novo comportamento. Fail-before por `C1_MOD_SEM_MIGRATION=1`.

| Id | Prova |
|---|---|
| N00 | 42 migrations íntegras por hash, documentos congelados, uma migration nova, manifesto coerente |
| REL-AC-41 | F36 com `roomservice`: `22023`, cadastro e reservas iguais, sem registro de auditoria |
| REL-AC-51 | Quatro categorias × duas modalidades; só room service fora da grade; a capacidade o ignora; modalidade nula ou inválida e categoria `roomservice`: `23514` |
| REL-AC-52 | Cada pré-condição aborta (room service em cadastro, em reserva, reserva existente) e o catálogo fica idêntico; `nao_informado` recusado |
| REL-AC-53 | Alterar categoria ou modalidade: `RS006`, inclusive junto com troca de titular; gravar a derivada diretamente é recusado; sem registro; papéis de API: `42501` |
| Conversão | Linha sem cliente vira reserva e volta, com a modalidade coerente |
| Grade | G06, I01, I09, F26 e F27 nas duas modalidades; disputa da mesma posição com duas conexões |
| Avisos e rotina | F06 não avisa room service; F11a não o conta |
| Leitura | Chaves exatas da F32 por perfil; perfil inativo ou ausente negado |
| V02 | Totais e colunas sobre fixture conhecida; nomes, ordem e tipos preservados; sem acesso para papéis de API |
| RS016 | Ramo presente na F36 |
| Auditoria e atomicidade | Modalidade no registro; falha injetada no fim da migration desfaz tudo |

**Sem regressão:** todas as suítes anteriores (S2.3a a REL-02, harness, replay das 43, diferencial), detector sem mudança e baseline 889/860/29. A matriz E2 e os manifestos antigos não são reescritos.

## 7. Plano de execução (após autorização)

1. Testes novos falhando sobre a cadeia atual.
2. Migration.
3. Ajuste do limite de cadeia em FF1 e REL-02.
4. `docs/C1-MOD-manifesto-cadeia.json`, evolução E2 e rastreabilidade próprias, script em `package.json`, passo no workflow do harness.
5. Suítes cumulativas; um PR draft; auditoria do ChatGPT; autorização no SHA.

**Arquivos previstos:** 1 migration, 1 suíte, 2 testes antigos (só o limite), documentos da fatia, `package.json`, `.github/workflows/pg-harness.yml`, painel e checkpoint. **Fora:** aplicativo, `work/`, baseline, F20 e demais funções, E-09, ambiente hospedado. O aplicativo atual continua usando `roomservice` no banco atual; o mapeamento na tela é da C3.

## 8. Registros a reconciliar (identificados, não alterados)

| Registro | Divergência |
|---|---|
| `IA_ESTADO.md` | Último SHA da main (§8) e PRs ativos (§9) antigos; a próxima atividade ainda aguarda o #54; roadmap sem as fatias C1–C9 |
| `PIL-00-caminho-critico.md` e `PIL-00-integracao-sistema-atual.md` | Dizem que o plano aguarda auditoria; o #54 foi integrado |
| `PILOTO-E-EVOLUCAO.md` | PIL-00 como "aguardando aceite e CI" |
| `productlog.md` | Sem entradas para a integração de #52, #53 e #54 nem para a aprovação da alternativa C |
| `CP-REL-02-CLAUDE` | "aguardando_aceite" (registro histórico; basta anotar a integração no painel) |

Recomendo reconciliar painel e productlog no primeiro commit da C1.

## 9. Riscos restantes

- Room service não está nos requisitos do primeiro dia; confirmar se a planilha o controla (pendência já aberta).
- Nada impede hoje uma reserva de salão na mesa `ROOM`; a regra pertence à atribuição de mesa (F29, C5).
- `hospede.tipo` na F32 continua sendo o do cadastro atual, não a categoria da reserva; tratar na C3a.

## 10. Autorização pedida

Aprovar D1 a D6 e autorizar a C1 com: a migration, a suíte nova, o ajuste do limite de cadeia em FF1 e REL-02, `package.json` e workflow do harness, e documentos. Sem merge, deploy, ambiente hospedado ou outra fatia.
