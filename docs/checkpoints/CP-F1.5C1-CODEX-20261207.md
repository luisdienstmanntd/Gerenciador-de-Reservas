# CP F1.5C.1 — Codex — 2026-12-07

Branch fix/f1-5c1-cortesia-phone-tests, base a70222c7f4f87474673d4ff6c80082e7f0987783. Escopo autorizado: F13-001, F13-034, F13-035, testes e manifesto; detector/workflow/código funcional preservados. F0.2 reservada ao Claude. PR #5 e #10 em SHAs conhecidos.
Matriz F1.3 identifica respectivamente gráfico com quinto perfil, aceitação de telefone válido sem parênteses e preservação de excesso para rejeição.
Evidência aprovada: productlog PL-2026-11-04-006, pedido do proprietário e decisão de contabilizar Cortesia separadamente; PL-2026-11-04-003 registra validação de DDD e máscara sem truncamento e suporte +55. Commits 4abe8e7 e 7bb2315 implementam essas decisões. Evidência não garante homologação integral de produção.
Baseline main 348/313/35, 32 falhas restantes esperadas após reconciliação das três identidades. Próxima ação: atualizar assertions e ampliar cenários sintéticos, preservar nomes para identificar resolução no manifesto.
