# CP RO-13 (reserva pública sem retenção temporária) — Claude — 2026-12-12

Branch: `claude/regra-sem-retencao`. Base: `e0d367b00c8be5b0bcd326ad930fd8b3771fe8e2`. Estado: aguardando_aceite (análise e proposta documentais; nada implementado).
Escopo autorizado (proprietário, 2026-12-12): auditar o impacto da decisão RO-13, propor a retirada da F7 como fase de retenção e a reorganização das dependências, registrar a decisão e atualizar o planejamento em PR exclusivamente documental. Proibido: implementar funcionalidade, modificar PRs ativos (#10, #31), alterar migrations, banco hospedado ou harness, merge e deploy.

## Feito
- `docs/RO-13-reserva-sem-retencao-impacto.md`: decisão e o que ela substitui, novo fluxo e invariantes, inventário de impacto (roadmap, documentação, regras comerciais, arquitetura, código puro, protótipo, testes, harness), requisitos antigos × destino, novos requisitos, roadmap revisado, riscos e decisões P1–P10.
- Avisos de leitura (nota RO-13) no topo de `docs/F4-F7-proposta-motor-transacional.md`, `F3.0b-contrato-reserva-publica.md`, `F3.0c3-contrato-idempotencia.md`, `F3.0-mapa-motor-reservas.md` e `work/osteria-publica/README.md`; conteúdo original preservado.
- `IA_ESTADO.md` (linha F7, passo do caminho prioritário, PRs, autorizações, próxima atividade e bloco do Claude) e `productlog.md` (PL-2026-12-12-009).

## Evidências
- Base conferida: main `e0d367b`; PRs abertos #10 e #31 (drafts, não tocados). Busca textual no repositório e leitura de `js/core/contratoReservaPublica.js`, `disponibilidadePublica.js`, `configuracaoPublica.js`, módulos de `work/osteria-publica/reserva/`, `docs/F3*`, `docs/F4-F7*`, `scripts/pg-harness/catalogo-esperado.json` e `modelos.mjs`. Contagens de testes por título são estimativas por leitura do nome, não execução.
- Não executado: testes, CI local, SQL, consulta ao Supabase, harness. Commits desta PR usam `[skip ci]`; nenhum workflow foi acionado por mim.

## Pendências e riscos
- Decisões P1–P10 do proprietário (estorno, meios de pagamento, regra de antecedência, validade/purga de intenções, aviso ao cliente, numeração, visibilidade, pré-verificação, desempate, comunicação).
- A numeração das fases diverge entre o painel (F7 = reservas temporárias) e `docs/F4-F7-proposta-motor-transacional.md` §8 (F7 = Página); a proposta recomenda reservar F7 como "retirada".
- A PR toca `IA_ESTADO.md` e `productlog.md`, também alterados no PR #31: conflito textual possível, a resolver preservando ambos os registros.

## Próxima ação exata
Revisão e aprovação, pelo proprietário, das decisões da seção 8 e do roadmap da seção 6. Só então reescrever os contratos F3.0b/F3.0c.3 e a proposta F4–F7 e, com autorização própria, planejar a implementação (F4.1 permanece bloqueada por F2.1a/F2.1b).
