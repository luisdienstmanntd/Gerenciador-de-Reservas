# Página pública da Osteria Di Lucca (F3.0c.1 e F3.0c.2, protótipo)

Protótipo navegável. **Não é publicado**: `firebase.json` ignora `work/**`, e `landing.test.js` falha se isso mudar. Não há banco, pagamento nem envio de dados. "Reservar mesa" abre `reserva.html`, uma demonstração com dados sintéticos.

## Como visualizar

Na **raiz do repositório** (a reserva importa os contratos de `js/core`):

```
python3 -m http.server 8000 --bind 127.0.0.1
```

Abra <http://127.0.0.1:8000/work/osteria-publica/>. A animação roda uma vez por sessão do navegador; para ver de novo, use uma aba anônima. Capturas em `capturas/`.

## Reserva em três etapas (F3.0c.2)

Sua mesa → Seus dados → Revisão. A ação final só encerra a demonstração.

| Parte | Arquivo |
|---|---|
| Interface | `reserva/interface.js`, `reserva.html`, `reserva/reserva.css` |
| Estado do formulário | `reserva/estado.js` |
| Mensagens de validação | `reserva/validacao.js` |
| Disponibilidade simulada | `reserva/adaptador-disponibilidade-simulado.js` |
| Pagamento (vazio por ora) | `reserva/adaptador-pagamento.js` |
| Regras e contrato de reserva | `js/core/` (F3.0b), sem cópia |

**Para ligar a API no futuro:** substitua o adaptador simulado em `reserva/principal.js` por um com os mesmos dois métodos, `obterRegras()` e `consultarDisponibilidade({ data, adultos, criancas })`. A resposta traz só horário e disponibilidade; os registros internos ficam no servidor. A política `connect-src 'none'` de `reserva.html` terá de liberar apenas o endereço da API.

**Cenários sintéticos** (dias a partir de hoje): +3 casa lotada; +4 bloqueios internos e linhas só para hóspedes; +6 quatro adultos não cabem às 21h30 e há linha extra liberada às 23h. `reserva.html?simular=falha`, `?simular=lenta` e `?simular=sem-regras` mostram falha na consulta, demora e falha no carregamento.

**Tentativas:** cada conclusão tem um `numero` (só a última, não abandonada, pode chamar o pagamento ou mostrar resultado) e uma `chave` aleatória do pedido, mantida ao repetir e descartada quando mesa, horário ou dados mudam. A F3.0c.3 usa a chave como `chaveIdempotencia`.

## Ativos

| Arquivo | Origem | Uso | Situação |
|---|---|---|---|
| `referencias/logo-original.png` (212×223) | enviado pelo proprietário em 09/12/2026 | marca da casa | falta o arquivo vetorial oficial |
| `referencias/conceito-aprovado.png` | composição conceitual gerada pelo ChatGPT a partir de fotografias de referência da Osteria; **não é fotografia documental**. Enviada pelo proprietário em 09/12/2026 | referência de composição; não aparece na página | referência |
| `img/marca.svg`, `img/icone.svg`, SVG inline em `index.html` | vetorização automática do PNG acima | cabeçalho, rodapé, placa e ícone | **provisório** |
| `img/fachada.jpg` | `referencias/conceito-aprovado.png` tratado por `ferramentas/preparar_fotografia.py`: textos, botões e letreiro removidos, ampliado 3× | fundo da abertura, em todas as telas | **provisório**: 587×317 na origem, perde nitidez em telas grandes |
| três quadros "Fotografia de prato a fornecer" | CSS | galeria | **provisório** |
| `fontes/*.woff2` | Cormorant Garamond (pacote `@fontsource/cormorant-garamond`) | tipografia | licença OFL em `fontes/OFL.txt` |

Nenhuma imagem foi baixada do TripAdvisor, do site do hotel ou do Canva.

Em 09/12/2026 o proprietário definiu que a abertura deve usar a imagem do conceito. A captura não é usada como está: menu, textos e botões são HTML, e a assinatura é redesenhada em SVG sobre a placa.

As fotografias definitivas e o logotipo oficial serão fornecidos depois. Ao trocar `img/fachada.jpg`, mantenha a proporção 1761×951 ou ajuste o `viewBox` e a posição de `.placa-marca` em `index.html`.

## Decisões visuais

- Paleta pedida: `#19150F`, `#B89A60`, `#F2E8D8`, `#626747`, `#856344`.
- Cormorant Garamond em títulos e textos; a única cursiva é a da própria marca.
- Menu e botões em caixa alta, como no conceito aprovado.
- Um só momento marcante: a placa iluminada da fotografia, onde a assinatura é desenhada (SVG com `stroke-dashoffset`, 3,3 s no total; a pedido do proprietário, mais lenta que os 1,8 a 2,5 s do pedido inicial). Movimento reduzido mostra tudo pronto.
- Menu conforme o texto do pedido (Início, Osteria, Cardápio, Reservar mesa). O item "Contato" do conceito ficou de fora.

## Pendências do proprietário

1. Fotografias definitivas (abertura e três pratos) e logotipo oficial. A marca completa tem ainda o escudo e "Italian senses", não reproduzidos.
2. Confirmar que o link do Canva é o cardápio público. Ele não pôde ser aberto neste ambiente.
3. Contatos e redes da Osteria. Até lá, grupos grandes são encaminhados ao site do hotel.
4. Estorno, privacidade e retenção de dados, antes de qualquer reserva real.

Os horários seguem os aprovados (20h às 23h), independentemente do que mostrem sites de terceiros.

## Limitações

- Homologado só no Chrome com telas emuladas; falta conferir em aparelhos reais, Safari e leitor de tela.
- A disponibilidade é uma consulta sobre dados sintéticos: nada é separado nem garantido.
- Telefone estrangeiro é aceito aqui, mas a tela interna atual não o aceita (pendência da F3.0b).
- `noindex` ligado enquanto for protótipo.

## Validação

- `npx vitest run work/` (página, reserva, isolamento).
- `NODE_PATH=<node_modules com playwright e axe-core> node work/osteria-publica/ferramentas/homologar.cjs` (usa `/usr/bin/google-chrome`, porta 8766, percorre a página e a reserva e regrava `capturas/`).
