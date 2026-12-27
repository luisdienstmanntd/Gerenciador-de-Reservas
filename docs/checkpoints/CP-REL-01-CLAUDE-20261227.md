# CP REL-01 — Claude — 2026-12-27

Branch: `claude/rel-01-identidade-cliente-20261227`. Base: `f5bd4c5`. Estado: aguardando_aceite (PR draft).
Escopo autorizado (proprietário, 2026-12-27): somente especificação documental do relacionamento e plano da REL-02. Proibidos: merge, sair de draft, deploy, Supabase hospedado, dados reais, backup, migração, migrations, funções, frontend, EEP, REL-02, FF2, S2.6, S2.7.

## Feito
`docs/REL-adendo-proposto.md` (v2), `docs/REL-01-matrizes.md`, `docs/REL-01-aceite-e-plano.md`, checkpoints, `IA_ESTADO.md`, `productlog.md`, nota em `docs/REL-cliente-relacionamento.md`.

## Evidências
Somente documentos. Nenhuma suíte de banco executada: não há mudança que a justifique. As afirmações sobre gatilhos (G06 sem `tipo_cliente`; F06 `ON CONFLICT DO NOTHING`), F36, F30 e F31 foram conferidas no SQL das migrations, não por execução.

## Pendências e riscos
P1–P8 (adendo §10) e E9-1..E9-3 (matrizes §2.3). A comprovar na FF2: duas operações da F31 na mesma transação.

## Próxima ação exata
Auditoria independente do ChatGPT e nova autorização expressa do proprietário.
