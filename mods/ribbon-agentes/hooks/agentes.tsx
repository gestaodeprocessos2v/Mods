import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Agente, PainelAgentes } from '../types'
import { BG, LINE, MUTED, ORANGE, TEXT, tok } from './cache-art'

// Painel de subagentes: os que estão em execução e os concluídos, com modelo,
// esforço, contexto, tokens e tempo. Adaptado do painel do savvy-progress
// (johnnyvizz/claude-kit, MIT), sem a estimativa de custo, sem a barra do
// savvy-flow e sem as tarefas planejadas. Os caranguejos e os figurinos vêm de lá.

type On = Parameters<Register>[0]

const agentes = atom({ plugin: 'ribbon-agentes', key: 'agentes' } as const, [] as Agente[])
const painel = atom({ plugin: 'ribbon-agentes', key: 'painel' } as const, {
  compacto: false,
  concluidosFechados: false,
  abertoAuto: false,
} as PainelAgentes)
const agora = atom({ plugin: 'ribbon-agentes', key: 'agora' } as const, 0)

export const PANE = 'agentes'
const TITULO = 'Agentes'
const MAX_AGENTES = 200

// ---------------------------------------------------------------------------
// Textos e números

const ESFORCO: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'xhigh', max: 'máximo' }
const esforcoPt = (e: string): string => ESFORCO[e] ?? e

const nomeModelo = (id: string): string => {
  const m = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(id)
  const [, familia = '', maior = '', menor] = m ?? []
  if (!familia) return id.replace(/^claude-/, '').replace(/\[.*\]$/, '') || '—'
  return `${familia.charAt(0).toUpperCase()}${familia.slice(1).toLowerCase()} ${maior}${menor ? '.' + menor : ''}`
}

const modeloDe = (a: Agente): string => (a.esforco ? `${nomeModelo(a.modelo)} · ${esforcoPt(a.esforco)}` : nomeModelo(a.modelo))

// Haiku 4.5 e os modelos Claude 3 têm janela de 200 mil tokens; os demais, 1 milhão.
const janelaDe = (modelo: string): number => (/haiku-4|claude-3/i.test(modelo) ? 200_000 : 1_000_000)

const fmtTokens = (n: number): string => (n < 1000 ? `${Math.round(n)}` : tok(n))

const fmtTempo = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const decorrido = (a: Agente, at: number): number => (a.fim ?? Math.max(at, a.inicio)) - a.inicio

const ctxDe = (a: Agente): number => (a.janela ? Math.min(100, Math.round((a.contexto / a.janela) * 100)) : 0)

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const totais = (lista: Agente[], at: number) => {
  const tokens = lista.reduce((s, a) => s + a.tokens, 0)
  const inicio = Math.min(...lista.map(a => a.inicio))
  const fim = Math.max(...lista.map(a => a.fim ?? Math.max(at, a.inicio)))
  return { tokens, tempo: lista.length ? fim - inicio : 0 }
}

/** "2 em uso · 3 concluídos", o que o item AGENTES da faixa mostra; sem nenhum, "0 em uso". */
export const resumoAgentes = (lista: readonly Agente[]): string => {
  const exec = lista.filter(a => a.status === 'running').length
  const fim = lista.length - exec
  const partes = [`${exec} em uso`]
  if (fim) partes.push(`${fim} ${fim === 1 ? 'concluído' : 'concluídos'}`)
  return partes.join(' · ')
}

// ---------------------------------------------------------------------------
// Figurinos: o tipo do agente decide o caranguejo

const COR: Record<string, string> = {
  fable: '#7F77DD',
  heavy: '#D85A30',
  careful: '#BA7517',
  medium: '#378ADD',
  light: '#1D9E75',
  explore: '#8a8fb0',
  other: '#8d8775',
}
const corDe = (fig: string): string => COR[fig] ?? COR.other ?? MUTED

// Explore = detetive com lupa, Plan = engenheiro; agentes savvy-* mantêm o seu.
const figurinoDe = (tipo: string): string => {
  const nu = tipo.replace(/^[^:]*:/, '')
  if (nu === 'Explore') return 'heavy'
  if (nu === 'Plan') return 'careful'
  const t = nu.replace(/^savvy-/, '').toLowerCase()
  return nu.startsWith('savvy-') && t in COR && t !== 'explore' && t !== 'other' ? t : 'other'
}

// ---------------------------------------------------------------------------
// Desenhos (desktop): cada linha é um SVG, no visual escuro da faixa

const FONT = "'Segoe UI',-apple-system,BlinkMacSystemFont,system-ui,sans-serif"
const TILE = '#2e2b24'

const xml = (s: string): string =>
  s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

const larguraTexto = (s: string, size: number): number =>
  [...s].reduce((w, ch) => w + (/[\s.,:;'|!il1()[\]]/.test(ch) ? 0.3 : /[A-Zmw@%]/.test(ch) ? 0.72 : 0.56) * size, 0)

const caber = (s: string, size: number, maxW: number): string => {
  if (larguraTexto(s, size) <= maxW) return s
  let out = ''
  for (const ch of s) {
    if (larguraTexto(out + ch + '…', size) > maxW) break
    out += ch
  }
  return out + '…'
}

const PANE_CSS = `<style>
.t{fill:${TEXT}}.s{fill:${MUTED}}.k{fill:${LINE}}.ln{stroke:${LINE}}.tile{fill:${TILE}}
.live{animation:p 1.6s ease-in-out infinite}@keyframes p{50%{opacity:.3}}
@media (prefers-reduced-motion: reduce){.live{animation:none}}
</style>`

// Fundo do painel: a cor da faixa com uma grade de pontinhos, da altura do conteúdo.
const GRADE = 16
const LINHA_H = 24
const GRADE_TILE = 4096
const pedacosGrade = (H: number) => Array.from({ length: Math.ceil(H / GRADE_TILE) }, (_, i) => Math.min(GRADE_TILE, H - i * GRADE_TILE))
const gradeSvg = (W: number, H: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><pattern id="g" width="${GRADE}" height="${GRADE}" patternUnits="userSpaceOnUse"><circle fill="${LINE}" cx="${GRADE / 2}" cy="${GRADE / 2}" r="1"/></pattern></defs>
<rect width="${W}" height="${H}" fill="${BG}"/><rect width="${W}" height="${H}" fill="url(#g)"/>
</svg>`

// Caranguejo em pixels (Clawd, do DockCrab via savvy-progress): 24×18 numa grade de 30×28.
const CLAY = '#D97757'
const INK = '#1F1E1D'
const CRAB_BOX = 30
const CRAB_SCALE = 1.1

type Fill = (x: number, y: number, w: number, h: number, c: string, cls?: string) => void

const stamp = (f: Fill, x: number, y: number, rows: string[], map: Record<string, string>, cls?: string): void =>
  rows.forEach((row, dy) => [...row].forEach((ch, dx) => map[ch] && f(x + dx, y + dy, 1, 1, map[ch] ?? '', cls)))

const corpo = (f: Fill, bracoFrente = 0, bracoCls?: string): void => {
  f(7, 10, 16, 12, CLAY)
  f(3, 14, 4, 4, CLAY)
  f(23, 14 + bracoFrente, 4, 4, CLAY, bracoCls)
  f(9, 12, 2, 2, INK)
  f(19, 12, 2, 2, INK)
  f(7, 22, 2, 4, CLAY, 'la')
  f(17, 22, 2, 4, CLAY, 'la')
  f(11, 22, 2, 4, CLAY, 'lb')
  f(21, 22, 2, 4, CLAY, 'lb')
}

// Só CSS, sem redesenho. Todo caranguejo em execução anda; cada figurino mexe o seu acessório.
const CRAB_CSS = `<style>
.run .la{animation:st .5s steps(1) infinite}.run .lb{animation:st .5s steps(1) infinite -.25s}
.run .bd{animation:bob .5s steps(1) infinite -.125s}
.run g{transform-box:fill-box}
@keyframes st{50%{transform:translateY(-1px)}}@keyframes bob{50%{transform:translateY(1px)}}
.c-fable.run{animation:float 1s ease-in-out infinite}
.c-fable.run .la,.c-fable.run .lb,.c-fable.run .bd{animation:none}
.c-fable.run .ant{animation:blink 1s steps(1) infinite}
.c-fable.run .star{animation:blink .5s steps(1) infinite -.25s}
@keyframes float{50%{transform:translateY(-2px)}}@keyframes blink{50%{opacity:.15}}
.c-heavy.run .it{animation:scan 1s steps(1) infinite}
.c-heavy.run .gl{animation:blink 1s steps(1) infinite -.5s}
@keyframes scan{25%{transform:translate(-1px,1px)}50%{transform:translate(-2px,2px)}75%{transform:translate(-1px,1px)}}
.c-careful.run .it{transform-origin:100% 100%;animation:twist .5s ease-in-out infinite}
@keyframes twist{50%{transform:rotate(-35deg)}}
.c-medium.run .pan{transform-origin:0 50%;animation:tilt 1s ease-in-out infinite}
.c-medium.run .egg{animation:flip 1s ease-in-out infinite}
@keyframes tilt{20%,40%{transform:rotate(-12deg)}}@keyframes flip{30%{transform:translateY(-5px) scaleY(-1)}60%{transform:translateY(0)}}
.c-light.run .la{animation-duration:.25s}.c-light.run .lb{animation-duration:.25s;animation-delay:-.125s}
.c-light.run .flag{transform-origin:0 50%;animation:wave .25s steps(1) infinite}
@keyframes wave{50%{transform:skewY(-12deg) scaleX(.85)}}
@media (prefers-reduced-motion: reduce){.run,.run g{animation:none!important}}
</style>`

const FIGURINOS: Record<string, (f: Fill, t: string) => void> = {
  // Astronauta: flutua em vez de andar; a antena e a estrela piscam.
  fable: (f, t) => {
    corpo(f)
    f(6, 7, 18, 1, '#E6E8EE'); f(5, 8, 1, 14, '#E6E8EE'); f(24, 8, 1, 14, '#E6E8EE'); f(6, 22, 18, 1, '#C9CCD2')
    f(6, 8, 18, 14, 'rgba(169,214,245,.32)'); f(8, 9, 2, 1, '#fff'); f(8, 10, 1, 2, '#fff')
    f(14, 4, 2, 3, '#C9CCD2'); f(14, 2, 2, 2, t, 'ant'); f(13, 18, 4, 2, t)
    f(27, 3, 1, 3, '#F5C542', 'star'); f(26, 4, 3, 1, '#F5C542', 'star')
  },
  // Detetive: a lupa varre e brilha.
  heavy: (f, t) => {
    corpo(f, -4, 'it')
    stamp(f, 6, 3, ['......bbbbbb......', '....bbcbbcbbbb....', '...bbbbbbbbbbbb...', '..bcbbcbbcbbcbbb..', '.bbbbbbbbbbbbbbbb.', 'dddddddddddddddddd'], { b: '#7A4A26', c: '#A0703F', d: '#5A3519' })
    f(6, 9, 18, 1, t)
    stamp(f, 23, 1, ['.kkk.', 'k...k', 'k...k', 'k...k', '.kkk.'], { k: '#3A3A3C' }, 'it')
    f(24, 2, 3, 3, 'rgba(169,214,245,.7)', 'it'); f(25, 6, 1, 4, '#7A4A26', 'it'); f(24, 2, 1, 1, '#fff', 'gl')
  },
  // Engenheiro de capacete: a chave gira o parafuso.
  careful: (f, t) => {
    corpo(f)
    stamp(f, 6, 4, ['.....yyyyyyyy.....', '...yyyyyhhyyyyy...', '..yyyyyyhhyyyyyy..', '..yyyyyyhhyyyyyy..', '.yyyyyyyhhyyyyyyy.', 'dddddddddddddddddd'], { y: '#F5C542', h: '#FBE08A', d: '#C99A1E' })
    f(13, 5, 4, 2, t)
    stamp(f, 0, 10, ['.s.s', 'sss.', '.s..', '.s..'], { s: '#8E929A' }, 'it')
  },
  // Cozinheiro: joga a omelete.
  medium: (f, t) => {
    corpo(f, -4, 'pan')
    stamp(f, 6, 0, ['........lll.......', '.......lllll......', '.wwwwgwwwwwwgwwwww', 'wwwwwwwwwwwwwwwwww', 'wwwwwwwwwwwwwwwwww', 'wwwwwgwwwwwggwwwww', '.wwwwgwwwwwggwwwww', '.dddbbbbbbbbbbbbb.', '.dddbbbbbbbbbbbbb.', '.dddbbbbbbbbbbbbb.'], { w: '#F4F3EE', l: '#F7F6F2', g: '#D2D1C8', b: t, d: '#B45F43' })
    f(22, 8, 7, 2, '#4A4A48', 'pan'); f(26, 10, 1, 1, '#4A4A48', 'pan'); f(24, 7, 3, 1, '#F5B731', 'egg')
  },
  // Piloto: corre em dobro, a bandeira tremula.
  light: (f, t) => {
    corpo(f, -4)
    stamp(f, 6, 5, ['....rrrrrrrrrr....', '..rrrrrrwwrrrrrr..', '.rrrrrrrwwrrrrrrr.', '.rrrrrrrwwrrrrrrr.', '.rrrrrrrwwrrrrrrr.', '.kkkkkkkkkkkkkkkkr'], { r: t, w: '#F8F6F1', k: INK })
    f(25, 1, 1, 9, '#8E929A')
    stamp(f, 26, 1, ['wkwk', 'kwkw', 'wkwk'], { w: '#F8F6F1', k: INK }, 'flag')
  },
  other: f => corpo(f),
}

const caranguejo = (x: number, y: number, fig: string, andando = false): string => {
  const grupos = new Map<string, string[]>([['bd', []]])
  const f: Fill = (cx, cy, w, h, c, cls = 'bd') => {
    if (!grupos.has(cls)) grupos.set(cls, [])
    grupos.get(cls)?.push(`<rect x="${cx}" y="${cy}" width="${w}" height="${h}" fill="${c}"/>`)
  }
  ;(FIGURINOS[fig] ?? FIGURINOS.other ?? ((g: Fill) => corpo(g)))(f, corDe(fig))
  const grupo = (cls: string) => `<g class="${cls}">${(grupos.get(cls) ?? []).join('')}</g>`
  const acessorios = [...grupos.keys()].filter(k => k !== 'bd' && k !== 'la' && k !== 'lb')
  const corpoG = `<g class="bd">${(grupos.get('bd') ?? []).join('')}${acessorios.map(grupo).join('')}</g>`
  return `<g transform="translate(${x},${y}) scale(${CRAB_SCALE})" shape-rendering="crispEdges"><g class="c-${fig}${andando ? ' run' : ''}">${corpoG}${grupo('la')}${grupo('lb')}</g></g>`
}

const marca = (x: number, y: number, status: string, cor: string): string => {
  if (status === 'running') return `<circle class="live" cx="${x}" cy="${y}" r="3.5" fill="${cor}"/>`
  if (status === 'done') return `<path d="M${x - 5} ${y}l3.5 3.5 6.5-7" fill="none" stroke="#5fb36b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
  return `<path d="M${x - 4} ${y - 4}l8 8M${x + 4} ${y - 4}l-8 8" stroke="#e5484d" stroke-width="1.8" stroke-linecap="round"/>`
}

const svg = (W: number, H: number, corpoSvg: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${PANE_CSS}${CRAB_CSS}${corpoSvg}</svg>`

const CAB_H = 44
const cabecalhoSvg = (W: number, n: number, t: ReturnType<typeof totais>): string => {
  const gap = 6
  const tw = (W - gap * 2) / 3
  const bloco = (i: number, k: string, v: string) =>
    `<rect class="tile" x="${i * (tw + gap)}" y="0" width="${tw}" height="40" rx="8"/>
<text class="s" x="${i * (tw + gap) + 9}" y="16" font-family="${FONT}" font-size="11">${k}</text>
<text class="t" x="${i * (tw + gap) + 9}" y="33" font-family="${FONT}" font-size="15" font-weight="600" font-variant-numeric="tabular-nums">${v}</text>`
  return svg(W, CAB_H, `${bloco(0, 'Agentes', String(n))}${bloco(1, 'Tokens', fmtTokens(t.tokens))}${bloco(2, 'Tempo', fmtTempo(t.tempo))}`)
}

const LINHA_AG = 66
const agenteSvg = (W: number, a: Agente, at: number): string => {
  const fig = figurinoDe(a.tipo)
  const cor = fig === 'other' ? ORANGE : corDe(fig)
  const ctx = ctxDe(a)
  const textoW = W - 42 - 22
  const meta = [modeloDe(a)]
  if (a.rodada > 1) meta.push(`rodada ${a.rodada}`)
  if (a.status === 'failed') meta.push('falhou')
  const passos = `${a.passos} ${a.passos === 1 ? 'passo' : 'passos'}`
  const dados = `contexto ${ctx}% · ${fmtTokens(a.contexto)}  ·  ${fmtTempo(decorrido(a, at))}`
  const barraW = textoW
  const cheio = Math.round(barraW * (a.status === 'done' ? 1 : ctx / 100))
  return svg(
    W,
    LINHA_AG,
    `${caranguejo(0, 14, fig, a.status === 'running')}
<text class="t" x="42" y="18" font-family="${FONT}" font-size="13" font-weight="600">${xml(caber(a.descricao || a.tipo, 13, textoW))}</text>
<text x="42" y="34" font-family="${FONT}" font-size="11"><tspan fill="${cor}">${xml(a.tipo)}</tspan><tspan class="s">  ${xml(meta.join('  ·  '))}</tspan></text>
<text class="s" x="42" y="49" font-family="${FONT}" font-size="11" font-variant-numeric="tabular-nums">${passos}</text>
<text class="s" x="${42 + barraW}" y="49" text-anchor="end" font-family="${FONT}" font-size="11" font-variant-numeric="tabular-nums">${dados}</text>
<rect class="k" x="42" y="55" width="${barraW}" height="4" rx="2"/><rect x="42" y="55" width="${cheio}" height="4" rx="2" fill="${a.status === 'done' ? '#5fb36b' : cor}"/>
${marca(W - 8, 16, a.status, cor)}
<line class="ln" x1="0" y1="65.5" x2="${W}" y2="65.5"/>`,
  )
}

const compactoSvg = (W: number, lista: Agente[], t: ReturnType<typeof totais>): string => {
  const icones = [...lista.filter(a => a.status === 'running'), ...lista.filter(a => a.status !== 'running')]
  const cabem = Math.max(1, Math.floor((W - 150) / 36))
  const vistos = icones.slice(0, cabem)
  const mais = icones.length - vistos.length
  const corpoSvg = vistos
    .map((a, i) => {
      const fig = figurinoDe(a.tipo)
      const vivo = a.status === 'running'
      return caranguejo(i * 36, 0, fig, vivo) + (vivo ? `<circle class="live" cx="${i * 36 + 32}" cy="4" r="3" fill="${fig === 'other' ? ORANGE : corDe(fig)}"/>` : '')
    })
    .join('')
  const x = vistos.length * 36 + (mais ? 4 : 0)
  return svg(
    W,
    32,
    `${corpoSvg}${mais ? `<text class="s" x="${x}" y="21" font-family="${FONT}" font-size="12">+${mais}</text>` : ''}
<text class="s" x="${W}" y="21" text-anchor="end" font-family="${FONT}" font-size="12" font-variant-numeric="tabular-nums">${fmtTokens(t.tokens)} tokens · ${fmtTempo(t.tempo)}</text>`,
  )
}

// Terminal: as mesmas linhas em texto.
const barraTexto = (pct: number, w: number): string => {
  const cheio = Math.round((w * pct) / 100)
  return '█'.repeat(cheio) + '░'.repeat(Math.max(0, w - cheio))
}
const SINAL: Record<string, string> = { running: '●', done: '✓', failed: '✗' }

// ---------------------------------------------------------------------------
// Abrir e fechar

/** Os agentes da sessão, para a faixa. */
export async function lerAgentes($: EngineInterface): Promise<Agente[]> {
  return read($, agentes)
}

/** Abre o painel (ou o traz para a frente), sem alternar. */
export async function abrirPainel($: EngineInterface): Promise<void> {
  const at = await $.clock.now()
  await update($, agora, () => at)
  await $.ui.open({ id: PANE, title: TITULO })
}

/**
 * Abre o painel, ou fecha se já está aberto; true quando termina aberto.
 * Um painel que ainda espera lugar na tela (isPlaced false) conta como fechado.
 */
export async function alternarPainel($: EngineInterface): Promise<boolean> {
  const aberto = (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced)
  if (aberto) {
    await $.ui.close({ id: PANE })
    return false
  }
  await abrirPainel($)
  return true
}

// ---------------------------------------------------------------------------
// Chamadas pelos ganchos de register.tsx (o validador não aceita o mesmo evento
// registrado duas vezes sem filtro).

type Uso = { model?: string; input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }

/** No início da sessão: o comando /agentes e o relógio dos agentes em execução. */
export async function iniciarAgentes($: EngineInterface): Promise<void> {
  await $.command.register({ name: 'agentes', description: 'Mostra ou esconde o painel de subagentes (/agentes abrir só abre)' })
  // Quieto quando nenhum agente roda.
  $.clock.every(1000, () => {
    void (async () => {
      const lista = await read($, agentes)
      if (!lista.some(a => a.status === 'running')) return
      const at = await $.clock.now()
      await update($, agora, () => at)
    })()
  })
}

/** Cada pedido de um subagente ao modelo: contexto, tokens e esforço. Sem custo. */
export async function passoAgente($: EngineInterface, agentId: string, u: Uso, modeloEvento: string, esforco: unknown): Promise<void> {
  const modelo = u.model || modeloEvento
  const soma = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0)
  await update($, agentes, lista =>
    lista.map((a): Agente =>
      a.agentId !== agentId
        ? a
        : {
            ...a,
            modelo,
            esforco: typeof esforco === 'string' ? esforco : a.esforco,
            status: 'running',
            fim: undefined,
            contexto: soma,
            janela: janelaDe(modelo),
            tokens: a.tokens + soma,
            passos: a.passos + 1,
          },
    ),
  )
}

/** Fim do turno de um subagente: concluído ou com falha. */
export async function fimAgente($: EngineInterface, agentId: string, ok: boolean, u?: Uso): Promise<void> {
  const at = await $.clock.now()
  await update($, agentes, lista =>
    lista.map((a): Agente => {
      if (a.agentId !== agentId) return a
      // Sem passos vistos, fica a soma do turno.
      const soma = a.passos === 0 && u
      return {
        ...a,
        status: ok ? 'done' : 'failed',
        fim: at,
        ...(soma
          ? {
              modelo: u.model || a.modelo,
              tokens: (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
            }
          : {}),
      }
    }),
  )
  await update($, agora, () => at)
}

// ---------------------------------------------------------------------------
// Ganchos próprios do painel

export const registrarAgentes = (on: On): void => {
  on('command.run', { command: 'agentes' }, async ($, e) => {
    if (/^(abrir|open)$/i.test((e.args ?? '').trim())) {
      await abrirPainel($)
      return { text: 'Painel de agentes aberto.' }
    }
    const aberto = await alternarPainel($)
    return { text: aberto ? 'Painel de agentes aberto.' : 'Painel de agentes fechado.' }
  })

  // Um subagente começou: uma linha nova. O pedido do agente não é alterado.
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (r.deny !== undefined) return r
    const at = await $.clock.now()
    await update($, agentes, lista => {
      const rodada = e.description ? 1 + lista.filter(a => norm(a.descricao) === norm(e.description)).length : 1
      const novo: Agente = {
        id: r.agentId ?? e.tool_use_id,
        agentId: r.agentId,
        tipo: e.subagentType,
        descricao: e.description,
        modelo: r.model,
        status: 'running',
        inicio: at,
        contexto: 0,
        janela: janelaDe(r.model),
        tokens: 0,
        passos: 0,
        rodada,
      }
      return [...lista.filter(a => a.id !== novo.id), novo].slice(-MAX_AGENTES)
    })
    await update($, agora, () => at)
    // Abre sozinho só na 1ª vez da sessão.
    const p = await read($, painel)
    if (!p.abertoAuto) {
      await update($, painel, prev => ({ ...prev, abertoAuto: true }))
      void $.ui.open({ id: PANE, title: TITULO })
    }
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const lista = await read($, agentes)
    const p = await read($, painel)
    const at = Math.max(await read($, agora), ...lista.map(a => a.inicio), 0)

    const emExec = lista.filter(a => a.status === 'running').reverse()
    const concluidos = lista.filter(a => a.status !== 'running').reverse()
    const t = totais(lista, at)
    const resumo = `${lista.length} ${lista.length === 1 ? 'agente' : 'agentes'} · ${fmtTokens(t.tokens)} tokens · ${fmtTempo(t.tempo)}`

    const botaoCompacto = (
      <Button
        key="compacto"
        label={p.compacto ? 'Expandir' : 'Compactar'}
        plain
        onPress={() => update($, painel, prev => ({ ...prev, compacto: !prev.compacto }))}
      />
    )
    const botaoConcluidos = (
      <Button
        key="concluidos"
        label={`${p.concluidosFechados ? '▸' : '▾'} Concluídos · ${concluidos.length}`}
        plain
        onPress={() => update($, painel, prev => ({ ...prev, concluidosFechados: !prev.concluidosFechados }))}
      />
    )
    const vazio = lista.length === 0
    const textoVazio = 'Nenhum subagente nesta sessão.'

    if (e.surface === 'desktop' && 'Svg' in ui) {
      const { Svg } = ui
      const W = Math.max(240, Math.min(900, (e.props.bodyColumns || 40) * 8 - 8))
      const secao = (key: string, texto: string) => (
        <Text key={key} color={MUTED}>
          {texto}
        </Text>
      )
      if (p.compacto) {
        return (
          <Box flexDirection="column" gap={1} backgroundColor={BG}>
            <Svg source={compactoSvg(W, lista, t)} alt={resumo} width={W} height={32} />
            {botaoCompacto}
          </Box>
        )
      }
      const mostrados = p.concluidosFechados ? 0 : concluidos.length
      const linhas = 1 + (vazio ? 1 : 0) + (emExec.length > 0 ? 1 : 0) + (concluidos.length > 0 ? 1 : 0)
      const gradeH = CAB_H + linhas * LINHA_H + (emExec.length + mostrados) * LINHA_AG
      return (
        <Box flexDirection="column">
          {/* A grade dá a altura do painel; o conteúdo vai por cima dela. */}
          {pedacosGrade(gradeH).map((alt, i) => (
            <Svg key={`grade-${i}`} source={gradeSvg(W, alt)} alt="fundo" width={W} height={alt} />
          ))}
          <Box flexDirection="column" position="absolute" top={0} left={0} right={0}>
            <Svg source={cabecalhoSvg(W, lista.length, t)} alt={resumo} width={W} height={CAB_H} />
            {botaoCompacto}
            {vazio && <Text color={MUTED}>{textoVazio}</Text>}
            {emExec.length > 0 && secao('h-exec', `Em execução · ${emExec.length}`)}
            {emExec.map(a => (
              <Svg key={a.id} source={agenteSvg(W, a, at)} alt={`${a.descricao}: ${nomeModelo(a.modelo)}, em execução`} width={W} height={LINHA_AG} />
            ))}
            {concluidos.length > 0 && botaoConcluidos}
            {!p.concluidosFechados &&
              concluidos.map(a => (
                <Svg key={a.id} source={agenteSvg(W, a, at)} alt={`${a.descricao}: ${nomeModelo(a.modelo)}, ${a.status === 'done' ? 'concluído' : 'falhou'}`} width={W} height={LINHA_AG} />
              ))}
          </Box>
        </Box>
      )
    }

    // Terminal (e outras superfícies sem desenho): texto.
    const cols = Math.max(24, e.props.bodyColumns || 40)
    const barraW = Math.max(6, Math.min(20, cols - 30))
    const linha = (a: Agente) => {
      const fig = figurinoDe(a.tipo)
      const cor = fig === 'other' ? ORANGE : corDe(fig)
      const ctx = ctxDe(a)
      return (
        <Box key={a.id} flexDirection="column" marginBottom={1}>
          <Box flexDirection="row" gap={1}>
            <Text color={cor}>▣</Text>
            <Text bold wrap="truncate-end">
              {a.descricao || a.tipo}
            </Text>
            <Text color={a.status === 'failed' ? '#e5484d' : a.status === 'done' ? '#5fb36b' : cor}>{SINAL[a.status]}</Text>
          </Box>
          <Text color={MUTED} wrap="truncate-end">
            {'  '}
            {a.tipo} · {modeloDe(a)}
            {a.rodada > 1 ? ` · rodada ${a.rodada}` : ''}
            {a.status === 'failed' ? ' · falhou' : ''}
          </Text>
          <Text wrap="truncate-end">
            {'  '}
            <Text color={cor}>{barraTexto(a.status === 'done' ? 100 : ctx, barraW)}</Text>
            <Text color={MUTED}>
              {' '}
              contexto {ctx}% · {fmtTokens(a.contexto)} · {a.passos} {a.passos === 1 ? 'passo' : 'passos'} · {fmtTempo(decorrido(a, at))}
            </Text>
          </Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between">
          <Text color={TEXT} bold>
            {resumo}
          </Text>
          {botaoCompacto}
        </Box>
        {p.compacto ? (
          <Text wrap="truncate-end">
            {[...emExec, ...concluidos].map(a => {
              const fig = figurinoDe(a.tipo)
              return (
                <Text key={a.id} color={fig === 'other' ? ORANGE : corDe(fig)}>
                  {SINAL[a.status]}{' '}
                </Text>
              )
            })}
          </Text>
        ) : (
          <Box flexDirection="column" marginTop={1}>
            {vazio && <Text color={MUTED}>{textoVazio}</Text>}
            {emExec.length > 0 && <Text color={MUTED}>Em execução · {emExec.length}</Text>}
            {emExec.map(linha)}
            {concluidos.length > 0 && botaoConcluidos}
            {!p.concluidosFechados && concluidos.map(linha)}
          </Box>
        )}
      </Box>
    )
  })
}
