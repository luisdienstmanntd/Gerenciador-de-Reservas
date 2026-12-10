# IA_ESTADO — Painel central de continuidade (Osteria Di Lucca)

Repositório público. Leia primeiro `AGENTS.md` e `CLAUDE.md`, depois este painel, depois **confira o estado real do GitHub** (o GitHub prevalece sobre este arquivo). Este painel descreve estado, não histórico; o histórico está em `docs/checkpoints/` e `productlog.md`. Nada aqui autoriza merge, deploy, migration, mudança de permissões ou escrita no banco.

- Última atualização: 2026-12-10 (America/Sao_Paulo), proposta documental F2.1a pelo Codex; compare com GitHub antes de agir.
- Como atualizar: ver "Atualização obrigatória" em `AGENTS.md`. Edite só o que mudou e o seu bloco em "Registro por agente".

## Objetivo e arquitetura

Sistema web de gestão de reservas da Osteria Di Lucca. Frontend HTML/CSS/JavaScript modular; Supabase/PostgreSQL para banco, Auth e Realtime; Firebase Hosting. Migrations em `supabase/migrations/`. Dados pessoais sujeitos à LGPD.

## Fase e estado

F2.1a: inventário e diagnóstico documental concluídos em PR draft; veja `docs/F2.1a-inventario-migrations.md` e `docs/checkpoints/CP-F2.1A-CODEX-20261210.md`. A reconciliação hospedada não está concluída: o resumo público da F0.2 não contém correspondência migration a migration, e não foi feita coleta nova. F2.1b exige identidade de projeto confirmada e autorização explícita para consulta somente leitura.

F2.1b deve produzir baseline de metadados, manifesto íntegro, pareamento por conteúdo/efeito e replay/restore em PostgreSQL descartável. F2.1c (qualquer alteração de histórico hospedado) é fatia separada, não autorizada.

## Autorizações e isolamento

- Autorizado nesta atividade: documentação sanitizada do inventário F2.1a e PR draft independente.
- Não autorizado: merge, deploy, migration, db push, repair de histórico, DDL ou escrita hospedada, mudanças em Auth/RLS/tabelas/funções/permissões, testes/consulta fora do escopo permitido.
- PR #10 permanece intocado. PR #24 foi integrado à main pelo proprietário; trabalho F4.0/F4.1 do Claude permanece independente e não foi alterado.
- A main observada em 2026-12-10 é `074082a755bd023f284cc25b81f2d20b2083a417`; a branch F2.1a começou nesta retomada em `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`. Confirme hashes no remoto antes de agir.

## Próxima atividade exata

Revisão independente do PR draft F2.1a. Após aprovação/autorização específica, executar F2.1b documental e em ambiente PostgreSQL descartável; qualquer consulta hospedada requer confirmar projeto e escopo somente leitura. F4.1 segue bloqueada até baseline e replay aprovados.

## Registro por agente

### Codex
- Estado: F2.1a documental concluída; PR draft publicado nesta branch, sem merge.
- Próxima ação: F2.1b após revisão e autorização própria. Checkpoint: `docs/checkpoints/CP-F2.1A-CODEX-20261210.md`.
