// Menu reduzido no celular e fundo do cabeçalho ao rolar. Sem JavaScript a página continua navegável.
const topo = document.querySelector('.topo');
const botao = document.querySelector('.menu-botao');
const menu = document.getElementById('menu');

function abrirMenu(aberto) {
    botao.setAttribute('aria-expanded', String(aberto));
    topo.classList.toggle('menu-aberto', aberto);
}

botao.hidden = false;
topo.classList.add('com-menu');
botao.addEventListener('click', () => abrirMenu(botao.getAttribute('aria-expanded') !== 'true'));
menu.addEventListener('click', e => { if (e.target.closest('a')) abrirMenu(false); });
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && botao.getAttribute('aria-expanded') === 'true') {
        abrirMenu(false);
        botao.focus();
    }
});

const marcarRolagem = () => topo.classList.toggle('rolou', window.scrollY > 24);
window.addEventListener('scroll', marcarRolagem, { passive: true });
marcarRolagem();

const inicio = menu.querySelector('[href="#inicio"]');
const osteria = menu.querySelector('[href="#osteria"]');
const secao = document.getElementById('osteria');
function indicarSecao() {
    const segunda = secao.getBoundingClientRect().top <= window.innerHeight * .35;
    (segunda ? inicio : osteria).removeAttribute('aria-current');
    (segunda ? osteria : inicio).setAttribute('aria-current', 'location');
}
window.addEventListener('scroll', indicarSecao, { passive: true });
window.addEventListener('resize', indicarSecao);
indicarSecao();
function fecharFora(evento) {
    if (!topo.contains(evento.target)) abrirMenu(false);
}
document.addEventListener('pointerdown', fecharFora);
document.addEventListener('focusin', fecharFora);
