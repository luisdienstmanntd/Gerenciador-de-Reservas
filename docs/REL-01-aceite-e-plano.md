# REL-01 — Critérios de aceite e plano da REL-02 (proposta, não ratificada)

Complemento de `REL-adendo-proposto.md`. Dados exclusivamente sintéticos. Nenhum teste executável foi criado.
Identificadores preservados. Revisão REL-H (2026-12-28): reescritos 03, 04, 06, 10, 17, 18, 21, 23, 24, 25, 26, 27; novos 28–50. Revisão REL-H09..H12: atualizados 03–06, 18, 22–24, 28–30, 32, 41; novos 51–58.

## 1. Por etapa

| Etapa | Critérios |
|---|---|
| REL-02 | REL-AC-01, REL-AC-11, REL-AC-12, REL-AC-13, REL-AC-38, REL-AC-58 |
| MOD (categoria e modalidade) | REL-AC-41, REL-AC-51, REL-AC-52, REL-AC-53 |
| FF2 | REL-AC-02, REL-AC-07, REL-AC-10, REL-AC-15, REL-AC-16, REL-AC-17, REL-AC-26, REL-AC-28, REL-AC-36, REL-AC-40, REL-AC-42, REL-AC-43, REL-AC-44, REL-AC-45, REL-AC-46, REL-AC-47, REL-AC-55 |
| FF3 | REL-AC-03, REL-AC-04, REL-AC-14, REL-AC-18, REL-AC-19, REL-AC-20, REL-AC-21, REL-AC-33, REL-AC-34, REL-AC-35, REL-AC-37, REL-AC-39, REL-AC-54, REL-AC-56, REL-AC-57 |
| FF4 | REL-AC-32 |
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

### REL-AC-03 — Troca de modalidade para/de room service (FF3)
- **Regra:** P2; EEP 6.3.8. **Pré-condição:** reserva no salão com derivadas; outra em room service. **Entrada:** F21 muda a modalidade.
- **Resultado:** entrar libera posição e derivadas, categoria inalterada; sair sem posição livre: RS002 e nada muda; pedido entregue: RS004.
- **Auditoria:** `EDITAR`; rejeição sem log. **Histórico:** capacidade coerente.
- **Perfis:** recepção, gerência. **Negação:** Osteria, financeiro: 42501. **Depende de:** F21, F25, MOD.

### REL-AC-04 — Substituir titular sem herdar dados (FF3)
- **Regra:** P4. **Pré-condição:** reserva de hoje ou futura, antes da chegada, com apto, código, obs e solicitante. **Entrada:** substituir por B, informando só parte dos campos.
- **Resultado:** o não informado fica vazio; categoria obrigatória; presença não confirmada; pagamento e depósito inalterados.
- **Auditoria:** motivo; antes e depois. **Histórico:** A perde a visita futura.
- **Perfis:** recepção sem restrição financeira; com ela, só gerência. **Negação:** recepção com restrição: 42501; após chegada, cancelada, no-show ou passada: RS004, inclusive gerência; B anonimizado ou secundário: RS006; sem motivo: 22023. **Depende de:** função de titular.

### REL-AC-05 — Uma visita por cliente e data (FF4/IND)
- **Regra:** P5, P7. **Pré-condição:** A com duas reservas com presença confirmada na mesma data; uma futura, uma cancelada, um no-show, uma `chegou` não confirmada. **Entrada:** calcular.
- **Resultado:** 1 visita.
- **Auditoria:** —. **Histórico:** as demais fora.
- **Perfis:** recepção, gerência. **Negação:** financeiro: 42501. **Depende de:** F14, presença.

### REL-AC-06 — Correção gerencial muda o indicador só quando cabe (FF4/IND)
- **Regra:** P7. **Pré-condição:** A com duas presenças confirmadas na data D. **Entrada:** corrigir uma; depois a outra.
- **Resultado:** após a primeira ainda há 1 visita em D; após a segunda, 0; chegada desfeita volta a presença para não confirmada.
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

### REL-AC-18 — Corrigir identidade atribuída por engano (FF3)
- **Regra:** P4. **Pré-condição:** reserva atendida no homônimo errado, com obs e notificação. **Entrada:** corrigir com motivo, confirmando contexto e a escolha sobre obs.
- **Resultado:** vínculo certo; presença não confirmada salvo confirmação expressa; aviso regravado.
- **Auditoria:** motivo; antes e depois. **Histórico:** anterior no log.
- **Perfis:** antes da chegada: recepção e gerência; depois: só gerência. **Negação:** recepção após chegada, com restrição financeira: 42501; data passada: RS005; sem motivo: 22023. **Depende de:** função de correção.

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
- **Resultado:** com presença confirmada, uma visita em D.
- **Auditoria:** `ATENDIMENTO`. **Histórico:** nenhuma em D+1.
- **Perfis:** equipe autorizada. **Negação:** —. **Depende de:** F14.

### REL-AC-23 — Anteriores, total e classificação (IND)
- **Regra:** P7. **Pré-condição:** A com 2 visitas passadas e reserva hoje com presença confirmada. **Entrada:** consultar para a reserva de hoje.
- **Resultado:** anteriores 2 (recorrente); total 3; a classificação não vira habitué por causa de hoje.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** recepção, gerência; Osteria só anteriores e classificação (futuro). **Negação:** financeiro: 42501. **Depende de:** indicadores; P8.

### REL-AC-24 — Room service: pedidos e dias (IND)
- **Regra:** P6. **Pré-condição:** na data D: dois pedidos entregues, um cancelado, um não confirmado. **Entrada:** calcular.
- **Resultado:** 2 pedidos entregues e 1 dia; 0 visitas presenciais.
- **Auditoria:** —. **Histórico:** cancelado e não confirmado fora.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** entrega, MOD.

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
- **Resultado:** B só recebe a visita com presença confirmada; A nunca; nenhum cadastro criado para A.
- **Auditoria:** `CRIAR`. **Histórico:** contato de A só na reserva.
- **Perfis:** recepção, gerência. **Negação:** Osteria não lê o solicitante. **Depende de:** F20; campos do solicitante.

### REL-AC-29 — Titular ausente sem substituto (FF4/IND)
- **Regra:** P5. **Pré-condição:** grupo chegou; titular não veio. **Entrada:** informar presença `ausente`.
- **Resultado:** reserva atendida; nenhuma visita a ninguém.
- **Auditoria:** antes e depois. **Histórico:** corrigível.
- **Perfis:** recepção, gerência; Osteria na chegada (P5c). **Negação:** financeiro: 42501. **Depende de:** F14.

### REL-AC-30 — Casal e solicitante presente (FF4/IND)
- **Regra:** P5. **Pré-condição:** titular B com presença confirmada; A, solicitante, acompanha. **Entrada:** calcular.
- **Resultado:** visita só de B.
- **Auditoria:** —. **Histórico:** A sem cadastro.
- **Perfis:** recepção, gerência. **Negação:** —. **Depende de:** indicadores.

### REL-AC-31 — Reserva pública para terceiro (LP)
- **Regra:** P5. **Pré-condição:** pedido com titular declarado. **Entrada:** enviar.
- **Resultado:** nenhum vínculo automático; recepção confirma.
- **Auditoria:** origem registrada. **Histórico:** —.
- **Perfis:** anônimo. **Negação:** consulta de cadastro: negada. **Depende de:** F4/F5a.

### REL-AC-32 — Entrega confirmada e idempotente (FF4)
- **Regra:** P6. **Pré-condição:** pedido de room service. **Entrada:** confirmar duas vezes; tentar cancelar depois; confirmar pedido cancelado.
- **Resultado:** uma entrega com data e hora do servidor; repetição devolve o estado; demais: RS004; `status_recepcao` inalterado.
- **Auditoria:** um log. **Histórico:** —.
- **Perfis:** recepção, Osteria, gerência. **Negação:** financeiro: 42501; em reserva de salão: RS004. **Depende de:** `entregue_em`.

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

### REL-AC-41 — Categoria de cadastro não muda o serviço (MOD)
- **Regra:** P2; RS016. **Pré-condição:** cadastro com reservas. **Entrada:** F36 pede tipo `roomservice`.
- **Resultado:** 22023; nada muda; nenhuma reserva reclassificada.
- **Auditoria:** sem log. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** substitui a expectativa de RS016. **Depende de:** MOD.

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

### REL-AC-51 — Categoria e modalidade independentes (MOD)
- **Regra:** P2. **Pré-condição:** base sem `roomservice`. **Entrada:** inserções internas com cada categoria nas duas modalidades.
- **Resultado:** todas aceitas; fora da grade só em room service; capacidade ignora room service.
- **Auditoria:** conforme a operação. **Histórico:** mesma identidade nas duas.
- **Perfis:** interno. **Negação:** modalidade fora da lista ou nula em reserva: CHECK; categoria `roomservice`: CHECK. **Depende de:** MOD.

### REL-AC-52 — Migração não presume categoria (MOD)
- **Regra:** P2; H09. **Pré-condição:** fixture com linha `roomservice`. **Entrada:** aplicar a migration.
- **Resultado:** aborta por pré-condição; nada muda.
- **Auditoria:** —. **Histórico:** nenhuma categoria inventada.
- **Perfis:** proprietário. **Negação:** importação: `nao_informado` só com `origem_dados = importacao` (P2a). **Depende de:** MOD.

### REL-AC-53 — Sem escrita ambígua (MOD)
- **Regra:** H09. **Pré-condição:** reserva existente, antes da FF3. **Entrada:** alterar categoria, modalidade ou fora da grade por escrita interna sem a função própria.
- **Resultado:** categoria ou modalidade: RS006; fora da grade: sempre o derivado.
- **Auditoria:** sem log. **Histórico:** —.
- **Perfis:** —. **Negação:** API: 42501. **Depende de:** MOD.

### REL-AC-54 — RS016 só sai com substituta provada (FF3)
- **Regra:** H09. **Pré-condição:** transições da F21 implementadas. **Entrada:** rodar a suíte das transições e então remover o ramo.
- **Resultado:** nenhuma divergência entre modalidade, posição e derivadas.
- **Auditoria:** —. **Histórico:** —.
- **Perfis:** —. **Negação:** sem os testes aprovados, o ramo permanece. **Depende de:** F21, F25.

### REL-AC-55 — Presença nunca é presumida (FF2)
- **Regra:** P5; H10. **Pré-condição:** reserva criada por terceiro. **Entrada:** F20 com solicitante; tentar enviar presença; registrar chegada sem informá-la; iniciar atendimento.
- **Resultado:** permanece `nao_confirmada`; nenhuma visita; envio de presença à F20: 22023.
- **Auditoria:** só os logs das operações. **Histórico:** —.
- **Perfis:** recepção, gerência. **Negação:** `confirmada` sem chegada ou em room service: CHECK. **Depende de:** F20; F14 para as duas últimas entradas.

### REL-AC-56 — Troca ou correção zera a presença (FF3)
- **Regra:** H10, H11. **Pré-condição:** reserva com presença confirmada. **Entrada:** corrigir identidade sem confirmar a presença.
- **Resultado:** `nao_confirmada`; o novo titular não recebe visita automática.
- **Auditoria:** antes e depois. **Histórico:** visita do anterior removida.
- **Perfis:** gerência. **Negação:** recepção: 42501. **Depende de:** função de correção.

### REL-AC-57 — Precedência das restrições (FF3)
- **Regra:** H11. **Pré-condição:** reserva passada, atendida, com pagamento, para cadastro anonimizado. **Entrada:** recepção e gerência tentam substituir e corrigir.
- **Resultado:** o primeiro motivo da ordem do adendo §2 é o código devolvido; nada muda.
- **Auditoria:** sem log. **Histórico:** —.
- **Perfis:** —. **Negação:** 42501, RS006, RS001, RS004, RS005, 22023 conforme a ordem. **Depende de:** titular, correção.

### REL-AC-58 — Retorno explícito sem campos internos (REL-02)
- **Regra:** H12. **Pré-condição:** base nova. **Entrada:** F36 criar e editar; F32 por perfil.
- **Resultado:** F36 devolve só os sete campos; F32 não devolve `principal_id` nem `ultima_operacao_id`.
- **Auditoria:** inalterada. **Histórico:** —.
- **Perfis:** conforme cada função. **Negação:** outros perfis: 42501. **Depende de:** F36, F32.

## 3. Plano da REL-02 (escopo recomendado)

**Objetivo:** o lugar do contexto e da identidade antes da primeira função que grava reservas. Sem tela e sem função de negócio nova.
**Pré-requisitos:** auditoria e autorização. P1, E9-1 e a estrutura de cadastro principal já aprovados; H12 pendente.

**Migration incremental nova; as 41 não mudam:**
1. `reservas.apto_reserva`, `reservas.codigo_hospedagem` (text, nulos; só `natureza='reserva'`; quando presentes, `btrim <> ''`).
2. `hospedes.principal_id` (nulo; FK; CHECK diferente de `id`), sem função que o grave **[A]**.
3. F02: respeitar `tipo_cliente` informado na inserção (cadastro só se omitido). `RS006` e a recaptura na troca de titular **não mudam**.
4. G06: incluir `tipo_cliente` na lista de colunas.
5. F32: apto e código vêm da reserva; formato e permissões inalterados; nenhum campo novo exposto.

6. F36: retorno explícito de sete campos (adendo §6-A) **[R, H12]**; ajusta a asserção da FF1 que lê `anonimizado_em` no retorno.

**Fora:** modalidade (fatia MOD), entrega, solicitante, presença, busca, F20, F21, titular, agrupamento, indicadores, permissões, RS016, log e anonimização.

**Ordem:** testes que falham (REL-AC-01, 11, 12, 13, 38, 58) → colunas e restrições → F02 e G06 → F32 → suítes cumulativas → manifesto, rastreabilidade e evolução E2 próprios (matriz histórica intacta).
**Evidências:** fail-before/after em PostgreSQL 17; replay; S2.3–S2.5 e FF1; detector Vitest; hashes.
**Rollback:** antes de integrar, descartar a branch. Depois, sem dados, migration reversora em PR próprio; com dados nas colunas, não removê-las, só voltar as funções.

| Risco | Mitigação |
|---|---|
| testes anteriores afirmam F02, F32, F36 e o conjunto de colunas | inventariar antes; ajustar só onde o contrato ratificado muda, listando cada caso, sem afrouxar asserções |
| apto nulo na F32 | base nova sem uso |
| mais dado pessoal no log | sem dados reais; E9-4 antes deles |
| coluna sem consumidor | mínima, e evita reabrir F20 e busca |

## 4. Invariantes por etapa (REL-H08, H09, H10)

| Invariante ou recurso | REL-02 | MOD | FF2 | FF3 | FF4 e depois |
|---|---|---|---|---|---|
| fonte do serviço | `tipo_cliente` | `modalidade` | idem | idem | idem |
| categoria | `tipo_cliente` | `tipo_cliente` sem `roomservice` | gravada pela F20 | alterada pela F21 | — |
| contexto na reserva | disponível, sem quem grave | — | gravado pela F20 | editado pela F21 | — |
| `principal_id` | coluna, sempre nulo | — | lido por busca e F20 | agrupamento | indicadores por grupo |
| alterar categoria ou modalidade de reserva | proibido (`RS006`) | proibido (`RS006`) | proibido | só F21, protocolo 6.3 | — |
| trocar titular | sem função; recaptura do F02 **provisória** | idem | idem | recaptura removida antes da função | — |
| RS016 | ativa | inalcançável; CHECK e `22023` no lugar | idem | removida após testes | — |
| G06 | observa tipo | observa modalidade | — | testado nas transições | — |
| derivadas (F25) | — | — | na criação | troca e cancelamento | — |
| F32 | contexto; permissões iguais | expõe modalidade conforme contrato | — | — | H06 novo para classificação |
| retorno da F36 | explícito | — | — | — | — |
| solicitante | — | — | disponível | editável | — |
| presença | — | — | coluna, sempre não confirmada | zerada em troca e correção | confirmada por F14 |
| entrega | — | — | — | — | `entregue_em` |
| indicadores | nenhum | nenhum | só busca, sem contagem antes da FF4 | idem | disponíveis |
| log com dado pessoal | cresce | — | cresce | cresce | tratado antes de dados reais |

## 5. Dependências
**REL-02:** auditoria e autorização. **MOD:** REL-02 integrada; base sem `roomservice`; aprovação expressa da troca do teste de `RS016`; P2a; inventário de V02 e do BI (E-01). **FF2:** REL-02 e MOD; F25, F20, F34, F04; busca; F36 dentro da F20; trava do hóspede; recusa de anonimizado e secundário; campos do solicitante e coluna de presença; categoria, modalidade e contexto no hash idempotente; prova das duas operações de auditoria. **E-09:** antes de dados reais.

A busca da FF2 mostra visitas apenas depois que existir presença confirmada (FF4); até lá, `visitas` é zero e `ultima_visita` é nula.
