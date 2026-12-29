# CP REL-01 — Claude — 2026-12-27

Branch: `claude/rel-01-identidade-cliente-20261227`. Base: `f5bd4c5`. Estado: aguardando_aceite (PR draft).
Escopo autorizado (proprietário, 2026-12-27): somente especificação documental do relacionamento e plano da REL-02. Proibidos: merge, sair de draft, deploy, Supabase hospedado, dados reais, backup, migração, migrations, funções, frontend, EEP, REL-02, FF2, S2.6, S2.7.

## Feito
`docs/REL-adendo-proposto.md` (v2), `docs/REL-01-matrizes.md`, `docs/REL-01-aceite-e-plano.md`, checkpoints, `IA_ESTADO.md`, `productlog.md`, nota em `docs/REL-cliente-relacionamento.md`.

## Evidências
Somente documentos. Nenhuma suíte de banco executada: não há mudança que a justifique. As afirmações sobre gatilhos (G06 sem `tipo_cliente`; F06 `ON CONFLICT DO NOTHING`), F36, F30 e F31 foram conferidas no SQL das migrations, não por execução.

## Revisão REL-H01..H08 (2026-12-28)
Autorizada pelo proprietário após auditoria do ChatGPT, no mesmo PR #51, a partir de `33baeeb`. Decisões registradas no adendo §0 (P1, P3, P4, P7, E9-1..E9-3 aprovadas com os limites ali descritos; P2, P5, P6, P8 como direção). Critérios 01–50. Recomendação de P2 passou a separar a modalidade. Somente documentos; nenhuma suíte de banco executada.

## Revisão REL-H09..H12 (final)
Autorizada pelo proprietário a partir de `71356b0`, no mesmo PR #51: P2, P4, P5, P6, cadastro principal na REL-02, F21 sem substituição, travas e direção do log aprovados (adendo §0). Critérios 01–58. Sequência REL-02 → MOD → FF2 → FF3 → FF4. Somente documentos; nenhuma suíte de banco executada.

## Pendências e riscos
Pendências atuais no adendo §10 (P2a, P4c, P5c, H12, P8, E-09). A comprovar: duas operações da F31 na mesma transação (FF2) e a regravação do texto da notificação (FF3).

## Próxima ação exata
Auditoria independente do ChatGPT e nova autorização expressa do proprietário.
