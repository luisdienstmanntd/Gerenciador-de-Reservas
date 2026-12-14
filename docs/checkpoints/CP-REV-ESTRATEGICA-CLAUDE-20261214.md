# CP Revisão estratégica (banco descartável) — Claude — 2026-12-14

Branch: `claude/revisao-estrategica-banco-descartavel-20261214`. Base: main `6838d5c190b3906a291f990e3cad1a4e6caf45e9`. Estado: aguardando_aceite.
Escopo autorizado: análise técnica e proposta documental (proprietário, 2026-12-14). Proibido: exclusão/reset do banco ou de projetos, novos projetos hospedados, consultas ao hospedado, SQL histórico, execução/alteração de migrations, código funcional, baseline de testes, produção, deploy, merge, F4.1/F4.2/F5a e alteração definitiva do roadmap.

## Feito
- `docs/REV-ESTRATEGICA-banco-descartavel.md`: auditoria do trabalho existente, comparação das alternativas A/B/C (recomendação: C como método, concluindo em B), estratégia de fonte de verdade versionada (manter as 20 migrations, deltas, sem consolidar agora), tratamento dos 13 itens só do hospedado, reclassificação das 19 pendências (M 2, R 7, C 6, S 4), roadmap proposto, testes, riscos e decisões do proprietário.
- `IA_ESTADO.md` e `productlog.md` (PL-2026-12-14-018) atualizados.

## Evidências
Leitura de documentos e do código (`.from()`/`.rpc()`, uso do status de recepção), `git` e `gh api` (somente leitura) para a main. Nada executado contra banco, replay ou migrations.

## Pendências e riscos
Decisões do proprietário na seção 7 da proposta; estimativas e custos não verificados; roadmap vigente inalterado até aprovação.

## Próxima ação exata
Auditoria independente do ChatGPT e decisão do proprietário. Nada além está autorizado.
