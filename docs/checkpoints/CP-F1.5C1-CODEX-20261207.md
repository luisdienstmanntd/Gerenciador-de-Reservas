# CP F1.5C.1 — Codex — 2026-12-07

Branch fix/f1-5c1-cortesia-phone-tests, base a70222c7f4f87474673d4ff6c80082e7f0987783. Escopo autorizado: F13-001, F13-034, F13-035, testes e manifesto; detector/workflow/código funcional preservados. F0.2 reservada ao Claude. PR #5 e #10 em SHAs conhecidos.
Matriz F1.3 identifica respectivamente gráfico com quinto perfil, aceitação de telefone válido sem parênteses e preservação de excesso para rejeição.
Evidência aprovada: productlog PL-2026-11-04-006, pedido do proprietário e decisão de contabilizar Cortesia separadamente; PL-2026-11-04-003 registra validação de DDD e máscara sem truncamento e suporte +55. Commits 4abe8e7 e 7bb2315 implementam essas decisões. Evidência não garante homologação integral de produção.
Baseline main 348/313/35, 32 falhas restantes esperadas após reconciliação das três identidades. Próxima ação: atualizar assertions e ampliar cenários sintéticos, preservar nomes para identificar resolução no manifesto.

Execução local: 353 testes, 321 aprovados, 32 reprovados; cinco testes novos. Comparação por arquivo+nome: nenhum teste removido/ignorado, nenhuma falha nova; F13-001/034/035 passaram; demais 32 falhas mantidas. Manifesto: 348->353 identidades, falhas 35->32, sem modificar as demais entradas. Os nomes históricos de F13-034/035 foram mantidos intencionalmente para rastreabilidade, com comentários no teste esclarecendo que a regra aprovada mudou.
Cortesia: composição zero, presença com adultos/criança e exclusão de cancelada; rótulos e soma verificados. Telefone: vazio, máscara, dígitos, +55, DDD inválido, incompleto e excesso preservado/rejeitado. Código funcional não alterado.
Scripts sintéticos e SQL PGlite passaram; detector infraestrutura 29/29, fixtures runtime 5/5. Cobertura completa executada localmente, CI Linux será referência para métricas finais. Próxima ação: executar CI no draft e comparar artifacts.
