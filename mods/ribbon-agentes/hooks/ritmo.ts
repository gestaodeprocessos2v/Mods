// O consumo proporcional das janelas: a conta do ritmo e o cartão que o botão
// Mostrar abre. Puro: devolve números e SVG, não toca no motor.

import type { Window } from '../types'
import { BG, EMPTY, HUE, LINE, MUTED, ORANGE, TEXT, TTL_MIN, WORD, chipShapes, fmtIdle, svgDoc, tok } from './cache-art'
import type { CacheView } from './cache-art'

export const NAMES: Record<string, string> = { seven_day: '7D', five_hour: '5H', spend_limit: 'GASTO' }
export const GREEN = '#5fb36b'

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

/** A partir desta largura as janelas ficam lado a lado e o cache, numa linha só. */
const LADO_A_LADO = 640
const PAD = 13
const VAO = 34
const ALTURA_JANELA = 82

/** O cartão: uma barra por janela, com a marca do proporcional, e o cache numa linha. */
export const cartaoSvg = (lista: readonly Window[], v: CacheView, now: number, W: number): { source: string; w: number; h: number; alt: string } => {
  const t = (x: number, y: number, s: string, fill = TEXT, peso = 500, anchor = 'start') =>
    `<text x="${x}" y="${y}" font-size="12" font-weight="${peso}" fill="${fill}" text-anchor="${anchor}">${s}</text>`
  const hline = (y: number) => `<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="1" fill="${LINE}"/>`
  const janelas = lista.flatMap(w => {
    const r = ritmoDe(w, now)
    return r ? [{ nome: NAMES[w.kind] ?? w.kind, r, ...textosDoRitmo(r) }] : []
  })
  const largo = W >= LADO_A_LADO
  const colunas = largo ? Math.max(1, janelas.length) : 1
  const larg = (W - 2 * PAD - VAO * (colunas - 1)) / colunas

  const janela = (j: (typeof janelas)[number], x: number, y: number): string => {
    const { r } = j
    const px = (pct: number) => Math.round((pct / 100) * larg * 10) / 10
    const marca = px(r.passado)
    const uso = px(r.usado)
    const by = y + 44
    const clip = `b${j.nome}`
    // O rótulo da marca não passa das pontas da barra.
    const rotulo = Math.min(larg - 30, Math.max(30, marca))
    let g = t(x, y + 18, j.nome, TEXT, 700) + t(x + larg, y + 18, j.situacao, r.dif > 0 ? ORANGE : GREEN, 700, 'end')
    g += t(x + rotulo, y + 36, `ritmo ${Math.round(r.passado)}%`, MUTED, 500, 'middle')
    g += `<clipPath id="${clip}"><rect x="${x}" y="${by}" width="${larg}" height="12" rx="3"/></clipPath><g clip-path="url(#${clip})">`
    g += `<rect x="${x}" y="${by}" width="${larg}" height="12" fill="${EMPTY}"/>`
    g += `<rect x="${x}" y="${by}" width="${Math.min(uso, marca)}" height="12" fill="${GREEN}"/>`
    if (uso > marca) g += `<rect x="${x + marca}" y="${by}" width="${uso - marca}" height="12" fill="${ORANGE}"/>`
    g += '</g>'
    if (marca - uso > 3) {
      g += `<rect x="${x + uso + 0.5}" y="${by + 0.5}" width="${marca - uso - 1}" height="11" fill="none" stroke="${GREEN}" stroke-dasharray="4 3"/>`
    }
    g += `<rect x="${x + Math.min(larg - 2, Math.max(0, marca - 1))}" y="${by - 4}" width="2" height="20" fill="${TEXT}"/>`
    return g + t(x, y + 74, `usado ${um(r.usado)}%`) + t(x + larg, y + 74, j.detalhe, MUTED, 500, 'end')
  }

  let g = hline(6)
  let y = 8
  if (janelas.length === 0) {
    g += t(PAD, y + 20, 'Sem dados do ritmo das janelas no momento.', MUTED)
    y += 32
  } else if (largo) {
    janelas.forEach((j, i) => { g += janela(j, PAD + i * (larg + VAO), y) })
    y += ALTURA_JANELA
  } else {
    for (const j of janelas) {
      g += janela(j, PAD, y)
      y += ALTURA_JANELA
    }
  }

  // O cache: o estado, há quanto tempo está ocioso e o que a próxima mensagem faz.
  const frio = v.mode === 'cold'
  const resta = Math.max(0, TTL_MIN - v.idleMin)
  const estado = frio ? `ocioso há ${v.idle}` : `ocioso há ${v.idle}, frio em ${resta}m`
  const proxima = frio
    ? `a próxima mensagem recacheia ${tok(v.tokens)} tokens`
    : `a próxima mensagem lê ${tok(v.tokens)} tokens do cache`
  y += 6
  g += hline(y)
  const chip = chipShapes(PAD + 48, y + 8, WORD[v.mode], HUE[v.mode], 11, 1)
  g += t(PAD, y + 21, 'CACHE', MUTED, 700) + chip.svg + t(PAD + 48 + chip.w + 10, y + 21, estado)
  if (largo) {
    g += t(W - PAD, y + 21, proxima, MUTED, 500, 'end')
    y += 34
  } else {
    g += t(PAD, y + 41, proxima, MUTED)
    y += 54
  }

  const alt = [
    ...janelas.map(j => `${j.nome}: usado ${um(j.r.usado)}%, ritmo ${Math.round(j.r.passado)}%, ${j.situacao}, ${j.detalhe}.`),
    `Cache ${frio ? 'frio' : 'quente'}: ${estado}; ${proxima}.`,
  ].join(' ')
  return { source: svgDoc(W, y, `<rect width="${W}" height="${y}" fill="${BG}"/>${g}`, true), w: W, h: y, alt }
}
