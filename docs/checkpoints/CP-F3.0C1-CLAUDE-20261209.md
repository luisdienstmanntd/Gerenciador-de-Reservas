# CP F3.0c.1 — Claude — 2026-12-09

Branch: `feat/f3-0c1-landing-osteria`. Base: `e9e63aa7c1c58b37158726053b39cb6725037e93` (merge do PR #20). Estado: aguardando_aceite.
Escopo autorizado (proprietário, 2026-12-09): merge do PR #20 no SHA `262c77e` (feito) e identidade visual com primeira versão navegável da página pública, isolada da produção, em PR draft. Complemento no mesmo dia: a abertura usa a imagem do conceito aprovado, com animação minimalista da assinatura. Proibidos: merge do novo PR, deploy, migrations, Supabase hospedado, Mercado Pago, dados pessoais, reservas públicas, interface administrativa.

## Feito
- PR #20 integrado por merge commit; CI da main `e9e63aa`: `installation-windows`, `isolated-checks` e `regressions` aprovados; `vitest` vermelho pelas falhas conhecidas.
- Protótipo em `work/osteria-publica/` (ver o `README.md` de lá: visualização, ativos, decisões, pendências).
- Manifesto de baseline: 18 testes novos, todos aprovados; nada removido, ignorado ou resolvido.

## Evidências (local, sobre o conteúdo desta branch)
- `node scripts/ci/run-vitest.mjs`: 664 testes, 635 aprovados, 29 falhas conhecidas.
- `ferramentas/homologar.cjs` (Chrome, 1440×900, 834×1112, 390×844, 320×640, 844×390): sem falhas; axe-core sem violações; sem requisição externa; animação 3,3 s (o proprietário pediu a assinatura mais lenta; o teste de duração e o nome dele foram ajustados no manifesto), sem repetir na sessão; movimento reduzido sem animações.
- Não executado: aparelhos reais, Safari, Firefox, leitor de tela. O link do cardápio (Canva) não pôde ser aberto neste ambiente. Não houve deploy.

## Referências consultadas
Site do hotel (texto: lema, atendimento por reserva, endereço e contatos do hotel); TripAdvisor (horário 20h às 23h30, divergente); Canva inacessível. Nenhuma imagem foi baixada dessas fontes.

## Pendências e riscos
- `img/fachada.jpg` vem de uma imagem de 587×317 e perde nitidez em telas grandes. Origem da fotografia não registrada: confirmar antes de publicar.
- Fotos dos pratos, logotipo vetorial, horário, cardápio e contatos aguardam o proprietário.
- PR #10 (Codex) conflitará em `IA_ESTADO.md` e no manifesto; não foi tocado.

## Próxima ação exata
Avaliação visual pelo proprietário e pelo ChatGPT. Depois, com autorização: F3.0c.2 (experiência de reserva sobre os contratos da F3.0b, só com dados sintéticos).
