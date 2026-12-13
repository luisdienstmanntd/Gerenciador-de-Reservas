# Página pública da Osteria Di Lucca (F3.0c.1 a F3.0c.3, protótipo)

> **Regra vigente RO-13 — decisões P1–P11 aprovadas pelo proprietário.** Reserva só após pagamento verificado e revalidação transacional da capacidade; pagamento pendente não ocupa mesa. Não há cronômetro comercial. A pré-verificação antes do pagamento é obrigatória e não retém disponibilidade. O aviso de risco ao cliente vem antes do pagamento. Sem disponibilidade após pagamento aprovado: ocorrência financeira, aviso imediato na página, atendimento humano e estorno integral inicialmente manual. Só cartão de crédito e PIX. F7 retirada sem renumeração; F5a é requisito de proteção transacional das operações internas que afetam capacidade, e F5b é complementar e adiável. Intenções pendentes só podem aparecer no painel financeiro autorizado. O conteúdo histórico abaixo fica preservado e é superado onde divergir. Esta atualização é exclusivamente documental; nada foi implementado.

Protótipo navegável. **Não é publicado**: `firebase.json` ignora `work/**`, e `landing.test.js` falha se isso mudar. Não há banco, pagamento nem envio de dados. "Reservar mesa" abre `reserva.html`, uma demonstração com dados sintéticos.

## Como executar em qualquer computador

Precisa de Git, Python 3 (só para servir os arquivos) e um navegador atual. Nada de credenciais.

```
git clone https://github.com/luisdienstmanntd/Gerenciador-de-Reservas.git
cd Gerenciador-de-Reservas
git switch feat/f3-0c3-pagamento-simulado   # dispensável depois que o PR entrar na main
python3 -m http.server 8000 --bind 127.0.0.1   # no Windows: py -m http.server 8000 --bind 127.0.0.1
```

Sirva sempre a **raiz do repositório** (a reserva importa os contratos de `js/core`) e abra <http://127.0.0.1:8000/work/osteria-publica/>. Para os testes: Node 24, `npm ci` e `npx vitest run work/`. A animação roda uma vez por sessão; para ver de novo, use uma aba anônima. Capturas em `capturas/`.

## Reserva simulada (F3.0c.2 e F3.0c.3)

Sua mesa → Seus dados → Revisão → mesa separada por 15 minutos → pagamento simulado do sinal de R$ 200 → confirmação fictícia, recusa, desistência ou expiração. O painel "Controles da demonstração" faz o papel do provedor de pagamento, do relógio e da recepção.

| Parte | Arquivo |
|---|---|
| Formulário | `reserva/interface.js`, `reserva.html`, `reserva/reserva.css` |
| Estado e validação | `reserva/estado.js`, `reserva/validacao.js` |
| Tela da reserva temporária | `reserva/tela-reserva.js`, `reserva/acompanhamento.js` |
| Servidor e provedor simulados | `reserva/servidor-simulado.js` |
| Disponibilidade sintética | `reserva/adaptador-disponibilidade-simulado.js` |
| Botões da demonstração | `reserva/controles-demo.js` |
| Regras e contrato de reserva | `js/core/` (F3.0b), sem cópia nem alteração |

**Contrato com a futura API** (o que a página usa; trocar em `reserva/principal.js`):

- `disponibilidade.obterRegras()` e `consultarDisponibilidade({ data, adultos, criancas })`
- `pagamento.iniciar({ chaveIdempotencia, pedido, cliente })`, `consultar(chave)`, `pagar(chave, tentativa)`, `desistir(chave)` (a `tentativa` identifica cada ação de pagar; ver `docs/F3.0c3-contrato-idempotencia.md`)
- respostas com `situacao` e, quando houver, `reserva` { id, estado, expiraEm, agoraServidor, pagamento, ocorrencias, … }, sem linhas, chave ou dados pessoais

A política `connect-src 'none'` de `reserva.html` terá de liberar apenas o endereço da API.

**Regras que valem na simulação:** a mesma chave devolve a mesma reserva; com conteúdo diferente é rejeitada; desistir de uma chave desconhecida impede que um pedido atrasado a crie; há no máximo uma cobrança em aberto e repetir a mesma tentativa de pagamento não cobra de novo; a confirmação só vem do estado do servidor, depois de revalidar as linhas; sem resposta, a página consulta antes de repetir; alterar um pedido já enviado desiste dele, e nenhuma reserva nova é pedida antes de a desistência ser confirmada; pagamento tardio, duplicado, estornado ou sem linha vira pendência de conciliação, sem estorno automático, e a página confere cada resposta contra a reserva esperada. A contagem vem de `expiraEm`, corrigida pelo relógio do servidor; chegar a zero na tela só dispara uma consulta.

**Cenários sintéticos** (dias a partir de hoje): +3 casa lotada; +4 bloqueios internos e linhas só para hóspedes; +6 quatro adultos não cabem às 21h30 e há linha extra liberada às 23h. Na URL: `?simular=falha`, `lenta`, `sem-regras` e `sem-resposta` (perde a primeira resposta ao separar e ao pagar).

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
5. Como o visitante recuperará a reserva depois de recarregar a página na versão real.

Os horários seguem os aprovados (20h às 23h), independentemente do que mostrem sites de terceiros.

## Limitações

- Homologado só no Chrome com telas emuladas; falta conferir em aparelhos reais, Safari e leitor de tela.
- Servidor, pagamento e relógio são simulados em memória, dentro da própria página: recarregar apaga a reserva (o navegador avisa antes). Isso não demonstra concorrência entre navegadores.
- A "revalidação das linhas" é uma checagem em memória; a real exigirá transação no banco.
- O sistema interno não enxerga reservas temporárias (pendência da F3.0b).
- Telefone estrangeiro é aceito aqui, mas a tela interna atual não o aceita (pendência da F3.0b).
- `noindex` ligado enquanto for protótipo.

## Validação

- `npx vitest run work/` (página, reserva, isolamento).
- `NODE_PATH=<node_modules com playwright e axe-core> node work/osteria-publica/ferramentas/homologar.cjs` (usa `/usr/bin/google-chrome`, porta 8766, percorre a página e a reserva e regrava `capturas/`).
