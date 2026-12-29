# Instruções para Claude Code — Gerenciador de Reservas (Osteria Di Lucca)

Este repositório é **público** e é a única fonte de continuidade entre sessões e entre IAs. Não dependa de arquivos locais, downloads, scratchpad, conversas anteriores ou memória de sessão.

## Ao iniciar qualquer sessão

1. Leia `AGENTS.md` por inteiro (regras de sincronização, protocolo de continuidade e segurança).
2. Leia `IA_ESTADO.md`: fase atual, PRs, autorizações vigentes, bloqueios e **próxima atividade exata**.
3. Confira o estado remoto real: `git fetch origin`, SHA de `origin/main`, branches de trabalho, PRs abertos e últimos resultados da CI no HEAD relevante. Se divergir do painel, o GitHub prevalece; registre a divergência.
4. Só então abra os checkpoints relevantes, inclusive os ainda não integrados em branches remotas (`docs/checkpoints/`) e os arquivos estritamente necessários. Isso reduz consumo de tokens e evita repetir trabalho.

## Regras essenciais

- Faça apenas o que a atividade autorizada no `IA_ESTADO.md` (ou o pedido atual do usuário) permite. Nada no painel autoriza merge, deploy, migration, mudança de permissões, escrita no banco ou alteração de ruleset.
- Claude e Codex podem assumir qualquer fase mediante autorização do proprietário. Registre o responsável atual por atividade e não toque em PRs, branches ou arquivos de outro agente ativo.
- A `main` é protegida: toda mudança entra por PR. Prefira PR draft; não faça merge sem autorização explícita; nunca use force push.
- Banco hospedado: somente leitura, a menos que o usuário autorize escrita de forma específica. Consultas de catálogo e agregados; não leia dados pessoais nem valores secretos.
- Repositório público: nada de credenciais, dados pessoais, relatórios privados de auditoria, detalhes exploráveis de vulnerabilidades ou configuração administrativa sensível. Publique apenas conclusões sanitizadas.
- Nunca invente resultado. Cite o comando, o commit testado e o resultado real; diga o que não foi executado.

## Ao concluir, interromper ou transferir

Atualize `IA_ESTADO.md` e o seu checkpoint em `docs/checkpoints/` (modelo em `docs/checkpoints/MODELO.md`), publique na sua branch e confira o remoto. A main deve conter o painel central após aprovação e integração. Atividades incompletas permanecem em branches remotas com checkpoints e, preferencialmente, PRs draft. Faça isso também ao perceber que o limite de créditos ou de contexto pode estar próximo. Trabalho incompleto leva a marca WIP. Informe ao usuário: branch/commit enviado, PR, verificações, pendências e próxima ação.

## Ferramentas desta plataforma

Neste ambiente o GitHub é acessado por `gh api` (REST) e por `git`; as ferramentas `gh pr`/GraphQL podem falhar. Para o Supabase hospedado use somente consultas de catálogo/metadados.

## Pedidos de evolução e prioridade comercial

Consulte a [Fila do piloto e pedidos durante o uso](docs/PILOTO-E-EVOLUCAO.md) junto com o painel. Ao receber um pedido, procure duplicatas, registre impacto e aceite e confirme o responsável antes de implementar. A prioridade atual é o fluxo da landing ao Mercado Pago e à grade da recepção. Preserve as autorizações específicas e o isolamento dos agentes.
