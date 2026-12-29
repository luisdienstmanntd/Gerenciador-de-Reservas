# CP REL-02 — Claude — 2026-12-29

Branch: `claude/rel-02-contexto-reserva-20261229`. Base: `93e00d14346107dbae729443e0e4b60879eb54ec`. Estado: aguardando_aceite.
Escopo autorizado: somente REL-02 (proprietário, 2026-12-29). Proibidos merge, deploy, ambiente hospedado, dados reais, MOD, FF2 em diante, E-09.

## Feito
Testes `scripts/rel-02`, migration `20261229100000`, manifesto de 42, rastreabilidade, evolução E2, relatório, job na CI, ajuste de duas asserções da FF1, decisões D1..D7 (adendo §11).

## Evidências
Locais, código do commit `7376bd7` (depois dele mudou só a asserção de G10, de três códigos aceitos para `RS005`, com `test:rel-02` reexecutado): resultados em `docs/REL-02-relatorio.md` §5. Fail-before por `REL02_SEM_MIGRATION=1`. CI do SHA final: registrada no PR.

## Pendências e riscos
`hospede.tipo` atual na F32; D5 × REL-AC-08; E-09 antes de dados reais.

## Próxima ação exata
Auditoria independente do ChatGPT e autorização expressa do proprietário.
