# REL-01 — Critérios de aceite e plano da REL-02 (proposta, não ratificada)

Complemento de `REL-adendo-proposto.md`. Dados exclusivamente sintéticos. Nenhum teste executável foi criado.
Identificadores preservados. Revisão REL-H (2026-12-28): reescritos 03, 04, 06, 10, 17, 18, 21, 23, 24, 25, 26, 27; novos 28–50.

## 1. Por etapa

| Etapa | Critérios |
|---|---|
| REL-02 (estrutura) | REL-AC-01, REL-AC-11, REL-AC-12, REL-AC-13, REL-AC-38 |
| FF2 (criação e busca) | REL-AC-02, REL-AC-07, REL-AC-10, REL-AC-15, REL-AC-16, REL-AC-17, REL-AC-26, REL-AC-28, REL-AC-36, REL-AC-40, REL-AC-42, REL-AC-43, REL-AC-44, REL-AC-45, REL-AC-46, REL-AC-47 |
| FF3 (alteração, vínculo) | REL-AC-03, REL-AC-04, REL-AC-14, REL-AC-18, REL-AC-19, REL-AC-20, REL-AC-21, REL-AC-33, REL-AC-34, REL-AC-35, REL-AC-37, REL-AC-39, REL-AC-41 |
| FF4 (atendimento) | REL-AC-32 |
| FF4 com indicadores | REL-AC-05, REL-AC-06, REL-AC-22, REL-AC-29, REL-AC-30 |
| indicadores | REL-AC-08, REL-AC-23, REL-AC-24, REL-AC-25 |
| E-09 | REL-AC-27, REL-AC-48, REL-AC-49, REL-AC-50 |
| landing page | REL-AC-09, REL-AC-31 |

## 2. Critérios

### REL-AC-01 — Contexto preservado por reserva (REL-02)
- **Regra:** REL-D7. **Pré-condição:** Cliente Sintético A com reservas R1 (apto 101) e R2. **Entrada:** mudar `apto` no cadastro para 202.
- **Resultado:** R1 e R2 mantêm o contexto gravado.
- **Auditoria:** só `HOSPEDE`. **Histórico:** inalterado.
- **Perfis:** F36: recepção, gerência. **Negação:** outros perfis: 42501. **Depende de:** colunas novas.

### REL-AC-02 — Hóspede e externo no mesmo cadastro (FF2)
- **Regra:** REL-D10. **Pré-condição:** A com reserva como hóspede. **Entrada:** nova reserva como externo com o mesmo id.
- **Resultado:** aceita; a anterior segue hóspede.
- **Auditoria:** `CRIAR`. **Histórico:** um só cliente.
- **Perfis:** recepção, gerência. **Negação:** tipo fora da lista: 22023. **Depende de:** F20.

### REL-AC-03 — Troca de modalidade ou tipo para/de room service (FF3)
- **Regra:** P2; RS016 substituta; EEP 6.3.8. **Pré-condição:** reserva no salão com derivadas; outra em room service. **Entrada:** F21 muda a modalidade (ou o tipo, enquanto não houver modalidade).
- **Resultado:** entrar libera posição e derivadas e a categoria se mantém; sair sem posição livre: RS002 e nada muda; pedido entregue: RS004.
- **Auditoria:** `EDITAR`; rejeição sem log. **Histórico:** capacidade coerente.
- **Perfis:** recepção, gerência. **Negação:** Osteria, financeiro: 42501. **Depende de:** F21, F25, G06, modalidade.

### REL-AC-04 — Substituir titular sem herdar dados (FF3)
- **Regra:** P4. **Pré-condição:** reserva futura de A, `aguardando`, apto, código, obs, solicitante; variações de pagamento nulo, `pendente`, `pago`, `direto`, depósito verdadeiro, falso, nulo. **Entrada:** substituir por B.
- **Resultado:** apto, código e texto de A limpos; só o digitado para B; pagamento e depósito inalterados.
- **Auditoria:** motivo; antes e depois. **Histórico:** A perde a visita futura.
- **Perfis:** recepção sem pagamento registrado; com ele, só gerência. **Negação:** recepção com pagamento: 42501; chegada, tempos, cancelada, no-show ou passada: RS004 (também para gerência); B anonimizado ou secundário: RS006; sem motivo: 22023. **Depende de:** função de titular; P4a.

### REL-AC-05 — Uma visita por cliente e data (FF4/IND)
- **Regra:** REL-D8. **Pré-condição:** A com duas reservas `chegou` na mesma data; uma futura, uma cancelada, um no-show. **Entrada:** calcular.
- **Resultado:** 1 visita.
- **Auditoria:** —. **Histórico:** futura, cancelada e no-show fora.
- **Perfis:** recepção, gerência. **Negação:** financeiro: 42501. **Depende de:** F14, indicadores.

### REL-AC-06 — Correção gerencial muda o indicador só quando cabe (FF4/IND)
- **Regra:** P7. **Pré-condição:** A com duas reservas `chegou` na data D. **Entrada:** corrigir uma; depois a outra.
- **Resultado:** após a primeira ainda há 1 visita em D; após a segunda, 0.
- **Auditoria:** um `CORRECAO` por ajuste. **Histórico:** log mantém o anterior.
- **Perfis:** gerência. **Negação:** recepção em data passada: RS005. **Depende de:** F12.

### REL-AC-07 — Homônimos separados (FF2)
- **Regra:** §3. **Pré-condição:** dois "Cliente Sintético Homônimo". **Entrada:** buscar pelo nome.
- **Resultado:** dois candidatos; nada unido.
- **Auditoria:** nenhuma (leitura). **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** Osteria, financeiro, anônimo: 42501. **Depende de:** busca.

### REL-AC-08 — Visibilidade por perfil (IND)
- **Regra:** §3 das matrizes; H06. **Pré-condição:** cliente com visitas. **Entrada:** Osteria lê a reserva do dia.
- **Resultado:** sem telefone, histórico ou última visita; quantidade anterior e classificação só depois do adendo ao H06 (P8).
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** Osteria. **Negação:** financeiro não recebe relacionamento. **Depende de:** adendo ao H06 aprovado.

### REL-AC-09 — Resposta pública neutra (LP)
- **Regra:** REL-D12. **Pré-condição:** um contato sintético existente e um inexistente. **Entrada:** enviar reserva pública.
- **Resultado:** respostas indistinguíveis; sem vínculo automático.
- **Auditoria:** origem registrada. **Histórico:** recepção confirma depois.
- **Perfis:** anônimo. **Negação:** qualquer consulta de histórico: negada. **Depende de:** F4/F5a.

### REL-AC-10 — Perfil negado é diferente de cadastro anonimizado (FF2)
- **Regra:** REL-D6. **Pré-condição:** um cliente normal e um anonimizado (fixtures). **Entrada:** Osteria e recepção tentam criar reserva e editar.
- **Resultado:** Osteria: 42501 nos dois casos; recepção no anonimizado: RS006; no normal: aceita.
- **Auditoria:** sem log nas recusas. **Histórico:** inalterado.
- **Perfis:** recepção, gerência. **Negação:** gerência no anonimizado: RS006. **Depende de:** F20, F36.

### REL-AC-11 — Contexto só em reserva real (REL-02)
- **Regra:** §1. **Pré-condição:** bloqueio e linha sem cliente. **Entrada:** gravar apto ou código.
- **Resultado:** violação de CHECK; nada gravado.
- **Auditoria:** sem log. **Histórico:** —.
- **Perfis:** nenhum caminho de API. **Negação:** texto só com espaços: recusado. **Depende de:** CHECK.

### REL-AC-12 — Leitura usa o contexto da reserva (REL-02)
- **Regra:** §1. **Pré-condição:** reserva com contexto nulo; cadastro com apto. **Entrada:** ler pela F32.
- **Resultado:** apto nulo, sem recorrer ao cadastro; formato da resposta igual.
- **Auditoria:** —. **Histórico:** nada inferido.
- **Perfis:** conforme F32. **Negação:** perfis sem F32: 42501. **Depende de:** F32.

### REL-AC-13 — Tipo informado não é sobrescrito (REL-02)
- **Regra:** §5. **Pré-condição:** cliente cadastrado como externo. **Entrada:** inserção interna com tipo hóspede.
- **Resultado:** grava hóspede; sem tipo, usa o do cadastro.
- **Auditoria:** conforme a operação. **Histórico:** —.
- **Perfis:** interno. **Negação:** escrita direta por API: 42501. **Depende de:** F02.

### REL-AC-14 — Contexto informado depois (FF3)
- **Regra:** §1. **Pré-condição:** reserva só com código. **Entrada:** completar apartamento.
- **Resultado:** só aquela reserva muda; versão +1.
- **Auditoria:** `EDITAR`. **Histórico:** outras intocadas.
- **Perfis:** recepção, gerência. **Negação:** versão antiga: RS001. **Depende de:** F21.

### REL-AC-15 — Cliente criado na mesma transação (FF2)
- **Regra:** §6. **Pré-condição:** nenhum cliente. **Entrada:** F20 com dados novos; repetir com a mesma chave.
- **Resultado:** um cliente e uma reserva; repetição devolve o mesmo resultado.
- **Auditoria:** `HOSPEDE` e `CRIAR`. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** chave com outro conteúdo: RS014. **Depende de:** F20.

### REL-AC-16 — Falha da reserva não deixa cadastro órfão (FF2)
- **Regra:** §6. **Pré-condição:** horário lotado. **Entrada:** F20 com cliente novo.
- **Resultado:** RS002; nenhum cliente, reserva ou log.
- **Auditoria:** nada. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-17 — Concorrência F36 × F20 (FF2)
- **Regra:** §6. **Pré-condição:** cliente existente. **Entrada:** F36 alterando o cadastro em transação aberta; F20 para o mesmo cliente.
- **Resultado:** F20 espera e usa o estado confirmado; nenhuma atualização perdida; sem deadlock.
- **Auditoria:** uma operação de cada. **Histórico:** reserva referencia o mesmo id.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-18 — Corrigir pessoa selecionada por engano (FF3)
- **Regra:** P4; cenário C. **Pré-condição:** reserva atendida no homônimo errado, com obs e notificação. **Entrada:** corrigir com motivo, confirmando apto, código e a escolha sobre obs.
- **Resultado:** vínculo certo; visita migra sem duplicar; aviso regravado.
- **Auditoria:** motivo; antes e depois. **Histórico:** anterior no log.
- **Perfis:** recepção: hoje e futuro, sem pagamento; gerência: qualquer. **Negação:** recepção em data passada: RS005; com pagamento: 42501; sem confirmação ou motivo: 22023. **Depende de:** função de correção; P4b.

### REL-AC-19 — Duplicado sem reescrita (FF3)
- **Regra:** cenário A. **Pré-condição:** A1 e A2 com visitas, uma na mesma data. **Entrada:** gerência aponta A2 para A1.
- **Resultado:** visitas somadas por data; `hospede_id` das reservas igual.
- **Auditoria:** motivo, antes e depois. **Histórico:** reversível.
- **Perfis:** gerência. **Negação:** recepção: 42501; anonimizado: RS006; dois níveis: recusado. **Depende de:** principal_id.

### REL-AC-20 — Desfazer duplicado (FF3)
- **Regra:** cenário A. **Pré-condição:** A2 apontando A1. **Entrada:** voltar a nulo.
- **Resultado:** contagens separadas novamente.
- **Auditoria:** novo registro. **Histórico:** nada perdido.
- **Perfis:** gerência. **Negação:** recepção: 42501. **Depende de:** 19.

### REL-AC-21 — Aviso não mantém a pessoa anterior (FF3)
- **Regra:** P4. **Pré-condição:** reserva notificada em nome de A. **Entrada:** substituir ou corrigir para B.
- **Resultado:** a mesma linha passa a ter o nome de B e volta a não lida; nenhuma linha nova.
- **Auditoria:** `NOTIFICACAO` na mesma operação. **Histórico:** texto anterior só no log.
- **Perfis:** quem pode executar B ou C. **Negação:** índice legado intocado. **Depende de:** função de titular.

### REL-AC-22 — Atendimento após a meia-noite (FF4/IND)
- **Regra:** §4; R-04. **Pré-condição:** atendimento iniciado 23:30 da data D e encerrado em D+1. **Entrada:** calcular.
- **Resultado:** uma visita em D.
- **Auditoria:** `ATENDIMENTO`. **Histórico:** nenhuma em D+1.
- **Perfis:** equipe autorizada. **Negação:** —. **Depende de:** F14.

### REL-AC-23 — Anteriores, total e classificação (IND)
- **Regra:** P7. **Pré-condição:** A com 2 visitas passadas e reserva hoje já `chegou`. **Entrada:** consultar para a reserva de hoje.
- **Resultado:** anteriores 2 (recorrente); total 3; a classificação não vira habitué por causa de hoje.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** recepção, gerência; Osteria só anteriores e classificação (futuro). **Negação:** financeiro: 42501. **Depende de:** indicadores; P8.

### REL-AC-24 — Room service: pedidos e dias (IND)
- **Regra:** P6. **Pré-condição:** na data D: dois pedidos entregues, um cancelado, um não confirmado. **Entrada:** calcular.
- **Resultado:** 2 pedidos entregues e 1 dia; 0 visitas de salão.
- **Auditoria:** —. **Histórico:** cancelado e não confirmado fora.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** entrega, modalidade.

### REL-AC-25 — Faixas de classificação válidas (IND)
- **Regra:** P7. **Pré-condição:** faixas padrão. **Entrada:** gerência grava faixas sobrepostas, com lacuna, sem começar em 0, última com teto, negativas ou não inteiras; depois faixas válidas.
- **Resultado:** inválidas: 22023 sem mudança; válidas: classificação recalculada; limites 2/3, 5/6, 10/11 caem na faixa certa.
- **Auditoria:** `CONFIG`. **Histórico:** visitas inalteradas.
- **Perfis:** gerência. **Negação:** recepção: 42501. **Depende de:** coluna de configuração.

### REL-AC-26 — Busca por telefone e nome (FF2)
- **Regra:** REL-H05. **Pré-condição:** sintéticos: mesmo final de 8 dígitos em DDDs diferentes, número estrangeiro, "D'Ávila", "Ana-Li", "Li", 12 homônimos. **Entrada:** buscar.
- **Resultado:** completo é "exata" e vem antes; final igual é "parcial"; acentos, hífen e apóstrofo tolerados; "Li" casa inteiro; no máximo 10 e aviso de que há outros; nenhuma vinculação sem seleção.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** Osteria, financeiro, anônimo: 42501; termo de 1 letra: 22023. **Depende de:** busca.

### REL-AC-27 — Pseudonimização não é anonimização (E-09)
- **Regra:** E9-2. **Pré-condição:** cliente com nome e telefone removidos (fixture). **Entrada:** aplicar a verificação de reidentificação.
- **Resultado:** classificado como pseudonimizado; segue com acesso restrito e retenção.
- **Auditoria:** a operação é auditada sem os dados. **Histórico:** mantido.
- **Perfis:** gerência. **Negação:** declarar anonimizado sem a verificação: reprovado. **Depende de:** E-09.

### REL-AC-28 — Reserva de A para B (FF2)
- **Regra:** P5. **Pré-condição:** A e B sintéticos. **Entrada:** criar com titular B e A como solicitante, A ausente.
- **Resultado:** B recebe a visita ao comparecer; A não.
- **Auditoria:** `CRIAR`. **Histórico:** contato de A só na reserva.
- **Perfis:** recepção, gerência. **Negação:** Osteria não lê o solicitante. **Depende de:** F20; P5a.

### REL-AC-29 — Titular ausente sem substituto (FF4/IND)
- **Regra:** P5. **Pré-condição:** reserva `chegou` de titular que não veio. **Entrada:** marcar `titular_presente = false`.
- **Resultado:** reserva atendida; nenhuma visita.
- **Auditoria:** antes e depois. **Histórico:** corrigível.
- **Perfis:** recepção, gerência. **Negação:** Osteria: 42501. **Depende de:** P5b.

### REL-AC-30 — Casal e solicitante presente (FF4/IND)
- **Regra:** P5. **Pré-condição:** titular B e acompanhante A que solicitou. **Entrada:** calcular.
- **Resultado:** visita só de B.
- **Auditoria:** —. **Histórico:** acompanhante sem cadastro.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** indicadores.

### REL-AC-31 — Reserva pública para terceiro (LP)
- **Regra:** P5. **Pré-condição:** pedido com titular declarado. **Entrada:** enviar.
- **Resultado:** nenhum vínculo automático; recepção confirma.
- **Auditoria:** origem registrada. **Histórico:** —.
- **Perfis:** anônimo. **Negação:** consulta de cadastro: negada. **Depende de:** F4/F5a.

### REL-AC-32 — Entrega confirmada e idempotente (FF4)
- **Regra:** P6. **Pré-condição:** pedido de room service. **Entrada:** confirmar duas vezes; tentar cancelar depois; confirmar pedido cancelado.
- **Resultado:** uma entrega; repetição devolve o estado; demais: RS004; `status_recepcao` inalterado.
- **Auditoria:** um log. **Histórico:** —.
- **Perfis:** recepção, Osteria, gerência. **Negação:** financeiro: 42501; em reserva de salão: RS004. **Depende de:** entrega; P6a.

### REL-AC-33 — Invariantes de principal_id (FF3)
- **Regra:** P3. **Pré-condição:** A, B, C e um anonimizado. **Entrada:** A→A; A→B com B secundário; A com dependentes → C; envolver anonimizado.
- **Resultado:** todas recusadas, sem mudança.
- **Auditoria:** sem log. **Histórico:** —.
- **Perfis:** gerência. **Negação:** recepção: 42501. **Depende de:** agrupamento.

### REL-AC-34 — Associações concorrentes (FF3)
- **Regra:** P3. **Pré-condição:** A, B, C. **Entrada:** em paralelo: A→B e B→A; A→B e B→C; A→B e A→C.
- **Resultado:** em cada par exatamente uma vence; sem ciclo nem dois níveis; sem deadlock.
- **Auditoria:** só a vencedora. **Histórico:** —.
- **Perfis:** gerência. **Negação:** a outra recebe RS006. **Depende de:** agrupamento.

### REL-AC-35 — Agrupar × criar reserva ou anonimizar (FF3)
- **Regra:** P3. **Pré-condição:** A candidato a secundário. **Entrada:** F20 e anonimização simulada em paralelo.
- **Resultado:** quem espera relê: reserva nova em secundário recusada; anonimizado não agrupa.
- **Auditoria:** coerente. **Histórico:** nenhuma reserva nova no secundário.
- **Perfis:** gerência, recepção. **Negação:** RS006. **Depende de:** F20, agrupamento.

### REL-AC-36 — Secundário não recebe reserva (fixture) (FF2)
- **Regra:** P3. **Pré-condição:** secundário criado por fixture auditada. **Entrada:** F20 no secundário e no principal.
- **Resultado:** recusa no secundário; aceita no principal; busca mostra o principal.
- **Auditoria:** sem log na recusa. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** RS006. **Depende de:** principal_id na REL-02.

### REL-AC-37 — Desfazer com reservas posteriores (FF3)
- **Regra:** P3. **Pré-condição:** grupo com reserva nova no principal. **Entrada:** desfazer.
- **Resultado:** contagens se separam; reservas ficam onde estão; lista das posteriores para revisão.
- **Auditoria:** motivo. **Histórico:** reservas intocadas.
- **Perfis:** gerência. **Negação:** recepção: 42501. **Depende de:** agrupamento.

### REL-AC-38 — Invariantes estruturais de identidade (REL-02)
- **Regra:** REL-H08. **Pré-condição:** base nova. **Entrada:** inserir `principal_id` igual ao id; apontar para inexistente; consultar após a migration.
- **Resultado:** CHECK e FK recusam; todas as linhas nulas; F36 não aceita o campo (22023).
- **Auditoria:** —. **Histórico:** nada muda.
- **Perfis:** —. **Negação:** escrita direta por API: 42501. **Depende de:** principal_id.

### REL-AC-39 — Concorrência F36 × F21 e titular (FF3)
- **Regra:** §6. **Pré-condição:** reserva de A. **Entrada:** editar cadastro e substituir titular ao mesmo tempo.
- **Resultado:** quem espera relê; sem deadlock; versão antiga: RS001.
- **Auditoria:** uma por operação. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F21, titular.

### REL-AC-40 — Anonimização × F20 (FF2)
- **Regra:** §6. **Pré-condição:** cliente existente. **Entrada:** anonimização simulada aberta; F20 espera.
- **Resultado:** F20 recebe RS006; nada criado.
- **Auditoria:** só o da anonimização. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-41 — Troca de tipo × criação de reserva (FF3)
- **Regra:** §6; RS016. **Pré-condição:** cliente sem reservas. **Entrada:** F36 muda para room service enquanto F20 cria.
- **Resultado:** serializado: ou RS016 ou a reserva nasce com a classificação confirmada; nunca divergente.
- **Auditoria:** coerente. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-42 — Duas criações simultâneas (FF2)
- **Regra:** §3. **Pré-condição:** nenhum cliente. **Entrada:** duas F20 com o mesmo nome e telefone e chaves diferentes.
- **Resultado:** dois cadastros, sem erro; agrupáveis depois.
- **Auditoria:** duas de cada. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-43 — Mesma chave, conteúdo diferente (FF2)
- **Regra:** EEP F20. **Pré-condição:** reserva criada com chave k. **Entrada:** repetir com k e outro conteúdo.
- **Resultado:** RS014; nada muda; não repetir com k.
- **Auditoria:** sem log. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-44 — Falha depois de criar o hóspede (FF2)
- **Regra:** §6. **Pré-condição:** horário lotado. **Entrada:** F20 com cliente novo.
- **Resultado:** RS002; nenhum hóspede, reserva ou log.
- **Auditoria:** nada. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-45 — Falha depois de gravar a reserva (FF2)
- **Regra:** §6. **Pré-condição:** falha induzida após a inserção. **Entrada:** F20.
- **Resultado:** erro; nada persiste.
- **Auditoria:** nada. **Histórico:** —.
- **Perfis:** —. **Negação:** —. **Depende de:** F20.

### REL-AC-46 — Falha de auditoria no commit (FF2)
- **Regra:** F19. **Pré-condição:** alteração sem registro induzida. **Entrada:** confirmar.
- **Resultado:** RS011; nada persiste, inclusive o hóspede.
- **Auditoria:** nada. **Histórico:** —.
- **Perfis:** —. **Negação:** —. **Depende de:** F20.

### REL-AC-47 — Repetição após resultado incerto (FF2)
- **Regra:** §6; EEP 6.3.6. **Pré-condição:** resposta perdida; ou erro 40P01, 40001 ou RS013. **Entrada:** repetir.
- **Resultado:** mesma chave devolve o resultado; até 3 tentativas nos transitórios; RS001 não repete sozinho.
- **Auditoria:** sem duplicar. **Histórico:** uma reserva.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** F20.

### REL-AC-48 — Retenção e eliminação (E-09)
- **Regra:** E9-3. **Pré-condição:** dados além do prazo aprovado. **Entrada:** executar a rotina.
- **Resultado:** valores pessoais eliminados das tabelas e do armazenamento separado; log imutável intacto.
- **Auditoria:** execução auditada. **Histórico:** agregados mantidos.
- **Perfis:** rotina. **Negação:** perfis de API: 42501. **Depende de:** E9-4; prazos.

### REL-AC-49 — Alcance das cópias (E-09)
- **Regra:** E9-2. **Pré-condição:** cliente com solicitante, obs, notificação, código e grupo. **Entrada:** anonimizar.
- **Resultado:** grupo inteiro tratado; nenhum texto ou código restante; grupos pequenos suprimidos nos agregados.
- **Auditoria:** sem os dados. **Histórico:** pseudônimo ou anônimo conforme verificação.
- **Perfis:** a definir. **Negação:** demais: 42501. **Depende de:** E-09.

### REL-AC-50 — Restauração de backup (E-09)
- **Regra:** REL-H06. **Pré-condição:** backup anterior a uma anonimização. **Entrada:** restaurar.
- **Resultado:** a lista de anonimizações é reaplicada antes de liberar o uso.
- **Auditoria:** registrada. **Histórico:** —.
- **Perfis:** proprietário. **Negação:** liberar sem reaplicar: reprovado. **Depende de:** E-09.

## 3. Plano da REL-02 (escopo recomendado)

**Objetivo:** o lugar do contexto e da identidade antes da primeira função que grava reservas. Sem tela e sem função de negócio nova.
**Pré-requisitos:** P1 e E9-1 (aprovados) e a ratificação do item 2 (R1). Não depende de P2.

**Migration incremental nova; as 41 não mudam:**
1. `reservas.apto_reserva`, `reservas.codigo_hospedagem` (text, nulos; só `natureza='reserva'`; quando presentes, `btrim <> ''`).
2. `hospedes.principal_id` (nulo; FK; CHECK diferente de `id`), sem função que o grave **[R1]**.
3. F02: respeitar `tipo_cliente` informado na inserção (cadastro só se omitido). `RS006` e a recaptura na troca de titular **não mudam**.
4. G06: incluir `tipo_cliente` na lista de colunas.
5. F32: apto e código vêm da reserva; formato e permissões inalterados; nenhum campo novo exposto.

**Efeito colateral a confirmar:** F36 devolve a linha inteira e passará a incluir `principal_id` (nulo) na resposta.

**Fora:** modalidade, entrega, solicitante, `titular_presente`, busca, F20, F21, titular, agrupamento, indicadores, permissões, RS016, log e anonimização.

**Ordem:** testes que falham (REL-AC-01, 11, 12, 13, 38) → colunas e restrições → F02 e G06 → F32 → suítes cumulativas → manifesto, rastreabilidade e evolução E2 próprios (matriz histórica intacta).
**Evidências:** fail-before/after em PostgreSQL 17; replay; S2.3–S2.5 e FF1; detector Vitest; hashes.
**Rollback:** antes de integrar, descartar a branch. Depois, sem dados, migration reversora em PR próprio; com dados nas colunas, não removê-las, só voltar as funções.

| Risco | Mitigação |
|---|---|
| testes anteriores afirmam F02, F32, F36 e o conjunto de colunas | inventariar antes; ajustar só onde o contrato ratificado muda, listando cada caso, sem afrouxar asserções |
| apto nulo na F32 | base nova sem uso |
| mais dado pessoal no log | sem dados reais; E9-4 antes deles |
| coluna sem consumidor | mínima, e evita reabrir F20 e busca |

## 4. Invariantes por etapa (REL-H08)

| Invariante ou recurso | REL-02 | Modalidade (se aprovada) | FF2 | FF3 | FF4 e depois |
|---|---|---|---|---|---|
| contexto na reserva | disponível, sem quem grave | — | gravado pela F20 | editado pela F21 | — |
| `principal_id` | coluna, sempre nulo | — | **lido** por busca e F20 | agrupamento disponível | indicadores por grupo |
| F02 aceita categoria informada | disponível | adapta | usado | — | — |
| F02 recaptura na troca de titular | **provisório**; sem quem troque | — | sem quem troque | **removida antes** da função de titular | — |
| trocar titular ou categoria | proibido (sem função) | proibido | proibido | disponível | — |
| RS016 | ativa | ativa até B3 | ativa | substituída se o substituto passar | — |
| G06 observa tipo | disponível | observa modalidade | — | testado nas transições | — |
| derivadas íntegras (F25) | — | — | na criação | também em troca e cancelamento | — |
| F32 | contexto; permissões iguais | expõe modalidade conforme perfil | — | — | H06 novo para classificação |
| dados de relacionamento expostos | nenhum | nenhum | busca (recepção, gerência) | idem | só após adendo de permissões |
| solicitante | — | — | disponível | editável | — |
| entrega e presença | — | — | — | — | disponível |
| log com dado pessoal | cresce (apto, código) | — | cresce | cresce | tratado antes de dados reais |

## 5. Dependências da FF2
REL-02 integrada; F25, F20, F34, F04; busca; F36 dentro da F20; trava do hóspede, recusa de anonimizado e de secundário; contexto e categoria confirmados no pedido e no hash idempotente; campos do solicitante (P5a); decisão sobre modalidade (P2) **antes** da F20; `hospedes` na ordem de travas ratificada; prova das duas operações de auditoria.
