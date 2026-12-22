import { expect, test } from 'claude-code/testing'

import { acimaDoRitmo } from '../hooks/register'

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
