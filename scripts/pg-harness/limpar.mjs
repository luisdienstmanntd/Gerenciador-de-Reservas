// Remove contêineres e redes do harness que tenham sobrado (ex.: após kill -9). Usado também em etapa always() da CI.
import {limparPorRotulo} from './harness.mjs';
limparPorRotulo();
console.log('Recursos do harness removidos.');
