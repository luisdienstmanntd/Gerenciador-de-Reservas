// Homologação em navegador. Uso: NODE_PATH=<node_modules com playwright e axe-core> node homologar.cjs [pasta das capturas]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '..'), SAIDA = path.resolve(process.argv[2] || path.join(RAIZ, 'capturas'));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const BASE = 'http://127.0.0.1:8766/';
const falhas = [];
const confere = (ok, msg) => { if (!ok) falhas.push(msg); };

(async () => {
    const servidor = http.createServer((q, r) => {
        let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0]));
        if (f.endsWith('/')) f += 'index.html';
        if (!f.startsWith(RAIZ) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' });
        fs.createReadStream(f).pipe(r);
    });
    await new Promise(r => servidor.listen(8766, '127.0.0.1', r));
    const navegador = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

    async function abrir(opcoes, url = BASE) {
        const contexto = await navegador.newContext(opcoes);
        const pagina = await contexto.newPage();
        pagina.on('pageerror', e => falhas.push('erro na página: ' + e.message));
        pagina.on('console', m => { if (m.type() === 'error') falhas.push('console: ' + m.text()); });
        pagina.on('request', r => confere(r.url().startsWith(BASE), 'requisição externa: ' + r.url()));
        pagina.on('response', r => confere(r.status() < 400, 'resposta ' + r.status() + ': ' + r.url()));
        await pagina.goto(url, { waitUntil: 'load' });
        return { contexto, pagina };
    }

    const telas = [['desktop', 1440, 900], ['tablet', 834, 1112], ['celular', 390, 844], ['celular-pequeno', 320, 640], ['celular-deitado', 844, 390]];
    for (const [nome, width, height] of telas) {
        const { contexto, pagina } = await abrir({ viewport: { width, height }, hasTouch: width < 900 });
        await pagina.waitForTimeout(2700);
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
        await pagina.addScriptTag({ content: axe });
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
            await pagina.screenshot({ path: `${SAIDA}/demonstracao.jpg`, type: 'jpeg', quality: 80 });
            await pagina.addScriptTag({ content: axe });
            (await pagina.evaluate(() => window.axe.run(document))).violations.forEach(v => falhas.push('demonstração: axe ' + v.id));
            await pagina.click('main .botao');
            await pagina.waitForLoadState('load');
            confere(await pagina.evaluate(() => document.documentElement.classList.contains('sem-abertura') && document.getAnimations().length === 0), 'animação repetiu ao voltar');
        }
        await contexto.close();
    }

    // animação
    {
        const { contexto, pagina } = await abrir({ viewport: { width: 1440, height: 900 } });
        const fim = await pagina.evaluate(() => Math.max(...document.getAnimations().map(a => a.effect.getComputedTiming().endTime)));
        console.log('animação: duração total', fim, 'ms');
        confere(fim >= 1800 && fim <= 2500, 'duração fora de 1,8 a 2,5 s');
        confere(await pagina.isVisible('.topo-reservar'), 'navegação bloqueada durante a abertura');
        await pagina.evaluate(() => document.getAnimations().forEach(a => { a.pause(); a.currentTime = 950; }));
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
