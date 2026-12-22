import { expect, test } from 'claude-code/testing'

import { acimaDoRitmo, linhasDoCartao, ritmoDe, textosDoRitmo } from '../hooks/ritmo'

const NOW = Date.parse('2026-12-22T12:00:00Z')
const HORA = 3_600_000
const em = (horas: number): string => new Date(NOW + horas * HORA).toISOString()

// 5H com 3h pela frente: 40% do tempo passado.
for (const [usado, esperado] of [[62, 22], [45, 5], [41, 1], [40.4, null], [40, null], [10, null]] as const) {
  test(`5H com ${usado}% usado e 40% do tempo: ${esperado ?? 'sem seta'}`, () => {
    expect(acimaDoRitmo({ kind: 'five_hour', percentUsed: usado, resetsAt: em(3) }, NOW)).toBe(esperado)
  })
}

test('7D usa a duração de 7 dias', () => {
  // Metade da semana passada.
  expect(acimaDoRitmo({ kind: 'seven_day', percentUsed: 60, resetsAt: em(84) }, NOW)).toBe(10)
  expect(acimaDoRitmo({ kind: 'seven_day', percentUsed: 50, resetsAt: em(84) }, NOW)).toBe(null)
})

test('sem horário, vencido, inválido ou janela sem duração: sem seta', () => {
  expect(acimaDoRitmo({ kind: 'five_hour', percentUsed: 90 }, NOW)).toBe(null)
  expect(acimaDoRitmo({ kind: 'five_hour', percentUsed: 90, resetsAt: em(-1) }, NOW)).toBe(null)
  expect(acimaDoRitmo({ kind: 'five_hour', percentUsed: 90, resetsAt: 'x' }, NOW)).toBe(null)
  expect(acimaDoRitmo({ kind: 'spend_limit', percentUsed: 90, resetsAt: em(3) }, NOW)).toBe(null)
})

for (const bodyColumns of [160, 60]) {
  test(`com ${bodyColumns} colunas a seta aparece só na janela acima do ritmo`, async ($, on) => {
    on('session.usage', () => ({
      value: {
        startedAt: 0,
        context: { tokens: 50_000, window: 200_000 },
        rateLimits: [
          { kind: 'five_hour', percentUsed: 62, resetsAt: em(3) },
          { kind: 'seven_day', percentUsed: 18, resetsAt: em(122) },
        ],
      },
    }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('command.register', () => ({ value: { command: 'agentes' } }))
    on('clock.every', () => ({ value: undefined }))
    on('clock.now', () => ({ value: NOW }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

    const ui = await $.ui.mount({
      plugin: 'ribbon-agentes',
      component: 'AbovePrompt',
      props: {
        hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns,
        scroll: { offset: 0, bodyRows: 40 }, view: {},
      },
      surface: 'desktop',
    })
    expect(await ui.find({ type: 'Text', text: / ▲22/ })).toBeDefined()
    expect(JSON.stringify(await ui.drawn()).split('▲').length).toBe(2)
    await ui.unmount()
  })
}

const textos = (kind: string, percentUsed: number, horas: number) =>
  textosDoRitmo(ritmoDe({ kind, percentUsed, resetsAt: em(horas) }, NOW)!)

test('textos do cartão: acima, folga, no ritmo, singular e limite atingido', () => {
  expect(textos('five_hour', 62, 3)).toEqual({ ritmo: 'Ritmo de uso: 62% de 40%', situacao: '22 pontos acima do ritmo', projecao: 'acaba em 1h 14m neste ritmo' })
  expect(textos('seven_day', 34, 84)).toEqual({ ritmo: 'Ritmo de uso: 34% de 50%', situacao: '16 pontos de folga', projecao: 'termina em 68% neste ritmo' })
  expect(textos('five_hour', 40, 3)).toEqual({ ritmo: 'Ritmo de uso: 40% de 40%', situacao: 'no ritmo', projecao: 'termina em 100% neste ritmo' })
  // Meio ponto acima ainda conta como no ritmo: a projeção não passa de 100%.
  expect(textos('five_hour', 40.4, 3).projecao).toBe('termina em 100% neste ritmo')
  expect(textos('five_hour', 41, 3).situacao).toBe('1 ponto acima do ritmo')
  expect(textos('five_hour', 100, 3).projecao).toBe('limite atingido')
  // Janela recém-aberta, sem tempo passado.
  expect(textos('five_hour', 0, 5).projecao).toBe('termina em 0% neste ritmo')
  expect(textos('five_hour', 3, 5).projecao).toBe('acaba em 1m neste ritmo')
})

test('as partes da barra: além do ritmo, folga e janela sem ritmo', () => {
  const [a, f, ...resto] = linhasDoCartao([
    { kind: 'five_hour', percentUsed: 62, resetsAt: em(3) },
    { kind: 'seven_day', percentUsed: 34, resetsAt: em(84) },
    { kind: 'spend_limit', percentUsed: 10 },
  ], NOW)
  expect([a!.nome, a!.marca, a!.dentro, a!.alem, a!.folga]).toEqual(['5H', 40, 40, 22, 0])
  expect([f!.nome, f!.marca, f!.dentro, f!.alem, f!.folga]).toEqual(['7D', 50, 34, 0, 16])
  expect(resto.length).toBe(0)
})

test('Mostrar abre o cartão do ritmo e Ocultar fecha', async ($, on) => {
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { tokens: 210_000, window: 1_000_000 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 62, resetsAt: em(3) }],
    },
  }))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('classic.SessionStart', () => ({}))
  on('command.register', () => ({ value: { command: 'agentes' } }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: NOW }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.SessionStart({ source: 'resume', seconds_since_last_response: 1080, model: 'claude-opus-5-6', context_tokens: 210_000 } as never)
  const ui = await $.ui.mount({
    plugin: 'ribbon-agentes', component: 'AbovePrompt', surface: 'desktop',
    props: {
      hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 100,
      scroll: { offset: 0, bodyRows: 40 }, view: {},
    },
  })
  const aberto = async () => JSON.stringify(await ui.drawn()).includes('22 pontos acima do ritmo')
  // O aplicativo mostrou só o texto alternativo dos desenhos sem isInteractive (22/12/2026).
  const desenhos = async () => {
    const d = JSON.stringify(await ui.drawn())
    return { total: d.split('"type":"Svg"').length - 1, interativos: d.split('"isInteractive":true').length - 1 }
  }
  expect(await aberto()).toBe(false)
  expect(await desenhos()).toEqual({ total: 2, interativos: 2 })
  await ui.press({ key: 'cache-fold' })
  expect(await aberto()).toBe(true)
  // O cartão é texto e caixas; robô e etiqueta continuam na linha de cima.
  expect(await desenhos()).toEqual({ total: 2, interativos: 2 })
  await ui.press({ key: 'cache-fold' })
  expect(await aberto()).toBe(false)
  await ui.unmount()
})
