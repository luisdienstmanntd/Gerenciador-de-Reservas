// S2.4 / E-15 — inspeção ESTÁTICA do repositório (arquivos versionados) em busca de chave de serviço do Supabase no frontend, bundles ou configs.
// Nunca imprime valores: só caminho, linha e categoria. Comprova apenas o conteúdo versionado local; NÃO comprova variáveis de ambiente/segredos
// do provedor nem o que está publicado (provisionamento = dependente de ambiente hospedado). Uso: node scripts/s2-4/inspecao-e15.mjs
import {execFileSync} from 'node:child_process';
import {readFileSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const RAIZ = new URL('../../', import.meta.url);
const FRONTEND = [/^index\.html$/, /^js\//, /^css\//, /^sw\.js$/, /^manifest\.json$/, /^firebase\.json$/, /^\.firebaserc$/, /^images?\./, /^icons\//];
const BINARIO = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|zip|lock)$|package-lock\.json$/i;
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;
const SEGREDO_NOVO = /\bsb_secret_[A-Za-z0-9_-]{8,}/g;
const MENCAO = /service_role|SERVICE_ROLE|SUPABASE_SERVICE/;

export function inspecionar() {
    const arquivos = execFileSync('git', ['ls-files'], {cwd: fileURLToPath(RAIZ), encoding: 'utf8'}).split('\n').filter(Boolean);
    const r = {arquivosLidos: 0, frontendLidos: 0, jwtComRoleServico: [], jwtOutros: [], segredoNovo: [], mencoes: {frontend: [], scripts: [], documentacao: [], outros: []}};
    for (const f of arquivos) {
        if (BINARIO.test(f)) continue;
        let txt; try { if (statSync(new URL(f, RAIZ)).size > 3_000_000) continue; txt = readFileSync(new URL(f, RAIZ), 'utf8'); } catch { continue; }
        r.arquivosLidos++;
        const front = FRONTEND.some(p => p.test(f)); if (front) r.frontendLidos++;
        txt.split('\n').forEach((linha, i) => {
            for (const m of linha.matchAll(JWT)) {
                let role = 'ilegível'; try { role = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).role ?? 'sem_role'; } catch {}
                (role === 'service_role' ? r.jwtComRoleServico : r.jwtOutros).push({arquivo: f, linha: i + 1, role, frontend: front});
            }
            if (SEGREDO_NOVO.test(linha)) r.segredoNovo.push({arquivo: f, linha: i + 1, frontend: front});
            SEGREDO_NOVO.lastIndex = 0;
            if (MENCAO.test(linha)) {
                const cat = front ? 'frontend' : /^scripts\/|^\.github\//.test(f) ? 'scripts' : /^docs\/|\.md$/.test(f) ? 'documentacao' : 'outros';
                r.mencoes[cat].push({arquivo: f, linha: i + 1});
            }
        });
    }
    return r;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const r = inspecionar();
    console.log(JSON.stringify({...r, mencoes: Object.fromEntries(Object.entries(r.mencoes).map(([k, v]) => [k, {total: v.length, arquivos: [...new Set(v.map(x => x.arquivo))]}]))}, null, 1));
}
