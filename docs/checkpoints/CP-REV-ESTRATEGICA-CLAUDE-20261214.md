# CP Revisão estratégica (banco descartável) — Claude — 2026-12-14

Branch: `claude/revisao-estrategica-banco-descartavel-20261214`. Base: main `6838d5c190b3906a291f990e3cad1a4e6caf45e9`. Estado: aguardando_aceite (revisão 2, após auditoria do ChatGPT no head `a282255815fd10eb080e688cd7ce86d58d6de3c2`).
Escopo autorizado: análise técnica e proposta documental (proprietário, 2026-12-14); revisão 2: incorporar D1–D6 e A01–A07, exclusivamente documental no PR #38. Proibido: exclusão/reset do banco ou de projetos, novos projetos hospedados, consultas ao hospedado, SQL histórico, execução/alteração de migrations, código funcional, baseline de testes, produção, deploy, merge, F4.1/F4.2/F5a e alteração definitiva do roadmap.

## Feito
- `docs/REV-ESTRATEGICA-banco-descartavel.md`: auditoria do trabalho existente, comparação das alternativas A/B/C (recomendação: C como método, concluindo em B), estratégia de fonte de verdade versionada (manter as 20 migrations, deltas, sem consolidar agora), tratamento dos 13 itens só do hospedado, reclassificação das 19 pendências (M 2, R 7, C 6, S 4), roadmap proposto, testes, riscos e decisões do proprietário.
- `IA_ESTADO.md` e `productlog.md` (PL-2026-12-14-018) atualizados.

## Revisão 2 (auditoria do PR #38)
Registradas as decisões D1–D6 e a ressalva sobre dados pessoais; ajustes A01–A07 aplicados (risco de regressão reduzido, não zero; retorno por fase; dados de teste × pessoais × operacionais; especificação independente do esquema pretendido e E2 local/hospedado/E3 separados; 889/860/29 como referência, não teto; vista desconhecida sem substituição presumida, PEN-17 reformulada, contagem M 2, R 8, C 6, S 3; checklist de configuração). Incluídos: plano mínimo da S1 com escopo de metadados **preparado e não executado**, critérios de encerramento da S1 e entrada da S2, matriz mínima de acesso, proposta normativa do roadmap **não aplicada**, paralelizações documentais não iniciadas. Preservados: 20 migrations, histórico do GitHub, RO-13, F2.5 como gate da API pública.

## Correções finais B01–B05 (auditoria final do ChatGPT no head `afc872c`)
B01 declaração do proprietário × dados pessoais harmonizada (seção 0, PEN-08 e 7.1); B02 descrição do PR com M 2, R 8, C 6, S 3; B03 referência residual à F2.1b.2c corrigida no painel; B04 E3 da S2 (base existente) distinto do E3 financeiro/concorrência de F4.1/F4.2/F5a, sem dependência circular; B05 provisionamento hospedado só após S2, F4.1, F4.2 e F5a locais, com autorizações específicas separadas. Estratégia C→B tecnicamente aprovada pelo ChatGPT; próxima atividade pretendida após integração autorizada: S1 só com evidências já existentes.

## Evidências
Leitura de documentos e do código (`.from()`/`.rpc()`, uso do status de recepção), `git` e `gh api` (somente leitura) para a main. Nada executado contra banco, replay ou migrations.

## Pendências e riscos
Decisões do proprietário na seção 7 da proposta; estimativas e custos não verificados; roadmap vigente inalterado até aprovação.

## Próxima ação exata
Auditoria independente do ChatGPT e decisão do proprietário. Nada além está autorizado.
