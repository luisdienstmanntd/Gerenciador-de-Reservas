// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const pasta = fileURLToPath(new URL('./', import.meta.url));
const raiz = fileURLToPath(new URL('../../', import.meta.url));
const ler = nome => readFileSync(pasta + nome, 'utf8').replace(/\r\n/g, '\n');
const paginas = ['index.html', 'reserva.html'];
const doc = nome => new JSDOM(ler(nome)).window.document;
const css = ler('estilo.css').replace(/\/\*[\s\S]*?\*\//g, '');
const CARDAPIO = 'https://www.canva.com/design/DAHZhiWTI9g/dXI7o9KHAgJ4alXbE2BAyQ/view';
const HOTEL = 'https://www.hotelvalledincanto.com/';

describe('protótipo não é publicado', () => {
    const firebase = JSON.parse(readFileSync(raiz + 'firebase.json', 'utf8'));

    it('o Hosting publica a raiz, mas ignora a pasta work inteira', () => {
        expect(Array.isArray(firebase.hosting)).toBe(false);
        expect(firebase.hosting.public).toBe('.');
        expect(firebase.hosting.ignore).toContain('work/**');
        expect(firebase.hosting.ignore.filter(p => p.startsWith('!'))).toEqual([]);
        expect(pasta.slice(raiz.length).replace(/\\/g, '/')).toBe('work/osteria-publica/');
    });

    it('nenhum redirecionamento ou arquivo de produção aponta para o protótipo', () => {
        expect(JSON.stringify([firebase.hosting.rewrites, firebase.hosting.redirects]) ?? '').not.toContain('work');
        const producao = ['index.html', ...readdirSync(raiz + 'js', { recursive: true })
            .map(f => 'js/' + String(f).replace(/\\/g, '/')).filter(f => f.endsWith('.js'))];
        expect(producao.filter(f => readFileSync(raiz + f, 'utf8').includes('osteria-publica'))).toEqual([]);
    });
});

describe('isolamento: sem dados, serviços ou rede', () => {
    const fontes = [...paginas, 'pagina.js', 'estilo.css'];

    it('a página inicial não tem formulário nem campo de dados', () => {
        expect(doc('index.html').querySelectorAll('form, input, textarea, select')).toHaveLength(0);
    });

    it('não chama banco, pagamento nem endereços externos ao carregar', () => {
        for (const f of fontes) {
            expect(ler(f)).not.toMatch(/supabase|mercado\s?pago|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|document\.cookie/i);
        }
        for (const p of paginas) {
            const externos = [...doc(p).querySelectorAll('script[src], link[href], img[src], source[srcset], iframe')]
                .map(e => e.getAttribute('src') || e.getAttribute('href') || e.getAttribute('srcset')).filter(u => /^(https?:)?\/\//.test(u));
            expect(externos).toEqual([]);
        }
        expect(css).not.toMatch(/url\(\s*['"]?(https?:)?\/\/|@import/);
    });
});

describe('links e navegação', () => {
    it.each(paginas)('%s: arquivos e âncoras locais existem', pagina => {
        const d = doc(pagina);
        for (const e of d.querySelectorAll('[href], [src], [srcset]')) {
            const alvo = e.getAttribute('href') || e.getAttribute('src') || e.getAttribute('srcset');
            if (alvo.startsWith('https://') || (e.matches('a[href]') && alvo === 'tel:32861777')) continue;
            if (alvo.startsWith('#')) expect(d.querySelector(alvo), alvo).not.toBeNull();
            else expect(existsSync(pasta + alvo.split('#')[0]), alvo).toBe(true);
        }
        for (const [, alvo] of css.matchAll(/url\(['"]?([^'")#]+)['"]?\)/g)) expect(existsSync(pasta + alvo), alvo).toBe(true);
    });

    it('links externos são só os informados pelo proprietário, em nova aba e sem contatos não confirmados', () => {
        const links = paginas.flatMap(p => [...doc(p).querySelectorAll('a[href]')]);
        const externos = links.filter(a => a.getAttribute('href') !== 'tel:32861777' && /^[a-z]+:/i.test(a.getAttribute('href')));
        expect(new Set(externos.map(a => a.href))).toEqual(new Set([CARDAPIO, HOTEL]));
        for (const a of externos) {
            expect([a.target, a.rel]).toEqual(['_blank', 'noopener']);
            expect(a.textContent).toContain('abre em nova aba');
        }
    });

    it('telefone oficial na landing e no atendimento sem DDD ou canal presumido', () => {
        const reserva = doc('reserva.html');
        const contatos = [doc('index.html').querySelector('footer a[href^="tel:"]'),
            ...reserva.querySelectorAll('#ajuda-retorno, #manual a, #atendimento a')];
        expect(contatos).toHaveLength(4);
        for (const link of contatos) {
            expect(link.getAttribute('href')).toBe('tel:32861777');
            expect(link.textContent).toBe('Osteria Di Lucca · Telefone 3286-1777');
        }
        expect(reserva.querySelector('a[href*="hotelvalledincanto"]')).toBeNull();
    });

    it('menu na ordem pedida e três botões de reserva para a demonstração', () => {
        const d = doc('index.html');
        const rotulos = [...d.querySelectorAll('.menu a')].map(a => a.firstChild.textContent);
        expect([...rotulos, d.querySelector('.topo-reservar').textContent]).toEqual(['Início', 'Osteria', 'Cardápio', 'Reservar mesa']);
        const reservar = [...d.querySelectorAll('a')].filter(a => a.textContent === 'Reservar mesa');
        expect(reservar.map(a => a.getAttribute('href'))).toEqual(['reserva.html', 'reserva.html', 'reserva.html']);
        expect(doc('reserva.html').querySelector('main').textContent).toContain('Demonstração');
        expect(doc('reserva.html').querySelector('main a[href="index.html"]')).not.toBeNull();
    });

    it('conteúdo aprovado, sem seções extras', () => {
        const d = doc('index.html');
        expect(d.querySelector('h1').textContent).toBe('A Itália contemporânea em Gramado.');
        expect(d.querySelector('h2').textContent).toBe('Uma experiência para os sentidos.');
        expect(d.querySelectorAll('main > section')).toHaveLength(3);
        expect(d.querySelectorAll('.galeria li')).toHaveLength(3);
        expect([...d.querySelectorAll('.essencial li')].map(li => li.textContent))
            .toEqual(["Hotel Valle D'Incanto, Gramado", 'Jantar das 20h às 23h', 'Atendimento mediante reserva']);
        expect(d.querySelector('.aviso-imagem').textContent).toContain('provisória');
    });
});

describe('acessibilidade básica', () => {
    it.each(paginas)('%s: idioma, título, um h1, imagens com alt, zoom livre e fora de buscadores', pagina => {
        const d = doc(pagina);
        expect(d.documentElement.lang).toBe('pt-BR');
        expect(d.title).toContain('Osteria Di Lucca');
        expect(d.querySelectorAll('h1')).toHaveLength(1);
        expect(d.querySelectorAll('img:not([alt])')).toHaveLength(0);
        expect(d.querySelector('meta[name="viewport"]').content).not.toMatch(/user-scalable|maximum-scale/);
        expect(d.querySelector('meta[name="robots"]').content).toContain('noindex');
        expect(d.querySelector('main')).not.toBeNull();
    });

    it('usa a fotografia aprovada, com a assinatura desenhada sobre a placa', () => {
        const cena = doc('index.html').querySelector('.cena');
        expect(cena.querySelector('image').getAttribute('href')).toBe('img/fachada.jpg');
        expect(cena.querySelector('.placa-marca .tracos path')).not.toBeNull();
    });

    it('tem atalho para o conteúdo e marca nomeada', () => {
        const d = doc('index.html');
        expect(d.querySelector('body > a').getAttribute('href')).toBe('#conteudo');
        expect(d.querySelector('.placa-marca').getAttribute('aria-label')).toBe('Osteria Di Lucca');
    });
});

function abrir({ armazenado = false } = {}) {
    const janela = new JSDOM(ler('index.html'), { runScripts: 'outside-only', url: 'http://localhost/' }).window;
    if (armazenado) janela.sessionStorage.setItem('osteria-abertura', '1');
    janela.eval(janela.document.querySelector('script:not([src])').textContent);
    janela.eval(ler('pagina.js'));
    return janela;
}

describe('menu no celular', () => {
    it('abre, fecha pelo botão, por um link e por Esc', () => {
        const janela = abrir();
        const d = janela.document;
        const botao = d.querySelector('.menu-botao');
        const aberto = () => [botao.getAttribute('aria-expanded'), d.querySelector('.topo').classList.contains('menu-aberto')];
        expect(botao.hidden).toBe(false);
        botao.click();
        expect(aberto()).toEqual(['true', true]);
        botao.click();
        expect(aberto()).toEqual(['false', false]);
        botao.click();
        d.querySelector('.menu a').click();
        expect(aberto()).toEqual(['false', false]);
        botao.click();
        d.dispatchEvent(new janela.KeyboardEvent('keydown', { key: 'Escape' }));
        expect(aberto()).toEqual(['false', false]);
        expect(d.activeElement).toBe(botao);
    });

    it('sem JavaScript o botão fica oculto e o menu continua na página', () => {
        const d = doc('index.html');
        expect(d.querySelector('.menu-botao').hidden).toBe(true);
        expect(d.querySelector('.topo').classList.contains('com-menu')).toBe(false);
    });
});

describe('animação de abertura', () => {
    it('acontece só na primeira abertura da sessão', () => {
        const primeira = abrir();
        expect(primeira.document.documentElement.classList.contains('sem-abertura')).toBe(false);
        expect(primeira.sessionStorage.getItem('osteria-abertura')).toBe('1');
        expect(abrir({ armazenado: true }).document.documentElement.classList.contains('sem-abertura')).toBe(true);
    });

    it('desenha a assinatura com traços vetoriais em sequência, no ritmo pedido pelo proprietário (3 a 3,5 s)', () => {
        const tracos = [...doc('index.html').querySelectorAll('.tracos path')];
        expect(tracos.length).toBeGreaterThan(5);
        const inicios = tracos.map(t => {
            expect(t.getAttribute('pathLength')).toBe('1');
            return parseFloat(t.getAttribute('style').match(/--ini:([\d.]+)s/)[1]);
        });
        expect(inicios).toEqual([...inicios].sort((a, b) => a - b));
        expect(css).toContain('stroke-dasharray');
        expect(css).toContain('stroke-dashoffset');
        const fim = css.match(/\.abertura-texto \{ animation: subir ([\d.]+)s ([\d.]+)s/);
        const total = Number(fim[1]) + Number(fim[2]);
        expect(total).toBeGreaterThanOrEqual(3);
        expect(total).toBeLessThanOrEqual(3.5);
    });

    it('toda animação depende de não haver pedido de movimento reduzido', () => {
        const inicio = css.indexOf('@media (prefers-reduced-motion: no-preference)');
        const fim = css.indexOf('@media (prefers-reduced-motion: reduce)');
        expect(inicio).toBeGreaterThan(-1);
        const fora = css.slice(0, inicio) + css.slice(fim);
        expect(fora).not.toMatch(/(^|[\s;{])animation(-name)?\s*:/);
        expect(css.slice(fim)).toContain('scroll-behavior: auto');
    });
});
