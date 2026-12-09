/* =========================================================================================
   OSTERIA DI LUCCA - DATABASE.JS v2.0
   RESPONSABILIDADE: Camada de Abstração do Supabase (Singleton)
   ✅ v1.0-v1.5: histórico Firestore — ver git log para versões anteriores.
   ✅ v2.0: Fase 5 da migração Firestore → Supabase. Reescrito por dentro para falar com
            o Supabase (Postgres), mas mantém EXATAMENTE os mesmos nomes de método e o
            mesmo formato de retorno (objeto achatado em camelCase) de antes — quem consome
            esta classe (listener.js, home.js, service.js, log.js) não precisa mudar nada
            além da própria migração de service.js/log.js. Ver plano_de_ação.md §Fase 5.

            Duas tabelas viraram uma na visão da aplicação: o Postgres normalizou
            `reservas` + `hospedes`, mas a UI continua enxergando um único objeto achatado
            (nomes, apto, whatsapp, tipo, mesa, originalBase, somenteHospedes...). A tradução
            entre os dois formatos vive nos helpers privados _paraReservaApp()/_paraColunasReserva().

            Persistência offline (enablePersistence do Firestore) NÃO foi recriada aqui —
            o Supabase não tem equivalente pronto; ver dívida técnica no prompt.md.
   ✅ v2.1: _paraColunasReserva() não inclui mais mesa_identificador — mesa é gerenciada
            só por atribuirMesa()/cancelarMesa() (service.js). Incluí-la aqui fazia
            atualizarReserva() zerar a mesa já atribuída a cada edição da reserva,
            porque o formulário nunca envia dados.mesa (bug reportado em produção)
   ========================================================================================= */

import { supabase } from './supabaseClient.js';

// Governança de dados (ver prompt.md §6.1): reservas com jantar anterior a esta data
// vieram da migração manual das planilhas Google — o criado_em delas é a data da
// digitação, não da solicitação real. Métricas de tempo nunca devem usá-las.
const DATA_CORTE_TEMPO_CONFIAVEL = '2026-06-30';

class DatabaseService {
    constructor() {
        if (DatabaseService.instance) {
            return DatabaseService.instance;
        }

        this.client = supabase;
        DatabaseService.instance = this;
    }

    static getInstance() {
        if (!DatabaseService.instance) {
            DatabaseService.instance = new DatabaseService();
        }
        return DatabaseService.instance;
    }

    /**
     * Mantida por compatibilidade de interface — service.js/log.js/listener.js/home.js
     * chamam isso antes de usar o banco. O cliente Supabase já é criado de forma síncrona
     * no construtor (sem SDK de app tipo firebase.initializeApp para esperar), então não
     * há nada de fato assíncrono aqui; a função existe só para não exigir mudança nos
     * chamadores.
     * @returns {Promise<void>}
     */
    async aguardarInicializacao() {
        return;
    }

    /**
     * Acesso direto ao cliente do Supabase — usado por service.js/log.js para consultas
     * que não se encaixam nos métodos de alto nível abaixo (ex: filtros compostos por
     * data+originalBase). Equivalente ao antigo getFirestore().
     * @returns {import('@supabase/supabase-js').SupabaseClient}
     */
    getClient() {
        return this.client;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TRADUÇÃO Postgres (normalizado) ↔ formato antigo da app (achatado)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Postgres guarda horario/original_base como tipo `time`, que a API retorna como
     * "HH:MM:SS" (ex: "20:30:00"). O app inteiro compara horários como string "HH:MM"
     * (ex: '20:30' === '20:30'), herdado do Firestore que guardava string simples.
     * Corta os segundos pra manter esse formato — sem isso, toda comparação de horário
     * (grade, blocos, dashboard) quebra silenciosamente.
     * @private
     */
    _horaCurta(t) {
        if (!t) return t;
        return t.length > 5 ? t.slice(0, 5) : t;
    }

    /**
     * Converte uma linha de `reservas` (com `hospedes` embutido via join) para o
     * formato achatado que a UI sempre conheceu.
     * @private
     */
    _paraReservaApp(row) {
        const hospede = row.hospedes || {};
        return {
            id: row.id,
            data: row.data,
            horario: this._horaCurta(row.horario),
            originalBase: this._horaCurta(row.original_base),
            posicao: row.posicao ?? 0,
            tipo: hospede.tipo || 'hospede',
            nomes: hospede.nome || '',
            apto: hospede.apto || '',
            codigoReserva: hospede.codigo_reserva || '',
            whatsapp: hospede.telefone || '',
            avulsa: row.avulsa || '',
            paxs: row.paxs || 0,
            chd: row.chd || 0,
            obs: row.obs || '',
            mesa: row.mesa_identificador || '',
            bloqueado: row.bloqueado || false,
            somenteHospedes: row.somente_hospedes || false,
            pagamento: row.pagamento || '',
            statusRecepcao: row.status_recepcao || 'aguardando',
            menuDegustacao: row.menu_degustacao || false,
            inicioMesa: row.inicio_mesa || null,
            fimMesa: row.fim_mesa || null,
            bloqueioOrigemId: row.bloqueio_origem_id || null,
            canceladoEm: row.cancelado_em || null,
            depositoRetido: row.deposito_retido,
        };
    }

    /**
     * Encontra o hóspede correspondente aos dados da reserva, ou cria um novo.
     *
     * Editando uma reserva que JÁ tem hóspede vinculado (hospedeIdExistente):
     * atualiza o mesmo cadastro em vez de buscar/criar outro. Isso é o que faz o
     * fluxo "reservou com código, apto foi definido depois" funcionar sem duplicar
     * cadastro — a recepção edita a reserva preenchendo o apto, e o mesmo hóspede é
     * atualizado (não perde o codigo_reserva original, que só deixa de aparecer na
     * grade porque a exibição prioriza apto quando os dois existem — ver render.js).
     *
     * Criação nova (sem hóspede vinculado ainda): dedup em cascata (documentada
     * desde a Fase 2, ver supabase/migrations/20260709133321_initial_schema.sql):
     *   - hóspede/roomservice → apto+nome, ou codigo_reserva+nome quando ainda não
     *     há apto definido (reserva feita por telefone/WhatsApp antes do check-in)
     *   - externo/passante    → telefone+nome
     *
     * @param {Object} dados
     * @param {string|null} [hospedeIdExistente] - hospede_id já vinculado à reserva
     *   sendo editada (null numa criação nova)
     * @private
     */
    async _resolverHospedeId(dados, hospedeIdExistente = null) {
        if (!dados.nomes || !dados.nomes.trim()) return null; // slot vazio ou bloqueio — sem hóspede

        const nome = dados.nomes.trim().toUpperCase();
        const tipo = dados.tipo || 'hospede';
        const isHospedeOuRoom = tipo === 'hospede' || tipo === 'roomservice';

        if (hospedeIdExistente) {
            const { data: cadastro, error: erroCadastro } = await this.client.from('hospedes')
                .select('nome, tipo').eq('id', hospedeIdExistente).maybeSingle();
            if (erroCadastro) throw erroCadastro;
            if (!cadastro || cadastro.nome.trim().toUpperCase() !== nome || cadastro.tipo !== tipo) {
                return this._resolverHospedeId(dados, null);
            }
            const { data: atualizados, error: erroUpdate } = await this.client.from('hospedes').update({
                nome,
                apto: isHospedeOuRoom ? (dados.apto || null) : null,
                codigo_reserva: isHospedeOuRoom ? (dados.codigoReserva || null) : null,
                telefone: dados.whatsapp || null,
                tipo,
            }).eq('id', hospedeIdExistente).select('id');
            if (erroUpdate) throw erroUpdate;
            if (!atualizados?.length) throw new Error('Cadastro não encontrado ou sem permissão para alterar.');
            return hospedeIdExistente;
        }

        let query = this.client.from('hospedes').select('id').eq('nome', nome).eq('tipo', tipo);
        if (isHospedeOuRoom && dados.apto) {
            query = query.eq('apto', dados.apto);
        } else if (isHospedeOuRoom && dados.codigoReserva) {
            query = query.eq('codigo_reserva', dados.codigoReserva);
        } else if (!isHospedeOuRoom && dados.whatsapp) {
            query = query.eq('telefone', dados.whatsapp);
        }

        const { data: existentes, error: erroConsulta } = await query.limit(1);
        if (erroConsulta) throw erroConsulta;
        if (existentes && existentes.length > 0) {
            if (dados.whatsapp && tipo !== 'roomservice') {
                const { data: atualizados, error: erroUpdate } = await this.client.from('hospedes')
                    .update({ telefone: dados.whatsapp }).eq('id', existentes[0].id).select('id');
                if (erroUpdate) throw erroUpdate;
                if (!atualizados?.length) throw new Error('Cadastro não encontrado ou sem permissão para alterar.');
            }
            return existentes[0].id;
        }

        const { data: novo, error: erroCriar } = await this.client
            .from('hospedes')
            .insert({
                nome,
                apto: isHospedeOuRoom ? (dados.apto || null) : null,
                codigo_reserva: isHospedeOuRoom ? (dados.codigoReserva || null) : null,
                telefone: dados.whatsapp || null,
                tipo,
            })
            .select('id')
            .single();

        if (erroCriar) throw erroCriar;
        return novo.id;
    }

    /**
     * Garante que a mesa existe na tabela de referência antes de vincular uma reserva a
     * ela. Necessário porque o número de mesas é configurável pelo restaurante (tela de
     * Configurações) — não é uma lista fixa. Mesmo problema real encontrado na Fase 4
     * (mesas 19/20 não existiam na lista pré-populada de 1-18).
     * @private
     */
    async garantirMesaExiste(identificador) {
        if (!identificador) return;
        const tipo = identificador === 'ROOM' ? 'room_service' : 'numerada';
        const { error } = await this.client
            .from('mesas')
            .upsert({ identificador, tipo }, { onConflict: 'identificador' });
        if (error) throw error;
    }

    /**
     * Converte o objeto achatado que a UI usa para criar/atualizar uma reserva nas
     * colunas reais de `reservas`, resolvendo hospede_id como efeito colateral (exige
     * ida ao banco). NÃO inclui `mesa_identificador` — mesa é gerenciada só por
     * atribuirMesa()/cancelarMesa() (service.js), nunca pelo formulário de reserva.
     * Incluí-la aqui fazia o UPDATE zerar a mesa já atribuída a cada edição da
     * reserva, porque o formulário nunca envia `dados.mesa` (bug reportado em produção).
     * @param {Object} dados
     * @param {string|null} [hospedeIdExistente] - Repassado pra _resolverHospedeId
     * @private
     */
    async _paraColunasReserva(dados, hospedeIdExistente = null) {
        const hospedeId = await this._resolverHospedeId(dados, hospedeIdExistente);

        return {
            hospede_id: hospedeId,
            data: dados.data,
            horario: dados.horario,
            original_base: dados.originalBase || dados.horario,
            posicao: parseInt(dados.posicao) || 0,
            paxs: parseInt(dados.paxs) || 0,
            chd: parseInt(dados.chd) || 0,
            avulsa: dados.avulsa || null,
            obs: dados.obs || null,
            bloqueado: dados.bloqueado || false,
            somente_hospedes: dados.somenteHospedes || false,
            pagamento: dados.pagamento || null,
            menu_degustacao: dados.menuDegustacao || false,
            bloqueio_origem_id: dados.bloqueioOrigemId || null,
            // Governança: recalculado a cada insert/update a partir da data do jantar —
            // determinístico, então regravar no update é seguro (e correto se a reserva
            // for movida através do corte). origem_dados NUNCA entra aqui: o default do
            // banco ('sistema') cobre o insert, e incluí-lo no update sobrescreveria o
            // 'importacao' dos registros históricos (mesmo motivo do mesa_identificador).
            confiavel_para_tempo: !dados.data || dados.data >= DATA_CORTE_TEMPO_CONFIAVEL,
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RESERVAS
    // ─────────────────────────────────────────────────────────────────────────

    async getReservasPorData(data) {
        return this._lerReservasCompletas(query => query.eq('data', data));
    }

    /** @param {{ signal?: AbortSignal }} [opcoes] sinal opcional para cancelar a leitura */
    async getReservasPorPeriodo(dataInicio, dataFim, { signal } = {}) {
        return this._lerReservasCompletas(query => query.gte('data', dataInicio).lte('data', dataFim), signal);
    }

    async _lerReservasCompletas(filtrar, signal) {
        const linhas = [], ids = new Set();
        let total = null;
        do {
            let consulta = filtrar(this.client.from('reservas')
                .select('*, hospedes(*)', { count: 'exact' })).order('id').range(linhas.length, linhas.length + 499);
            // Aborta o HTTP em andamento e as repetições internas do cliente.
            if (signal) consulta = consulta.abortSignal(signal);
            const { data: pagina, count, error } = await consulta;
            if (error) throw error;
            if (!Number.isInteger(count) || count < 0 || (total !== null && count !== total)) {
                throw new Error('Os dados mudaram durante a consulta. Atualize a análise.');
            }
            total = count;
            if (!Array.isArray(pagina) || (!pagina.length && linhas.length < total)) {
                throw new Error('Leitura incompleta das reservas. Tente novamente.');
            }
            for (const row of pagina) {
                if (ids.has(row.id)) throw new Error('Os dados mudaram durante a consulta. Atualize a análise.');
                ids.add(row.id); linhas.push(row);
            }
        } while (linhas.length < total);
        if (linhas.length !== total) throw new Error('Leitura inconsistente das reservas. Tente novamente.');
        return linhas.map(row => this._paraReservaApp(row));
    }

    // Sem filtro de data no canal: transferências para fora do período também
    // precisam invalidar o resultado. A leitura continua limitada pelo período/RLS.
    escutarAlteracoesReservas(callback, onError = () => {}) {
        let ativo = true;
        const channel = this.client.channel(`analise-${crypto.randomUUID()}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, () => { if (ativo) callback(); })
            .subscribe(status => {
                if (!ativo) return;
                if (status === 'SUBSCRIBED') callback(); // ressincroniza também após reconexão
                if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) onError(new Error('Atualização em tempo real indisponível.'));
            });
        // Hóspedes não integra a publicação Realtime deste projeto. A revisão
        // periódica também cobre alterações externas e eventos eventualmente perdidos.
        const revisao = setInterval(() => { if (ativo) callback(); }, 60000);
        return () => { ativo = false; clearInterval(revisao); return this.client.removeChannel(channel); };
    }

    escutarReservasPorPeriodo(inicio, fim, callback, onError = () => {}) {
        let ativo = true, buscando = false, pendente = false, timer, tentativas = 0, emAndamento = null;
        const agendar = (atraso = 150) => {
            if (!ativo) return;
            clearTimeout(timer);
            timer = setTimeout(buscar, atraso);
        };
        const buscar = async () => {
            if (!ativo) return;
            if (buscando) { pendente = true; return; }
            buscando = true; pendente = false;
            // Sem limite, uma consulta que nunca responde impediria todas as próximas.
            const controle = emAndamento = new AbortController();
            const limite = setTimeout(() => controle.abort(new Error('Tempo esgotado ao consultar reservas.')), 30000);
            try {
                // A corrida libera a fila mesmo se algo anterior ao HTTP (ex.: renovação
                // da sessão) não observar o sinal.
                const reservas = await Promise.race([
                    this.getReservasPorPeriodo(inicio, fim, { signal: controle.signal }),
                    new Promise((_, rejeitar) => {
                        controle.signal.addEventListener('abort', () => rejeitar(controle.signal.reason), { once: true });
                    }),
                ]);
                tentativas = 0;
                if (ativo) callback(reservas);
            } catch (error) {
                if (ativo) {
                    agendar(Math.min(5000 * 2 ** tentativas++, 30000));
                    onError(error);
                }
            } finally {
                clearTimeout(limite);
                buscando = false;
                if (ativo && pendente) agendar();
            }
        };
        // Coalesce rajadas sem leituras paralelas nem descartar a carga inicial
        // quando o canal confirma SUBSCRIBED. REST continua útil se Realtime falhar.
        const parar = this.escutarAlteracoesReservas(() => agendar(), () => agendar());
        buscar();
        const cancelar = () => { ativo = false; clearTimeout(timer); emAndamento?.abort(); parar(); };
        cancelar.atualizar = () => agendar(0);
        return cancelar;
    }

    /**
     * Busca as reservas de um bloco específico (data + horário-base). Usado por
     * service.js para calcular posição livre e detectar docs "fantasma" — precisa do
     * hóspede embutido (join) porque a checagem de "slot ocupado" depende de `nomes`.
     * @returns {Promise<Array>} reservas no formato achatado de sempre
     */
    async buscarReservasPorBloco(data, originalBase) {
        const { data: rows, error } = await this.client
            .from('reservas').select('*, hospedes(*)')
            .eq('data', data).eq('original_base', originalBase);
        if (error) throw error;
        return rows.map(r => this._paraReservaApp(r));
    }

    /**
     * Busca bloqueios automáticos gerados por uma reserva específica (reserva grande
     * que bloqueou a próxima linha do bloco). Usado pra desfazer o bloqueio quando a
     * reserva de origem deixa de ter 4+ pessoas.
     */
    async buscarBloqueiosAutomaticos(reservaOrigemId) {
        const { data: rows, error } = await this.client
            .from('reservas').select('*, hospedes(*)').eq('bloqueio_origem_id', reservaOrigemId);
        if (error) throw error;
        return rows.map(r => this._paraReservaApp(r));
    }

    async getReservaPorId(id) {
        const { data: row, error } = await this.client
            .from('reservas').select('*, hospedes(*)').eq('id', id).maybeSingle();
        if (error) throw error;
        return row ? this._paraReservaApp(row) : null;
    }

    async criarReserva(dados) {
        const colunas = await this._paraColunasReserva(dados);
        const { data: nova, error } = await this.client
            .from('reservas').insert(colunas).select('id').single();
        if (error) throw error;
        return nova.id;
    }

    async atualizarReserva(id, dados) {
        // Busca o hospede_id já vinculado, se houver — pra _resolverHospedeId()
        // atualizar o mesmo cadastro em vez de buscar/criar outro (ver seu docstring).
        const { data: atual, error: erroAtual } = await this.client.from('reservas').select('hospede_id').eq('id', id).maybeSingle();
        if (erroAtual) throw erroAtual;
        if (!atual) throw new Error('Reserva não encontrada ou sem permissão para alterar.');
        const colunas = await this._paraColunasReserva(dados, atual?.hospede_id || null);
        await this.atualizarCamposReserva(id, colunas);
    }

    async atualizarCamposReserva(id, colunas) {
        const { data, error } = await this.client.from('reservas').update(colunas).eq('id', id).select('id');
        if (error) { if (error.code === '23505') error.semDisponibilidade = true; throw error; }
        if (!data?.length) throw new Error('Reserva não encontrada ou sem permissão para alterar.');
    }

    async atualizarStatusRecepcao(id, status) {
        const permitidos = ['aguardando', 'chegou', 'no_show'];
        if (!permitidos.includes(status)) throw new Error('Status de recepção inválido');
        await this.atualizarCamposReserva(id, { status_recepcao: status });
    }

    /** Fecha somente reservas antigas que continuam aguardando, sem atendimento
     * nem cancelamento. Preserva o fluxo de recepção já presente no site publicado. */
    async marcarNoShowsAnteriores(dataLimite) {
        const { data, error } = await this.client.from('reservas')
            .update({ status_recepcao: 'no_show' })
            .lt('data', dataLimite).eq('status_recepcao', 'aguardando')
            .is('cancelado_em', null).is('inicio_mesa', null).is('fim_mesa', null)
            .not('hospede_id', 'is', null).select('id');
        if (error) throw error;
        return data?.length || 0;
    }

    async aplicarBloqueiosSemanaisAtomico(dataAlvo) {
        const { data, error } = await this.client.rpc('aplicar_bloqueios_semanais', { p_data: dataAlvo });
        if (error) throw error;
        return data || 0;
    }

    async getLinhasExtrasPorData(dataAlvo) {
        const { data, error } = await this.client.from('config_dia').select('linhas_extras').eq('data', dataAlvo).maybeSingle();
        if (error) throw error;
        return data?.linhas_extras || {};
    }

    async excluirReserva(id) {
        const { data, error } = await this.client.from('reservas').delete().eq('id', id).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('Reserva não encontrada ou sem permissão para excluir.');
    }

    /**
     * Cancela uma reserva (soft-delete) — mantém a linha no banco pra análise,
     * mas marca `cancelado_em` pra ela parar de contar como reserva ativa (grade,
     * KPIs, Dashboard). `depositoRetido` é escolhido manualmente pela recepção no
     * modal "CANCELAR RESERVA" (service.js só repassa) — true = sem estorno,
     * false = estornado, null = sem depósito.
     * @param {string} id
     * @param {boolean|null} depositoRetido
     */
    async cancelarReserva(id, depositoRetido) {
        await this.atualizarCamposReserva(id, {
            cancelado_em: new Date().toISOString(),
            deposito_retido: depositoRetido,
        });
    }

    /**
     * Desfaz o cancelamento (soft-delete) de uma reserva — limpa `cancelado_em`
     * e `deposito_retido`, restaurando a reserva ao local/data/horário de origem
     * (que nunca foram alterados pelo cancelamento). O registro do cancelamento
     * só permanece visível no log de alterações (reservas_log), não mais na
     * própria linha da reserva.
     * @param {string} id
     * @param {number} posicao - Posição recalculada por service.js (a original pode
     *   ter sido reaproveitada por outra reserva enquanto esta esteve cancelada)
     */
    async restaurarReserva(id, posicao) {
        await this.atualizarCamposReserva(id, {
            cancelado_em: null,
            deposito_retido: null,
            posicao,
        });
    }

    /**
     * Escuta reservas de uma data em tempo real via Supabase Realtime.
     * Igual ao comportamento antigo do Firestore: a cada mudança, refaz a busca inteira
     * e entrega a lista completa (não tenta reconciliar diffs incrementalmente).
     *
     * ⚠️ Requer Realtime habilitado na tabela `reservas` (ver migration
     * 20260709160000_habilitar_realtime.sql) — sem isso o evento nunca dispara.
     *
     * @returns {Function} unsubscribe
     */
    escutarReservasPorData(data, callback) {
        let ativo = true;
        let geracao = 0;
        const buscar = async () => {
            const minhaGeracao = ++geracao;
            try {
                const reservas = await this.getReservasPorData(data);
                if (ativo && minhaGeracao === geracao) callback(reservas);
            } catch (error) {
                console.error('❌ Erro ao escutar reservas:', error);
            }
        };
        buscar();

        const channel = this.client
            .channel(`reservas-${data}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, buscar)
            .subscribe();

        return () => { ativo = false; geracao++; return this.client.removeChannel(channel); };
    }

    /**
     * Salva uma notificação para todos os usuários lerem.
     * @param {{texto: string, reservaId: string}} dados
     */
    async salvarNotificacao(dados) {
        const { error } = await this.client.from('notificacoes').insert({
            texto: dados.texto,
            reserva_id: dados.reservaId || null,
            lido_por: [],
        });
        if (error) throw error;
    }

    /**
     * Marca notificação como lida pelo usuário atual.
     * RPC executa um único UPDATE no servidor: preserva leitores concorrentes
     * e não duplica o mesmo usuário em novas tentativas.
     */
    async marcarNotificacaoLida(id, usuario) {
        const { data, error } = await this.client.rpc('marcar_notificacao_lida', { p_id: id, p_usuario: usuario });
        if (error) throw error;
        if (data !== true) throw new Error('Notificação não encontrada ou sem permissão.');
    }

    /**
     * Escuta notificações não lidas pelo usuário em tempo real.
     * @returns {Function} unsubscribe
     */
    escutarNotificacoesNaoLidas(usuario, callback) {
        // Janela de busca ampla o bastante pra pegar sobras de ontem que ainda não foram
        // marcadas como lidas (limpeza abaixo) — o corte que decide o que o sino MOSTRA
        // é sempre a meia-noite de hoje, não essas 48h.
        const corte = new Date();
        corte.setHours(corte.getHours() - 48);

        const buscar = async () => {
            try {
                const { data: rows, error } = await this.client
                    .from('notificacoes').select('*')
                    .gte('criado_em', corte.toISOString())
                    .order('criado_em', { ascending: false });
                if (error) throw error;

                const inicioHoje = new Date();
                inicioHoje.setHours(0, 0, 0, 0);

                const naoLidas = rows.filter(n => !n.lido_por || !n.lido_por.includes(usuario));

                // Notificação de dia anterior nunca deve alertar o sino — marca como lida
                // silenciosamente assim que aparece (mesmo sem o usuário abrir o painel),
                // pra ela não ficar "pendente pra sempre" e reacender o sino do nada.
                naoLidas
                    .filter(n => new Date(n.criado_em) < inicioHoje)
                    .forEach(n => { this.marcarNotificacaoLida(n.id, usuario).catch(() => {}); });

                const pendentes = naoLidas
                    .filter(n => new Date(n.criado_em) >= inicioHoje)
                    .map(n => ({ id: n.id, texto: n.texto, reservaId: n.reserva_id, lido_por: n.lido_por, timestamp: n.criado_em }));
                callback(pendentes);
            } catch (error) {
                console.error('❌ Erro ao escutar notificações:', error);
            }
        };
        buscar();

        const channel = this.client
            .channel('notificacoes-pendentes')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'notificacoes' }, buscar)
            .subscribe();

        return () => this.client.removeChannel(channel);
    }

    /**
     * Igual a escutarReservasPorData mas também dispara callbackMudancas quando uma
     * reserva NOVA é inserida (usado pelo sino de notificação).
     *
     * Diferente do Firestore: o Realtime do Postgres só entrega eventos que acontecem
     * DEPOIS da inscrição no canal — não existe o "primeiro snapshot com tudo marcado
     * como added" que o Firestore tinha, então não precisamos do flag `primeiraEntrega`
     * pra ignorar a carga inicial.
     *
     * @param {string} data
     * @param {Function} callbackReservas - (reservas[])
     * @param {Function} callbackMudancas  - (changes[{type, antes, depois}])
     * @returns {Function} unsubscribe
     */
    escutarReservasPorDataComMudancas(data, callbackReservas, callbackMudancas, onError = () => {}) {
        let ativo = true;
        let geracao = 0;
        const buscar = async () => {
            const minhaGeracao = ++geracao;
            try {
                const reservas = await this.getReservasPorData(data);
                if (ativo && minhaGeracao === geracao) callbackReservas(reservas);
            } catch (error) {
                console.error('❌ Erro ao escutar reservas:', error);
                if (ativo && minhaGeracao === geracao) onError(error);
            }
        };
        buscar();

        const tratarMudanca = async (payload) => {
            if (!ativo) return;
            buscar(); // sempre refaz a lista completa, igual ao comportamento anterior

            if (payload.eventType !== 'INSERT') return;

            const row = payload.new;
            // Notificação só faz sentido pro dia real de hoje — reserva criada/movida para
            // uma data passada ou futura (ex: recepção consultando disponibilidade de outro
            // dia) não deve poluir o sino, só o log de alterações continua registrando tudo.
            const hoje = new Date().toLocaleDateString('en-CA');
            if (row.data !== hoje) return;

            let hospede = null;
            if (row.hospede_id) {
                const { data: h } = await this.client.from('hospedes').select('*').eq('id', row.hospede_id).maybeSingle();
                hospede = h;
            }
            const depois = this._paraReservaApp({ ...row, hospedes: hospede });
            if (!depois.nomes || depois.bloqueado || depois.somenteHospedes) return;

            if (ativo) callbackMudancas([{ type: 'added', antes: null, depois }]);
        };

        const channel = this.client
            .channel(`reservas-mudancas-${data}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, tratarMudanca)
            .subscribe(status => {
                if (!ativo) return;
                if (status === 'SUBSCRIBED') buscar();
                if (['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)) {
                    ++geracao; onError(new Error('Atualização das reservas indisponível.'));
                }
            });

        return () => { ativo = false; geracao++; return this.client.removeChannel(channel); };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CONFIG_DIA — linhasExtras persistidas
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Salva (upsert) o mapa linhasExtras para um dia específico.
     * @param {string} data         - Ex: '2026-02-22'
     * @param {Object} linhasExtras - Ex: { '20:00': 1, '21:00': -1 }
     */
    async salvarConfigDia(data, linhasExtras) {
        const { error } = await this.client
            .from('config_dia').upsert({ data, linhas_extras: linhasExtras });
        if (error) throw error;
        console.log(`💾 config_dia/${data} salvo:`, JSON.stringify(linhasExtras));
    }

    /**
     * Escuta em tempo real a linha config_dia da data indicada.
     * Chama callback({}) se a linha não existir.
     * @returns {Function} unsubscribe
     */
    escutarConfigDia(data, callback) {
        const buscar = async () => {
            try {
                const { data: row, error } = await this.client
                    .from('config_dia').select('linhas_extras').eq('data', data).maybeSingle();
                if (error) throw error;
                const linhasExtras = row ? (row.linhas_extras || {}) : {};
                console.log(`📡 config_dia/${data} recebido:`, JSON.stringify(linhasExtras));
                callback(linhasExtras);
            } catch (error) {
                console.error('❌ Erro ao escutar config_dia:', error);
                callback({});
            }
        };
        buscar();

        const channel = this.client
            .channel(`config-dia-${data}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'config_dia', filter: `data=eq.${data}` }, buscar)
            .subscribe();

        return () => this.client.removeChannel(channel);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CONFIG_DIA — limpeza de linhas antigas
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Remove linhas de config_dia anteriores ao período de retenção.
     *
     * No Firestore isso exigia ~50 linhas de batch manual (sem "delete where <").
     * No Postgres é um filtro nativo — grande simplificação.
     *
     * @param {number} [diasRetencao=90] - Quantos dias de histórico manter.
     * @returns {Promise<number>} Quantidade de linhas excluídas (0 se nenhuma).
     */
    async limparConfigDiasAntigos(diasRetencao = 90) {
        const corte = new Date();
        corte.setDate(corte.getDate() - diasRetencao);
        const dataCorte = corte.toISOString().split('T')[0]; // 'YYYY-MM-DD'

        console.log(`🧹 config_dia: verificando linhas anteriores a ${dataCorte} (retenção: ${diasRetencao} dias)`);

        const { data: apagados, error } = await this.client
            .from('config_dia').delete().lt('data', dataCorte).select('data');

        if (error) {
            console.error('❌ Erro ao limpar config_dia antigos:', error);
            return 0;
        }

        console.log(`✅ config_dia: limpeza concluída — ${apagados.length} linha(s) removida(s)`);
        return apagados.length;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CONFIG_SISTEMA — capacidade/mesas/bloqueioAutomatico, sincronizados entre
    // recepção/osteria/gerência (antes viviam só no localStorage de cada tablet)
    // ─────────────────────────────────────────────────────────────────────────

    /** Converte a linha (snake_case) pro formato achatado que a UI usa. */
    _paraConfigSistemaApp(row) {
        return {
            capacidade: row.capacidade,
            mesas: row.mesas,
            bloqueioAutomatico: row.bloqueio_automatico,
            bloqueiosSemanais: row.bloqueios_semanais || {},
        };
    }

    /**
     * Salva (update) a linha única de config_sistema.
     * @param {{capacidade:number, mesas:number, bloqueioAutomatico:boolean}} config
     */
    async salvarConfigSistema(config) {
        const { error } = await this.client.from('config_sistema').update({
            capacidade: config.capacidade,
            mesas: config.mesas,
            bloqueio_automatico: config.bloqueioAutomatico,
            bloqueios_semanais: config.bloqueiosSemanais || {},
        }).eq('id', 1);
        if (error) throw error;
        console.log('💾 config_sistema salvo:', config);
    }

    /**
     * Bloqueios antecipados da data já foram materializados? (uma vez por data —
     * depois disso a recepção tem controle manual total, nada é recriado sozinho)
     */
    async getBloqueiosSemanaisAplicados(data) {
        const { data: row, error } = await this.client
            .from('config_dia').select('bloqueios_semanais_aplicados').eq('data', data).maybeSingle();
        if (error) throw error;
        return row?.bloqueios_semanais_aplicados === true;
    }

    /**
     * Marca a data como já semeada. Upsert parcial: on conflict só atualiza as
     * colunas enviadas — não sobrescreve linhas_extras já salvas pra data.
     */
    async marcarBloqueiosSemanaisAplicados(data) {
        const { error } = await this.client
            .from('config_dia').upsert({ data, bloqueios_semanais_aplicados: true });
        if (error) throw error;
    }

    /**
     * Escuta em tempo real a linha única de config_sistema.
     * @param {Function} callback - Recebe {capacidade, mesas, bloqueioAutomatico}
     * @returns {Function} unsubscribe
     */
    escutarConfigSistema(callback) {
        const buscar = async () => {
            try {
                const { data: row, error } = await this.client
                    .from('config_sistema').select('*').eq('id', 1).maybeSingle();
                if (error) throw error;
                if (row) callback(this._paraConfigSistemaApp(row));
            } catch (error) {
                console.error('❌ Erro ao escutar config_sistema:', error);
            }
        };
        buscar();

        const channel = this.client
            .channel('config-sistema')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'config_sistema' }, buscar)
            .subscribe();

        return () => this.client.removeChannel(channel);
    }
}

// Exporta instância única
export const db = DatabaseService.getInstance();
export { DatabaseService };

