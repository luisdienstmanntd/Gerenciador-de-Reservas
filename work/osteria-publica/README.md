# Landing page pública da Osteria Di Lucca (F3.0c.1, protótipo)

Protótipo navegável. **Não é publicado**: `firebase.json` ignora `work/**`, e `landing.test.js` falha se isso mudar. Não há formulário, coleta de dados, banco ou pagamento. "Reservar mesa" abre `reserva.html`, tela marcada como demonstração.

## Como visualizar

Na raiz do repositório:

```
python3 -m http.server 8000 --bind 127.0.0.1 --directory work/osteria-publica
```

Abra <http://127.0.0.1:8000/>. A animação roda uma vez por sessão do navegador; para ver de novo, use uma aba anônima. Capturas prontas em `capturas/`.

## Ativos

| Arquivo | Origem | Uso | Situação |
|---|---|---|---|
| `referencias/logo-original.png` (212×223) | enviado pelo proprietário em 09/12/2026 | marca da casa | falta o arquivo vetorial oficial |
| `referencias/conceito-aprovado.png` | enviado pelo proprietário em 09/12/2026 | referência de composição; não aparece na página | referência |
| `img/marca.svg`, `img/icone.svg`, SVG inline em `index.html` | vetorização automática do PNG acima | cabeçalho, rodapé, placa e ícone | **provisório** |
| `img/fachada.jpg` | `referencias/conceito-aprovado.png` tratado por `ferramentas/preparar_fotografia.py`: textos, botões e letreiro removidos, ampliado 3× | fundo da abertura, em todas as telas | **provisório**: 587×317 na origem, perde nitidez em telas grandes |
| três quadros "Fotografia de prato a fornecer" | CSS | galeria | **provisório** |
| `fontes/*.woff2` | Cormorant Garamond (pacote `@fontsource/cormorant-garamond`) | tipografia | licença OFL em `fontes/OFL.txt` |

Nenhuma imagem foi baixada do TripAdvisor, do site do hotel ou do Canva.

Em 09/12/2026 o proprietário definiu que a abertura deve usar a imagem do conceito. A captura não é usada como está: menu, textos e botões são HTML, e a assinatura é redesenhada em SVG sobre a placa.

Quando houver o arquivo em alta resolução (de preferência sem textos, com 2400 px de largura ou mais), substitua `img/fachada.jpg` mantendo a proporção 1761×951, ou ajuste o `viewBox` e a posição de `.placa-marca` em `index.html`. Registre também a origem da fotografia: se ela for montagem ou imagem gerada, não deve ser apresentada como retrato fiel do local.

## Decisões visuais

- Paleta pedida: `#19150F`, `#B89A60`, `#F2E8D8`, `#626747`, `#856344`.
- Cormorant Garamond em títulos e textos; a única cursiva é a da própria marca.
- Menu e botões em caixa alta, como no conceito aprovado.
- Um só momento marcante: a placa iluminada da fotografia, onde a assinatura é desenhada (SVG com `stroke-dashoffset`, 3,3 s no total; a pedido do proprietário, mais lenta que os 1,8 a 2,5 s do pedido inicial). Movimento reduzido mostra tudo pronto.
- Menu conforme o texto do pedido (Início, Osteria, Cardápio, Reservar mesa). O item "Contato" do conceito ficou de fora.

## Pendências do proprietário

1. A fotografia da abertura em alta resolução e a origem dela, três fotografias de pratos (com autorização de uso) e logotipo vetorial. A marca completa tem ainda o escudo e "Italian senses", ilegíveis no PNG e não reproduzidos.
2. Horário: o pedido diz 20h às 23h (usado); o TripAdvisor mostra 20h às 23h30.
3. Confirmar que o link do Canva é o cardápio público. Ele não pôde ser aberto neste ambiente.
4. Contatos e redes: o site do hotel lista telefone, WhatsApp, e-mail e redes do hotel. Nada foi incluído até confirmação de que valem para a Osteria.

## Limitações

- Homologado só no Chrome com telas emuladas; falta conferir em aparelhos reais e no Safari.
- `noindex` ligado enquanto for protótipo.

## Validação

- `npx vitest run work/` (estrutura, links, isolamento, menu, animação).
- `NODE_PATH=<node_modules com playwright e axe-core> node work/osteria-publica/ferramentas/homologar.cjs` (usa `/usr/bin/google-chrome`, porta 8766, e regrava `capturas/`).
