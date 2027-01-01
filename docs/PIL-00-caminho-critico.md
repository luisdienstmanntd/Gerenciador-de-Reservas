# PIL-00 — Plano incremental do piloto

**Consolidação (Claude, 2026-12-29), revisão 3.** Alternativa C **aprovada pelo proprietário** como direção ([comparação](PIL-00-integracao-sistema-atual.md)). O plano aguarda auditoria independente; **nenhuma fatia está autorizada**. Cada uma pede autorização e PR próprios. Planilha é a fonte oficial até transição autorizada. Banco atual: descartável, com dados pessoais reais; **nenhuma exclusão autorizada**.

**Nota de reconciliação (2026-12-31, auditoria ChatGPT):** #52 e #53 integrados; a fila e o painel devem refletir a premissa da planilha oficial. Gates de RO-13 e D5 anterior preservados. O paralelismo é proposta, não autorização; nenhuma implementação, ambiente externo ou cobrança liberados.

**Situação (2027-01-01):** integrado pelo PR #54. C1 planejada em [C1-MOD-plano](C1-MOD-plano.md), com D1–D6 próprias ratificadas, e integrada pelo PR #58. [C2 em planejamento](C2-plano.md), implementação não autorizada. As frases abaixo sobre auditoria pendente são da época.

## 0. Decisões do proprietário

| # | Decisão | Efeito no plano |
|---|---|---|
| D1 | Alternativa C | Base reconstruída, aplicativo adaptado em fatias |
| D2 | Mínimos antes de substituir a planilha | §3 |
| D3 | Motor financeiro antecipado, só com dados sintéticos | E-09 e segurança continuam obrigatórias antes de dado real |
| D4 | C1 considera a REL-02 (PR #52), após auditoria e integração | Primeira dependência |
| D5 | API no mesmo domínio, de preferência | Ver §10 |
| D6 | Validade técnica de 30 minutos, proposta | Confirmar no provedor; nunca retém mesa; aprovação tardia segue o fluxo normal de revalidação |
| D7 | Aprovado sem reserva | Ocorrência, aviso aos responsáveis, acompanhamento até resolver e registro do estorno. Recepção: aviso operacional restrito (quem, data, horário, contatar), sem valores nem dados do provedor |
| MP | Checkout Pro, PIX e cartão de crédito (decisão anterior) | Orders API é hipótese técnica, não decisão ratificada; validar documentação completa antes de implementar |

## 1. Plano

```
#52 ─▶ C1 MOD ─▶ C2 criação ─▶ C3a grade ─▶ C6 financeiro ─▶ C7 API ═▶ ENSAIO PARCIAL LOCAL
                                    │
                                    ├─▶ C3b clientes e criação ─▶ C4 operar ─▶ C5 salão
                                    └─▶ C8 Mercado Pago teste ─▶ C9 homologação e virada
Codex: K1 a K5, em paralelo (§6)
```

## 2. Fatias e dependências (Claude)

| Fatia | Entrega | Depende de | Aceite |
|---|---|---|---|
| **C1 MOD** | `modalidade` separada da categoria, como na REL (adendo §5), numa única migration | #52 integrado; autorização de implementação (`RS016` preservado e V02 decidida no [plano da C1](C1-MOD-plano.md)) | REL-AC-41, 51, 52, 53; suítes cumulativas |
| **C2 Criação** | F04 nova, F25, F20 (reserva e bloqueio manual) e F34 sobre um **núcleo interno** reutilizável, com os campos de solicitante e presença previstos na REL | C1 | Ver H02 e H03; idempotência; duas conexões na última linha; 4 adultos atômico; auditoria; rollback |
| **C3a Ver** | Login e perfis, calendário, grade (F32), sinais entre computadores, avisos (F33) | C2 | Dois computadores; sessão aberta atualiza; telas não convertidas desligadas, sem escrita direta |
| **C3b Cadastrar** | Busca básica de clientes (REL, FF2), criação e bloqueio pela tela; nome, telefone internacional, categoria, apartamento, adultos, crianças, mesa, observações | C3a; adendo H06 para a busca | REL-AC-02, 07, 26, 43; anonimizado e secundário recusados |
| **C4 Operar** | F21 a F24, desbloqueio na tela (F34), linhas extras (F26), consulta da auditoria (F40) | C3b | Editar, mover, cancelar, restaurar, desbloquear; concorrência e versão; nada de reserva real excluída |
| **C5 Salão** | Número de mesa (F29), chegada (F14a), no-show manual (F12) | C4; **autorização para tratar o índice legado `notificacoes_reserva_unica`** e criar o aviso de no-show (G09) | Chegada e no-show sem erro em reserva já notificada |
| **C6 Financeiro** | Adendo à EEP; sinal manual e motor online: intenção, pagamento, aviso, ocorrência, `criar_reserva_paga`, registro de estorno | C2; D3 | Invariantes I1–I5 da RO-13; D7; tabelas sem acesso direto; aviso repetido sem efeito duplo |
| **C7 API** | Contrato v1 com provedor simulado | C3a, C6; decisão de domínio | Site → pagamento simulado → grade |
| **C8 Mercado Pago** | Checkout Pro de teste, webhook, conciliação | C7; F5a comprovada (inclui C4 e todas as mutações de capacidade); F2.5/F6 e provisionamento autorizados; documentação validada; credenciais de teste autorizadas | PIX e cartão; assinatura inválida; valor divergente; webhook perdido; expiração |
| **C9 Virada** | Projeto de homologação, produção, E-09 implementada, roteiro, backup, etapas T1–T5 | C4, C5, C8; autorizações específicas | §8 e §9 |

São **10 fatias** minhas (eram ~8 na revisão 2): entraram a MOD e a divisão de C3. O primeiro ensaio **parcial, local e simulado** está proposto após a 5ª (C1, C2, C3a, C6, C7). Não é o fluxo público integrado nem comprova F5a. O fluxo integrado Sandbox depende da comprovação integral de F5a e dos demais gates em §7.

### Correções da auditoria

- **PIL-H01, categoria e modalidade.** A REL-01 exige a MOD antes da F20. Não há transição mais barata que ela: a MOD já está especificada, troca tudo numa migration, sem duas fontes, e a base nova não tem dados a converter. Criar a F20 antes obrigaria a reescrevê-la. Por isso a MOD é a C1.
- **PIL-H02, identidade.** Antes da operação real: busca básica e escolha **humana** do cadastro existente; a repetição de um envio não cria outro cadastro nem outra reserva; nada é associado sozinho por nome, telefone ou apartamento; `principal_id`, anonimizados, contexto por reserva e identidade individual seguem a REL. A reserva online cria um cadastro novo; a duplicidade entre site e recepção é esperada até o agrupamento (FF3, pela gerência).
- **PIL-H03, bloqueio semanal.** A F04 atual da base nova é a antiga, sem permissão de execução. Na C2, o núcleo de criação **materializa os bloqueios pendentes da data na mesma transação e sob a mesma trava, antes de procurar posição**. Vale para recepção, movimentação, restauração e pagamento online; a consulta pública conta os pendentes. Teste: criar numa data nunca aberta, com a casa no limite do bloqueio.
- **PIL-H04, histórico da planilha.** A planilha é preservada inteira, em somente leitura após a virada. A carga inicial traz só reservas futuras; **o histórico anterior existe** e terá fatia própria (**H1**, depois do piloto): inventário e mapeamento, ensaio com cópia sintética, carga isolada com `origem_dados='importacao'`, categoria `nao_informado` sem evidência, nada inferido como fato, conferência de totais. Exige E-09. Até lá, a busca não mostra visitas antigas.
- **PIL-H05, segurança e ambientes.**

| Ambiente | Dados | Provedor | Quando |
|---|---|---|---|
| Desenvolvimento local, descartável | Sintéticos | Simulado | C1–C7 |
| Homologação (projeto novo) | Sintéticos | Mercado Pago de teste | C8–C9, T1 |
| Produção | Reais | Real | Somente após §8 e, para cobrar, §9 |

Qualquer dado real, em qualquer ambiente, exige E-09 aprovada e implementada.

| Requisito | Conteúdo | Antes de |
|---|---|---|
| F2.0 | Cadastro público e anônimo desligados; sessão e senha | Homologação. **No projeto atual, recomendado já**, por conter dados pessoais (autorização própria) |
| RLS e acessos | Privilégio mínimo testado; um usuário por pessoa; processo de desligar acesso | Homologação |
| F2.5 | Interface pública separada da administrativa, cabeçalhos, só o necessário exposto | API pública |
| E-09 | Coleta, guarda (inclusive intenções não pagas), anonimização, pedidos de titulares | Qualquer dado real |
| Backup e restauração | Cópia automática e **restauração ensaiada** | Dados reais |
| Contingência | O que a recepção faz sem sistema; como desligar novas intenções sem perder pagamentos em trânsito | Virada |
| Conciliação | Rotina e responsável; divergências viram ocorrência | Pagamento real |
| Proteção de pagamento | Segredos só no servidor, assinatura do webhook, idempotência, limite de taxa, sem dado pessoal em log | Pagamento real |

## 3. Indispensável no primeiro dia (substituição da planilha)

| Requisito (D2) | Fatia | Observação |
|---|---|---|
| Login e perfis individuais | C3a | |
| Calendário e grade | C3a | |
| Cadastro e busca de clientes | C3b | |
| Nome, telefone internacional, hóspede, externo, apartamento, adultos, crianças | C3b | |
| Número da mesa | C3b, C5 | |
| Observações e restrições alimentares | C3b | No campo de observação; campo próprio é decisão (§10) |
| Pagamentos e sinais | C6 | **Não há especificação para sinal lançado pela recepção**; exige adendo |
| Criar, editar, mover, cancelar, restaurar | C3b, C4 | |
| Bloqueios de datas e horários | C2, C3b, C4 | Por linha; bloquear dia inteiro de uma vez exige função nova (§10) |
| Linhas extras | C4 | |
| Chegada e no-show | C5 | No-show manual |
| Auditoria | C2 em diante; consulta na C4 | |
| Atualização entre computadores | C3a | |

## 4. Adiável

Cronômetro de permanência (F14b–d), no-show automático (F11b) e agendador, observação de atendimento (F37), correção auditada além do no-show, unificação de cadastros e habitués, entrega de room service (FF4), indicadores, Power BI, estorno pela API, painel financeiro completo, importação do histórico (H1). Nenhum é dependência técnica das fatias acima.

## 5. Primeira implementação recomendada

**C1 — MOD**, proposta após o PR #52, já integrado em `6f9cd86c416eb41c7e5e429439ebc756704db328`. Requer autorização específica; a E-01 segue aberta e não bloqueia a C1. É pequena, já especificada, não depende de provedor, hospedagem nem dados, e evita reescrever a criação de reservas. A porta única de criação (C2) vem em seguida.

## 6. Trabalho paralelo

| Codex | Pode começar | Precisa de |
|---|---|---|
| K1 Ajustes visuais e auditoria do #55 | já | Avaliação do proprietário |
| K2 Adaptador HTTP do contrato v1, testado com respostas fictícias | já | Contrato v1 |
| K3 Volta do checkout, acompanhamento e recuperação | tela já; guarda da chave depois | Decisão de domínio |
| K4 Telefone internacional, avisos, privacidade, cancelamento | já | Textos do proprietário |
| K5 Ligar a página à API de teste (PIL-03) | após C7 e gates §7 | F5a integral, F2.5/F6 e autorização específica |

| | Claude | Codex |
|---|---|---|
| Arquivos | `supabase/`, `scripts/`, `js/core/`, `js/features/`, `index.html`, contratos em `docs/PIL-00-*` e adendos | somente `work/osteria-publica/` |
| Branches | `claude/<fatia>` | `codex/<fatia>` |
| Checkpoints | `CP-*-CLAUDE-*` | o próprio, na pasta dele |

`js/core/` é importado pela página: mudança nele é anunciada no PR e roda também os testes de `work/`. O contrato só muda por PR do Claude; o Codex pede a mudança. `IA_ESTADO.md`, `productlog.md`, `package.json` e workflows: um escritor por vez. Se o proprietário quiser acelerar, as **telas** internas de C3–C5 podem passar ao Codex depois que as funções de cada fatia estiverem integradas, ficando a camada de dados com o Claude; isso exige autorização e nova divisão de arquivos.

## 7. Critérios para ensaio parcial local e fluxo público integrado

1. C1, C2, C3a, C6 e C7 integradas, com suítes cumulativas sem regressão.
2. Disputa da última vaga entre recepção e site comprovada com duas conexões, inclusive com bloqueio semanal não materializado.
3. Mesmos exemplos do contrato v1 aprovados na API e no adaptador (K2).
4. Somente dados sintéticos, ambiente descartável, nenhuma chamada externa.
5. Os itens 1–4 são um ensaio parcial, apenas com operações já protegidas e demais caminhos indisponíveis. Não aprovam integração pública. Antes do fluxo público integrado/Sandbox (inclusive PIL-03), F5a deve estar integralmente comprovada: criação, edição, cancelamento, movimentação, restauração, bloqueio/liberação, linhas extras, semeadura e alterações de configuração/grade/capacidade, com o mesmo protocolo de serialização e testes concorrentes. C4 e quaisquer lacunas adicionais desse gate não são adiáveis. F2.5/F6, segurança, provisionamento e autorização específica continuam exigidos antes da API externa; E-09 antes de qualquer dado real. D3 não dispensa gates nem autoriza mudança de roadmap por si só.

## 8. Critérios para substituir a planilha

1. Todos os itens de §3 aceitos pela recepção no ensaio (T1).
2. Segurança de §2 cumprida, E-09 implementada, restauração ensaiada, contingência escrita.
3. Reservas futuras lançadas e conferidas por data e horário (quantidade, pessoas, bloqueios, sinais), com assinatura e zero divergência.
4. Planilha preservada em somente leitura; uma única fonte de disponibilidade.
5. Autorização expressa do proprietário para a virada. Site ainda fechado.

## 9. Critérios para aceitar pagamentos reais

1. Aplicativo já é a fonte oficial e estável (§8).
2. C8 aprovada; documentação oficial conferida; meios restritos a PIX e cartão de crédito.
3. Webhook, idempotência, conciliação, pagamento duplicado e aprovado sem vaga testados.
4. Responsável por ocorrências e estornos, com prazo de resposta.
5. F2.5, textos de privacidade, sinal, cancelamento e estorno publicados.
6. Chave de desligamento e monitoramento funcionando.
7. Autorização expressa do proprietário, inclusive para a primeira cobrança real controlada.

## 10. Riscos e decisões pendentes

| Pendência | Recomendação |
|---|---|
| Domínio: a hospedagem atual do site é Firebase, que (a confirmar) só redireciona para funções próprias | Decidir antes da C7: intermediar pelas funções do mesmo provedor ou mudar a hospedagem do site |
| `RS016` e V02 na MOD | Decididos (plano da C1, D2 e D4) |
| Power BI (E-01) | Aberta; bloqueia acesso e redefinição de V01/V04, não a C1 |
| Índice legado de notificações | Autorizar o tratamento na C5 |
| Sinal manual: quais estados e quem vê valores | Definir no adendo da C6 |
| Restrição alimentar em campo próprio | Observação no piloto; campo depois |
| Bloquear um dia inteiro numa só ação | Pequena função na C4, por adendo |
| Room service, taxa avulsa e menu degustação não estão em D2 | Confirmar se a planilha os controla hoje |
| Recepção sem histórico antigo no aplicativo até H1 | Consulta à planilha preservada |
| Mercado Pago lido só por resumos de busca | Validar antes da C8; se a Orders API não restringir meios, decidir alternativa |
| Banco atual com dados pessoais | Autorizar a conferência F2.0; descarte só por decisão futura |
| Restante da S2 fora de ordem (D3) | Motor sintético antecipado como direção; explicitar dependências remanescentes e obter autorização por fatia; não dispensa F5a, F2.5, E-09 ou gates de provisionamento |
