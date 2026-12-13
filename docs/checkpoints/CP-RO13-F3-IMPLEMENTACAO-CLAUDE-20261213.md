# CP RO-13 F3 (implementação funcional no protótipo isolado) — Claude — 2026-12-13

Branch: `claude/ro13-f3-implementacao`. Base: main `0bd3b5733e7b3619e9c11eec1d095e3dc0a9c60e`. Estado: em_andamento (WIP).
Escopo autorizado: o proprietário autorizou, em 2026-12-13, a "Implementação funcional da RO-13 — F3" no motor puro, contrato de pagamento, servidor simulado e protótipo público isolado. Proibido: Mercado Pago real/Sandbox, migrations, Supabase hospedado, permissões/workflows/infraestrutura, PR #10, F2.1b.2c, F2.1b.3, F4.1, F5a, evidências privadas da F2.1b.2b, publicação, merge e deploy.

## Feito
- Leitura de AGENTS.md, CLAUDE.md, IA_ESTADO.md, RO-13 (P1–P11, A01–A06), contratos F3.0b/F3.0c3 e código do protótipo.
- Entrada PL-2026-12-13-014 no `productlog.md` antes de qualquer alteração funcional.

## Evidências
- Nenhum teste executado ainda nesta fase.

## Pendências e riscos
- Fatias: (a) motor e contrato; (b) servidor simulado; (c) interface; (d) testes antigos; (e) validação visual; (f) entrega.
- Concorrência é só simulação de contrato; proteção real pertence a F4/F5a.

## Próxima ação exata
Escrever os testes do contrato/motor sem retenção e depois implementá-los.
