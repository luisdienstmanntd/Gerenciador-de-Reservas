# CP F2.1b.1 — Codex — 2026-12-11 (America/Sao_Paulo)

Branch: `docs/f2-1b1-metadata-draft`. Base: `f409573ce81279adca04365bd537fb385f4812ac`. Estado: aguardando aceite; a nova coleta sanitizada está preservada no repositório privado e depende de revisão independente antes de ser reutilizada como baseline.
Escopo autorizado pelo proprietário em 2026-12-11: integrar PR #25 no SHA aprovado; depois confirmar identidade e coletar metadados/histórico Supabase somente leitura. Proibidos dados individuais, segredos, escritas, DDL, migrations, db push, repair, Auth/RLS/permissões, backup real, restore, deploy, Mercado Pago, Cozzigo, F2.1b.2/.3.

## Registro histórico — primeira coleta não preservada

Os fatos desta seção e da seção seguinte descrevem a primeira coleta, anterior à retomada; seus artefatos não foram preservados.

## Feito

- PR #25 foi integrado por merge commit, no SHA aprovado `9e43d2551be456d40cbfd03cdbb3238e7bc0434e`, sem bypass. Main resultante: `f409573ce81279adca04365bd537fb385f4812ac`.
- CI pós-merge 48683569942: `installation-windows`, `isolated-checks` e `regressions` passaram. Vitest: 794 testes, 765 aprovados e 29 falhas conhecidas; detector sem novas regressões (`added: []`, `removed: []`, `changedErrors: []`).
- O SHA da main e o resultado foram comunicados no PR #26 para sincronização do Claude; nenhum arquivo, branch ou harness do Claude foi modificado.
- Identidade Supabase cruzada antes da consulta: ID autorizado, ref listado na conta, URL atual no cliente do repositório e evidência F0.2 coincidem.
- Coleta somente leitura executada para versão PostgreSQL, histórico de migrations e metadados de catálogo pedidos. Consultas de catálogo SQL encapsuladas em transação read-only. Nenhuma linha de reserva, hóspede, usuário ou pagamento foi selecionada; segredos e Vault não foram consultados.
- Comparação sanitizada com F0.2/F0.2B e F2.1a registrada em `docs/F2.1b.1-metadados-hospedados.md`; histórico remoto tem 6 entradas para comparar com 20 arquivos versionados. Existem coincidências exatas de versão/nome, candidatos com versão diferente e entradas sem arquivo exato; conteúdo/efeito não foram inferidos.
- A ressalva F4.0 foi incorporada: a migration `20261021005822` tem controle transacional próprio; replay descartável de 20 migrations não comprova equivalência com produção.

## Evidências

- Fontes históricas: `docs/F0.2-auditoria-supabase-hospedado.md`, `docs/F0.2B-auditoria-complementar-sanitizada.md`, `docs/F2.1a-inventario-migrations.md`, código do cliente e catálogo lido em 2026-12-11 UTC.
- F0.2/F0.2B públicos trazem categorias e não snapshot detalhado por objeto; não é possível determinar todas as alterações desde 2026-12-07.
- A ferramenta de histórico retornou versões/nomes, sem conteúdo SQL. A listagem de tabelas trouxe contagens agregadas incidentais, excluídas dos artefatos. Nenhum dado individual foi lido.
- Nenhum teste de aplicação foi necessário para esta coleta documental; nenhuma migration, escrita, backup/restore, deploy ou alteração hospedada foi executada.
- Na primeira coleta, a evidência detalhada não foi preservada porque, naquele momento, não havia local privado durável designado. Na retomada documentada abaixo, uma nova coleta sanitizada foi preservada em repositório privado; detalhes não foram publicados no repositório público.

## Pendências e riscos

- A lista de histórico confirma registros, não conteúdo/efeito equivalente. Não se declarou migration equivalente ou ausente em efeito.
- F2.1b.2 depende de revisão independente e aceite da suficiência das evidências preservadas, do harness F4.0 integrado/aprovado e de autorização específica. Não duplicar o harness.
- F2.1b.3 não iniciada; requer autorização e política de recuperação. Schema sintético com dados sintéticos é distinto de backup real com dados pessoais; dados reais não devem ser usados em desenvolvimento.
- F4.1 segue bloqueada até baseline aprovado e replay reproduzível, incluindo tratamento da ressalva de atomicidade.

## Próxima ação exata

Revisão independente do PR draft #28, seus checks e as evidências privadas preservadas. A reutilização como baseline depende de revisão e autorização específicas; F2.1b.2 também aguarda conclusão/aprovação do PR #26 e autorização própria.

## Retomada — coleta privada autorizada em 2026-12-11

- Identidade cruzada com cliente versionado e referência F0.2, repositório de destino PRIVATE e permissão de escrita verificados. Agente: Codex. Coleta `20261211T121158Z_F2.1b1_codex`, 12:12:02 UTC; catálogo por transação read-only, histórico e SQL por consultas separadas em leitura. Nenhum registro individual, Auth, segredo ou conteúdo do Vault consultado; nenhum comando SQL de migration executado.
- Primeira leitura exploratória anterior ao ID não retida; pasta exclusiva criada e identidade reconfirmada antes de repetir coleta que originou os artefatos. A coleta anterior histórica também não foi preservada.
- Evidências sanitizadas e SQL autorizado em branch privada `evidencias/f2-1b1-coleta-20261211`; commit dos artefatos `ff0dc7d2bace7c487b9ef574fd2342e061d19a9f`; head privado após painel `ac55c7416a54a67d941bb2bbf03ec2f2feb18330`. `coleta.json`, consultas, histórico, catálogo, SQL remoto e manifesto estão persistidos. SQL de seis entradas disponível por consulta posterior, embora listagem não o ofereça.
- SHA-256: 18 artefatos no manifesto, calculados com hashlib; conferência com `Get-FileHash` e blobs recebidos do remoto sem divergências. Revisão independente humana/IA não foi realizada. Campos de catálogo não incluem definições e predicados; histórico e catálogo não têm snapshot comum.
- F2.1b.2/.3 não iniciadas nem autorizadas; PR #26 e PR #10 preservados. Próxima ação: CI do PR #28, revisão independente da evidência privada, hashes e resumo público; aguardar decisão.

## Sincronização documental com main — 2026-12-11

- Retomada autorizada no PR #28, head inicial `3e0b870fd9af4f28daad65d00f6a9e71b616631b`; main confirmada `1280b161091be117c070be8a175a1fd79b0877da`. Sincronização por merge controlado sem rebase ou force push.
- PR #26/F4.0 integrado em `714351efb8913566c1d12b5101aec0220e38e77c`; PR #29, documentação, integrado em `1280b161091be117c070be8a175a1fd79b0877da`. Preservados registros de Claude e Codex, código do harness e proveniência da coleta. Main CI 48786115557: três checks aprovados, 765 testes aprovados e 29 falhas conhecidas, detector sem adições ou remoções.
- Conflitos restritos ao painel e productlog; no productlog preservado o texto da main e o registro da coleta, com título documental distinto para evitar duplicidade de identificador. Linhas CRLF existentes foram preservadas; o arquivo já continha finais mistos na main.
- A primeira coleta segue histórica e não preservada; a atual `20261211T121158Z_F2.1b1_codex` permanece na branch privada, sem alteração dos 18 arquivos do manifesto. Nenhuma consulta Supabase, alteração hospedada, migration ou deploy. F2.1b.2/.3 e F4.1 não iniciadas. Próxima ação: CI do SHA final e revisão independente do PR #28; não integrar sem autorização.

## Ajustes após segunda auditoria independente

- SHA auditado `2646375ac70a544f5f8a441d64d522e4531c687a`; revisão solicitou correções documentais antes de nova revisão, sem aprovação de merge. Painel identifica o estado atual e demarca histórico; relatório separa coleta atual e anterior.
- Achado informado pelo revisor: SQL histórico de migration prevê cópias de tabelas operacionais. A existência atual, privilégios, retenção e eventual exposição de dados pessoais permanecem desconhecidos; verificar apenas em atividade futura especificamente autorizada. Nenhum SQL ou consulta hospedada executado nesta rodada.
- Evidências privadas e manifesto preservados sem recálculo; F2.1b.2/.3 e F4.1 não iniciadas. Próxima ação: CI do SHA resultante e nova revisão independente; sem autorização de merge.

## Ratificação e parecer independente — atualização documental

- O proprietário ratificou a consulta somente leitura dos SQL históricos exclusivamente como evidência documental; nenhum SQL autorizado para execução. Segundo a comparação documental do Claude informada pelo proprietário, quatro das seis migrations hospedadas têm conteúdo executável idêntico a versões locais; isso não prova efeito atual ou equivalência integral.
- A coleta nomeia `hospedes_tipo_check`, sem definição; não comprova os valores aceitos. A consulta da coleta atual excluiu Vault e não permite concluir presença ou ausência. Históricos anteriores preservados como históricos.
- Parecer do Claude ainda deve ser registrado por ele em revisão nova no repositório privado; solicitação registrada na issue privada #1, sem garantia de entrega direta. Não alterar nem substituir os 18 artefatos. Nenhuma consulta Supabase, coleta complementar ou SQL executado nesta rodada. F2.1b.2/.3 e F4.1 não iniciadas.
- O workflow Quality contém SQL em PGlite e, por restrição expressa, não deve ser executado nesta rodada. O commit usa instrução de não acionamento; checks permanecem pendentes e sem bypass. Próximo passo: revisão independente e decisão sobre validação futura.

## Revisão documental do SHA 644b652 — ajustes

- O ChatGPT registrou revisão documental no GitHub e reproduziu a comparação dos seis conteúdos históricos com migrations locais. Segundo o parecer, foram ignorados comentários e espaços em branco fora de literais SQL, preservando inclusive corpos dollar-quoted: quatro correspondências sob esse critério; duas entradas sem par equivalente entre os arquivos examinados. Isso não é igualdade byte a byte nem comprova efeitos no banco.
- O parecer independente do Claude nos artefatos privados continua pendente; issue privada #1 sem parecer no momento da verificação. A afirmação não fundamentada de efeitos compatíveis pontuais foi retirada da matriz. Nenhuma consulta ao Supabase, execução de SQL, coleta complementar ou alteração nos 18 artefatos.
- CI do SHA `644b6523c02be2f126ac020dc6d642a255f0cbb7` não executada; checks pendentes. A mesma restrição impede acionar workflows com SQL no novo SHA, que usa `[skip ci]` sem bypass de proteção. Próxima ação: revisão documental independente, parecer privado de Claude e decisão específica sobre a CI antes de eventual integração. F2.1b.2/.3 e F4.1 não iniciadas.

## Auditoria documental do SHA 5b77ab5

- A revisão do ChatGPT registrada no GitHub considerou favoráveis as correções de método e matriz no SHA `5b77ab57b347e6c00e121c5e8f803d304cf59e46`, com aceite documental final pendente destes ajustes de checkpoint e painel. Não é aprovação de merge nem autorização de nova fase.
- Consulta direta ao GitHub por esse SHA retornou **zero workflows associados**: CI não executada e checks obrigatórios pendentes/não aprovados. A CI não será acionada enquanto o workflow contiver execução de SQL proibida nesta rodada; o novo commit documental também usa `[skip ci]` e seu head/checks devem ser confirmados no GitHub. Sem bypass ou alteração da proteção.
- A revisão documental do ChatGPT é distinta do parecer independente de Claude sobre os artefatos privados, ainda pendente; a issue privada #1 não tinha comentários na conferência. Aguardar nova auditoria independente. Nenhum SQL, consulta Supabase, alteração dos 18 artefatos, merge ou início de outra fase.

## Autorização específica da CI existente

- Proprietário autorizou exclusivamente os testes automatizados existentes do PR #28, incluindo SQL em PGlite descartável com dados sintéticos. Head de referência `aa48c6b0d6088ff9325488f434c94cc6d7862efe`; main `1280b161091be117c070be8a175a1fd79b0877da`. A proibição anterior de SQL nesta rodada foi revogada somente para os testes existentes isolados da CI.
- O workflow usa ambiente sem rede; o teste SQL lê arquivos de migrations versionados no repositório e dados sintéticos, sem acessar ou executar os artefatos de SQL histórico recuperados da coleta privada. Proibidos Supabase hospedado, migrations em produção, alteração dos 18 artefatos, PR #10, deploy, merge e F2.1b.2/.3 ou F4.1.
- Commit documental normal aciona a CI sem alterar testes, manifesto, detector, dependências ou proteção. Conferir `installation-windows`, `isolated-checks`, `regressions` e resultado real do Vitest comparado ao baseline 794/765/29. Resultados pertencem ao SHA executado; verificar no GitHub após o push. Próximo passo: revisão independente; PR #28 permanece draft.

## Referência ao parecer independente do Claude (registro posterior)

Este registro **supera os trechos acima que dão o parecer do Claude como pendente**, preservados como histórico. Nenhum dos 18 artefatos originais nem o `coleta.json` da coleta foi alterado; complementos de proveniência devem ser registrados separadamente, sem sobrescrever evidências.

- **Onde está:** repositório privado `osteria-evidencias-privadas`, branch `revisao/f2-1b1-claude-20261211`, commit `571998bfedda1df16f48de93adfe57010b642f0c`, pasta `evidencias/revisoes/20261211_F2.1b1_revisao-independente_claude/` (`PARECER-F2.1b.1-CLAUDE.md`, `verificacao-hashes.txt`, `manifest.sha256`). SHA-256 do parecer: `e5d5e48c6c41447a0691fd8dd7af4ae93388dc0fa6ac75f4ab3da7f03e49850d`; da verificação: `33dad1a8c31b221424a095c4bf2b10b3a90d63c32719ee98b332dd8315dae6c5`. Conteúdo remoto conferido pelo revisor após a publicação; a pasta da coleta no novo branch é idêntica à do branch de evidências.
- **Verificação dos hashes:** 18/18 artefatos conferem com o manifesto (`sha256sum -c` e `hashlib`); 17 hashes internos do `coleta.json` coincidem; sem arquivo extra; nenhuma alteração na pasta da coleta desde `ff0dc7d`.
- **Conclusão:** **aprovado com ressalvas** para retenção, inventário nominal do schema `public` e evidência documental de histórico. **Não constitui aprovação de baseline semântico nem de segurança.** Quatro das seis migrations hospedadas têm texto executável idêntico a arquivos locais (por normalização de espaços e, em um caso, de comentários); isso não prova equivalência de efeitos, aplicação integral nem estado atual.
- **Ressalvas e limitações principais:** definições de constraints, policies, índices, views e funções não foram coletadas (o nome `hospedes_tipo_check` não prova os valores aceitos); Vault excluído pelo filtro da consulta, sem conclusão; catálogo restrito ao schema `public`, sem EXECUTE de funções, `service_role`, proprietários e event triggers; catálogo e histórico sem snapshot comum; sem prova de execução read-only além da análise do SQL. Deriva provável entre migrations locais e esquema hospedado (colunas, índices e uma view sem origem textual local), por busca heurística; o replay local das 20 migrations provavelmente não reproduz o hospedado. Migration `20261021011424` prevê cópia integral de três tabelas operacionais em schema de backup fora do alcance do catálogo; existência, ACL e conteúdo desconhecidos, risco de dado pessoal a verificar só com coleta complementar autorizada de metadados.
- **Correções documentais apontadas:** alinhar o relatório público às evidências preservadas, retirar afirmações sem suporte (constraint de domínio e Vault) e completar a proveniência em registro separado.
- **Não executado nesta rodada:** consulta ao Supabase hospedado, SQL histórico, coleta complementar, F2.1b.2/.3, F4.1, merge. A decisão sobre merge e fases é exclusiva do proprietário. O resultado da CI é do SHA em que foi executada: conferir no GitHub.
