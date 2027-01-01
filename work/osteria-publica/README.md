# Página pública da Osteria Di Lucca (F3.0c.1 a F3.0c.3, protótipo)

> **Regra vigente RO-13 — decisões P1–P11 aprovadas pelo proprietário.** Reserva só após pagamento verificado e revalidação transacional da capacidade; pagamento pendente não ocupa mesa. Não há cronômetro comercial. A pré-verificação antes do pagamento é obrigatória e não retém disponibilidade. O aviso de risco ao cliente vem antes do pagamento. Sem disponibilidade após pagamento aprovado: ocorrência financeira, aviso imediato na página, atendimento humano e estorno integral inicialmente manual. Só cartão de crédito e PIX. F7 retirada sem renumeração; F5a é requisito de proteção transacional das operações internas que afetam capacidade, e F5b é complementar e adiável. Intenções pendentes só podem aparecer no painel financeiro autorizado. O conteúdo histórico abaixo fica preservado e é superado onde divergir. Esta atualização é exclusivamente documental; nada foi implementado.

Protótipo navegável. **Não é publicado**: `firebase.json` ignora `work/**`, e `landing.test.js` falha se isso mudar. Não há banco, pagamento nem envio de dados. "Reservar mesa" abre `reserva.html`, uma demonstração com dados sintéticos.

## Como executar em qualquer computador

Precisa de Git, Python 3 (só para servir os arquivos) e um navegador atual. Nada de credenciais.

```
git clone https://github.com/luisdienstmanntd/Gerenciador-de-Reservas.git
cd Gerenciador-de-Reservas
git switch codex/pil-01-experiencia-publica   # antes da integração
python3 -m http.server 8000 --bind 127.0.0.1   # no Windows: py -m http.server 8000 --bind 127.0.0.1
```

Sirva sempre a **raiz do repositório** (a reserva importa os contratos de `js/core`) e abra <http://127.0.0.1:8000/work/osteria-publica/>. Para os testes: Node 24, `npm ci` e `npx vitest run work/`. A animação roda uma vez por sessão; para ver de novo, use uma aba anônima. Capturas em `capturas/`.

## Reserva simulada (RO-13: sem reserva temporária)

**Regra:** o cliente paga, o pagamento é verificado, a disponibilidade é revalidada e somente então a reserva é efetuada. Não existe reserva temporária: nenhuma mesa é separada, não há prazo nem cronômetro, e um pagamento pendente não reduz a disponibilidade.

Fluxo: Sua mesa (consulta não vinculante) → Seus dados → Revisão (pré-verificação de disponibilidade e antecedência, com os avisos obrigatórios) → Pagamento do sinal de R$ 200 (marcar "li e entendi", escolher cartão de crédito ou PIX, ambos simulados) → pendente / recusado / aprovado → **Reserva confirmada** (uma só, de forma idempotente) ou, se o horário foi ocupado durante o pagamento, **Pagamento aprovado, reserva não efetuada**: ocorrência financeira, aviso imediato, orientação de atendimento humano e estorno integral manual (simulado). Se a conferência de disponibilidade falhar tecnicamente, o pagamento aprovado fica registrado (**Pagamento aprovado, confirmando a reserva**), sem estorno, e é reprocessado depois; depois de confirmada, a tela continua acompanhando estorno, duplicidade e reversões, e mostra o histórico do pagamento. Controles novos: "Falha técnica na conferência" e "Reprocessar a confirmação". O painel "Controles da demonstração" faz o papel do provedor de pagamento, da recepção e do relógio do servidor.

| Parte | Arquivo |
|---|---|
| Formulário | `reserva/interface.js`, `reserva.html`, `reserva/reserva.css` |
| Estado e validação | `reserva/estado.js`, `reserva/validacao.js` |
| Tela do pedido e do pagamento | `reserva/tela-reserva.js`, `reserva/acompanhamento.js` |
| Servidor e provedor simulados | `reserva/servidor-simulado.js` |
| Disponibilidade sintética | `reserva/adaptador-disponibilidade-simulado.js` |
| Botões da demonstração | `reserva/controles-demo.js` |
| Regras e contrato de pagamento | `js/core/disponibilidadePublica.js`, `js/core/contratoReservaPublica.js`, `js/core/configuracaoPublica.js` |

**Contrato com a futura API** (o que a página usa; trocar em `reserva/principal.js`):

- `disponibilidade.obterRegras()` e `consultarDisponibilidade({ data, adultos, criancas })`
- `pagamento.preVerificar(...)`, `iniciar({ chaveIdempotencia, pedido, cliente })`, `consultar(chave)`, `pagar(chave, tentativa, { metodo, avisoCiente })`
- respostas com `situacao` e, quando houver, `intencao` { id, estado, data, horario, adultos, criancas, valorCentavos, pagamento, ocorrencias, estorno }, sem linhas, chave ou dados pessoais

A política `connect-src 'none'` de `reserva.html` terá de liberar apenas o endereço da API.

**Regras que valem na simulação:** a mesma chave devolve o mesmo pedido; com conteúdo diferente é rejeitada; o pagamento só é aceito depois do aviso obrigatório e de nova pré-verificação (se o horário já não estiver livre, nada é cobrado); repetir a mesma tentativa não cobra de novo; a confirmação só vem do servidor, depois de pagamento aprovado e revalidação de antecedência e capacidade; notificação duplicada, fora de ordem, de valor/moeda/identidade diferente, tardia ou em duplicidade não cria segunda reserva e vira ocorrência para conciliação; a primeira transação válida vence a última disponibilidade; sem resposta, a página consulta antes de repetir.

**Cenários sintéticos** (dias a partir de hoje): +3 casa lotada; +4 bloqueios internos e linhas só para hóspedes; +6 quatro adultos não cabem às 21h30 e há linha extra liberada às 23h. Na URL: `?simular=falha`, `lenta`, `sem-regras` e `sem-resposta`.

## Ativos

| Arquivo | Origem | Uso | Situação |
|---|---|---|---|
| `referencias/logo-original.png` (212×223) | enviado pelo proprietário em 09/12/2026 | marca da casa | falta o arquivo vetorial oficial |
| `referencias/conceito-aprovado.png` | composição conceitual gerada pelo ChatGPT a partir de fotografias de referência da Osteria; **não é fotografia documental**. Enviada pelo proprietário em 09/12/2026 | referência de composição; não aparece na página | referência |
| `img/marca.svg`, `img/icone.svg`, SVG inline em `index.html` | vetorização automática do PNG acima | cabeçalho, rodapé, placa e ícone | **provisório** |
| `img/fachada.jpg` | `referencias/conceito-aprovado.png` tratado por `ferramentas/preparar_fotografia.py`: textos, botões e letreiro removidos, ampliado 3× | fundo da abertura, em todas as telas | **provisório**: 587×317 na origem, perde nitidez em telas grandes |
| três vinhetas vetoriais originais | SVG inline | galeria | provisório |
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
3. Telefone oficial da Osteria Di Lucca confirmado em 3286-1777. Horários e responsáveis ainda pendentes.
4. Estorno (hoje manual), privacidade e retenção de dados, antes de qualquer reserva real.
5. Como o visitante recuperará o pedido depois de recarregar a página na versão real.

Os horários seguem os aprovados (20h às 23h), independentemente do que mostrem sites de terceiros.

## Limitações

- Homologado só no Chrome com telas emuladas; falta conferir em aparelhos reais, Safari e leitor de tela.
- Servidor, pagamento e relógio são simulados em memória, dentro da própria página: recarregar apaga o pedido (o navegador avisa antes se há pagamento pendente ou estorno manual a fazer). Isso não demonstra concorrência entre navegadores nem garantias de banco (F4/F5a).
- Nenhum Mercado Pago real nem Sandbox: cartão e PIX são só simulação visual; o estorno integral é manual e simulado.
- A revalidação é uma checagem em memória; a real exigirá transação no banco.
- Telefone estrangeiro é aceito aqui, mas a tela interna atual não o aceita (pendência da F3.0b).
- `noindex` ligado enquanto for protótipo.

## Validação

- `npx vitest run work/` (página, reserva, isolamento).
- `NODE_PATH=<node_modules com playwright e axe-core> node work/osteria-publica/ferramentas/homologar.cjs` (usa o Chromium do Playwright, ou `CHROME_PATH`; porta 8766, percorre a página e a reserva e regrava `capturas/`).

## PIL-01 · Prévia para avaliação

Abra a página pelo endereço local acima. Use somente dados fictícios. Escolha uma data disponível, horário e grupo, avance, revise o sinal e marque a ciência dos avisos. Cartão e PIX abrem um diálogo local que representa a ida ao checkout. Simule aprovação, recusa ou retorno pendente. Nesta última opção, use “Retomar simulação” ou os controles de demonstração. Para testar falta de vaga, volte com pagamento pendente, ocupe o horário pelo controle da recepção e aprove. Confira a orientação e só então simule o registro do estorno.

O simulador existe apenas na memória da aba. Recarregar reinicia o fluxo e o navegador pode pedir confirmação. A retomada de uma intenção após recarga ou redirecionamento externo exige o mecanismo seguro da futura API. O diálogo não é o checkout real. A proposta #54 prevê redirecionamento e consulta no retorno. Integrar apenas após aprovação do contrato, com validação do destino, consulta autenticada e confirmação pelo servidor. O telefone mantém a validação existente. O texto ilustra DDIs, sem decidir a política do piloto. Manter o bloqueio de indexação e remover controles de simulação antes de qualquer edição pública futura.

### Substituição das imagens

Em index.html, troque o SVG de cada item de .galeria por uma imagem autorizada, com dimensões, texto alternativo e loading="lazy". Retire aria-hidden da lista quando as fotos forem informativas. Ajuste o recorte em estilo.css e revise o peso em celular. Para a fachada, siga as instruções de alinhamento da placa deste README e confira também o recorte lateral de reserva/reserva.css. O aviso de imagem provisória continua até a validação dos arquivos oficiais.

### Homologação

Passe uma pasta temporária de saída ao comando de homologação para preservar as capturas históricas. A verificação da PIL-01 exercita a volta pendente, a reabertura, o sinal, a recusa e a aprovação. Os casos de atraso e falha permanecem disponíveis em reserva.html?simular=lenta e reserva.html?simular=falha.
