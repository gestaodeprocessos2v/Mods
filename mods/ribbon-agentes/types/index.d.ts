/** One usage window: which one, how much is used (0 to 100), when it resets. */
export type Window = { kind: string; percentUsed: number; resetsAt?: string }

/**
 * The prompt cache as the band last saw it: when the main thread last sent a
 * request (clock milliseconds), how much context the next request re-sends,
 * the model's context window, and the model.
 */
export type CacheFacts = { lastAt: number; tokens: number; window: number; model: string | null }

/** Whether the cache card is open, remembered only for the state it was set in. */
export type Fold = { mode: 'warm' | 'cold'; open: boolean }

/** The context window as last measured: tokens in use and the window's size. */
export type Ctx = { tokens: number; window: number }

/** Um subagente da sessão, como o painel de agentes o mostra. */
export type Agente = {
  id: string
  agentId?: string
  /** Tipo do agente (Explore, general-purpose, Plan...). */
  tipo: string
  descricao: string
  modelo: string
  esforco?: string
  status: 'running' | 'done' | 'failed'
  /** Início e fim, em milissegundos do relógio. */
  inicio: number
  fim?: number
  /** Contexto do último pedido ao modelo e o tamanho da janela. */
  contexto: number
  janela: number
  /** Tokens somados de todos os pedidos. */
  tokens: number
  /** Pedidos feitos ao modelo. */
  passos: number
  /** Quantas vezes uma tarefa com a mesma descrição já rodou. */
  rodada: number
}

/** Como o painel de agentes está: compacto, concluídos recolhidos, se já abriu sozinho. */
export type PainelAgentes = { compacto: boolean; concluidosFechados: boolean; abertoAuto: boolean }

/** Um item da conferência: um repositório, as skills, as memórias... */
export type ItemConferido = { id: string; nome: string; estado: 'ok' | 'atencao' | 'erro'; resumo: string; detalhes: string[] }

/** A última conferência: a fase, os itens, a hora (HH:MM) e o motivo da falha. */
export type Conferencia = { fase: 'parada' | 'conferindo' | 'pronta' | 'falha'; itens: ItemConferido[]; hora: string; erro: string }

declare module 'claude-code' {
  interface PluginState {
    'ribbon-agentes': { windows: Window[]; cache: CacheFacts | null; fold: Fold | null; ctx: Ctx | null
      agentes: Agente[]; painel: PainelAgentes; agora: number
      conferir: Conferencia
    }
  }
}
