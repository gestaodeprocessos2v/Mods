import { expect, test } from 'claude-code/testing'

import { acimaDoRitmo, linhasDoCartao, ritmoDe, textosDoCache, textosDoRitmo } from '../hooks/ritmo'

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
  expect(textos('five_hour', 62, 3)).toEqual({ situacao: '22 pontos acima do ritmo', detalhe: 'volta ao ritmo em 1h 6m sem uso' })
  expect(textos('seven_day', 34, 84)).toEqual({ situacao: '16 pontos de folga', detalhe: 'sobram 66% para 3d 12h' })
  expect(textos('five_hour', 40, 3)).toEqual({ situacao: 'no ritmo', detalhe: 'sobram 60% para 3h 0m' })
  expect(textos('five_hour', 41, 3).situacao).toBe('1 ponto acima do ritmo')
  expect(textos('five_hour', 100, 3).detalhe).toBe('limite atingido, renova em 3h 0m')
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

test('o cache em palavras, quente e frio', () => {
  const v = { idle: '18m', idleMin: 18, tokens: 210_000, window: 1_000_000 }
  expect(textosDoCache({ ...v, mode: 'warm' })).toEqual({ estado: 'ocioso há 18m, frio em 42m', proxima: 'a próxima mensagem lê 210k tokens do cache' })
  expect(textosDoCache({ ...v, mode: 'cold', idle: '3d 9h' })).toEqual({ estado: 'ocioso há 3d 9h', proxima: 'a próxima mensagem recacheia 210k tokens' })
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
  // O cartão é texto e caixas: nenhum desenho que o aplicativo possa encolher.
  expect(await desenhos()).toEqual({ total: 0, interativos: 0 })
  await ui.press({ key: 'cache-fold' })
  expect(await aberto()).toBe(false)
  await ui.unmount()
})
