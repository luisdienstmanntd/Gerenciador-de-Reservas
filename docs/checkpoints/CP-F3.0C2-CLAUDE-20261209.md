# CP F3.0c.2 — Claude — 2026-12-09

Branch: `feat/f3-0c2-reserva-demo`. Base: `999f7319a19618919fce6e8644e469f3e85cfc00` (merge do PR #21). Estado: aguardando_aceite.
Escopo autorizado (proprietário, 2026-12-09, após revisão do ChatGPT): merge do PR #21 no SHA `6573341` (feito) e fluxo de reserva navegável em três etapas, só com dados sintéticos, em PR draft. Proibidos: merge do novo PR, pagamento real ou confirmação, Supabase hospedado, Mercado Pago, credenciais, persistência de dados pessoais, reservas públicas, deploy, migrations, interface administrativa, PR #10 e F2.1a.

## Feito
- PR #21 integrado por merge commit, árvore idêntica ao SHA aprovado; CI da main `999f731`: três obrigatórios aprovados, `vitest` vermelho pelas falhas conhecidas.
- `work/osteria-publica/reserva.html` e `reserva/`: etapas Sua mesa, Seus dados e Revisão; estado, validação, disponibilidade simulada e pagamento separados; regras só de `js/core` (nenhum arquivo de `js/` alterado).
- Origem da imagem da abertura registrada: composição conceitual gerada pelo ChatGPT a partir de fotografias de referência da Osteria; não é fotografia documental. Animação de 3,3 s mantida.
- Manifesto de baseline: 30 testes novos aprovados e 1 substituído (abaixo).

## Teste substituído (justificativa individual)
`isolamento: sem dados, serviços ou rede não há formulário nem campo de dados` exigia que `reserva.html` não tivesse campos, o que deixou de valer com o fluxo autorizado. Foi substituído por `a página inicial não tem formulário nem campo de dados` (mesma exigência para `index.html`) e, para a reserva, por `campos sem name e política de segurança impedem qualquer envio` e `não usa rede, armazenamento nem HTML montado por texto`.

## Evidências (local, sobre o conteúdo desta branch)
- `node scripts/ci/run-vitest.mjs`: 693 testes, 664 aprovados, 29 falhas conhecidas; detector sem regressões; verificações do detector, do runtime e sintética aprovadas.
- 12 mutações nas proteções do fluxo: 11 detectadas na primeira rodada; a 12ª (consulta dupla no estado) ganhou verificação própria.
- `ferramentas/homologar.cjs` (Chrome; 1440×900, 834×1112, 390×844, 320×640): três etapas percorridas, axe-core sem violações, sem rolagem horizontal, sem requisição externa, nada guardado nem após recarregar; falha simulada exibida.
- Não executado: aparelhos reais, Safari, Firefox, leitor de tela; nenhum teste contra API, banco ou provedor.

## Pendências e riscos
- Consulta não é garantia: unicidade e concorrência dependem da transação no banco (F4/F7).
- Estorno, privacidade e retenção pendentes; telefone estrangeiro ainda recusado pela tela interna.
- Atendimento manual aponta para o site do hotel até haver contato confirmado da Osteria.
- PR #10 (Codex) conflitará em `IA_ESTADO.md` e no manifesto; não foi tocado.

## Próxima ação exata
Revisão independente do PR da F3.0c.2. Depois, com autorização: F3.0c.3 (reserva temporária com `criarReservaTemporaria`, contagem regressiva, pagamento simulado e confirmação fictícia, em memória).
