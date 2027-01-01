// Homologação em navegador. Uso: NODE_PATH=<node_modules com playwright e axe-core> node homologar.cjs [pasta das capturas]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '..'), SAIDA = path.resolve(process.argv[2] || path.join(RAIZ, 'capturas'));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// Serve a raiz do repositório, porque a reserva importa os contratos de js/core.
const REPO = path.resolve(RAIZ, '..', '..');
const BASE = 'http://127.0.0.1:8766/work/osteria-publica/';
const falhas = [];
const confere = (ok, msg) => { if (!ok) falhas.push(msg); };

(async () => {
    const servidor = http.createServer((q, r) => {
        let f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]));
        if (f.endsWith(path.sep)) f += 'index.html';
        if (!f.startsWith(REPO + path.sep) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' });
        fs.createReadStream(f).pipe(r);
    });
    await new Promise(r => servidor.listen(8766, '127.0.0.1', r));
    const navegador = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

    async function abrir(opcoes, url = BASE) {
        const contexto = await navegador.newContext({ locale: 'pt-BR', ...opcoes });
        const pagina = await contexto.newPage();
        pagina.on('pageerror', e => falhas.push('erro na página: ' + e.message));
        pagina.on('console', m => { if (m.type() === 'error') falhas.push('console: ' + m.text()); });
        pagina.on('request', r => confere(r.url().startsWith(BASE) || r.url().startsWith('http://127.0.0.1:8766/js/'), 'requisição inesperada: ' + r.url()));
        pagina.on('response', r => confere(r.status() < 400, 'resposta ' + r.status() + ': ' + r.url()));
        await pagina.goto(url, { waitUntil: 'load' });
        return { contexto, pagina };
    }

    const telas = [['desktop', 1440, 900], ['tablet', 834, 1112], ['celular', 390, 844], ['celular-pequeno', 320, 640], ['celular-deitado', 844, 390]];
    for (const [nome, width, height] of telas) {
        const { contexto, pagina } = await abrir({ viewport: { width, height }, hasTouch: width < 900 });
        await pagina.waitForTimeout(3600);
        const m = await pagina.evaluate(() => {
            const caixa = s => document.querySelector(s).getBoundingClientRect();
            const topo = [...document.querySelectorAll('.topo-marca, .menu-botao, .topo-reservar, .menu a')]
                .map(e => e.getBoundingClientRect()).filter(r => r.width);
            return {
                sobra: document.documentElement.scrollWidth - innerWidth,
                placa: caixa('.placa-marca'), titulo: caixa('h1'), cta: caixa('.abertura-texto .botao'), reservarTopo: caixa('.topo-reservar'),
                sobreposicao: topo.some((a, i) => topo.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)),
                altura: caixa('.topo').height, alvos: topo.every(r => r.height >= 44 || r.width > 100)
            };
        });
        confere(m.sobra <= 0, nome + ': rolagem horizontal');
        confere(!m.sobreposicao, nome + ': itens do cabeçalho sobrepostos');
        confere(m.placa.top >= m.altura - 12 && m.placa.left >= 0 && m.placa.right <= width, nome + ': placa cortada ou sob o cabeçalho ' + JSON.stringify([m.placa.top, m.altura]));
        confere(m.reservarTopo.right <= width && m.reservarTopo.bottom <= height, nome + ': Reservar do topo fora da tela');
        console.log(nome, `${width}x${height}`, 'placa', Math.round(m.placa.top), '-', Math.round(m.placa.bottom), '| botão principal termina em', Math.round(m.cta.bottom), m.cta.bottom <= height ? '(1ª tela)' : '(após rolar)');
        if (nome !== 'celular-pequeno') {
            await pagina.screenshot({ path: `${SAIDA}/${nome}.jpg`, type: 'jpeg', quality: 80 });
            if (nome === 'desktop' || nome === 'celular') {
                await pagina.screenshot({ path: `${SAIDA}/${nome}-pagina-inteira.jpg`, type: 'jpeg', quality: 75, fullPage: true });
            }
        }
        await pagina.evaluate(axe);
        const r = await pagina.evaluate(() => window.axe.run(document));
        r.violations.forEach(v => falhas.push(`${nome}: axe ${v.id} (${v.impact}) ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(', ')}`));
        if (nome === 'celular') {
            confere(!(await pagina.isVisible('.menu a')), 'menu deveria iniciar fechado');
            await pagina.tap('.menu-botao');
            confere(await pagina.isVisible('.menu a'), 'menu não abriu');
            await pagina.waitForTimeout(600);
            const fundo = await pagina.evaluate(() => getComputedStyle(document.querySelector('.topo')).backgroundColor);
            confere(/0\.97\)$/.test(fundo), 'menu aberto sem fundo: ' + fundo);
            await pagina.screenshot({ path: `${SAIDA}/celular-menu.jpg`, type: 'jpeg', quality: 80 });
            await pagina.tap('.menu a[href="#osteria"]');
            await pagina.waitForTimeout(900);
            confere(!(await pagina.isVisible('.menu a')), 'menu não fechou após escolher');
            const y = await pagina.evaluate(() => document.getElementById('osteria').getBoundingClientRect().top);
            confere(y >= 0 && y < 200, 'âncora Osteria não chegou à seção: ' + y);
        }
        if (nome === 'desktop') {
            await pagina.keyboard.press('Tab');
            confere(await pagina.evaluate(() => document.activeElement.classList.contains('pular')), 'primeiro Tab não é o atalho');
            await pagina.click('.abertura-texto .botao');
            await pagina.waitForLoadState('load');
            confere(pagina.url().endsWith('/reserva.html'), 'Reservar mesa não abriu a demonstração');
            await pagina.click('.voltar-inicio a');
            await pagina.waitForLoadState('load');
            confere(await pagina.evaluate(() => document.documentElement.classList.contains('sem-abertura') && document.getAnimations().length === 0), 'animação repetiu ao voltar');
        }
        await contexto.close();
    }

    // reserva: as três etapas
    for (const [nome, width, height] of [['desktop', 1440, 900], ['tablet', 834, 1112], ['celular', 390, 844], ['celular-pequeno', 320, 640]]) {
        // Sem transições: o verificador de contraste não deve medir uma cor no meio do caminho.
        const { contexto, pagina } = await abrir({ viewport: { width, height }, hasTouch: width < 900, reducedMotion: 'reduce' }, BASE + 'reserva.html');
        const capturar = async etapa => {
            await pagina.waitForTimeout(350);
            await pagina.evaluate(axe);
            (await pagina.evaluate(() => window.axe.run(document))).violations.forEach(v => falhas.push(`${nome} ${etapa}: axe ${v.id} ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(', ')}`));
            confere(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${nome} ${etapa}: rolagem horizontal`);
            if (nome === 'desktop' || nome === 'celular' || (nome === 'tablet' && etapa === '4-pagamento-avisos')) {
                await pagina.screenshot({ path: `${SAIDA}/reserva-${etapa}-${nome}.jpg`, type: 'jpeg', quality: 75, fullPage: true });
            }
        };
        await pagina.waitForSelector('#fluxo', { state: 'visible' });
        const data = await pagina.evaluate(() => {
            const d = new Date(document.getElementById('data').min + 'T12:00:00Z');
            d.setUTCDate(d.getUTCDate() + 2);
            return d.toISOString().slice(0, 10);
        });
        await pagina.fill('#data', data);
        await pagina.click('#consultar');
        await pagina.waitForSelector('#horarios', { state: 'visible' });
        await pagina.locator('#horarios-lista label', { hasText: '21:30' }).click();
        await capturar('1-mesa');
        await pagina.click('#continuar');
        await pagina.click('#etapa-dados [type="submit"]');
        confere((await pagina.textContent('#erro-email')) !== '', nome + ': validação não apareceu');
        await capturar('2-erros');
        await pagina.fill('#nomeCompleto', 'Pessoa Fictícia');
        await pagina.fill('#whatsapp', '+1 202 555 0147');
        await pagina.fill('#email', 'ficticia@exemplo.com');
        await pagina.fill('#observacoes', 'Mesa tranquila, se possível.');
        await capturar('2-dados');
        await pagina.press('#email', 'Enter');
        await pagina.waitForSelector('#etapa-revisao', { state: 'visible' });
        await capturar('3-revisao');
        const titulo = texto => pagina.waitForFunction(t => document.getElementById('titulo-acompanhamento').textContent === t, texto);
        const controle = c => pagina.click(`[data-controle="${c}"]`);
        const irAoPagamento = async () => {
            await pagina.click('#concluir');
            await titulo('Pagamento do sinal');
        };
        /** O visitante lê os avisos, escolhe a forma de pagamento e paga. */
        const pagar = async forma => {
            await pagina.check('#aviso-ciente');
            await pagina.locator('#metodos label', { hasText: forma }).click();
            await pagina.click('#pagar');
        };
        /** Depois de uma reserva encerrada, refaz o caminho com os mesmos dados. */
        const outra = async () => {
            await pagina.click('#nova-reserva');
            await pagina.fill('#data', data);
            await pagina.click('#consultar');
            await pagina.waitForSelector('#horarios', { state: 'visible' });
            await pagina.locator('#horarios-lista label:has(input:not([disabled]))').first().click();
            await pagina.click('#continuar');
            if (await pagina.isVisible('#nomeCompleto')) {
                await pagina.fill('#nomeCompleto', 'Pessoa Fictícia');
                await pagina.fill('#whatsapp', '+1 202 555 0147');
                await pagina.fill('#email', 'ficticia@exemplo.com');
                await pagina.press('#email', 'Enter');
                await pagina.waitForSelector('#etapa-revisao', { state: 'visible' });
            }
            await irAoPagamento();
        };
        confere(await pagina.evaluate(() => document.querySelectorAll('#avisos-revisao li').length === 3), nome + ': avisos da revisão');
        await irAoPagamento();
        // RO-13: nenhuma contagem, prazo nem mesa separada em nenhuma tela.
        confere(await pagina.evaluate(() => !document.querySelector('[role="timer"]') && !/prazo|mesa separada|expir|cronômetro/i.test(document.body.innerText)), nome + ': texto de retenção na tela');
        confere(await pagina.isDisabled('#pagar'), nome + ': pagar liberado sem ler os avisos');
        await capturar('4-pagamento-avisos');
        confere(await pagina.isHidden('#atualizar-situacao'), nome + ': atualização antes da cobrança');
        await pagina.focus('#titulo-acompanhamento');
        await pagina.keyboard.press('Tab');
        confere(await pagina.evaluate(() => document.activeElement.id === 'aviso-ciente'), nome + ': foco na ciência');
        await pagina.keyboard.press('Space');
        confere(await pagina.isChecked('#aviso-ciente'), nome + ': ciência por teclado');
        await pagina.keyboard.press('Tab');
        confere(await pagina.evaluate(() => document.activeElement.name === 'metodo'), nome + ': foco nos métodos');
        await pagina.keyboard.press('ArrowRight');
        confere(await pagina.isChecked('#metodos input[value="pix"]'), nome + ': PIX por teclado');
        await pagina.keyboard.press('Tab');
        confere(await pagina.evaluate(() => document.activeElement.id === 'pagar'), nome + ': foco no pagamento');
        await pagar('Cartão de crédito');
        await titulo('Pagamento pendente');
        await pagina.click('#voltar-demo');
        await capturar('5-pagamento-pendente');
        await pagina.click('#reabrir-checkout');
        confere((await pagina.textContent('#checkout-valor')).includes('200,00'), nome + ': sinal incorreto');
        await capturar('5b-checkout');
        await pagina.click('#recusar-demo');
        await titulo('Pagamento recusado');
        await capturar('6-pagamento-recusado');
        await pagina.click('#pagar');
        await titulo('Pagamento pendente');
        await pagina.click('#voltar-demo');
        await pagina.click('#reabrir-checkout'); await pagina.click('#aprovar-demo');
        await titulo('Reserva confirmada');
        await capturar('7-confirmada');
        await controle('pagarEmDuplicidade');
        await pagina.waitForFunction(() => document.getElementById('ocorrencias').textContent.includes('duplicidade'));
        await outra();
        await pagar('PIX');
        await titulo('Pagamento pendente');
        await pagina.click('#voltar-demo');
        await controle('ocuparPelaRecepcao');
        await controle('aprovar');
        await titulo('Pagamento aprovado, reserva não efetuada');
        confere(await pagina.isVisible('#atendimento'), nome + ': orientação de atendimento humano ausente');
        await capturar('8-sem-disponibilidade');
        await controle('estornarManual');
        await pagina.waitForFunction(() => document.getElementById('situacao-texto').textContent.includes('Estorno integral registrado'));
        await capturar('9-estorno-registrado');
        // C02: pagamento aprovado sem reserva que depois volta a recusado (sem erro, sem criar reserva, sem novo pagamento).
        await outra();
        await pagar('PIX');
        await titulo('Pagamento pendente');
        await pagina.click('#voltar-demo');
        await controle('ocuparPelaRecepcao');
        await controle('aprovar');
        await titulo('Pagamento aprovado, reserva não efetuada');
        await controle('recusar');
        await titulo('Reserva não efetuada; pagamento em conferência');
        confere(await pagina.isHidden('#pagar') && await pagina.isHidden('#nova-reserva') === false, nome + ': ações indevidas depois da reversão financeira');
        confere((await pagina.textContent('#aviso-operacao')).trim() === '', nome + ': resposta aceita apareceu como inválida');
        await capturar('10-sem-reserva-em-conferencia');
        // C04: pagamento aprovado e conferência técnica fora do ar: fica registrado, sem estorno, e se recupera depois.
        await outra();
        await pagar('PIX');
        await titulo('Pagamento pendente');
        await pagina.click('#voltar-demo');
        await controle('falharRevalidacao');
        await controle('aprovar');
        await titulo('Pagamento aprovado, confirmando a reserva');
        confere(/não pague de novo/i.test(await pagina.textContent('#situacao-texto')) && !/estorno/i.test(await pagina.textContent('#situacao-texto')), nome + ': orientação do pagamento a processar');
        confere(await pagina.isHidden('#pagar') && await pagina.isHidden('#nova-reserva'), nome + ': ações indevidas com pagamento a processar');
        await capturar('11-confirmando-reserva');
        await controle('falharRevalidacao');
        await controle('reprocessar');
        await titulo('Reserva confirmada');
        confere((await pagina.textContent('#historico-pagamento')).includes('Histórico do pagamento'), nome + ': histórico do pagamento ausente');
        await capturar('12-confirmada-apos-recuperacao');
        await outra();
        await pagar('PIX');
        await titulo('Pagamento pendente');
        await pagina.click('#voltar-demo');
        confere(await pagina.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0 && !location.search && !document.cookie), nome + ': algo foi guardado');
        // Com um pagamento pendente, recarregar pede confirmação; aceitando, a demonstração recomeça vazia (nada foi reservado).
        let perguntou = false;
        pagina.once('dialog', d => { perguntou = d.type() === 'beforeunload'; d.accept(); });
        await pagina.reload({ waitUntil: 'load' });
        confere(perguntou, nome + ': recarregar não pediu confirmação');
        await pagina.waitForSelector('#fluxo', { state: 'visible' });
        confere((await pagina.inputValue('#email')) === '', nome + ': dados sobreviveram ao recarregar');
        await contexto.close();
    }
    {
        const { contexto, pagina } = await abrir({ viewport: { width: 390, height: 844 } }, BASE + 'reserva.html?simular=falha');
        await pagina.waitForSelector('#fluxo', { state: 'visible' });
        await pagina.fill('#data', await pagina.getAttribute('#data', 'min'));
        await pagina.click('#consultar');
        await pagina.waitForFunction(() => document.getElementById('mensagem').textContent.includes('Tente novamente'));
        await contexto.close();
    }
    {
        const { contexto, pagina } = await abrir({ viewport: { width: 390, height: 844 } }, BASE + 'reserva.html?simular=sem-regras');
        await pagina.waitForSelector('#tentar-carregar', { state: 'visible' });
        await pagina.evaluate(axe);
        (await pagina.evaluate(() => window.axe.run(document))).violations.forEach(v => falhas.push('falha de carregamento: axe ' + v.id));
        await pagina.screenshot({ path: `${SAIDA}/reserva-0-falha-carregamento.jpg`, type: 'jpeg', quality: 75 });
        await pagina.click('#tentar-carregar');
        await pagina.waitForSelector('#fluxo', { state: 'visible' });
        confere(await pagina.evaluate(() => document.activeElement.id === 'titulo-mesa'), 'foco perdido após tentar de novo');
        await contexto.close();
    }
    {
        const { contexto, pagina } = await abrir({ viewport: { width: 390, height: 844 } }, BASE + 'reserva.html?simular=sem-resposta');
        await pagina.waitForSelector('#fluxo', { state: 'visible' });
        await pagina.fill('#data', await pagina.getAttribute('#data', 'max'));
        await pagina.click('#consultar');
        await pagina.waitForSelector('#horarios', { state: 'visible' });
        await pagina.locator('#horarios-lista label', { hasText: '22:00' }).click();
        await pagina.click('#continuar');
        await pagina.fill('#nomeCompleto', 'Pessoa Fictícia');
        await pagina.fill('#whatsapp', '+55 54 99999-0000');
        await pagina.fill('#email', 'ficticia@exemplo.com');
        await pagina.click('#etapa-dados [type="submit"]');
        await pagina.click('#concluir');
        await pagina.waitForSelector('#acompanhamento', { state: 'visible' });
        await pagina.check('#aviso-ciente');
        await pagina.locator('#metodos label', { hasText: 'PIX' }).click();
        await pagina.click('#pagar');
        await pagina.waitForFunction(() => document.getElementById('aviso-operacao').textContent.includes('não significa'));
        // O aviso vem primeiro; a situação chega com a consulta seguinte.
        await pagina.waitForFunction(() => document.getElementById('titulo-acompanhamento').textContent === 'Pagamento pendente', null, { timeout: 5000 });
        await contexto.close();
    }
    console.log('reserva: etapas, avisos, pagamento por cartão e PIX, confirmação, pagamento sem disponibilidade e estorno manual simulado em quatro telas');

    // animação
    {
        const { contexto, pagina } = await abrir({ viewport: { width: 1440, height: 900 } });
        const fim = await pagina.evaluate(() => Math.max(...document.getAnimations().map(a => a.effect.getComputedTiming().endTime)));
        console.log('animação: duração total', fim, 'ms');
        confere(fim >= 3000 && fim <= 3500, 'duração fora de 3 a 3,5 s');
        confere(await pagina.isVisible('.topo-reservar'), 'navegação bloqueada durante a abertura');
        await pagina.evaluate(() => document.getAnimations().forEach(a => { a.pause(); a.currentTime = 1300; }));
        await pagina.screenshot({ path: `${SAIDA}/animacao-meio.jpg`, type: 'jpeg', quality: 80 });
        await contexto.close();
    }
    // movimento reduzido e sem JavaScript
    {
        const { contexto, pagina } = await abrir({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
        const n = await pagina.evaluate(() => [document.getAnimations().length, getComputedStyle(document.querySelector('.abertura-texto')).opacity]);
        console.log('movimento reduzido: animações', n[0], '| opacidade do texto', n[1]);
        confere(n[0] === 0 && n[1] === '1', 'movimento reduzido não respeitado');
        await contexto.close();
        const semJs = await abrir({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
        confere(await semJs.pagina.isVisible('.menu a'), 'sem JavaScript o menu some');
        await semJs.contexto.close();
    }

    await navegador.close();
    servidor.close();
    console.log(falhas.length ? 'FALHAS:\n- ' + [...new Set(falhas)].join('\n- ') : 'homologação sem falhas');
    process.exitCode = falhas.length ? 1 : 0;
})();
