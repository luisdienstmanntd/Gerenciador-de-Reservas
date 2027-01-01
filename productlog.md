# Product Log — Osteria Di Lucca

## Objetivo

Este arquivo é a fonte histórica central das decisões, solicitações, mudanças, erros e aprendizados do produto.

Ele existe para que qualquer pessoa ou IA que trabalhe no projeto consiga entender:

- o que foi pedido;
- por que foi pedido;
- qual problema originou a solicitação;
- o que foi decidido e implementado;
- quais erros aconteceram durante o trabalho;
- como a solução foi validada;
- quais riscos, limitações e pendências permanecem;
- quais decisões anteriores não devem ser desfeitas acidentalmente.

O objetivo principal é evitar regressões, repetição de erros e mudanças que contrariem decisões já tomadas sem que o conflito seja percebido.

---

## Regra de leitura obrigatória

Antes de analisar, planejar ou implementar qualquer alteração no projeto, o responsável deve:

1. Ler este arquivo por completo.
2. Procurar decisões e ocorrências relacionadas aos arquivos, funcionalidades e regras que serão alterados.
3. Conferir também `prompt.md`, migrations e testes quando forem citados por uma entrada.
4. Identificar possíveis conflitos entre o novo pedido e decisões anteriores.
5. Informar o conflito antes de substituir uma decisão vigente.

Uma solicitação nova pode substituir uma decisão antiga, mas isso deve ser explícito e registrado. Nunca se deve presumir que a decisão anterior deixou de valer.

---

## Regra de atualização obrigatória

Toda intervenção material no projeto deve adicionar uma entrada neste arquivo, incluindo:

- implementação de funcionalidade;
- correção de bug;
- mudança visual ou comportamental;
- alteração de banco, migration, RLS ou integração;
- refatoração relevante;
- criação ou alteração de testes;
- mudança de configuração ou deploy;
- investigação que descubra uma causa importante, mesmo sem correção;
- tentativa que falhou e trouxe aprendizado relevante;
- decisão de produto, inclusive quando a decisão for não fazer uma mudança;
- reversão de uma implementação anterior.

Não é necessário registrar simples leituras, comandos exploratórios sem descoberta relevante ou formatação sem impacto funcional.

O registro deve ser feito na mesma alteração que modifica o produto. Não deixar para uma solicitação futura.

---

## Como tratar conflitos

Se um pedido novo conflitar com este histórico:

1. Não implementar silenciosamente.
2. Apontar a decisão anterior, sua motivação e as consequências da substituição.
3. Confirmar se a intenção é realmente substituir a decisão vigente quando a mudança tiver impacto relevante.
4. Se confirmada, criar uma nova entrada com `Substitui` apontando para a entrada anterior.
5. Manter a entrada antiga no histórico. Nunca apagar ou reescrever o passado para parecer que o conflito não existiu.

Em caso de divergência entre documentação e código, registrar o que foi verificado no código e atualizar a documentação apropriada. Este arquivo não substitui testes, migrations, comentários técnicos ou documentação detalhada; ele conecta essas fontes e explica o contexto das decisões.

---

## Estados das decisões

- **Vigente:** deve continuar sendo respeitada.
- **Substituída:** uma decisão posterior tomou seu lugar.
- **Revertida:** a implementação foi desfeita.
- **Parcial:** apenas parte da decisão foi implementada.
- **Pendente:** aceita ou solicitada, mas ainda não implementada.
- **Investigação:** descoberta registrada, ainda sem decisão definitiva.

---

## Modelo obrigatório de entrada

Copie este bloco para cada novo registro:

```markdown
## PL-AAAA-MM-DD-NNN — Título curto

- **Data:** AAAA-MM-DD
- **Status:** Vigente | Substituída | Revertida | Parcial | Pendente | Investigação
- **Tipo:** Pedido | Decisão | Funcionalidade | Correção | Refatoração | Banco de dados | Segurança | Teste | Documentação | Erro | Reversão
- **Solicitado por:** pessoa, equipe ou contexto
- **Responsável:** pessoa, IA ou ferramenta que executou
- **Arquivos afetados:** caminhos dos arquivos, ou `nenhum`
- **Relacionados:** IDs de outras entradas, issues, commits ou documentos
- **Substitui:** ID anterior ou `não se aplica`

### Pedido

O que foi solicitado, em linguagem objetiva.

### Por que foi pedido

Motivação de produto, operação ou manutenção.

### Problema observado

Sintoma, risco ou limitação que originou o trabalho. Informar como reproduzir quando aplicável.

### Causa

Causa técnica ou de produto confirmada. Se não estiver confirmada, escrever `não confirmada` e separar fatos de hipóteses.

### Decisão

Comportamento esperado e regras que devem permanecer válidas no futuro.

### O que foi feito

Resumo concreto da implementação ou investigação.

### Erros e tentativas que não funcionaram

Registrar falhas relevantes e por que não devem ser repetidas. Usar `nenhum` quando não houver.

### Validação

Testes automatizados, verificações manuais, consultas ou evidências utilizadas. Não afirmar que algo foi validado sem registrar como.

### Resultado

O que o trabalho resolveu ou alterou para o usuário e para o sistema.

### Riscos, limitações e pendências

O que ainda pode dar errado, ficou fora do escopo ou precisa de acompanhamento.
```

---

## Índice de decisões vigentes

Esta seção deve permanecer curta. Adicione apenas decisões com grande chance de afetar trabalhos futuros.

| Tema | Decisão vigente | Entrada |
|---|---|---|
| Continuidade entre computadores | Sincronizar GitHub antes de editar e publicar somente o commit validado de main; reconciliar divergências sem perder funcionalidades. | PL-2026-11-04-001 |
| Histórico do produto | Toda mudança material deve ser registrada neste arquivo e conflitos devem ser explicitados antes de substituir decisões anteriores. | PL-2026-08-06-001 |
| Log de auditoria | `reservas_log` é imutável para o app (só SELECT/INSERT), retenção mínima de 24 meses, todo texto exibido é escapado e a aba usa só tokens da paleta. | PL-2026-11-03-001 |

---

## Histórico

## PL-2026-08-06-001 — Criação do Product Log central

- **Data:** 2026-08-06
- **Status:** Vigente
- **Tipo:** Pedido, Decisão, Documentação
- **Solicitado por:** proprietário/desenvolvedor do projeto
- **Responsável:** Codex
- **Arquivos afetados:** `productlog.md`
- **Relacionados:** `prompt.md`, `README.md`, `REVISAO_TECNICA.md`, `TESTES.md`, `plano_de_ação.md`
- **Substitui:** não se aplica

### Pedido

Criar um arquivo chamado Product Log no qual seja registrado tudo que for feito no projeto: pedidos, motivos, problemas causados ou resolvidos, erros e implementação realizada.

### Por que foi pedido

O projeto possui regras de negócio complexas e um histórico distribuído entre código, testes, migrations e vários documentos. Sem uma fonte cronológica central, uma IA ou pessoa pode repetir um erro, desfazer uma correção ou atender a um pedido novo que contradiz uma decisão anterior sem perceber o conflito.

### Problema observado

O conhecimento histórico estava fragmentado. `prompt.md` concentra arquitetura e histórico técnico, enquanto outros documentos registram migração, testes, LGPD e revisão técnica. Não existia um protocolo único exigindo que futuras mudanças registrassem pedido, motivação, causa, solução e validação.

### Causa

O projeto evoluiu incrementalmente e cada tipo de informação foi documentado no arquivo mais próximo do trabalho realizado. Isso preservou bastante contexto, mas não criou uma trilha cronológica única de decisões do produto.

### Decisão

`productlog.md` passa a ser a fonte histórica central e deve ser lido antes de qualquer alteração. Toda intervenção material deve acrescentar uma entrada no mesmo trabalho. Uma decisão anterior só pode ser substituída de forma explícita, mantendo o registro antigo e criando uma nova entrada que indique o conflito e a substituição.

### O que foi feito

Foi criado este arquivo com:

- objetivo e escopo;
- protocolo de leitura e atualização;
- procedimento para conflitos;
- estados possíveis das decisões;
- modelo obrigatório de entrada;
- índice resumido de decisões vigentes;
- histórico cronológico identificado por IDs estáveis.

### Erros e tentativas que não funcionaram

Nenhum.

### Validação

Foi verificado que o arquivo contém todas as categorias solicitadas: pedido, motivação, problema, causa, decisão, trabalho realizado, erros, validação, resultado e pendências.

### Resultado

Futuras pessoas e IAs passam a ter um local único para consultar o motivo das decisões e registrar novas mudanças, reduzindo o risco de regressões e repetição de erros conhecidos.

### Riscos, limitações e pendências

- O processo depende de cada responsável ler e atualizar o arquivo.
- O histórico técnico anterior continua distribuído nos documentos existentes; ele não foi duplicado integralmente aqui para evitar inconsistências.
- Decisões históricas relevantes devem ser incorporadas ao índice ou registradas retroativamente quando forem encontradas durante trabalhos futuros.

## PL-2026-11-03-001 — Aba Log completa (auditoria, busca, histórico e recriação)

- **Data:** 2026-11-03
- **Status:** Parcial (código e migration prontos; migration ainda não aplicada no Supabase remoto)
- **Tipo:** Pedido, Funcionalidade, Segurança, Banco de dados
- **Solicitado por:** proprietário/desenvolvedor do projeto
- **Responsável:** Claude (agente principal) + dois subagentes (banco; registro de eventos/recriação)
- **Arquivos afetados:** `js/features/reservas/log.js`, `js/features/reservas/log.test.js`, `css/log.css`, `index.html`, `supabase/migrations/20261103120000_log_auditoria.sql`, `scripts/test-integridade-sql.mjs`, `js/features/reservas/service.js`, `js/core/database.js`, `js/core/init.js`, `js/ui/controls.js`, `js/features/reservas/no-show.js` (ver relatórios dos subagentes na seção "O que foi feito")
- **Relacionados:** `REVISAO_TECNICA.md` (A2, A3, B4, B6, escalabilidade), `prompt.md` #57 e #73, `LGPD.md`
- **Substitui:** parcialmente `prompt.md` #73 (ver Decisão)

### Pedido

Tornar a aba Log mais completa: verificar edições e exclusões, ver o histórico, ver o que foi alterado, procurar reservas, saber quem alterou e recriar reservas excluídas. Visual profissional, pouco colorido, respeitando a paleta. Respostas do proprietário: acesso para todos os usuários; registrar todos os eventos (inclui observação, no-show, configurações, login/logout); recriar a partir do log; exportação resolvida pelo Power BI; retenção de 2 anos; alterações de banco autorizadas.

### Por que foi pedido

O log era a única fonte histórica após EXCLUIR, mas só permitia filtrar um dia ou buscar por nome, não mostrava a noite da reserva e não permitia recuperar nada.

### Problema observado

- `nome`, `obs` e `usuario` eram interpolados sem escape no `innerHTML` (XSS armazenado).
- A policy de `reservas_log` era `for all`: qualquer usuário autenticado podia editar ou apagar o histórico.
- Falha ao gravar o log só ia para o `console.error` (REVISAO_TECNICA B6).
- Observação, atualização de bloqueio, no-show automático, configurações e login/logout não eram registrados.
- Sem filtro por período, ação ou usuário; busca só por nome; limite silencioso de 200 resultados; sem índice em `criado_em`.

### Causa

Evolução incremental: o log nasceu como timeline de um dia e a segurança/retenção do banco nunca foi revisada.

### Decisão

- `reservas_log` é imutável para o app (SELECT e INSERT apenas). A única remoção é `limpar_logs_antigos`, com piso de 24 meses imposto no banco.
- O autor confiável é `usuario_id` (preenchido pelo banco com `auth.uid()`); o campo texto `usuario` segue só para exibição.
- Decidido NÃO criar trigger de log no banco nesta rodada: o log continua sendo gravado pelo app, para não duplicar registros nem mudar o significado das ações. Fica como evolução possível.
- Todos os usuários veem a aba inteira (sem perfis).
- Exportação própria não será construída: o Power BI usa `vw_log_auditoria`.
- **Conflito com `prompt.md` #73:** lá ficou decidido que só EDITAR expande o cartão. Agora EXCLUIR e CANCELAR também expandem (dados registrados), porque é a base da recuperação. CRIAR, DESBLOQUEAR e RESTAURAR continuam sem expandir. Esta decisão substitui #73 apenas nesse ponto.
- Visual: cartões neutros; a cor semântica só no ponto do selo e no ícone, via tokens de `base.css`. O CSS saiu do JS para `css/log.css`.
- Recriar reserva mantém o mesmo `id` (cadeia de histórico preservada), recalcula a posição livre e NÃO restaura a mesa.

### O que foi feito

Ver relatórios resumidos abaixo e o diff. Front-end do Log: filtros (de/até, dia da alteração × noite da reserva, usuário, chips de ação, busca por nome/apto/código/mesa), resumo, paginação de 100 com contagem real, histórico completo por reserva (também usado pelo sino), botão "Recriar reserva", escape de todo texto, acessibilidade por teclado.

### Erros e tentativas que não funcionaram

- Primeira versão de `log.js` usava `const _svg` antes de definido (TDZ nos ícones criados no carregamento do módulo); trocada por declaração de função.
- `npm install` falhou na máquina de desenvolvimento (erro interno do npm); o teste SQL foi validado com cópia temporária do script apontando para um pglite instalado à parte. `npm run test:sql` precisa ser rodado após um `npm install` saudável.

### Validação

`npx vitest run`: suíte completa verde após as correções da revisão (inclui filtros PostgREST, resumo, escape de XSS, regras dos botões, recriação, OBSERVAR, NOSHOW). Teste SQL (RLS imutável, `usuario_id` não forjável, `criado_em` forçado, ações, retenção com piso de 24 meses, view): passou numa cópia temporária do script com pglite instalado fora do projeto, porque `npm install` falhou na máquina. Verificação visual no navegador e teste contra o Supabase real NÃO foram feitos (a tela exige login).

### Resultado

A aba Log passa a responder "quem mexeu, quando, em qual noite e o que mudou", permite buscar por nome/apto/código/mesa, ver a vida inteira de uma reserva e recriar uma exclusão. O histórico deixa de ser editável pelo app e o autor passa a ser gravado pelo banco.

**Revisão independente (subagente somente leitura) e correções feitas:** botão "Recriar" não some mais após EXCLUIR→RECRIAR→EXCLUIR; reserva cancelada e depois excluída não é recriada como ativa; consultas sobrepostas são descartadas (geração) e a paginação deduplica por id e desempata por `id`; noite + busca viraram um único `.or(and(or(..),or(..)))` (não depende de como o PostgREST combina parâmetros `or` repetidos); `*` e `\` saem do termo de busca; hora e usuário não somem mais no celular; foco volta ao cartão ao fechar o detalhe; `atualizarBloqueio` não falha se a leitura prévia falhar; policy de INSERT exige `usuario_id = auth.uid()` e trigger força `criado_em = now()` para `authenticated`/`anon` (importações com data antiga devem rodar como `postgres`/`service_role`).

### Riscos, limitações e pendências

- Aplicar `20261103120000_log_auditoria.sql` no Supabase antes de publicar o front-end: sem `usuario_id`/novas ações no check, os INSERTs de RECRIAR, OBSERVAR, CONFIG, NOSHOW, LOGIN e LOGOUT falham (o app avisa a recepção, no máximo uma vez por minuto).
- Depois da migration nem a gerência corrige log pelo app.
- Os `.or()` repetidos do PostgREST (noite + busca) devem ser conferidos no banco real.
- Logs antigos não têm `originalBase`/`posicao`/`pagamento`: a recriação usa o horário e a primeira posição livre.
- `usuario_id` é NULL nos logs anteriores à migration. As 3 contas (recepção, osteria, gerência) são compartilhadas: `usuario_id` identifica a conta, não a pessoa.
- Recriar uma reserva grava `criado_em` novo (distorce métricas de antecedência) e pode gerar notificação no sino.
- `LOGIN`/`NOSHOW` usam o `usuario_nome` do `localStorage`, que pode ainda não estar gravado no instante do login.
- `destacarLogPorReservaId` (sino) continua sem chamador no repositório (código morto já existente).
- Em 2026-11-03 o `git status` já mostrava `.gitignore` sem as linhas `.env`, `.env.local`, `node_modules/`, `.firebase/` e `.env.example` com texto solto: alterações do proprietário anteriores a este trabalho, NÃO tocadas aqui. Não commitar sem revisá-las.


## PL-2026-11-04-001 — GitHub e produção sincronizados entre computadores

- **Data:** 2026-11-04
- **Status:** Vigente (regra documental; reconciliação atual pendente)
- **Tipo:** Pedido, Decisão, Documentação
- **Solicitado por:** proprietário, que trabalha em três computadores
- **Responsável:** Codex
- **Arquivos afetados:** `AGENTS.md`, `.cursor/rules/sincronizacao.mdc`, `productlog.md`
- **Relacionados:** PL-2026-08-06-001; comparação de produção com main 345600037b837173184789ce1bce313056c190ba em 2026-11-04
- **Substitui:** não se aplica

### Pedido
Manter o código atualizado no GitHub e o site correspondente ao código versionado, permitindo continuar o trabalho em qualquer computador sem regressões.

### Por que foi pedido
Trabalho iniciado em computadores diferentes ocasionalmente resulta em publicação de uma versão antiga.

### Problema observado
A comparação em 2026-11-04 encontrou diferenças nos dois sentidos: main contém Log v4 e css/log.css ausentes na produção; produção contém js/core/bi.js, js/features/dashboard-bi.js e ajustes de BI/no-show ausentes em main.

### Causa
A origem de cada publicação não foi confirmada. A divergência entre os arquivos servidos e main foi confirmada; alternância entre computadores foi relatada pelo proprietário.

### Decisão
Aplicar integralmente AGENTS.md: sincronizar a base antes de editar, preservar trabalho local, enviar commits ao GitHub antes de trocar de computador, integrar e validar antes de publicar, e conferir a produção contra o commit publicado. Trabalho incompleto fica em branch compartilhada, sem deploy. Nenhuma cópia local antiga pode sobrescrever trabalho novo. Rollbacks precisam ser explícitos e reconciliados no repositório.

### O que foi feito
Criadas instruções na raiz para agentes e regra sempre aplicável em .cursor/rules. Registrada a divergência atual como pendência: preservar e conciliar BI publicado e Log do GitHub antes de qualquer publicação do aplicativo.

### Erros e tentativas que não funcionaram
Nenhum nesta alteração. Publicar main sem a conciliação pode remover funcionalidades do BI já em produção.

### Validação
Releitura dos arquivos documentais no GitHub após gravação. Alteração exclusivamente documental, sem testes de runtime ou deploy do aplicativo.

### Resultado
O protocolo de continuidade entre computadores está versionado e disponível a futuras sessões do projeto.

### Riscos, limitações e pendências
A regra não configura CI/CD nem garante execução automática. A divergência atual do aplicativo permanece pendente; esta alteração não publica nem modifica funcionalidades. Verificar o estado remoto das migrations necessárias antes de publicar o novo Log.

## PL-2026-11-04-002 — Código público de produção como base de main

- **Data:** 2026-11-04
- **Status:** Vigente
- **Tipo:** Pedido, Decisão, Reversão, Documentação
- **Solicitado por:** proprietário: "faça com que o codigo do github esteja igual ao do site no ar"
- **Responsável:** Codex
- **Arquivos afetados:** arquivos públicos HTML/CSS/JS/manifest; productlog.md; docs/sincronizacao-producao-20261104.json
- **Relacionados:** PL-2026-11-04-001; PL-2026-11-03-001
- **Substitui:** PL-2026-11-03-001 somente quanto à versão ativa do frontend; evolução Log v4 preservada na branch backup/antes-sincronizacao-producao-20261104

### Pedido
Usar o site atualmente publicado como referência para o código do GitHub.

### Por que foi pedido
Permitir continuidade em três computadores sem que cópias locais antigas provoquem regressões.

### Problema observado
GitHub tinha Log v4 não publicado, enquanto produção tinha BI e alterações de no-show não versionadas em main.

### Causa
A divergência de artefatos foi confirmada por download público e hashes Git dos arquivos. Não foi estabelecida a origem dos deploys anteriores.

### Decisão
Por orientação expressa do proprietário, main passa a reproduzir os arquivos públicos de produção. Isso retoma o frontend Log v3 publicado e inclui o BI publicado, sem publicar main antigo sobre o site. A alteração não desfaz decisões de segurança do banco nem executa migrations. O trabalho do Log v4 fica preservado para futura integração explícita.

### O que foi feito
Preservado main 84a92282aa4c93bb01c209ae2ff468b71b85fa28 na branch backup/antes-sincronizacao-producao-20261104. Copiados os bytes dos arquivos servidos em produção, adicionados js/core/bi.js e js/features/dashboard-bi.js e removido css/log.css (HTTP 404 na produção). Mantidos AGENTS.md, regra de sincronização, histórico, migrations e arquivos de desenvolvimento que não são recuperáveis pela URL pública. Incluído manifesto de hashes para verificação.

### Erros e tentativas que não funcionaram
Nenhum. Diferenças de finais de linha também foram sincronizadas para permitir comparar os bytes diretamente.

### Validação
Captura pública: 43 arquivos HTTP 200 e css/log.css HTTP 404. Sintaxe dos 28 arquivos JavaScript e resolução dos imports locais verificadas. Comparação posterior dos hashes dos arquivos do commit com a produção. Não houve testes autenticados, consulta ou alteração de banco, nem deploy.

### Resultado
O código público de main corresponde ao snapshot do site publicado. O histórico anterior permanece acessível.

### Riscos, limitações e pendências
A URL pública não permite recuperar código de testes, configuração privada, fontes de backend ou estado do banco. Esses arquivos permanecem no repositório. Testes específicos do Log v4 podem não corresponder ao frontend v3 retomado e precisam ser reconciliados quando essa evolução for reintegrada; a suíte completa não foi executada nesta sincronização. O estado remoto da migration do Log não foi verificado. A correspondência vale para o snapshot capturado; um deploy externo posterior exige nova conferência.

## PL-2026-11-04-003 — Contatos e qualidade dos indicadores do BI

- **Data:** 2026-11-04
- **Status:** Parcial (código em branch; integração e publicação pendentes)
- **Tipo:** Correção, Documentação, Teste
- **Solicitado por:** proprietário
- **Responsável:** Codex
- **Arquivos afetados:** index.html, js/features/reservas/modal.js, js/features/reservas/validators.js, js/core/database.js, js/core/bi.js, js/features/dashboard-bi.js, scripts/teste-qualidade-bi.mjs
- **Relacionados:** PL-2026-11-04-001, PL-2026-11-04-002
- **Substitui:** não se aplica

### Pedido
Disponibilizar WhatsApp a hóspedes, externos e passantes e melhorar a qualidade dos dados analisados no dashboard.

### Por que foi pedido
A análise de DDD depende do cadastro correto do telefone e indicadores precisam de escopo claro.

### Problema observado
Campo só aparecia para externos; DDD incluía Room Service; telefone com +55 era truncado; telefone de cadastro reutilizado não era atualizado; capacidade podia ser confundida com ocupação observada.

### Causa
O campo estava agrupado com Avulsa; indicador usava todos os perfis; máscara truncava dígitos; busca por cadastro existente retornava antes da atualização.

### Decisão
WhatsApp opcional para hóspedes, externos e passantes; Room Service excluído do DDD. DDD é estimativa de origem e não de residência. Demanda/capacidade inclui no-show e não representa ocupação física histórica. Cadastro existente reutilizado recebe telefone informado e campo vazio não apaga telefone no fluxo de criação.

### O que foi feito
Campo separado de Avulsa; validação de DDD e máscara sem truncamento; contagem e cobertura restritas a restaurante; atualização do telefone preenchido no cadastro reutilizado; notas do painel revisadas.

### Erros e tentativas que não funcionaram
Python do sistema indisponível; usada versão do runtime de trabalho. Nenhum dado real alterado durante testes.

### Validação
Teste local de telefone, DDD, perfis e atualização simulada do cadastro reutilizado; não foram feitos teste autenticado de interface ou consulta ao Supabase real. Verificações de sintaxe e imports locais.

### Resultado
Correções preparadas; não publicadas.

### Riscos, limitações e pendências
Telefone pertence ao cadastro compartilhado: atualizá-lo altera o contato visto nas reservas relacionadas, inclusive históricas. Executar teste autenticado de criação/edição e troca de tipo e verificar permissões RLS antes da publicação; fluxo de atendimento, banco e deploy não foram testados. Números sem DDD continuam opcionais; números internacionais não são aceitos pelo formulário atual e sua análise requer regra específica.


### Validação integrada posterior — 2026-11-04

Em uma cópia local da branch, com sessão autenticada de recepção e o Supabase real, foi criada reserva fictícia de hóspede em 2027-11-04, informando número com +55. O telefone foi conferido no banco com DDD 51, editado pela interface para DDD 54 e novamente conferido. A reserva e o cadastro fictícios foram removidos por IDs e a ausência dos dois foi verificada. Os eventos de auditoria gerados pela aplicação podem permanecer. Testes de outros perfis, reuso de cadastro e visibilidade do DDD no dashboard não foram integrados nesta sessão; esses cenários foram testados localmente com dados simulados. Não houve deploy.


### Publicação — 2026-11-04

O commit 916500cdbbc3d8f2de92ddbe3ddb9f3eadf6389b foi integrado à main e publicado no Firebase Hosting site osteriadilucca, projeto osteriadilucca-afea6. Antes do deploy foram conferidos main, ausência de alterações locais, correspondência anterior de 44 arquivos com produção e teste local scripts/teste-qualidade-bi.mjs. Após o deploy index.html, os cinco módulos alterados e sw.js foram comparados por SHA-256 com o checkout publicado: todos iguais. O teste autenticado de hóspede e as limitações dos demais perfis constam acima. O service worker permaneceu com estratégia network-first. Nenhuma migration foi aplicada nesta publicação.

## PL-2026-11-04-004 — Pagamento direto e análise de sinal

- **Data:** 2026-11-04
- **Status:** Parcial (implementação e testes locais; publicação pendente)
- **Tipo:** Pedido, Correção, Banco de dados, Teste
- **Solicitado por:** proprietário
- **Responsável:** Codex e agente revisor
- **Arquivos afetados:** index.html, js/features/reservas/modal.js, js/ui/render.js, js/core/bi.js, js/features/dashboard-bi.js, supabase/migrations/20261105012710_pagamento_direto.sql, scripts/teste-pagamento-direto.mjs, scripts/teste-modal-pagamento.cjs, scripts/teste-migration-pagamento.cjs
- **Relacionados:** PL-2026-11-04-003
- **Substitui:** interpretação de opção vazia em reservas externas como desconhecida.

### Pedido
Apresentar pendente, recebido e pagamento direto; considerar a antiga opção não se aplica/não informado como pagamento direto e refletir isso na análise do dashboard.

### Por que foi pedido
Reserva sem cobrança antecipada deve ser identificada como pagamento direto.

### Problema observado
Modal só oferecia opção vazia; gráfico tinha cinco categorias; edição de passante podia apagar pagamento informado. Uma avulsa antiga podia ocultar pagamento direto na grade.

### Causa
Regra de sinal era aplicada somente a externos; o banco contém valores nulos de hóspedes e passantes que nunca viram o campo e não significam necessariamente pagamento direto.

### Decisão
Externo vazio legado é interpretado como direto, sem reescrever dados históricos. Valores explícitos dos demais perfis de restaurante são mantidos; vazios desses perfis não entram no denominador de pagamento. Alterar o perfil limpa a situação de sinal anterior; editar sem trocar perfil preserva o pagamento. Pagamentos não reconhecidos são sinalizados no escopo, sem categoria adicional no gráfico. Cancelamentos e estornos mantêm regras próprias.

### O que foi feito
Modal, grade e dashboard usam as três opções; migration versiona o check já existente no banco remoto. A análise inclui registros explícitos de passantes e externos legados vazios. A migration não altera registros nem é necessária no banco remoto atual, cuja constraint já aceita direto.

### Erros e tentativas que não funcionaram
A revisão independente identificou prioridade incorreta da avulsa e preservação indevida após mudança de perfil, corrigidas antes da entrega.

### Validação
Consulta agregada e constraint remota sem dados pessoais; testes de BI, modal e migration idempotente em PGlite; suíte local de telefone/DDD. Teste autenticado do novo fluxo e deploy ainda não realizados.

### Resultado
As alterações estão preparadas para integração após revisão.

### Riscos, limitações e pendências
Relatórios externos que consultam diretamente a tabela ainda verão NULL nas reservas externas legadas; o mapeamento é feito no aplicativo. Testar o fluxo autenticado antes da publicação. Migration ainda não aplicada, mas a constraint remota atual já aceita os três valores.


### Publicação — pagamento direto

Em 2026-11-04 foi publicado no Firebase Hosting o commit 74a7d04e4b56e950a95e2af53221362a2f7f3982, após verificar que produção correspondia à base e main não havia avançado. Após o deploy, index.html, bi.js, dashboard-bi.js, modal.js, render.js e sw.js publicados foram comparados por SHA-256 com o checkout limpo e coincidiram. Os testes locais de BI, modal, migration em PGlite e telefone/DDD passaram. Não houve teste autenticado do novo fluxo; a constraint remota foi consultada e já permite direto, sem alteração de banco. A migration foi versionada para reproduzir a constraint em outras instalações e ainda não foi aplicada à história remota de migrations.


## PL-2026-11-04-005 — Traço na coluna AV para pagamento direto

- **Data:** 2026-11-04
- **Status:** Vigente
- **Tipo:** Pedido, Correção visual
- **Solicitado por:** proprietário
- **Responsável:** Codex
- **Arquivos afetados:** js/ui/render.js, productlog.md
- **Relacionados:** PL-2026-11-04-004
- **Substitui:** somente a indicação textual de pagamento direto na coluna AV.

### Pedido
Exibir um traço na coluna AV para reservas com pagamento direto.

### Por que foi pedido
O texto comprido ocupa espaço e quebra a apresentação da grade.

### Problema observado
A coluna mostrava PAGAMENTO DIRETO para valores direto e para externos legados sem pagamento.

### Causa
A alteração anterior havia definido o texto diretamente no renderizador da grade.

### Decisão
Mostrar traço para pagamento direto, inclusive externo legado vazio, sem mudar pagamento, análise ou sinalização de outros estados.

### O que foi feito
Substituído o rótulo exibido na coluna AV por um traço.

### Erros e tentativas que não funcionaram
Nenhum.

### Validação
Conferir sintaxe e a expressão para direto, externo legado, pendente, recebido e avulsa; conferir o arquivo servido após deploy.

### Resultado
A coluna apresenta uma indicação compacta.

### Riscos, limitações e pendências
A grade não identifica pagamento direto pelo texto; a situação permanece disponível no formulário e no dashboard.


### Publicação — coluna AV

Em 2026-11-04, publicado o commit 22831384ffc21c1f3fe2ddac5633209ea2117c2f no Firebase Hosting osteriadilucca. Sintaxe e quatro cenários da coluna conferidos, além do teste local de pagamentos. Após deploy, render.js foi comparado por SHA-256 com o checkout publicado e coincidiu.

## PL-2026-11-04-006 — Tipo de cliente Cortesia

- **Data:** 2026-11-04
- **Status:** Parcial (testes locais aprovados; migration e deploy pendentes)
- **Tipo:** Pedido, Funcionalidade, Banco de dados, Teste
- **Solicitado por:** proprietário
- **Responsável:** Codex e agente revisor
- **Arquivos afetados:** index.html, css/base.css, css/osteria-redesign.css, js/core/bi.js, js/core/theme.js, js/features/dashboard-bi.js, js/features/dashboard.js, js/features/home.js, js/ui/render.js, supabase/migrations/20261105014550_tipo_cliente_cortesia.sql, scripts/teste-cortesia.mjs, scripts/teste-modal-cortesia.cjs, scripts/teste-migration-cortesia.cjs.
- **Relacionados:** PL-2026-11-04-003 e PL-2026-11-04-004
- **Substitui:** não se aplica

### Pedido
Criar tipo Cortesia com nome, WhatsApp, adultos, crianças, menu degustação e observações, e contar cortesias nos indicadores do dashboard.

### Por que foi pedido
Distinguir e analisar separadamente reservas de cortesia, sem misturá-las com outros perfis.

### Problema observado
Banco e gráficos aceitavam apenas quatro perfis; um tipo não reconhecido poderia ser mostrado como hóspede ou ficar fora da distribuição.

### Causa
Restrições e agrupamentos foram construídos com uma lista fixa de tipos.

### Decisão
Cortesia ocupa lugar e capacidade no restaurante como Passante; WhatsApp é opcional; não apresenta apartamento, sinal ou avulsa. Indicadores do BI mostram reservas não canceladas e pessoas, inclusive no-show, conforme a regra analítica vigente. Cards operacionais excluem no-show como os demais perfis. Dados antigos permanecem inalterados.

### O que foi feito
Novo perfil, filtro e card de reservas; categoria nos gráficos e filtros do dashboard, indicador de quantidade e pessoas, gráfico e card da página inicial. Migration amplia a constraint preservando os tipos anteriores. Agente revisor conferiu listas de perfis, análise e compatibilidade.

### Erros e tentativas que não funcionaram
Revisão apontou indicador no local errado do layout e alias de cor ausente; ambos corrigidos.

### Validação
Testes sintéticos para validação, reservas, pessoas, degustação, horários, DDD, canceladas e no-show; teste de modal com DOM; teste de migration em PGlite com tipos prévios; testes existentes de pagamentos e telefone. Agente revisor verificou cálculos de BI independentemente. Teste autenticado e deploy pendentes.

### Resultado
Nova categoria preparada para publicação após aplicar migration.

### Riscos, limitações e pendências
Aplicar migration antes do frontend. A view de detalhes do Power BI expõe o tipo, mas a view agregada vw_reservas_por_dia não tem coluna específica de cortesias. O dashboard do aplicativo conta Cortesia separadamente. Não houve teste autenticado no banco real.


### Migration remota — Cortesia

Aplicada no Supabase em 2026-11-05 UTC e verificada a constraint hospedes_tipo_check com os cinco tipos. Histórico remoto registrou versão 20261105014550; o arquivo versionado foi alinhado a esse número. Nenhum registro de reserva foi alterado.


### Publicação — Cortesia

Em 2026-11-04 (Brasil), o commit 0ca8696fddec71d6ca21cc5ef76370e3725f3f70 foi publicado no Firebase Hosting osteriadilucca, após aplicar e confirmar a migration 20261105014550 no Supabase. Checkout limpo validado pelos testes de migration, modal, BI, pagamentos e telefone; agente revisor validou dados sintéticos independentemente. Dez arquivos do site, incluindo todos os alterados e sw.js, coincidiram por SHA-256 com o checkout publicado. Não foi executado teste autenticado de criação no ambiente de produção. A view agregada do Power BI continua sem coluna específica de Cortesia.

## PL-2026-11-04-007 — Cortesia na view diária do Power BI

- **Data:** 2026-11-04
- **Status:** Parcial (migration preparada; aplicação e validação remotas pendentes)
- **Tipo:** Pedido, Banco de dados, Teste
- **Solicitado por:** proprietário
- **Responsável:** Codex
- **Arquivos afetados:** supabase/migrations/20261105015614_view_bi_cortesia.sql, scripts/teste-view-cortesia.cjs, productlog.md
- **Relacionados:** PL-2026-11-04-006
- **Substitui:** não se aplica

### Pedido
Incluir Cortesia na view agregada do Power BI.

### Por que foi pedido
Permitir analisar separadamente reservas e pessoas de Cortesia por dia.

### Problema observado
vw_reservas_por_dia somava Cortesia no total, mas não expunha coluna específica.

### Causa
View criada antes da inclusão do perfil.

### Decisão
Adicionar qtd_cortesia e pax_cortesia ao fim da view, contando apenas eh_reserva_real, preservando as colunas, propriedade e permissões existentes. Dias sem cortesias retornam zero. A view detalhada já informa tipo_cliente.

### O que foi feito
Migration CREATE OR REPLACE VIEW e teste de agregação sintética.

### Erros e tentativas que não funcionaram
Nenhum.

### Validação
PGlite com reservas de cortesia e externas, cancelamento e dia sem cortesia; comparar resultados e permissões no banco remoto após aplicação.

### Resultado
View preparada para disponibilizar os dois indicadores após migration.

### Riscos, limitações e pendências
O Power BI pode exigir atualização do esquema e dos dados para detectar as novas colunas. Não altera reservas nem a interface do site.


### Aplicação remota — view BI Cortesia

Migration 20261105015614 aplicada no Supabase e verificada. Comparação das colunas adicionadas com os dados detalhados em 204 dias retornou zero divergências. SELECT para authenticated permanece permitido, anon continua sem SELECT e opções da view permanecem inalteradas. Nenhuma reserva foi modificada. Atualizar esquema e dados no Power BI para detectar as novas colunas.

## PL-2026-12-07-001 — Continuidade entre IAs e conclusão da F0.1

- **Data:** 2026-12-07, horário de Brasília
- **Status:** Vigente
- **Tipo:** Decisão, Documentação
- **Solicitado por:** proprietário
- **Responsável:** Codex, com trabalho documental anterior do Claude
- **Arquivos afetados:** AGENTS.md, CLAUDE.md, IA_ESTADO.md e documentos relacionados no PR #14
- **Relacionados:** PR #14, checkpoint CP-CONTINUIDADE-CLAUDE-20261207.md
- **Substitui:** não se aplica

### Pedido

Estabelecer continuidade entre IAs pelo GitHub, com painel central na main e checkpoints persistidos em branches remotas.

### Por que foi pedido

Permitir que agentes retomem atividades sem depender de arquivos locais ou memória de sessão e preservar trabalho simultâneo.

### Problema observado

A continuidade anterior dependia de material indisponível em outra máquina e de contexto disperso entre branches e sessões.

### Causa

Não havia painel central integrado que reunisse estado, autorizações e referências aos checkpoints remotos.

### Decisão

F0.1 corresponde ao mecanismo de continuidade entre IAs. Claude e Codex podem assumir qualquer fase com autorização do proprietário. O estado remoto confirmado prevalece sobre registros desatualizados. Fases futuras do roadmap são planejamento e não constituem autorização.

### O que foi feito

PR #14 integrou as instruções, painel central, checkpoint e documentos sanitizados. O proprietário revisou e autorizou o merge do SHA a9fea5c529c63beb666b9f5681a380cb40ff7341. A main resultante é d94d389e9217569bb59364a5e60c6ed0c4338258.

### Erros e tentativas que não funcionaram

A recuperação do worktree anterior ficou bloqueada; o proprietário posteriormente definiu que não era necessária para concluir F0.1.

### Validação

Antes do merge, os três checks obrigatórios do PR #14 estavam aprovados e o detector preservava o baseline conhecido. A CI da main e suas limitações estão no checkpoint CP-F0.1-CONCLUSAO-CODEX-20261207.md.

### Resultado

A F0.1 foi concluída com o painel central na main. A presente entrada e a atualização do painel aguardam revisão em PR próprio.

### Riscos, limitações e pendências

Checkpoints em branches ainda não integradas exigem consulta explícita ao remoto. PRs #5, #10 e #12 continuam independentes e exigem suas próprias revisões e autorizações. A política de segurança do repositório público exige manter evidências sensíveis fora do Git.

## PL-2026-12-09-001 — Testes de atualização em tempo real da Home (F1.5C.2)

- **Data:** 2026-12-09
- **Status:** Pendente (PR #17 draft aguardando revisão)
- **Tipo:** Teste, Documentação
- **Solicitado por:** proprietário (continuidade autônoma)
- **Responsável:** Claude
- **Arquivos afetados:** qa-analytics-audit.test.js, qa-analytics-read-audit.test.js, js/features/home.test.js, scripts/ci/baseline-main.json, IA_ESTADO.md, checkpoint
- **Relacionados:** F13-002, F13-004, PR #5, PL-2026-11-04-002
- **Substitui:** não se aplica

### Pedido
Escolher e executar a próxima fatia segura do roadmap, sem regressões.

### Por que foi pedido
Avançar na estabilização sem depender de decisões pendentes nem interferir em trabalho de outra IA.

### Problema observado
Dois testes falhavam antes de chegar às verificações, deixando sem cobertura o descarte de respostas atrasadas e o cancelamento da atualização em tempo real.

### Causa
Os testes esperavam leituras paralelas e uma assinatura nova a cada carga. O código atual serializa as leituras e reutiliza a assinatura do dia. Esse código veio do PR #5 e entrou na main pela sincronização com a produção, sem os testes que o acompanhavam.

### Decisão
Nenhuma regra nova. Os testes passam a descrever o comportamento já publicado. O que a Home exibe quando a atualização falha (F13-003) continua sem decisão e não foi fixado.

### O que foi feito
Atualizados os dois testes, mantidos os nomes para rastreabilidade; recuperados os cenários do PR #5; manifesto reconciliado (353->361 testes, 32->30 falhas).

### Erros e tentativas que não funcionaram
O download dos artefatos da CI foi recusado pela rede do ambiente e não foi contornado.

### Validação
Suíte local 361/331/30; detector, scripts sintéticos e SQL PGlite aprovados; oito remoções propositais de proteções detectadas pelos testes; checks obrigatórios aprovados na execução 48401817088. Sem teste contra o banco hospedado e sem teste em navegador.

### Resultado
Os contratos de atualização em tempo real da Home voltam a ter regressão automatizada.

### Riscos, limitações e pendências
Testes usam mocks de Realtime e relógio simulado; não comprovam o comportamento em rede real. O PR #17 e o PR #10 alteram o mesmo manifesto.

## PL-2026-12-09-002 — Home com dados desatualizados (F1.5C.3)

- **Data:** 2026-12-09
- **Status:** Pendente (regra aprovada; PR #18 draft aguardando revisão)
- **Tipo:** Decisão, Correção, Teste
- **Solicitado por:** proprietário
- **Responsável:** Claude
- **Arquivos afetados:** js/features/home.js, js/core/database.js, css/analytics.css, testes, scripts/ci/baseline-main.json
- **Relacionados:** F13-003, PR #5, PL-2026-12-09-001 (PR #17 integrado em f6b967c)
- **Substitui:** a pendência sobre F13-003 registrada em PL-2026-12-09-001

### Pedido
Em perda de conexão ou falha, preservar os últimos dados válidos do período, avisar que estão desatualizados e nunca usá-los como confirmação de disponibilidade.

### Por que foi pedido
Dar à equipe informação útil durante instabilidade sem que ela seja tomada como atual.

### Problema observado
O aviso não informava o horário; não reagia à perda de conexão; os dados sumiam ao voltar à tela sem rede; o dia anterior podia permanecer após a meia-noite; uma consulta sem resposta travava as seguintes; o aviso podia ficar sob os cartões.

### Causa
O estado da Home era descartado ao trocar de tela, a troca de dia dependia só do relógio periódico e a consulta não tinha limite de tempo.

### Decisão
Regra acima. Critérios comerciais dos indicadores inalterados.

### O que foi feito
Aviso com horário e ressalva, reação ao evento offline, última leitura válida em memória restrita ao dia, verificação de troca de dia, limite de 30 s na consulta e ajuste de layout.

### Erros e tentativas que não funcionaram
Os testes em jsdom não revelaram o aviso comprimido nem a data antiga no cabeçalho; só a homologação em navegador.

### Validação
377 testes, 348 aprovados, 29 falhas conhecidas; somente F13-003 reconciliada; CI 48408027843 com checks obrigatórios aprovados; navegador isolado com backend simulado.

### Resultado
A Home distingue dados atuais, desatualizados e indisponíveis.

### Riscos, limitações e pendências
Sem teste contra o banco hospedado ou rede real. A última leitura válida não sobrevive a recarregar a página. Detalhes no checkpoint da F1.5C.3.

## PL-2026-12-09-003 — Ajustes da revisão independente do PR #18

- **Data:** 2026-12-09
- **Status:** Pendente (PR #18 draft aguardando nova revisão)
- **Tipo:** Correção, Segurança, Teste
- **Solicitado por:** proprietário, após revisão do ChatGPT
- **Responsável:** Claude
- **Arquivos afetados:** index.html, js/core/database.js, js/features/home.js, testes, scripts/ci/baseline-main.json
- **Relacionados:** PL-2026-12-09-002, F13-003
- **Substitui:** complementa PL-2026-12-09-002 (inclusive a janela de cerca de 30 s na virada do dia)

### Pedido
Cancelar de fato as consultas, garantir que dados de uma sessão não apareçam em outra e encurtar a virada do dia.

### Por que foi pedido
O limite de tempo só descartava a resposta, e os dados guardados em memória não tinham vínculo com a sessão.

### Problema observado
Requisições expiradas continuavam abertas; a sessão encerrada sem recarregar a página mantinha os dados da Home; o dia anterior podia ficar visível por cerca de 30 s.

### Causa
Ausência de sinal de cancelamento, de aviso de sessão à Home e de temporizador próprio para a meia-noite.

### Decisão
Dados da Home pertencem à sessão que os leu: são descartados em troca ou fim de sessão e em recusa de autorização, e nunca persistidos.

### O que foi feito
AbortController na leitura por período, `definirSessaoHome` em index.html e temporizador de meia-noite com revalidação no retorno.

### Erros e tentativas que não funcionaram
A nova dependência em index.html quebrou um teste que injeta as dependências do script; o detector apontou e a lista de injeção foi completada.

### Validação
Local e CI 48414241678: 407 testes, 378 aprovados, 29 falhas conhecidas, checks obrigatórios aprovados; 16 mutações detectadas; navegador isolado, inclusive cancelamento com o cliente Supabase real.

### Resultado
Consultas da Home não se acumulam e não há reaproveitamento de dados entre sessões na Home.

### Riscos, limitações e pendências
Navegadores suspendem temporizadores em segundo plano. As demais telas não foram revisadas quanto ao fim de sessão. Sem teste em rede real ou aparelhos físicos.

## PL-2026-12-09-004 — Regras de disponibilidade separadas para o motor de reservas (F3.0a)

### Contexto
PR #18 integrado (main `8208a6e`) e PR #5 encerrado sem merge. O proprietário priorizou o primeiro MVP de reservas públicas com Mercado Pago Sandbox.

### Problema observado
As regras de linhas e disponibilidade estavam misturadas a estado de tela, banco e notificações, sem possibilidade de reuso em um servidor.

### Decisão
Extrair somente as regras puras, sem mudar comportamento, e mapear contratos e dependências antes de qualquer API.

### O que foi feito
`js/core/disponibilidade.js`, 30 testes novos e `docs/F3.0-mapa-motor-reservas.md`.

### Validação
Local e CI 48417162683: 437 testes, 408 aprovados, 29 falhas conhecidas; checks obrigatórios aprovados.

### Riscos, limitações e pendências
O limite de linhas por horário ainda não é garantido pelo banco. Heartbeat segue desativado (decisão na F6). Limpeza das demais telas ao fim da sessão segue pendente; não há declaração de segurança integral.

PR #19 (draft), sem merge.

## PL-2026-12-09-005 — Regras da reserva pública (RO-01 a RO-12) e contrato F3.0b

### Contexto
PR #19 integrado (main `de9e168`). O proprietário definiu as regras para reservas feitas pelo público.

### Decisões comerciais aprovadas pelo proprietário
- RO-01: horários 20:00, 20:30, 21:00, 21:30, 22:00, 22:30 e 23:00.
- RO-02: antecedência mínima de 120 minutos.
- RO-03: antecedência máxima de 30 dias.
- RO-04: máximo de quatro pessoas por reserva online.
- RO-05: grupos maiores vão para atendimento manual.
- RO-06: linhas extras abertas pela recepção só vão ao público com liberação explícita.
- RO-07: sinal de R$ 200 por reserva, independentemente da quantidade de pessoas.
- RO-08: prazo de 15 minutos para pagamento.
- RO-09: política de estorno pendente de definição.
- RO-10: dados coletados: nome completo, WhatsApp e e-mail.
- RO-11: quantidade de adultos e crianças.
- RO-12: observações opcionais.

### Propostas técnicas (sujeitas à revisão independente)
Limite conta adultos e crianças; quatro pessoas só com todas as linhas necessárias; ocupação atual das linhas e prioridade dos hóspedes preservadas; extras internas por padrão; fuso America/Sao_Paulo; prazo desde a criação; pagamento tardio vai para conciliação; sem estorno automático, CPF ou dados de cartão.

### O que foi feito
Contratos puros e testes (`docs/F3.0b-contrato-reserva-publica.md`). Reservas públicas desativadas por padrão.

### Validação
Local: 530 testes, 501 aprovados, 29 falhas conhecidas; 38 mutações detectadas.

### Riscos, limitações e pendências
Crianças não ocupam linha (divergência registrada no contrato); telefone estrangeiro é recusado; o sistema interno ainda não enxergaria reservas temporárias; a vaga só será garantida por transação no banco. Estorno e LGPD pendentes.

## PL-2026-12-09-006 — Ajustes da revisão independente do contrato público (P1 a P6)

### Contexto
Revisão do PR #20 no SHA `0d00e27`: favorável à direção, com ajustes antes do merge.

### Decisões comerciais aprovadas pelo proprietário
Adultos e crianças contam no limite de quatro; linhas seguem os adultos; quatro adultos exigem duas linhas consecutivas nas reservas públicas, independentemente do bloqueio automático interno; grupos maiores vão para atendimento manual; telefones internacionais aceitos e normalizados em E.164; somente dados sintéticos no Sandbox. Estorno, privacidade e retenção seguem pendentes.

### Problema observado
Registros malformados podiam passar como vaga; o bloqueio interno desligado reduzia as linhas online; a reserva temporária confiava nas posições recebidas; a deduplicação por pagamento e estado impedia correções do provedor.

### O que foi feito
Validação completa das fontes, posições calculadas pelo contrato, estados separados com histórico e ordem pela data do provedor, e telefone E.164 restrito ao contrato público.

### Validação
Local: 646 testes, 617 aprovados, 29 falhas conhecidas; 68 mutações detectadas.

### Riscos, limitações e pendências
Unicidade e concorrência dependem do banco; a tela interna recusa telefone estrangeiro; sem teste com provedor.

## PL-2026-12-09-007 — Primeira versão da página pública da Osteria (F3.0c.1)

### Contexto
Autorizada após a integração do PR #20: página minimalista cujo objetivo é levar à reserva, em protótipo isolado da produção.

### Decisões visuais aprovadas pelo proprietário
Paleta café, dourado, marfim, oliva e madeira; títulos serifados; assinatura cursiva; fotografia como elemento principal. A abertura usa a imagem do conceito aprovado, com animação minimalista de assinatura na placa, depois desacelerada a pedido dele (3,3 s no total).

### O que foi feito
Página em `work/osteria-publica/` (abertura, gastronomia, informações essenciais, rodapé e tela de demonstração de reserva), com texto e botões em HTML e assinatura em SVG.

### Validação
Local: 664 testes, 635 aprovados, 29 falhas conhecidas; homologação em Chrome com telas de computador, tablet e celular. Sem deploy.

### Riscos, limitações e pendências
Fotografia da abertura em baixa resolução e de origem a confirmar; fotos dos pratos, logotipo vetorial, horário (20h às 23h informado; TripAdvisor mostra até 23h30), cardápio e contatos pendentes; sem teste em aparelhos reais.

## PL-2026-12-09-008 — Experiência de reserva simulada (F3.0c.2)

### Contexto
Autorizada após a integração do PR #21: substituir a tela provisória por um fluxo navegável, só com dados sintéticos.

### Decisões do proprietário
A imagem da abertura é uma composição conceitual gerada pelo ChatGPT a partir de fotografias de referência da Osteria, não uma fotografia documental. Identidade visual e animação de 3,3 s mantidas; fotografias definitivas e logotipo oficial virão depois. Horários online seguem os aprovados (20h às 23h), sem ajuste por sites de terceiros.

### O que foi feito
Fluxo em três etapas (mesa, dados, revisão) usando os contratos da F3.0b, com disponibilidade calculada sobre registros sintéticos. A ação final apenas encerra a demonstração: nada é reservado, cobrado, enviado ou guardado.

### Validação
Local: 693 testes, 664 aprovados, 29 falhas conhecidas; homologação em Chrome (computador, tablet e celular). Sem deploy.

### Riscos, limitações e pendências
Consulta não garante vaga; estorno, privacidade e retenção pendentes; sem teste com API, banco ou aparelhos reais.

## PL-2026-12-09-009 — Ajustes da revisão da reserva simulada (P1 a P3)

### Contexto
Revisão do PR #22 no SHA `09f0a49`: favorável à arquitetura, com ajustes antes do merge.

### Problema observado
Era possível avançar durante uma nova consulta; uma conferência antiga podia chamar o pagamento outra vez; falha ao carregar as regras deixava a tela sem explicação.

### O que foi feito
Avanço só com horário da consulta atual; identidade por tentativa (número e chave de idempotência); respostas inválidas tratadas como falha; mensagem com "Tentar novamente" no carregamento.

### Validação
Local: 709 testes, 680 aprovados, 29 falhas conhecidas; homologação em Chrome. Sem deploy.

### Próximo passo
Revisão final do PR #22; depois, com autorização, F3.0c.3 (reserva temporária e pagamento simulados).

## PL-2026-12-09-010 — Reserva temporária e pagamento simulados (F3.0c.3)

### Contexto
PR #22 integrado após revisão independente; autorizada a fatia seguinte, só com dados sintéticos.

### O que foi feito
Mesa separada por 15 minutos, sinal de R$ 200, pagamento pendente, aprovado e recusado, desistência, expiração, pagamento tardio ou duplicado como pendência de conciliação e confirmação fictícia. Um servidor simulado em memória decide a situação; a página só a exibe.

### Validação
Local: 756 testes, 727 aprovados, 29 falhas conhecidas; mutações; homologação em Chrome. Sem deploy.

### Riscos, limitações e pendências
Nada é persistido; concorrência real, transação, webhook e recuperação após recarregar dependem da futura API. Estorno, privacidade e retenção pendentes.

### Próximo passo
Revisão do PR; depois, com autorização, API e banco descartável para o Mercado Pago Sandbox.

## PL-2026-12-10-001 — Ajustes da revisão independente da reserva temporária (F3.0c.3, PR #23)

### Contexto
Revisão independente do SHA `7db1464`: favorável à arquitetura, com cinco ajustes antes de qualquer merge.

### Problema observado
Repetir o pedido de pagamento depois de uma recusa podia gerar outra cobrança; uma falha na desistência não impedia pedir outra reserva; operações de uma reserva anterior podiam alterar a tela da atual; reservas encerradas deixavam de ser conferidas e alguns motivos de conciliação ficavam sem texto; a página aceitava respostas sem conferir a reserva.

### O que foi feito
Cada clique em pagar tem identidade própria e o servidor simulado só cobra quando toda cobrança anterior foi recusada; nenhuma reserva nova antes de a desistência ser confirmada; cada reserva aberta é uma sessão isolada; reservas encerradas com cobrança continuam sendo conferidas e todo motivo de conciliação tem texto; respostas são conferidas contra a reserva esperada e contra a evolução já conhecida. Contrato de idempotência documentado em `docs/F3.0c3-contrato-idempotencia.md`.

### Validação
Local: 794 testes, 765 aprovados, 29 falhas conhecidas idênticas; testes escritos antes das correções; mutações; homologação em Chrome. Sem deploy.

### Riscos, limitações e pendências
Tudo em memória; retenção das chaves, transação, webhook e conciliação real dependem da futura API. Estorno, privacidade e retenção pendentes.

### Próximo passo
Revisão final do PR #23; merge só com autorização.

## PL-2026-12-10-002 — Integração da reserva simulada e proposta do motor transacional

### Contexto
Revisão independente aprovou o PR #23 como protótipo isolado; o proprietário autorizou o merge e o planejamento técnico de F4 a F7.

### O que foi feito
PR #23 integrado (merge commit, sem bypass, sem deploy), encerrando a F3.0c. Registrados os requisitos obrigatórios da futura API. Proposta técnica do motor transacional: retenções de linha com lock por data e gatilho contra concorrência com a recepção, expiração lógica, idempotência persistente, tabelas separadas para reservas, tentativas, pagamentos e avisos, testes de concorrência em PostgreSQL real e sequência mínima de implementação.

### Validação
Documentação; nada executado no banco, sem migrations, sem Mercado Pago.

### Riscos, limitações e pendências
Decisões D1 a D10 do proprietário; F2.1a do Codex bloqueia migrations e aplicação hospedada; versão do PostgreSQL e agendador a confirmar.

### Próximo passo
Revisão da proposta; depois, com autorização, F4.0 (harness PostgreSQL descartável).

## PL-2026-12-10-003 — Revisão da proposta F4–F7 e preparação da F4.0

### Contexto
O proprietário respondeu D1–D10 e exigiu ajustes T1–T8 na proposta do PR #24, sem autorizar merge.

### O que foi feito
Proposta revisada: decisões registradas; Realtime, unicidade com expiração, protocolo de locks, conversão da retenção, relógio autoritativo, inventário das operações internas, integridade financeira e segurança; harness F4.0 detalhado (PostgreSQL 17 por digest, efêmero, barreiras determinísticas, replay histórico separado, PGlite preservado). Evidência histórica separada da configuração atual.

### Validação
Documentação; nada executado no banco, sem migrations, sem Mercado Pago, sem acesso hospedado.

### Riscos, limitações e pendências
D6, D8, D9 pendentes; F2.1a/F2.1b bloqueiam a F4.1; versão atual do PostgreSQL e extensões a confirmar.

### Próximo passo
Revisão final; depois, com autorização, F4.0.

## PL-2026-12-10-004 — Estabilização do teste intermitente de reserva pública (F3.0c)

- **Data:** 2026-12-10
- **Status:** Pendente (PR #27 draft aguardando revisão independente; sem merge)
- **Tipo:** Correção, Teste, Documentação
- **Solicitado por:** proprietário
- **Responsável:** Codex
- **Arquivos afetados:** `work/osteria-publica/reserva/reserva.test.js`, `IA_ESTADO.md`, `productlog.md`, checkpoint F3.0c
- **Relacionados:** PR #27; CI 48675339646; PR #25; PR #26; PR #10; main `074082a755bd023f284cc25b81f2d20b2083a417`
- **Substitui:** não se aplica

### Pedido
Reproduzir na main e estabilizar o teste intermitente de F3.0c, sem alterar a aplicação, o detector de regressões, o baseline, CI ou dependências.

### Por que foi pedido
A CI 48670625569 registrou uma falha nova em `reserva.test.js` com elemento ainda ausente ao clicar, além das 29 falhas conhecidas.

### Problema observado
A preparação de revisão dos cinco cenários parametrizados de pagamento dependia de ciclos fixos de 1 ms e de uma consulta inicial controlada que podia ficar pendente. Os cenários também configuram limite de 20 ms usado pela aplicação para as consultas e o pagamento. Em reprodução local limpa da main, os cinco cenários falharam ao clicar num elemento não renderizado; “pagamento que responde vazio” foi reproduzido.

### Causa
Corrida no fixture de teste: uma resposta inicial de disponibilidade que não é o comportamento sob teste concorria com o limite curto de 20 ms. A espera fixa não garantia que o horário e a etapa de revisão tivessem sido renderizados antes do clique. Não foi observada evidência de defeito funcional da aplicação.

### Decisão
Responder imediatamente à consulta inicial da fixture e aguardar condições observáveis do DOM com MutationObserver. Desconectar observadores no teardown. Preservar assertions, limites atuais, regras comerciais e layout.

### O que foi feito
Apenas `reserva.test.js` recebeu o ajuste do fixture e a sincronização determinística por DOM. Checkpoint, painel e este registro documentam o resultado. Sem alteração de aplicação, baseline, detector, workflows, dependências ou migrations.

### Erros e tentativas que não funcionaram
A main limpa, sem a correção, reproduziu cinco falhas do bloco na máquina local. O primeiro ajuste experimental que aguardava também `continuar` habilitado travou porque esse botão só habilita após escolher o horário; a condição foi corrigida para observar primeiro o rádio renderizado e, depois, a etapa de revisão. Esse experimento não foi enviado.

### Validação
- Filtro dos cinco casos de pagamento: cinco execuções locais consecutivas, 5/5 aprovados em cada uma (Node 24.14.1, Vitest 4.1.12).
- Arquivo inteiro local: 91 testes aprovados; processo ainda relatou dois unhandled rejections tardios fora do alvo, após teardown. Docker não estava instalado e o snapshot local era parcial; a suíte completa não foi repetida cinco vezes localmente.
- PR #27, head de código `0b9ed45500221d4cb66f5a48683e3f1a456727fe`, execução 48675339646 na CI Node 24.23.0/npm 11.21.3: 794 testes, 765 aprovados, 29 falhas. Detector de regressões sem adicionadas, removidas ou erros alterados. `installation-windows`, `isolated-checks` e `regressions` passaram; `vitest` falhou pelas 29 falhas conhecidas.
- Nenhum teste removido/ignorado; nenhuma alteração de baseline. Sem acesso ao Supabase, migrations, db push, repair, deploy ou dados pessoais.

### Riscos, limitações e pendências
A CI confirmou que o novo teste não adicionou falhas e que as 29 identidades do baseline permaneceram iguais. Os dois avisos tardios da execução local do arquivo não se reproduziram como falhas novas na CI agregada; ainda não foram atribuídos individualmente. PR #25, PR #26 e PR #10, incluindo branches e trabalho do Claude, não foram alterados.

### Próximo passo
Aguardar revisão independente do PR #27. Não fazer merge sem autorização. Após revisão e integração autorizada, retomar a revisão/integração condicionada do PR #25; F2.1b.1 continua não iniciada nesta atividade.

## PL-2026-12-10-005 — Correção documental PR #25

- Data: 2026-12-10
- Status: Revisão documental em andamento
- Tipo: Documentação e continuidade
- Responsável: Codex

O PR #25 foi corrigido a partir do IA_ESTADO.md integral da main `074082a`. A branch histórica `audit/f2-1a-migration-inventory` continua intacta; o PR usa a nova branch `docs/f2-1a-inventory-draft` e distingue o checkpoint histórico de 2026-12-07 do novo checkpoint de 2026-12-10. A proposta F2.1b foi dividida em b.1 coleta mínima autorizada e somente leitura, b.2 pareamento/hash/baseline/comparação semântica com dados sintéticos e possível reutilização do harness F4.0 aprovado, e b.3 plano/ensaio de recuperação. Backup real com dados pessoais não será usado em desenvolvimento.

Nenhuma consulta Supabase, migration, db push, repair, deploy ou merge. PR #10 e F4.0 do Claude preservados.

## PL-2026-12-11-001 — Integração F3.0d e sincronização documental F2.1a

- **Data:** 2026-12-11
- **Status:** Pendente de revisão independente (PR #25 draft; sem merge)
- **Tipo:** Integração, Documentação, Continuidade
- **Solicitado por:** proprietário
- **Responsável:** Codex
- **Relacionados:** PR #27, PR #25, PR #26, PR #10; main `4f3511c28067791bedf80faa4ab1225a26d02f31`; CI 48680817251

### Resultado
O PR #27 foi integrado à main por merge commit usando o SHA aprovado, sem bypass. Os três checks obrigatórios da CI pós-merge passaram; a suíte reportou 794 testes, 765 aprovados e as 29 falhas conhecidas. O detector não identificou regressões e o runtime apresentou zero unhandled errors e zero module errors.

A branch documental `docs/f2-1a-inventory-draft` foi atualizada por merge da main atual, sem rebase ou force push. O inventário F2.1a preserva a proveniência original `074082a755bd023f284cc25b81f2d20b2083a417`. PR #25 permanece draft, documental e sem merge nesta rodada.

### Escopo e pendências
Nenhuma alteração hospedada, migration, deploy, acesso ao Supabase ou Mercado Pago, ou alteração no PR #10/PR #26. F2.1b.1 não foi iniciada. Os dois erros locais tardios de teardown JSDOM permanecem registrados como dívida técnica, conforme orientação do proprietário.

### Próxima ação
Revisão independente do PR #25 atualizado e seus gates. A F2.1b.1 requer autorização específica antes de qualquer coleta hospedada.
## PL-2026-12-10-007 — F4.0: harness PostgreSQL 17 descartável

### Contexto
PR #24 integrado (proposta F4-F7). O proprietario autorizou a F4.0 em branch independente, sem F4.1/F4.2/API/migrations.

### O que foi feito
Harness em `scripts/pg-harness/` (PostgreSQL 17.12 por digest, rede interna, barreiras por condicao, timeouts, limpeza garantida, relatorio JSON) com 20 experimentos e cenarios negativos: janela por exclusao, reuso e historico, locks por data, ordem e deadlock, visibilidade apos espera, now() x clock_timestamp(), expiracao durante a espera, ultima posicao, restauracao x insercao, conversao sem bypass e rollback integral; tres experimentos mostram que o gatilho por posicao nao basta. Replay historico separado e informativo. Job de CI independente e nao obrigatorio. Dependencia `pg@8.23.1` somente de desenvolvimento.

### Validacao
20/20 experimentos em 3 execucoes; replay 20/20 em banco vazio com stubs; PGlite e detector intactos. Vitest local intermitente em `reserva.test.js`, tambem na main pura; CI decide.

### Riscos, limitacoes e pendencias
Estruturas experimentais, nao o esquema; imagem via espelho AWS; versao do hospedado a confirmar; F4.1 bloqueada por F2.1a/F2.1b; teste intermitente a estabilizar em fatia propria.

### Proximo passo
Revisao independente do PR draft da F4.0.

## PL-2026-12-10-008 — F4.0: ajustes da revisao independente (P1-P6)

### Contexto
A revisao do PR #26 aprovou a arquitetura e exigiu ajustes de isolamento, timeouts, catalogo, replay e plataforma, sem autorizar merge.

### O que foi feito
Limpeza por execucao com identificacao propria e remocao comprovada (limpeza global explicita e segura); limites de tempo e erro claro em todo comando Docker; selecao e catalogo validados e cenario negativo obrigatorio por experimento; replay com status e codigos de saida distintos, SHA-256 e modo estrito, e achado de BEGIN/COMMIT proprio em uma migration (falsa atomicidade corrigida no replay, migration intacta); cancelamento real apos timeout com interrupcao quando nao ha garantia; plataformas homologadas documentadas. Testes do proprio harness. Registrada a fatia independente F3.0d para estabilizar o teste intermitente de reserva.

### Validacao
Experimentos 20/20 (3 execucoes), harness 11/11, replay integral com ressalva, test:sql e detector OK, vitest local 765/29 sem regressao nesta execucao.

### Riscos, limitacoes e pendencias
Docker Desktop nao homologado; F4.1 bloqueada por F2.1a/F2.1b; teste intermitente fora do escopo.

### Proximo passo
Nova revisao independente do PR #26.

## PL-2026-12-10-009 — F4.0: ajustes finais da revisao (P1.1, P2.1, P4.1)

### Contexto
A revisao final do PR #26 aprovou a arquitetura e pediu tres ajustes pontuais, sem autorizar merge.

### O que foi feito
Orfaos so removidos com metadados completos e morte do dono comprovada no mesmo host e namespace de PID (redes sem conteiner usam seus proprios rotulos); falha de inicializacao do banco preserva a evidencia real da limpeza e nunca a presume; sinais, tempo maximo e excecoes seguem o contrato de saida (replay 12, experimentos 4) com relatorio gravado; novo status aprovado_com_ressalvas e modo estrito (14) distinguem a aprovacao integral. Migrations intactas.

### Validacao
Harness 16/16 com mutacoes detectadas; experimentos 20/20; replay aprovado com ressalvas; test:sql OK; Vitest local intermitente (F3.0d, Codex); CI decide.

### Riscos, limitacoes e pendencias
Docker Desktop nao homologado; F4.1 bloqueada por F2.1a/F2.1b; teste intermitente fora do escopo.

### Proximo passo
Aceite final do PR #26.

## PL-2026-12-10-010 — F4.0: atualização pela main e validação final

- Data: 2026-12-11. Responsável: Claude. PR #26 (draft).
- Branch atualizada por merge commit com a main `f409573` (PRs #25 e #27 integrados), sem rebase e sem force push. Conflitos só documentais, resolvidos preservando o trabalho do Codex.
- Validação: harness 16/16; 20 experimentos PG17 aprovados; replay `aprovado_com_ressalvas` (estrito sai 14); `test:sql` ok; detector 29/29; Vitest 765/29 sem regressões. Detalhes no checkpoint `CP-F4.0-CLAUDE-20261210.md`.
- Sem merge, sem F4.1, sem Supabase hospedado, Mercado Pago, migrations, deploy ou agendamentos.

## PL-2026-12-11-002 — F4.0 integrada na main (PR #26)

- Data: 2026-12-11. Responsável: Claude. Autorização do proprietário para merge por merge commit, sem bypass.
- PR #26 integrado no head `ac1e5038ce18ab2ed03020a9f481fdc1674510e5`; novo SHA da main: `714351efb8913566c1d12b5101aec0220e38e77c`.
- CI pós-merge: `regressions`, `isolated-checks`, `installation-windows` e `pg-harness` verdes; `vitest` com as 29 falhas conhecidas (dívida do baseline, não obrigatório).
- Entregue: harness PG17 descartável, 20 experimentos, 21 autotestes, replay histórico informativo (aprovado_com_ressalvas) e limpeza segura. Não significa motor de reservas pronto para produção.
- Continuam bloqueados: F4.1, F4.2, API, migrations definitivas e escrita no Supabase hospedado. PR #10, PR #28 e trabalho do Codex preservados.

## Registro documental — Integração F2.1a e coleta F2.1b.1 (Codex)

- **Data:** 2026-12-11
- **Status:** PR #25 integrado; relatório F2.1b.1 aguarda revisão independente no PR draft #28
- **Tipo:** Continuidade, auditoria somente leitura, documentação
- **Solicitado por:** proprietário
- **Responsável:** Codex
- **Relacionados:** PR #25, PR #26, PR #28, PR #10; main `f409573ce81279adca04365bd537fb385f4812ac`; CI 48683569942

### Resultado

O PR #25 foi integrado exclusivamente no SHA aprovado `9e43d2551be456d40cbfd03cdbb3238e7bc0434e`, por merge commit e sem bypass. CI pós-merge da main: checks obrigatórios `installation-windows`, `isolated-checks` e `regressions` aprovados; 794 testes, 765 aprovados e as 29 falhas conhecidas, sem regressões (`added: []`, `removed: []`, `changedErrors: []`). O novo SHA da main foi comunicado no PR #26; branch e harness do Claude não foram alterados.

Após confirmar a identidade do projeto autorizado pelo ref da conta, código atual e F0.2, foi feita coleta somente leitura de metadados/histórico. O PostgreSQL atual é major 17; o histórico tem seis entradas para comparação com os 20 arquivos locais. A lista mostra correspondências exatas de identidade, candidatos do mesmo nome com versões diferentes e entradas sem arquivo local exato; conteúdo/efeito não são declarados equivalentes. A ressalva F4.0 da migration `20261021005822` foi preservada: replay descartável não comprova equivalência com produção quando há controle transacional próprio.

### Segurança, limites e próxima ação

Nenhum registro individual, segredo, conteúdo do Vault, Auth, migration, escrita hospedada, db push, repair, mudança de permissão, backup real, restore, deploy, Mercado Pago ou Cozzigo foi acessado/executado. A listagem de tabelas retornou contagens agregadas incidentalmente; foram excluídas dos artefatos.

A primeira coleta não foi preservada por falta de local privado designado à época. A nova coleta sanitizada `20261211T121158Z_F2.1b1_codex` está preservada no repositório privado `osteria-evidencias-privadas`; o PR #28 publica somente conclusões sanitizadas. Sua reutilização como baseline depende de revisão independente e autorização própria. F2.1b.2/.3 não iniciadas. F2.1b.2 também aguarda harness F4.0 aprovado e autorização específica; F2.1b.3 exige política/autorização próprias. F4.1 permanece bloqueada pelo baseline.

### Revisão independente posterior

A segunda auditoria independente examinou o SHA `2646375ac70a544f5f8a441d64d522e4531c687a` e confirmou sincronização e checks obrigatórios, mas solicitou correções documentais e nova revisão; esse SHA não foi aprovado para merge. Registrou-se que o SQL histórico de uma migration prevê cópias de tabelas operacionais: existência atual, privilégios, retenção e eventual exposição de dados pessoais exigem atividade futura especificamente autorizada. Não houve nova consulta hospedada.

### Ratificação e comparação documental da F2.1b.1

O proprietário ratificou a consulta somente leitura dos SQL históricos exclusivamente como evidência documental, sem autorizar sua execução. Conforme comparação documental do Claude informada pelo proprietário, quatro das seis migrations hospedadas têm conteúdo executável idêntico ao de versões locais; isso não comprova efeito atual ou equivalência integral. A coleta identifica o nome `hospedes_tipo_check`, sem registrar sua definição, e não permite concluir a presença ou ausência de Vault. O parecer do Claude deve ser registrado em revisão privada separada, preservando os 18 artefatos originais.
## PL-2026-12-11-003 — F2.1b.2: proposta documental de pareamento e baseline nominal

- Data: 2026-12-11. Responsável: Claude, em frente independente do Codex. Solicitação do proprietário; sem execução.
- Entrega: `docs/F2.1b.2-proposta-pareamento-baseline.md`. Separa identidade de bytes, identidade de conteúdo executável e equivalência de efeitos; divide a F2.1b.2 em 2a (manifesto e pareamento textual), 2b (replay no harness F4.0 e diff nominal) e 2c-parcial (relatório); lista o que exige autorização complementar (X1 a X7), critérios de aceite, testes e decisões pedidas.
- Não houve SQL, consulta ao Supabase, alteração de migrations, do harness, da main ou dos PRs #10 e #28. F2.1b.3 e F4.1 não iniciadas. Aguarda revisão do ChatGPT.

## PL-2026-12-11-004 — F2.1b.2: revisão 2 da proposta após integração do PR #28

- Data: 2026-12-11. Responsável: Claude. Branch `claude/f2-1b2-proposta` sincronizada com a main `64bc197b2e5d510af8c7dff44254b92606dabbea` por merge controlado, sem rebase nem force push; registros do Codex e do Claude preservados.
- Proposta revista: pré-condições com o PR #28 integrado; normalizador SQL redesenhado (fronteiras de token, comentários aninhados, literais, escapes, dollar-quoted, concatenação de literais dependente de quebra de linha, rejeição de entradas malformadas); `resultado.json` determinístico separado de `execucao.json` variável; limites do nível E2; confirmação estática de que o harness permite capturar o catálogo antes da limpeza sem modificá-lo (com a limitação de duplicar o laço de aplicação); X1–X7 mantidos sob autorização específica.
- Sem SQL, sem consulta ao Supabase, sem alteração de migrations, harness, PR #10 ou evidências privadas. Autorização de CI do PR #28 não se estende ao PR #30; commits com `[skip ci]`. PR #30 permanece draft.

## PL-2026-12-11-005 — F2.1b.2: decisões D1 a D9 aprovadas

- Data: 2026-12-11. Responsável: Claude. O proprietário aprovou D1–D9: divisão 2a/2b/2c-parcial; normalizador único e conservador; resultado determinístico separado; repositório privado existente; proveniência complementar em arquivo separado; X6 em PR independente do Codex sem duplicar o laço de replay; X2 e X3 adiadas; X1 proibida; `scripts/f2-1b2/` com CI isolada e dados sintéticos.
- Proposta revisão 3: etapa 2b consome a futura função compartilhada do harness e depende da integração da X6. 2a e 2b não iniciam antes da integração documental do PR #30. Sem merge, sem Supabase hospedado, sem SQL histórico.

## PL-2026-12-11-006 — X6: caracterização e extração compartilhada do replay

- Data: 2026-12-11. Responsável: Codex. Autorização do proprietário limitada à X6; base remota `e0a6767e8a877020524d9e684674698f89954269`. Branch independente `codex/f2-1b2-x6-replay-shared`; PR #32 draft.
- Antes da refatoração, a CI do PR #32 (run 48901451136, head de caracterização `6eff2205399aa074226d1c7c8216af0082dd1fcc`) passou: 20/20 experimentos, autotestes do harness, replay 20/20 em PostgreSQL 17.12, 13 tabelas públicas sintéticas e limpeza comprovada. A caracterização comparou os modos informativo (saída 0) e estrito (14), hashes/ordem e resultados por migration; registrou a ressalva da migration `20261021005822_corrigir_integridade_reservas_notificacoes.sql`.
- Uma primeira tentativa de caracterização falhou por uma asserção que procurava a ressalva no registro individual, embora o contrato atual a exponha em `ressalvasDeAtomicidade`; a asserção foi corrigida e a execução subsequente passou. Nenhuma alteração funcional foi feita nessa etapa.
- Implementação X6 concluída em `5e4565052801da211b9821a931c457e98dc480b3`: `replay-compartilhado.mjs` passou a ser o único laço de aplicação, com gancho assíncrono pré-limpeza e encerramento/limpeza garantidos também em erro do callback. CI do código: Quality 48903402240 (gates obrigatórios verdes; Vitest 794/765/29 conhecido; detector sem novas/removidas/erros alterados) e PostgreSQL harness 48903402322 (20/20 experimentos, 25/25 autotestes, replay 20/20, modos informativo 0/estrito 14, PostgreSQL 17.12, 13 tabelas sintéticas, limpeza comprovada). Três testes sintéticos novos, contados separadamente da baseline Vitest. Checkpoint: `docs/checkpoints/CP-X6-CODEX-20261211.md`. PR #32 segue draft aguardando revisão independente.
- Restrições mantidas: sem Supabase, SQL recuperado, migrations, PR #31, `scripts/f2-1b2/`, merge, deploy, F2.1b.2b ou F4.1.

## PL-2026-12-12-007 — X6-R01–R03: contrato de captura e evidência de limpeza

- Data: 2026-12-12. Responsável: Codex. Atividade restrita à revisão independente do PR #32; main de base `e0a6767e8a877020524d9e684674698f89954269`, branch `codex/f2-1b2-x6-replay-shared`.
- No SHA de código `640e62be2ae9405bedb00c0d3faa5f902ec14310`, o gancho só roda após replay não vazio com todas as migrations aplicadas. Replay parcial não chama captura, conserva o fluxo informativo e registra incompleto. Adicionados testes negativos para falha de migration e erro do gancho combinado com limpeza não comprovada/erro de daemon.
- A interface registra `limpeza.tentada` separadamente de `limpeza.comprovada`; a comprovação exige confirmação e zero recursos restantes. A documentação foi corrigida para descrever tentativas, preservando exceção original e diagnóstico.
- Testes em PostgreSQL descartável: harness 48906044232 passou (experimentos 20/20, autotestes 29/29, replay 20/20 em PostgreSQL 17.12, 13 tabelas públicas sintéticas; limpeza comprovada). Testes de integração confirmaram acesso ao catálogo com a conexão aberta e encerramento/limpeza após sucesso e falha do gancho. Quality 48906044222: gates obrigatórios `installation-windows`, `isolated-checks`, `regressions` passaram; Vitest permanece 794/765/29, detector sem `added`, `removed`, `changedErrors`.
- O X6 anterior no SHA `5e4565052801da211b9821a931c457e98dc480b3` foi revisado com os pontos R01–R03; versão corrigida aguarda revisão independente no PR #32 draft. Sem alterações de migrations, PR #31, `scripts/f2-1b2/`, Supabase, SQL histórico, merge ou deploy. 2b não iniciada.

## PL-2026-12-12-008 — F2.1b.2a: normalizador SQL, manifesto e pareamento textual (sincronizado com a X6)

- Data: 2026-12-11. Responsável: Claude. Base: main `e0a6767e8a877020524d9e684674698f89954269` (PR #30 integrado; CI pós-merge: três checks obrigatórios aprovados, vitest com as 29 falhas conhecidas).
- Entrega (PR draft, branch `claude/f2-1b2a-normalizador`): `scripts/f2-1b2/` (normalizador, pareamento, testes), `docs/F2.1b.2a-manifesto-migrations.json`, checkpoint `CP-F2.1B2A-CLAUDE-20261211.md` e passo `test:f2-1b2` no job `isolated-checks` da CI. Revisão privada com complemento de proveniência: `revisao/f2-1b2a-claude-20261211`, `c726c14`; artefatos originais preservados.
- Resultado do pareamento textual: 3 entradas do histórico com identidade L1, 1 com L2, 2 sem arquivo local; nenhum par declarado equivalente. Sem SQL executado, sem consulta ao Supabase, sem alteração do harness, de migrations ou do PR #10. 2b aguarda a X6 (Codex). Sem merge.
- Sincronização (2026-12-12): merge controlado de `origin/main` `e0d367b00c8be5b0bcd326ad930fd8b3771fe8e2` (X6 integrada; Quality 48907968014 e PostgreSQL harness 48907967958 conferidos) na branch do PR #31, sem rebase nem force push. Lógica do normalizador, implementação da X6 e registros do Codex preservados. Sem Supabase, sem SQL histórico, sem 2b. (A entrada anterior deste bloco chamava-se `PL-2026-12-11-006`; o identificador foi renumerado para evitar colisão com o registro do Codex.)

## PL-2026-12-12-010 — F2.1b.2a: correções da auditoria independente (R01–R07)

- Data: 2026-12-12. Responsável: Claude. PR #31 (draft), SHA auditado `b64de25966af19dfb1c44c2178b131596e2542ee`; base `e0d367b00c8be5b0bcd326ad930fd8b3771fe8e2`.
- Uma rodada consolidada: R01 premissas léxicas explícitas e recusa conservadora de comparações sensíveis à configuração; R02 numéricos com sublinhado após prefixo de base; R03 `\v` na continuação de literais (conferido no `scan.l` PG17); R04 proveniência separada (coleta / manifesto / base atual / versão do normalizador `f2-1b2a/2`); R05 fronteiras de instruções (`;` aninhado, `BEGIN ATOMIC`, elementos isolados); R06 taxonomia `inconclusivo` vs `sem_correspondencia_entre_comparaveis`; R07 modo privado obrigatório e saída fora do repositório.
- Testes: `npm run test:f2-1b2` (33) e `npm run test:f2-1b2:diferencial` (7, PostgreSQL 17 descartável; novo workflow `f2-1b2-diferencial.yml`, não obrigatório). Pareamento reexecutado em nova revisão privada append-only: 3 `identico_L1`, 3 `inconclusivo` (nada forçado). Sem Supabase, sem SQL histórico, sem alterar harness, migrations, PR #10 ou artefatos privados existentes; sem merge.

## PL-2026-12-12-011 — F2.1b.2a: reforço da R07 (destino da saída privada)

- Data: 2026-12-12. Responsável: Claude. PR #31 (draft). Revisão do ChatGPT no SHA `bbfcdab56b6b25357a446609a51d1c8ae998f255`: correções favoráveis; resta proteção do destino.
- Validação do destino e de seus ancestrais (realpath, `.git` por marcador sem depender de `git`, symlinks de destino e de arquivos de saída, `O_NOFOLLOW`); 34 testes; classificações e evidências privadas inalteradas (resultado reproduzido byte a byte). Sem Supabase, SQL histórico, harness, migrations, PR #33 ou merge.

## PL-2026-12-12-012 — RO-13 A01–A06 e sincronização documental do PR #33

- Data: 2026-12-12. Responsável: Codex, após revisão do ChatGPT no SHA `a61aac5c2abca02901db1f9b2997e7e5944e72d0`. PR #33 permanece draft; branch `claude/regra-sem-retencao`.
- Corrigido N5 para estorno integral inicialmente manual; A6 esclarece que índice único/lock não bastam e que operações internas devem participar da proteção compartilhada F5a; N2 limita a classificação de indisponibilidade à constraint `reservas_posicao_ativa_unica`, trata demais `23505` como integridade e preserva confirmação financeira/ocorrência idempotente recuperáveis após rollback; I4 exige ocorrência financeira rastreável e encerrável sem apagar histórico; seção 2 explicita pré-verificação e aviso obrigatório antes do pagamento; matriz F5a inclui mudanças de capacidade, linhas extras e configurações de disponibilidade.
- Sincronização por merge da main `33f542f7b9c61a5a52499d61783dd3fde759132e` para a branch de trabalho, sem rebase ou force push. Registros da integração dos PRs #31 e #32, incluindo `IA_ESTADO.md`, histórico anterior do `productlog.md` e checkpoints, preservados a partir da árvore atual da main; checkpoint original do Claude preservado.
- Escopo somente documental; commit com `[skip ci]`. Nenhum teste/CI, código, migration, harness, workflow, SQL, consulta Supabase, deploy ou integração do PR #33. F2.1b.2b sob responsabilidade do Claude não foi alterada.
- Próxima ação: revisão independente final do SHA; aguardar aceite do ChatGPT, mantendo o PR em draft.

## PL-2026-12-12-013 — F2.1b.2b: replay e comparação nominal de catálogo (PR #34, draft)

- Data: 2026-12-12. Responsável: Claude. Base: main homologada `33f542f7b9c61a5a52499d61783dd3fde759132e` (PR #31 e PR #32 integrados). Autorização do proprietário: F2.1b.2b exclusivamente em PostgreSQL descartável.
- Entrega: captura do catálogo após replay completo (consumindo a função compartilhada da X6, sem duplicar o laço nem alterar o harness), comparação nominal por categoria com a coleta hospedada privada, saída privada em diretório externo, testes sintéticos (sem Docker e com PostgreSQL 17 descartável). Execução real: 20/20 migrations, limpeza comprovada; 290 itens nominalmente iguais, 2 atributos divergentes, 101 só na coleta, 0 só no replay, 88 inconclusivos (stubs). Evidência detalhada apenas no repositório privado (revisão append-only). Checkpoint: `docs/checkpoints/CP-F2.1B2B-CLAUDE-20261212.md`.
- Correções B01–B03 (auditoria do ChatGPT): insumos só se listados e com hash conferido; identidades duplicadas inconclusivas e contabilizadas; proveniência com commit informado x verificado. Reprodução em PostgreSQL descartável pendente (imagem inacessível localmente). Identificador renomeado de 012 para 013 na sincronização com a main (012 pertence ao PR #33).
- Sem Supabase hospedado, sem SQL histórico, sem alterar migrations, harness, PR #10 ou PR #33; sem merge. Nenhuma equivalência declarada.

## PL-2026-12-13-014 — RO-13 F3: implementação funcional no protótipo público isolado (início, PR draft)

- Data: 2026-12-13. Responsável: Claude (autorização do proprietário: "Implementação funcional da RO-13 — F3"). Base: main homologada `0bd3b5733e7b3619e9c11eec1d095e3dc0a9c60e` (PRs #33 e #34 integrados). Branch `claude/ro13-f3-implementacao`.
- Escopo: motor puro de disponibilidade, contrato de pagamento, servidor simulado e protótipo público passam a seguir RO-13: o cliente paga, o pagamento é verificado, a disponibilidade é revalidada e só então a reserva é efetuada; não existe reserva temporária. Decisões P1–P11 e ajustes A01–A06 lidos integralmente (`docs/RO-13-reserva-sem-retencao-impacto.md`, `CP-RO13-CONSOLIDACAO-CODEX-20261212.md`).
- Método: testes escritos antes de cada alteração funcional; fatias pequenas com checkpoint; 29 falhas conhecidas do baseline preservadas, detector não alterado.
- Fora de escopo (limites do proprietário): Mercado Pago real ou Sandbox, migrations, Supabase hospedado, permissões, workflows, infraestrutura, PR #10, F2.1b.2c, F2.1b.3, F4.1, F5a, evidências privadas da F2.1b.2b (reprodução continua pendente), publicação do protótipo, merge e deploy. Concorrência é simulação de contrato; proteção transacional real pertence a F4/F5a.
- Estado: WIP. Entrega, SHA final, testes e capturas serão registrados no checkpoint `docs/checkpoints/CP-RO13-F3-IMPLEMENTACAO-CLAUDE-20261213.md`.

- Resultado (2026-12-13): fatias a (motor/contrato), b (servidor simulado) e c (interface) implementadas, com testes de contrato e do servidor escritos antes das implementações. Vitest completo 801 testes, 772 aprovados, 29 falhas idênticas ao baseline; manifesto do baseline atualizado (156 identidades removidas e 163 adicionadas nos quatro arquivos de teste reescritos; justificativa no checkpoint). Homologação visual em Chromium sem falhas de axe; capturas novas em `work/osteria-publica/capturas/`. PR #35 em draft; aguarda CI e revisão independente; sem merge/deploy.

## PL-2026-12-13-015 — PR #35: correções C01–C05 e homologação final da RO-13

- Data: 2026-12-13. Responsável: Claude (autorização expressa do proprietário após revisão independente do head `a49cb0e32d6aac8a70e3aca2dd147cc5aa48e73b`). Mesma branch `claude/ro13-f3-implementacao`; main de referência `0bd3b5733e7b3619e9c11eec1d095e3dc0a9c60e`.
- Escopo: C01 acompanhamento financeiro depois da confirmação; C02 coerência dos estados financeiros; C03 revalidação que distingue falta de capacidade, regra comercial e falha técnica; C04 pagamento aprovado preservado quando a revalidação falha; C05 ocorrências recorrentes; auditoria de cobertura das 156 identidades removidas.
- Método: cada problema reproduzido por teste antes da correção (evidências no checkpoint), menor correção, testes relacionados.
- Resultado: suíte completa 882 testes, 853 aprovados e as mesmas 29 falhas do baseline; manifesto regenerado (794→882); mapa A/B/C: 38 revogadas, 115 renomeadas, 3 restauradas. Homologação visual em Chromium sem falhas. Sem Mercado Pago, migrations, Supabase hospedado, merge ou deploy; PR #10 intocado; F2.1b.2c, F2.1b.3, F4 e F5a não iniciadas.
- Limitação: durabilidade real do pagamento aprovado e da conciliação é F4/F5a. Detalhes, SHA final e CI: `docs/checkpoints/CP-RO13-F3-IMPLEMENTACAO-CLAUDE-20261213.md` e `docs/checkpoints/CP-RO13-F3-C01-C05-MAPA-TESTES.md`.
- Complemento (2026-12-13): C04 — pagamento em `pago_a_processar` cujo valor ou moeda muda depois do registro, ou aviso antigo reenviado depois da alteração, não decide mais a reserva (reproduzido por 4 testes antes da correção); divergência fica em conciliação, registro e histórico preservados. 889 testes, mesmas 29 falhas; manifesto 882→889.

## PL-2026-12-13-016 — F2.1b.2b: reprodução final das evidências privadas (PostgreSQL descartável)

- Data: 2026-12-13. Responsável: Claude (autorização expressa do proprietário). Base: main `5a46b159d8536ba3939d1b7535566f4f800649bb` (PRs #34 e #35 integrados; CI pós-merge do PR #35 aprovada nos três checks obrigatórios; baseline 889/860/29).
- Resultado: duas execuções independentes do replay local (20 migrations aplicadas) e da comparação nominal, deterministas, com limpeza comprovada; contagens agregadas iguais às históricas (292 no replay, 393 hospedados, 290 iguais, 2 divergentes, 101 só hospedados, 0 só replay, 139 influenciados por stubs, 88 inconclusivos) e nenhuma identidade ambígua (B02). Apenas correspondência nominal; nenhuma equivalência estrutural, funcional, histórica ou de segurança.
- Evidência detalhada: repositório privado, commit `fa0dfe3e53e5765fc5281555b62fe71e84b37a4c`. Registro sanitizado: `docs/checkpoints/CP-F2.1B2B-REPRODUCAO-CLAUDE-20261213.md`.
- Limites: sem Supabase hospedado, SQL histórico, migrations, ferramenta, harness, baseline, detector, workflows, deploy ou Mercado Pago; F2.1b.2c, F2.1b.3, F4 e F5a não iniciadas.

## PL-2026-12-14-017 — F2.1b.2c: reconciliação documental parcial e caminho crítico do MVP

- Data: 2026-12-14. Responsável: Claude (autorização expressa do proprietário). Base: main `68124ba0b01b095e7231013d700c99876009d479` (PR #36 integrado; CI pós-merge: `regressions`, `isolated-checks` e `installation-windows` aprovados; vitest vermelho esperado, 29 falhas conhecidas). Escopo exclusivamente documental.
- Resultado: reconciliação parcial com teto E1 (nominal); 101 itens exclusivos do hospedado agrupados em seis causas sem presumir origem; 2 divergentes explicados de modo coerente por uma coluna a mais antes delas (inferência); 139 itens influenciados por stubs contêm os 88 inconclusivos; 19 pendências (P0 2, P1 6, P2 4, P3 3, P? 4); caminho crítico, paralelizações propostas, critérios de entrada da F2.1b.3 e decisões do proprietário.
- Evidência detalhada: repositório privado, commit `d7a92c7c35b2da2d0b8c567159d72b381cdbf10c`. Registro sanitizado: `docs/F2.1b.2c-reconciliacao-parcial-e-caminho-critico.md` e `docs/checkpoints/CP-F2.1B2C-CLAUDE-20261214.md`.
- Limites: sem Supabase hospedado, SQL histórico, replay, migrations, código, ferramentas, harness, detector, baseline, workflows, deploy ou Mercado Pago; F2.1b.3, F4.1, F4.2 e F5a não iniciadas.

## PL-2026-12-14-018 — Revisão estratégica: banco de dados descartável (proposta)

- Data: 2026-12-14. Responsável: Claude (autorização do proprietário para análise e proposta documental). Base: main `6838d5c190b3906a291f990e3cad1a4e6caf45e9`. Declaração do proprietário: sistema em desenvolvimento, dados atuais de teste.
- Proposta: alternativa C (reconstrução local descartável) concluindo em B (novo projeto hospedado, atual preservado como referência); manter as 20 migrations e acrescentar deltas; incorporar o status de recepção (usado pelo aplicativo); decidir os demais itens só do hospedado sem descartá-los por ausência; 19 pendências reclassificadas (M 2, R 7, C 6, S 4); F2.1c obsoleta; F2.5 mantida como gate da API pública.
- Registro: `docs/REV-ESTRATEGICA-banco-descartavel.md` e `docs/checkpoints/CP-REV-ESTRATEGICA-CLAUDE-20261214.md`. Roadmap vigente inalterado; nenhuma operação destrutiva, consulta ao hospedado, migration, código ou deploy.

## PL-2026-12-14-019 — Revisão estratégica: decisões D1–D6 e ajustes A01–A07 (PR #38, revisão 2)

- Data: 2026-12-14. Responsável: Claude. Auditoria independente do ChatGPT no head `a282255815fd10eb080e688cd7ce86d58d6de3c2` (CI run 49183646469; baseline 889/860/29; detector sem `added`, `removed`, `ignored` e `changedErrors`).
- Decisões do proprietário: C como método concluindo em B (D1, com a ressalva de que a declaração de dados de teste não comprova a inexistência de dados pessoais); investigação estrutural direcionada aos 13 itens, escopo preparado e não executado (D2); novo projeto adiado (D3); projeto atual intacto (D4); matriz mínima de acesso por perfil e BI de leitura (D5); paralelizações documentais não iniciadas (D6).
- Proposta atualizada: ajustes A01–A07, plano mínimo da S1 e critérios de S1/S2, especificação independente do esquema pretendido, checklist de configuração, proposta normativa do roadmap **não aplicada**. Roadmap vigente inalterado; 20 migrations, RO-13 e F2.5 como gate da API pública preservadas.
- Limites: sem Supabase, SQL histórico, migrations, reset, projetos, código, deploy, merge ou alteração do baseline; S1 operacional, S2, F4.1, F4.2 e F5a não iniciadas.

## PL-2026-12-14-020 — Revisão estratégica: auditoria final do PR #38 e correções B01–B05

- Data: 2026-12-14. Responsável: Claude. Auditoria final do ChatGPT no head `afc872c4dc1938a05f2fcb4a78c84355bb505732` (run 49184334805; baseline 889/860/29; detector sem `added`, `resolved`, `removed`, `ignored` e `changedErrors`; ruleset da main ativo). Estratégia C→B tecnicamente aprovada.
- Correções: alcance da declaração do proprietário sobre dados pessoais (risco do ambiente antigo permanece até descarte seguro comprovado); classificação M 2, R 8, C 6, S 3 na descrição do PR; painel corrigido; E3 da S2 distinto do E3 de F4/F5a; provisionamento hospedado só após S2, F4.1, F4.2 e F5a locais, com autorizações específicas separadas.
- Limites: sem merge, reset, Supabase, SQL histórico, migrations, projetos, código, deploy ou alteração do baseline; S1, S2, F4 e F5 não iniciadas. Próxima atividade pretendida (após integração autorizada): S1 com código, testes, documentação e evidências privadas já existentes.

## PL-2026-12-14-021 — S1: requisitos da nova base de dados (PR draft)

- Data: 2026-12-14. Responsável: Claude (autorização do proprietário). Base: main `8e2c99d9d5859b55596b30416788d9ae883a4290` (PR #38 integrado; CI pós-merge run 49193410844; baseline 889/860/29).
- Resultado: 13 itens hospedados sem origem local analisados só com evidências existentes; decisões: incorporar 2 (status de recepção), substituir 1 (função de evento por controle explícito de RLS e teste de catálogo), adiar 10 (possível notificação de no-show e vista de pagamentos, dependentes de decisão do proprietário); nenhum descartado. EEP preliminar independente do catálogo, matriz de rastreabilidade, matriz de acesso proposta, checklist de entrada na S2 e decisões D-S1-1 a D-S1-5.
- Roadmap aplicado documentalmente: S0 → S1 → S2 → F4.1 → F4.2 → F5a → provisionamento hospedado → F2.5/F6 → F8/F9 → F10 → F11 → F12 → F13; F2.5 gate da API pública; registros históricos preservados.
- Registro: `docs/S1-requisitos-nova-base.md`, `docs/S1-EEP-rastreabilidade.md`, `docs/checkpoints/CP-S1-CLAUDE-20261214.md`; detalhe privado no commit `35859aa9504ba682b8df0ca0e26b5c6c4f0c078a`.
- Limites: sem Supabase, SQL histórico, migrations, código, projetos, reset, deploy, merge ou alteração do baseline; S2, F4.1, F4.2 e F5a não iniciadas.

### PL-2026-12-14-022 — S1 revisão 2: ajustes da auditoria independente (C01–C08)
- Atualizado o PR #39 (documental): matriz de acesso revisada (sem exclusão física; status de pagamento, dados financeiros, conciliação e estorno separados), camadas de controle de acesso (RLS, privilégios, `security_invoker`, papel de BI), tratamento do heartbeat e do acesso anônimo, protocolo de independência da EEP, itens adiados com fase-limite, decisões D-S1-1 a D-S1-7 como propostas para ratificação e divisão incremental da S2 (S2.1 a S2.7).
- Registro: `docs/S1-requisitos-nova-base.md`, `docs/S1-EEP-rastreabilidade.md`, `docs/checkpoints/CP-S1-CLAUDE-20261214.md`, `IA_ESTADO.md`.
- Limites: somente documentação e leitura; sem Supabase, SQL histórico, migrations, código, workflow, merge, deploy ou alteração do baseline; S2, F4.1, F4.2 e F5a não iniciadas.

### PL-2026-12-14-023 — S1 revisão 3: decisões ratificadas e ajustes D01–D05
- PR #39 (documental) atualizado: sete decisões do proprietário registradas (D-S1-1 a D-S1-7) com os detalhes ainda indefinidos; Power BI decidido durante a S2 (D01); remoção obrigatória dos privilégios de exclusão e proteção do log antes da homologação da S2 (D02); remoção do acesso anônimo ao pulso por migration incremental (D03); esclarecimento RLS × vistas (D04); garantias adicionais e resumo do escopo da S2.1.
- Registro: `docs/S1-requisitos-nova-base.md`, `docs/S1-EEP-rastreabilidade.md`, `docs/checkpoints/CP-S1-CLAUDE-20261214.md`, `IA_ESTADO.md`.
- Limites: somente documentação; S2 e fatias não autorizadas; sem Supabase, SQL histórico, migrations, código, workflow, merge, deploy ou alteração do baseline.

### PL-2026-12-14-024 — S2.1: especificação independente da nova base (candidata)
- PR #39 (S1) integrado na main `2fb15ec1a47955bcf01f0783ab2e4bc1ab76e3a6`; CI pós-merge run 49197628139 com os três checks obrigatórios aprovados e baseline 889/860/29.
- Decisões complementares S2-D01 a S2-D10 registradas. EEP candidata (`docs/S2.1-EEP.md`), rastreabilidade (`docs/S2.1-rastreabilidade.md`), relatório com exceções temporárias e checklist da S2.2 (`docs/S2.1-relatorio.md`) e hash (`docs/S2.1-EEP.sha256`). Achado: a migration de auditoria já revoga `update` e `delete` do log; o risco remanescente é a função de limpeza de logs executável pelo autenticado (corrigido o texto da S1).
- Limites: somente documentação; sem Supabase, catálogo, SQL histórico, migrations, código, testes, workflows, merge ou deploy; S2.2 em diante e F4/F5a não iniciadas.

### PL-2026-12-14-025 — S2.1 revisão 2: EEP candidata corrigida (PR #40)
- Revisão documental do PR #40 conforme a auditoria A01–A14 e seis decisões ratificadas (S2-D11 a S2-D16): arquitetura de perfis por funções com tabelas fechadas, protocolo transacional de disponibilidade, rotina de no-show em fases, máquina de estados do atendimento, classificação das linhas de reserva, versão obrigatória, auditoria no servidor, contratos de BI e inventário de consumidores legados.
- Rastreabilidade ampliada de 43 para 74 linhas; relatório com tabela A01–A14, riscos e exceções revisados; hashes recalculados. EEP candidata, **não congelada**.
- Limites: somente documentação; sem Supabase, catálogo, SQL histórico, migrations, código, testes, workflows, merge ou deploy; S2.2 em diante e F4/F5a não iniciadas.

### PL-2026-12-14-026 — S2.1 revisão 3: B01–B08 e decisões S2-D17..D21 (PR #40)
- Revisão documental final: rotina de no-show executável sem procedimento DEFINER com COMMIT; protocolo de travas com reconfirmação da origem e marcador de sessão apenas diagnóstico; auditoria vinculada à operação; idempotência por conteúdo; operações complementares com contrato; horário desativado e tipo de cliente histórico; BI detalhado sem privilégio até inventário.
- Decisões incorporadas: ocupação efetiva única por mesa, linhas extras com limite técnico, pendência de chegada sem cronômetro, arquitetura de segurança E, privacidade do BI. Rastreabilidade ampliada para 91 linhas; EEP candidata, **não congelada**.
- Limites: somente documentação; sem Supabase, catálogo, SQL histórico, migrations, código, testes, workflows, merge ou deploy; sem migração de dados legados; S2.2 em diante e F4/F5a não iniciadas.

### PL-2026-12-14-027 — S2.1: ajustes de encerramento C01–C06 (PR #40)
- Ajustes exclusivamente documentais na EEP candidata (BI sem SELECT em V01/V04/V05; `tipo_cliente` condicional; vínculo de auditoria; agendador sem degradação autorizada; título; ordem de implementação). Sem código, banco, migrations, testes ou workflows; EEP não congelada.

### PL-2026-12-14-028 — S2.2: reconstrução histórica local das 20 migrations
- Pós-merge do PR #40 (main `94cbe26…`, EEP congelada, S2.1 encerrada) registrado. Reconstrução das 20 migrations duas vezes em PostgreSQL 17 descartável com stubs (20/20, ressalva de atomicidade em 1 arquivo); migrations, harness, testes, workflows e EEP intactos; sem hospedado. Aguarda auditoria independente.

### PL-2026-12-14-029 — S2.3a: estruturas fundamentais T01, T02, T09, T11
- Pós-merge do PR #41 registrado (main `8cf6544…`, S2.2 homologada com ressalvas, EEP congelada). Quatro migrations incrementais (colunas preparatórias em hospedes e mesas; perfis_funcionario e horarios_servico fechadas, com semente dos 7 horários), 12 testes de banco, duas reconstruções 24/24. Sem funções, gatilhos, auditoria, hospedado, workflows ou alteração das 20 históricas. Pendente: autorização para ajustar o autoteste do harness (afirma 20 migrations).

### PL-2026-12-15-030 — S2.3a: revisão H01–H05 (PR #42)
- Autoteste do harness passou a separar a integridade das 20 históricas (manifesto S2.2) da cadeia completa, com testes negativos; `test:s2-3a` entrou na CI (job não obrigatório); T02 passou a exigir exatamente 19 registros; remoção de volume anônimo do próprio contêiner do harness (causa raiz demonstrada, sem prune); testes de rollback individual, privilégios efetivos e autoelevação. Decisões S2-D22..D26 registradas (G01 futuro incluirá mesas; S2.3b não destrutiva). Nenhuma alteração de EEP, históricas, baseline ou hospedado. Aguarda auditoria independente.

### PL-2026-12-15-031 — S2.3b: estrutura T03 (reservas)
- Pós-merge do PR #42 registrado (main `9a44628…`). Uma migration estrutural não destrutiva em `reservas` (natureza, tipo_cliente, status_recepcao, no_show_em, obs_atendimento, versao, ultima_operacao_id e 10 CHECKs declarativos; exige tabela vazia, sem backfill). Testes `test:s2-3b` 9/9 e passo cumulativo na CI. Equivalência com fora_grade_roomservice, derivação do snapshot, índices e remoção de legado ficam para fatias seguintes. Aguarda auditoria independente.

### PL-2026-12-15-032 — S2.3c: integridade estrutural de T03
- Pós-merge do PR #43 registrado (main `876da5f…`). Uma migration: coerência complementar da natureza (linha vazia não mascara bloqueio), CHECKs de posição/pessoas/cronômetro/origem, FK hospede_id ON DELETE RESTRICT e índices I01/I03/I09/I10, coexistindo com o índice legado (preservado, S2-D25). Testes test:s2-3c 13/13 (inclui concorrência com duas conexões) e passo cumulativo na CI. Room service × tipo_cliente (G02), G07/G11/G01/F14 e E-07 permanecem pendentes. Aguarda auditoria independente.

### PL-2026-12-15-033 — S2.3d: estruturas T04–T08, T10, T12, T13
- Pós-merge do PR #44 registrado (main `95e5f7b…`). Duas migrations não destrutivas: (1) colunas, CHECKs e índices em reservas_log, config_dia, config_sistema e notificacoes, função auxiliar `linhas_extras_validas` e fechamento do heartbeat (RLS, sem política, sem privilégio a anon/authenticated); (2) tabelas novas fechadas execucoes_rotina, sinais_realtime e chaves_idempotencia. Testes test:s2-3d 11/11 e passo cumulativo na CI. Adiados e documentados: notificacoes.lido_por uuid[] (A09), publicação/política de T12, G01/G08/G13, funções dependentes de E-07; legado preservado (S2-D25), com incompatibilidade temporária do índice legado de notificações. Aguarda auditoria independente.

### PL-2026-12-16-034 — S2.3e: funções independentes de E-07
- Pós-merge do PR #45 registrado (main `dd424486a343b34546bd6468cec9d8ed933cf7b4`). Quatro migrations não destrutivas (cadeia de 32, hash `58febd7e5f1ac18020936fc2a34ed53c2357d88b6d776c4dd1a975c9310a718a`): funções de base e integridade (F09/F10, F01–F03, F07, F08, F15–F17), notificações (A09 `lido_por` uuid[], F05, F06, F33; F18 sem G09 por causa do índice legado), sinais, leitura e consultas (F38, F32, F39, F40) e rotina/travas (F11a, F11c, núcleo F30, papel `rotina_no_show` sem credencial). Suíte `test:s2-3e` 22/22 integrada à CI cumulativa; sem acesso ao hospedado, sem E-07, sem S2.4. Aguarda auditoria independente.

### PL-2026-12-16-035 — S2.3e: revisão H01–H06 (PR #46)
- Auditoria independente do PR #46 (SHA `dc9c5af6`) corrigida nas 4 migrations ainda não integradas: trava de dia e chaves de sinal em formato ISO independente de DateStyle, controle de acesso de `grade_bloco`, elegibilidade de F11a por `dia_operacional()` com posse avaliada após as travas, `detalhe` de F11c restrito a códigos técnicos controlados, F32 da Osteria conforme a matriz 8.3 (decisões pendentes registradas). Cadeia de 32 `6f11e904ab5fb34d0854cadf364a3b5e2d21df34552684f83479c5b84f86c8ce`; G09 segue desativado; sem S2.4.

### PL-2026-12-16-036 — S2.3e: adendo H06 (decisões do proprietário)
- F32 da Osteria passa a devolver `versao` (necessária às futuras F14a–c) e a listar só reservas reais não canceladas na janela autorizada; restrições de dados pessoais e financeiros preservadas; `grade_bloco` confirmada restritiva em todos os contextos de identidade e papel. Decisões em `docs/S2.3e-adendo-H06.md` (EEP intacta). Cadeia de 32 `b26930a2c52a458920b72fd2fc3354621b89dee36d75ada6ac5d5021218f543f`; sem S2.4.

### PL-2026-12-16-037 — S2.4: segurança do banco, RLS, privilégios e prova técnica E-07 (PR draft)
- Duas migrations incrementais não destrutivas (cadeia de 34 `9f6a2302ec2d319b76ab39e01e0ba9efbf45c7d20933de05d4ccd8af02ae890c`): fechamento dos privilégios legados (tabelas de dados pessoais, log, notificações, vistas e `heartbeat` sem acesso direto de `anon`, `authenticated` e `service_role`; leitura de configuração só por perfis autorizados), RLS explícita com substituição das políticas "Autenticados podem …", privilégios padrão futuros sem acesso, superfície de EXECUTE reduzida (`grade_bloco` sem EXECUTE de API, guarda H03 mantida) e P01 (publicação Realtime exatamente `config_dia`, `config_sistema`, `sinais_realtime`; T12 com política de leitura por perfil ativo). Nada concedido ao `bi_leitura`; vistas, índice `notificacoes_reserva_unica` e demais estruturas legadas preservados; G09 desativado.
- Prova técnica E-07 como protótipo descartável de teste (livro-razão por transação + constraint triggers diferidos): AC-LOG-07 e AC-LOG-10..15 comprovados, inclusive cenários adversariais; **não instalado na cadeia oficial**; F19/F31 definitivas e funções dependentes seguem bloqueadas até nova autorização. E-16 (`pg_locks`) viável só como verificação complementar (sem função oficial); E-15: nenhuma chave de serviço no repositório. Suíte `test:s2-4` 31/31 na CI cumulativa. Impacto: o aplicativo legado e o keep-alive de `heartbeat` perdem acesso direto (sem deploy; decisão do proprietário). Detalhes em `docs/S2.4-relatorio.md`; sem acesso ao hospedado.

### PL-2026-12-16-038 — S2.4: correções da auditoria independente H01–H06 (mesmo PR #47)
- Data: 2026-12-17. Responsável: Claude. Escopo: somente H01–H06 no PR #47 (draft); sem merge, deploy, acesso ao hospedado ou etapa posterior.
- Correções no protótipo de teste E-07 (constraint trigger do ledger em INSERT e UPDATE; `dados_depois` integral; derivadas atribuídas pela reserva de origem; cabeçalho e autoria validados; canonização independente de DateStyle/fuso) e na migration 33 ainda não integrada (`service_role` sem SELECT em `sinais_realtime`, matriz 8.3). 32 migrations, EEP, rastreabilidade e adendo H06 intactos.
- Testes: `test:s2-4` 35/35 (EH01, EH03, EH04, EH05 novos; E3, 05, 05b, 06, 11 reforçados); fail-before no SHA `c5a1d45` registrado em `docs/S2.4-relatorio.md` §8.1; cadeia de 34 `f79dc0fe7f95376aa5d80c28715ad3c6b2c7cbd049b3f9ca8393aec7097b4634`; bateria cumulativa local verde; Vitest 889/860/29 (baseline).
- Próxima ação: nova auditoria independente do ChatGPT; aguardar autorização expressa do proprietário.

### PL-2026-12-18-039 — S2.4: revisão complementar H07–H09 (mesmo PR #47)
- Data: 2026-12-18. Responsável: Claude. Escopo: somente H07–H09 no PR #47 (draft); sem merge, deploy, acesso ao hospedado, F14/F37/F19/F31 definitivas ou etapa posterior.
- H07: exceção de atendimento em curso restrita a F14c/F14d/F37 no protótipo (perfis, transições, campos); H08: E10 sem falso positivo (fixture do dia operacional, asserção explícita) e derivada criada+resolvida na mesma transação com log de entidade; H09: cobertura de `config_sistema`, `horarios_servico` e `mesas`. Migrations e cadeia inalteradas.
- Testes: `test:s2-4` 38/38 (EH07, EH08, EH09 novos; E9, E10 reescritos/reforçados); fail-before registrado em `docs/S2.4-relatorio.md` §8.2.
- Próxima ação: nova auditoria independente do ChatGPT; aguardar autorização expressa do proprietário.

### PL-2026-12-18-040 — S2.4: verificação residual H08.1 (mesmo PR #47)
- Data: 2026-12-18. Responsável: Claude. Escopo: somente H08.1 no PR #47 (draft); sem merge, deploy, hospedado ou etapa posterior.
- Confirmado: `dados_antes` da resolução (op B) de notificação derivada criada pela op A na mesma transação saía nulo; agora = estado imediatamente anterior à resolução (protótipo E-07 `estado_pre_resolucao`/`antes_esperado`); mesma operação segue nulo. EH08 (4) reforçado; fail-before no `6a9efbe`; migrations e cadeia inalteradas.
- Próxima ação: nova auditoria independente do ChatGPT; aguardar autorização expressa do proprietário.

### PL-2026-12-20-041 — S2.4b: implementação definitiva de F19/F31 (G10)
- Data: 2026-12-20. Responsável: Claude. Escopo: exclusivamente o mecanismo de auditoria definitivo (autorizado pelo proprietário, a partir da prova E-07 homologada); sem merge, deploy, hospedado, funções de negócio ou etapa posterior.
- Entregue: 3 migrations incrementais após as 34 (inclui chaves identificadoras imutáveis; schema interno `aud_interno`: ledger técnico, captura nas 7 entidades, F31 `registrar_auditoria`, F19 diferida, controle e limpeza segura do ledger); cadeia de 36 `a6fef02d817cb440e7c1615d4d19383bf1648664f0af9f097918ae84a072e952`; `test:s2-4b` 38/38 na CI cumulativa. F19 em DEFINER (divergência da EEP justificada no relatório). Nenhuma retenção/agendamento/credencial criada; E-09 pendente.
- Próxima ação: auditoria independente do ChatGPT; aguardar nova autorização expressa do proprietário.

### PL-2026-12-22-042 — S2.4b: revisão corretiva S24B-01..04 (PR #48)
- Data: 2026-12-22. Responsável: Claude. Escopo: exclusivamente os achados S24B-01..04 da auditoria independente (autorizado pelo proprietário); sem merge, deploy, hospedado, F11b, F35 ou funções públicas; mesma branch e PR (draft).
- Confirmados S24B-01 (pendência sem alterar a reserva), S24B-02 (LOGIN/LOGOUT) e S24B-03 (execução inexistente aceita); S24B-04: divergência F19 DEFINER justificada por prova (adendo proposto, não ratificado). Correções nas migrations 35–36 (cadeia de 37 `344fd88ef6eab88b491485507e193f2a86b205335534e5ea6612af24b1580bff`); 34 migrations, EEP e rastreabilidade intactas.
- Evidências: fail-before `e24c4d0` (4 testes vermelhos em PG 17); código testado `62c876c` com `test:s2-4b` 47/47, replay 37/37, diferencial e regressões verdes, Vitest 889/860/29 (baseline).
- Próxima ação: nova auditoria independente do ChatGPT; decisões pendentes no relatório §9.1.

## PL-2026-12-24-043 — S2.4b: revisão corretiva final S24B-05..07 (PR #48, draft)
- S24B-05 confirmado e corrigido: execução válida de `fechar_no_shows` só legitima o fechamento de no-show de reserva e suas notificações. S24B-06 confirmado e corrigido: só F31 insere em `reservas_log`.
- S24B-07: a hipótese de que o INVOKER exigiria escrita no ledger foi refutada; DEFINER mantido por isolamento (adendo proposto, não ratificado).
- Evidências: fail-before `6745a58` (45/49 em PG 17); código testado `bbdaef1` com `test:s2-4b` 50/50, replay 37/37, diferencial e regressões verdes, Vitest 889/860/29 (baseline). Cadeia de 37 `6b20200014a2c231905cd5ac66e302eb6ddf2b1b443f34dc2e684a7fe449f799`.
- Próxima ação: auditoria independente do ChatGPT e nova autorização do proprietário.

## PL-2026-12-26-044 — S2.4b homologada; S2.5: comparação estrutural E2 (PR draft)
- Pós-merge da S2.4b: PR #48 integrado e homologado (main `1756f569bd434ba9cabd98f4493229a529259a8c`); CI pós-merge dentro do baseline, PostgreSQL harness aprovado, `test:s2-4b` 50/50, replay 37/37 `aprovado_com_ressalvas`, Vitest 889/860/29, detector sem novas regressões, S24B-01..07 aprovadas. Ratificadas pelo proprietário as decisões D1–D4 (texto em `IA_ESTADO.md` §13).
- S2.5: especificação esperada registrada antes da captura; 482 itens (345 A, 1 B, 28 C, 59 D, 16 E, 17 F, 16 G, 0 H). Bloqueador: o legado de unicidade de notificação impede G09 e as notificações da F11b. Defeito: falta a CHECK de `fora_grade_roomservice`. EEP, rastreabilidade e as 37 migrations inalteradas. Relatório `docs/S2.5-relatorio.md`.
- Próxima ação: auditoria independente do ChatGPT e nova autorização do proprietário. S2.5 não homologada.
- Revisão corretiva E2-01..E2-05 (mesmo PR #49, sobre `3f80957`): comparador deixa de aceitar objetos por nome e de absorver concessões a `service_role`; auditoria comparada gatilho a gatilho; classe D restrita a ratificação explícita. Resultado: 500 itens (403 A, 1 B, 28 C, 9 D, 16 E, 4 F, 39 G). Nenhuma divergência nova no banco; 23 divergências aguardam ratificação ou revisão. Substitui a contagem de 482 itens acima.

## PL-2026-12-26-045 — FF1: primeira fatia funcional pós-E-07 (PR draft)
- Data: 2026-12-26. Status: aguardando auditoria. Tipo: funcionalidade de banco. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: migrations `20261226100000`–`100300`, `scripts/ff1/`, `package.json`, `.github/workflows/pg-harness.yml`, `scripts/s2-4b/testes-s2-4b.mjs`, `docs/FF1-*`, checkpoints, `IA_ESTADO.md`. Relacionados: PL-2026-12-26-044. Substitui: —.
- Pós-merge do PR #49: main `fba433bdefd960731af39e6c1860baa26092fda1`; diagnóstico E2 aprovado.
- Entregue: F35, F36, F41, F26, F27, F28, CHECK de room service, G01 em `mesas` (S2-D24) e sinal de mesa desativada em `ler_reservas`. Cadeia de 41 `7ee90a0d2ec965b83247a24d2ce34390c5ce501cd27a8f9cba8ab65e77cee08e`. Decisões FF1-D1..D6 no `IA_ESTADO.md`.
- Evidências: commit de código `58002bc`: `test:ff1` 19/19, suítes anteriores verdes, replay 41/41, Vitest 889/860/29 sem novas regressões. Sem hospedado, merge ou deploy.
- Próxima ação: auditoria independente do ChatGPT e nova autorização do proprietário.

## PL-2026-12-27-046 — REL: identidade do cliente e histórico de visitas (requisito e análise)
- Data: 2026-12-27. Status: aguardando decisões. Tipo: requisito de negócio. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: `docs/REL-cliente-relacionamento.md`, `IA_ESTADO.md`, `docs/FF1-relatorio.md`, checkpoint da FF1. Relacionados: PL-2026-12-26-045. Substitui: —.
- Registrado: REL-D1..D5. Diagnóstico: indicadores são calculáveis a partir das reservas, mas nome, apartamento, código e telefone não são preservados por reserva; o app atual une e divide cadastros; a base nova não tem busca de clientes; a proteção de anonimizado não existe; o histórico hospedado não está coberto (E-13).
- Sem mudança de código, banco ou EEP. Próxima ação: decisões REL-Q1..Q7 e auditoria independente.

## PL-2026-12-27-047 — FF1: revisão final (REL-Q1, FF1-02, FF1-03) e decisões de relacionamento (PR #50, draft)
- Data: 2026-12-27. Status: aguardando auditoria. Tipo: correção e decisão de negócio. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: migrations `20261226100100` e `100200`, `scripts/ff1/`, manifesto FF1, `docs/REL-*`, `docs/FF1-*`, checkpoint, `IA_ESTADO.md`. Relacionados: PL-2026-12-27-046. Substitui: —.
- F36 recusa anonimizado (`RS006`); capacidade coerente com o dia operacional; suíte exige a cadeia exata. REL-D6..D12 registradas; adendo proposto, não ratificado.
- Evidências: fail-before `5dadd9c`; código `698109a`: `test:ff1` 23/23, suítes anteriores verdes, replay 41/41, Vitest 889/860/29 sem novas regressões; cadeia de 41 `d158713e4ac42049e491d1447b0078e07911120025ce1bb4089932a76a2e5776`.
- Próxima ação: auditoria independente do ChatGPT e nova autorização do proprietário.

## PL-2026-12-27-048 — FF1 integrada; REL-01: especificação de identidade, contexto e habitués (PR draft)
- Data: 2026-12-27. Status: aguardando auditoria. Tipo: integração e especificação. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: `docs/REL-*`, checkpoints, `IA_ESTADO.md`. Relacionados: PL-2026-12-27-047. Substitui: a regra única de "revincular" do adendo v1.
- PR #50 integrado (main `f5bd4c5`) e homologado. Direção do adendo aprovada; separados duplicidade, troca de titular e vínculo errado; plano da REL-02 proposto. Nada ratificado além da direção.
- Sem código, migration, banco ou EEP. Próxima ação: auditoria independente e decisões P1–P8 e E9-1..E9-3.

## PL-2026-12-28-049 — REL-01: decisões P1–P8 e E-09 e revisão REL-H01..H08 (PR #51, draft)
- Data: 2026-12-28. Status: aguardando auditoria. Tipo: decisão de negócio e especificação. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: `docs/REL-*`, checkpoint da REL-01, `IA_ESTADO.md`. Relacionados: PL-2026-12-27-048. Substitui: a recomendação de manter `roomservice` como tipo e os itens revisados da v2.
- Aprovadas: P1, P3, P4, P7, E9-1 (finalidade), E9-2 (princípio, sem exceção ao G08), E9-3 (direção). Direção sem forma física aprovada: P2 (preferência por separar modalidade), P5, P6, P8.
- Sem código, migration, banco, workflow ou EEP. Próxima ação: nova auditoria independente e autorização do proprietário.

## PL-2026-12-28-050 — REL-01: decisões finais P2, P4, P5, P6 e revisão REL-H09..H12 (PR #51, draft)
- Data: 2026-12-28. Status: aguardando auditoria. Tipo: decisão de negócio e especificação. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: `docs/REL-*`, checkpoint da REL-01, `IA_ESTADO.md`. Relacionados: PL-2026-12-28-049. Substitui: transição B1–B3 e o marcador `titular_presente`.
- Aprovados: categoria e modalidade independentes em fatia própria antes da FF2; solicitante ausente na reserva; presença em três estados; entrega confirmada; correção de identidade após chegada ou com pagamento só pela gerência; `principal_id` na REL-02; F21 sem substituição; ordem de travas; direção do log condicionada à E-09.
- Sem código, migration, banco ou EEP. Próxima ação: auditoria independente e autorização do proprietário.

## PL-2026-12-29-051 — REL-01 homologada; REL-02 implementada (PR draft)
- Data: 2026-12-29. Status: aguardando auditoria. Tipo: implementação de banco. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: migration `20261229100000`, `scripts/rel-02/`, `scripts/ff1/testes-ff1.mjs`, `docs/REL-02-*`, workflow, `package.json`. Relacionados: PL-2026-12-28-050.
- Decisões: D1–D7 (adendo §11). D5 amplia P8 com a última visita, só em adendo futuro.
- Reservas passam a guardar apartamento e código de hospedagem; cadastro ganha o campo de principal sem unificação; F36 devolve sete campos. Sem deploy, merge ou dado real.
- Próxima ação: auditoria independente e autorização do proprietário.

## PL-2027-01-01-052 — Piloto pela alternativa C; REL-02, fila do piloto e PIL-00 integradas
- Data: 2027-01-01 (registro reconciliado). Status: integrado. Tipo: decisão de produto e integração. Solicitado por: proprietário. Responsável pelo registro: Claude.
- Arquivos afetados: PRs #52, #53 e #54. Relacionados: PL-2026-12-29-051. Substitui: a premissa de que a recepção opera o aplicativo.
- A planilha é o sistema oficial; aplicativo e banco atuais são de teste (banco descartável, sem autorização de exclusão).
- Aprovada a alternativa C: base reconstruída, aplicativo adaptado em fatias. Decisões D1–D7 em `docs/PIL-00-caminho-critico.md` §0.
- #52 integrado em `6f9cd86`, #53 em `4b5ae5c`, #54 em `bf7dae4`, após auditoria do ChatGPT. Sem deploy, cobrança ou acesso hospedado.

## PL-2027-01-01-053 — C1 (MOD): plano com D1–D6 ratificadas e proteção G11 corrigida (PR #57, draft)
- Data: 2027-01-01. Status: aguardando autorização. Tipo: planejamento e correção documental. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: `docs/C1-MOD-plano.md`, checkpoint, `IA_ESTADO.md`, `productlog.md`, `docs/PIL-00-*`, `docs/PILOTO-E-EVOLUCAO.md`. Relacionados: PL-2027-01-01-052.
- D1: abortar com reservas existentes. D2: `RS016` preservado, substituto em suíte nova. D3: modalidade aos quatro perfis nas linhas que já veem. D4: V02 usa a categoria **da reserva** (mudança de cadastro não altera indicadores); E-01 aberta. D5: `nao_informado` só na importação (REL-AC-52 parcial). D6: modalidade sem padrão.
- Erro corrigido: o plano citava voltar reserva real a linha sem cliente, o que G11 proíbe. Aprendizado: conferir o plano contra os gatilhos de proteção do histórico antes de propor transições.
- Sem código, migration, teste ou banco. Próxima ação: autorização do proprietário para implementar.

## PL-2027-01-01-054 — C1 (MOD) implementada: categoria e modalidade separadas (PR draft)
- Data: 2027-01-01. Status: aguardando auditoria. Tipo: implementação de banco. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: migration `20270101100000`, `scripts/c1-mod/`, uma linha em `scripts/ff1/` e `scripts/rel-02/`, `docs/C1-MOD-*`, `docs/REL-adendo-proposto.md` (§12), workflow, `package.json`. Relacionados: PL-2027-01-01-053 (plano integrado pelo PR #57).
- `roomservice` deixa de ser tipo de cliente; `modalidade` passa a definir o serviço. Com reserva existente ou room service, a migration aborta.
- Ressalvas: REL-AC-52 parcial; E-01 aberta; atomicidade depende de executor que rode o arquivo numa transação. Sem deploy, merge, banco hospedado ou dado real.
- Próxima ação: auditoria independente e autorização do proprietário.

## PL-2027-01-01-055 — C1 sincronizada com os PRs #55 e #56; análise de atomicidade e de categoria
- Data: 2027-01-01. Status: aguardando auditoria. Tipo: integração e análise. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: merge da main em `claude/c1-mod-implementacao-20270101`, `docs/C1-MOD-relatorio.md`, checkpoint, `IA_ESTADO.md`, `docs/PILOTO-E-EVOLUCAO.md`. Relacionados: PL-2027-01-01-054.
- Achados: sem transação e sem parada no erro a migration fica parcial; a linha REL-AC-53 do plano promete `RS006` para categoria na troca de titular, mas a regra vigente recaptura. Nada foi alterado no comportamento; duas decisões do proprietário pendentes.
- Aprendizado: conferir cada linha de teste do plano contra o que a suíte de fato exercita.

## PL-2027-01-01-056 — C1: migration 43 atômica por bloco DO; recaptura de categoria ratificada
- Data: 2027-01-01. Status: aguardando auditoria. Tipo: correção. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: migration `20270101100000`, suíte e manifesto da C1, `docs/C1-MOD-{plano,relatorio,rastreabilidade}.md`, checkpoint, `IA_ESTADO.md`. Relacionados: PL-2027-01-01-055.
- `BEGIN/COMMIT` foi descartado: quebrava a suíte antiga do harness e encerrava transação externa. O bloco `DO` dá atomicidade sem esses efeitos; executor hospedado não verificado.
- Aprendizado: rodar as suítes antigas com a solução proposta antes de recomendá-la; testes que clonam bancos devem descartá-los.

## PL-2027-01-01-057 — C1: sincronização final com o PR #59
- Data: 2027-01-01. Status: aguardando auditoria. Tipo: integração. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: merge da main em `claude/c1-mod-implementacao-20270101`, `IA_ESTADO.md`, `docs/C1-MOD-relatorio.md`, checkpoint. Relacionados: PL-2027-01-01-056.
- Sem mudança funcional na C1. Executor hospedado não verificado; REL-AC-52 parcial; E-01 aberta.
- Próxima ação: auditoria e autorização do proprietário para o merge.

## PL-2027-01-01-058 — C2: análise e plano do motor de criação de reservas
- Data: 2027-01-01. Status: aguardando auditoria. Tipo: planejamento. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: `docs/C2-plano.md`, checkpoint, `IA_ESTADO.md`, `productlog.md`, `docs/PIL-00-caminho-critico.md`, `docs/PILOTO-E-EVOLUCAO.md`. Relacionados: PL-2027-01-01-057 (C1 integrada pelo PR #58).
- Somente documentos; nada implementado ou executado. Decisões D1–D9 pendentes; LAB-INT-01 não disponível à sessão.
- Próxima ação: auditoria e autorização expressa do proprietário.

## PL-2027-01-01-059 — C2: revisão 2 do plano, com as ressalvas da auditoria
- Data: 2027-01-01. Status: aguardando nova auditoria. Tipo: planejamento. Solicitado por: proprietário. Responsável: Claude.
- Arquivos afetados: `docs/C2-plano.md`, checkpoint, `IA_ESTADO.md`, `productlog.md`. Relacionados: PL-2027-01-01-058.
- Somente documentos; nada implementado ou executado. Decisões D1–D12 pendentes; LAB-INT-01 não verificado.
- Próxima ação: auditoria e autorização expressa do proprietário.
