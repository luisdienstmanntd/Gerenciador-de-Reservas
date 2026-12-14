# CP S2.1 — Claude — 2026-12-14

Branch: `claude/s2-1-especificacao-eep-20261214`. Base: main `2fb15ec1a47955bcf01f0783ab2e4bc1ab76e3a6`. Estado: aguardando_aceite.
Escopo autorizado: execução documental da S2.1 em nova branch e um único PR draft (proprietário, 2026-12-14). Proibido: S2.2 e posteriores; consultas ao hospedado; captura de catálogo; reconstrução de banco; SQL histórico; execução ou alteração de migrations; alterações funcionais; alteração de testes e workflows; projetos; reset; deploy; merge; baseline; F4.1, F4.2, F5a.

## Feito
- `docs/S2.1-EEP.md`: especificação candidata (11 tabelas, 5 vistas, 19 funções, 10 gatilhos, rotina de no-show, papéis, matriz de acesso por objeto e papel, integridade e concorrência RC-01..RC-12, Realtime, dependências de evidência E-01..E-09, adequações funcionais AF-01..AF-07).
- `docs/S2.1-rastreabilidade.md`: 43 linhas requisito → objeto → operação → risco → teste existente → AC → resultado esperado (FP/PP).
- `docs/S2.1-relatorio.md`: homologação do PR #39, S2-D01..D10, ressalvas editoriais da S1, riscos, exceções temporárias X-01..X-09 e checklist da S2.2.
- `docs/S2.1-EEP.sha256`: SHA-256 da EEP e da matriz.
- Correções editoriais da S1 (log de auditoria: privilégio de exclusão já revogado por migration posterior; checklist, limitações, nota e checkpoint). `IA_ESTADO.md` e `productlog.md` atualizados.

## Evidências
Fontes: 20 migrations (leitura), código, testes e documentos; **nenhuma** consulta ao hospedado, catálogo, SQL histórico ou execução de migration. Verificações: `sha256sum -c docs/S2.1-EEP.sha256`; `npm run test:f2-1b2`; CI do PR (SHA e run no relatório final). Não executado: S2.2+, reconstrução, testes novos.

## Pendências e riscos
`docs/S2.1-relatorio.md` §4 (riscos), §5 (exceções) e `docs/S2.1-EEP.md` §10 (E-01..E-09), §11 (AF-01..AF-07).

## Próxima ação exata
Auditoria independente do ChatGPT e aprovação do SHA da EEP; respostas do proprietário às pendências; autorização expressa da S2.2. Não avançar automaticamente.
