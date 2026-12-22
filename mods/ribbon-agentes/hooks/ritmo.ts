// O consumo proporcional das janelas: a conta do ritmo e os textos do cartão que o
// botão Mostrar abre (desenhado em register.tsx). Puro: não toca no motor.

import type { Window } from '../types'
import { TTL_MIN, fmtIdle, tok } from './cache-art'
import type { CacheView } from './cache-art'

export const NAMES: Record<string, string> = { seven_day: '7D', five_hour: '5H', spend_limit: 'GASTO' }
export const GREEN = '#5fb36b'
/** A folga na barra: o verde, apagado. */
export const FOLGA = '#3a5a3f'

/** How long each paced window lasts; a kind not listed has no pace. */
const DURACAO_MS: Record<string, number> = { five_hour: 5 * 3_600_000, seven_day: 7 * 86_400_000 }
/** Points above the proportional use before the arrow shows. */
const RITMO_MIN = 1

export type Ritmo = {
  /** Uso da janela, de 0 a 100. */
  usado: number
  /** Parte do tempo da janela que já passou, de 0 a 100: o uso proporcional. */
  passado: number
  /** Pontos acima (positivo) ou abaixo (negativo) do proporcional. */
  dif: number
  /** Quanto falta para a janela renovar. */
  restaMs: number
  /** Quanto tempo sem uso até o proporcional alcançar o uso; 0 quando já alcançou. */
  voltaMs: number
}

/** O ritmo de uma janela, ou null sem horário, vencida ou sem duração conhecida. */
export const ritmoDe = (w: Window, now: number): Ritmo | null => {
  const dur = DURACAO_MS[w.kind]
  if (!dur || !w.resetsAt) return null
  const restaMs = Date.parse(w.resetsAt) - now
  if (Number.isNaN(restaMs) || restaMs <= 0) return null
  const usado = Math.min(100, Math.max(0, w.percentUsed))
  const passado = 100 - Math.min(1, restaMs / dur) * 100
  return {
    usado,
    passado,
    dif: Math.round(usado - passado),
    restaMs,
    voltaMs: Math.max(0, ((usado - passado) / 100) * dur),
  }
}

/**
 * How many points the use runs above the share of the window's time already
 * gone (62% used with 40% gone is 22), or null when on pace or unknown.
 */
export const acimaDoRitmo = (w: Window, now: number): number | null => {
  const r = ritmoDe(w, now)
  return r && r.dif >= RITMO_MIN ? r.dif : null
}

/** Tempo arredondado ao minuto, como a faixa escreve a renovação. */
const tempo = (ms: number): string => fmtIdle(Math.max(1, Math.round(ms / 60000)) * 60000)
const pontos = (n: number): string => `${n} ${n === 1 ? 'ponto' : 'pontos'}`
const um = (n: number): number => Math.round(n * 10) / 10

/** Os textos de uma janela no cartão: a situação e o que fazer com ela. */
export const textosDoRitmo = (r: Ritmo): { situacao: string; detalhe: string } => ({
  situacao: r.dif > 0 ? `${pontos(r.dif)} acima do ritmo` : r.dif < 0 ? `${pontos(-r.dif)} de folga` : 'no ritmo',
  detalhe:
    r.usado >= 100 ? `limite atingido, renova em ${tempo(r.restaMs)}`
    : r.dif > 0 ? `volta ao ritmo em ${tempo(r.voltaMs)} sem uso`
    : `sobram ${um(100 - r.usado)}% para ${tempo(r.restaMs)}`,
})

/** Uma janela pronta para o cartão, com as partes da barra em porcentagem inteira. */
export type Linha = {
  nome: string
  situacao: string
  detalhe: string
  usado: number
  /** Onde fica a marca do ritmo. */
  marca: number
  /** Uso dentro do ritmo, uso além dele e folga até ele. */
  dentro: number
  alem: number
  folga: number
}

/** As janelas que têm ritmo, na ordem da faixa. */
export const linhasDoCartao = (lista: readonly Window[], now: number): Linha[] =>
  lista.flatMap(w => {
    const r = ritmoDe(w, now)
    if (!r) return []
    const uso = Math.round(r.usado)
    const marca = Math.round(r.passado)
    return [{
      nome: NAMES[w.kind] ?? w.kind.toUpperCase(),
      ...textosDoRitmo(r),
      usado: um(r.usado),
      marca,
      dentro: Math.min(uso, marca),
      alem: Math.max(0, uso - marca),
      folga: Math.max(0, marca - uso),
    }]
  })

/** O cache em palavras: há quanto tempo está ocioso e o que a próxima mensagem faz. */
export const textosDoCache = (v: CacheView): { estado: string; proxima: string } =>
  v.mode === 'cold'
    ? { estado: `ocioso há ${v.idle}`, proxima: `a próxima mensagem recacheia ${tok(v.tokens)} tokens` }
    : {
        estado: `ocioso há ${v.idle}, frio em ${Math.max(0, TTL_MIN - v.idleMin)}m`,
        proxima: `a próxima mensagem lê ${tok(v.tokens)} tokens do cache`,
      }
