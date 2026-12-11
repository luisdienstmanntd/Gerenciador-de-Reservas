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
