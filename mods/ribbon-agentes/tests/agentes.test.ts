import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const NOW = Date.parse('2026-12-05T12:00:00Z')

const BAND = {
  plugin: 'ribbon-agentes',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 160,
    scroll: { offset: 0, bodyRows: 40 }, view: {},
  },
} as const

const PANE = {
  plugin: 'ribbon-agentes',
  component: 'Pane',
  requestId: 'agentes',
  props: {
    title: 'Agentes', isFocused: false, bodyColumns: 60, placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 }, view: {},
  },
} as const

const SPAWN = {
  tool_use_id: 'tu1',
  prompt: 'Procure os testes.',
  description: 'Procurar testes',
  subagentType: 'Explore',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'claude-opus-5-5',
  background: false,
  fork: false,
} as const

const fim = (agentId: string, reason: 'answer' | 'error') => ({
  answer: '', durationMs: 1000, isAborted: false, turnId: 't1', agentId, reason,
}) as const

// O que o motor responderia, contando quantas vezes o painel foi aberto.
const motor = (on: Parameters<TestBody>[1], abertos: string[]) => {
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 50_000, window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 20 }] },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: NOW }))
  on('command.register', () => ({ value: { command: 'agentes' } }))
  on('ui.open', (_, e) => {
    abertos.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => {
    abertos.length = 0
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: abertos.length ? [{ id: 'agentes', title: 'Agentes', isShown: true, isFocused: false, isPlaced: true }] : [] }))
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: `a${++n}` }))
  on('turn.complete', () => ({ text: '' }))
}

test('um subagente cria a linha e abre o painel só na 1ª vez', async ($, on) => {
  const abertos: string[] = []
  motor(on, abertos)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.agent.spawn(SPAWN)
  await $.agent.spawn({ ...SPAWN, tool_use_id: 'tu2', description: 'Outra busca' })
  expect(abertos).toEqual(['agentes'])

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    if (surface === 'terminal') {
      expect(await ui.find({ type: 'Text', text: /Procurar testes/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /Em execução · 2/ })).toBeDefined()
    } else {
      expect(await ui.find({ type: 'Text', text: /Em execução · 2/ })).toBeDefined()
    }
    await ui.unmount()
  }
})

test('turn.complete marca concluído ou falha', async ($, on) => {
  const abertos: string[] = []
  motor(on, abertos)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.agent.spawn(SPAWN)
  await $.agent.spawn({ ...SPAWN, tool_use_id: 'tu2', description: 'Outra busca' })
  await $.turn.complete(fim('a1', 'answer'))
  await $.turn.complete(fim('a2', 'error'))

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /✓/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /falhou/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Em execução/ })).toBeUndefined()
  await ui.unmount()
})

test('a faixa sempre mostra quantos agentes estão em uso', async ($, on) => {
  const abertos: string[] = []
  motor(on, abertos)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /AGENTES/ })).toBeDefined()
    const botao = await ui.find({ type: 'Button', key: 'agentes-abrir' })
    expect(botao?.props.label).toBe('0 em uso')
    await ui.unmount()
  }

  await $.agent.spawn(SPAWN)
  await $.turn.complete(fim('a1', 'answer'))
  await $.agent.spawn({ ...SPAWN, tool_use_id: 'tu2', description: 'Outra busca' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /AGENTES/ })).toBeDefined()
    const botao = await ui.find({ type: 'Button', key: 'agentes-abrir' })
    expect(botao?.props.label).toBe('1 em uso · 1 concluído')
    await ui.unmount()
  }
})

test('o painel não mostra custo', async ($, on) => {
  const abertos: string[] = []
  motor(on, abertos)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.agent.spawn(SPAWN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const tudo = JSON.stringify(await ui.find({ type: 'Box' }))
    expect(tudo.includes('$')).toBe(false)
    expect(tudo.includes('≈')).toBe(false)
    await ui.unmount()
  }
})

const RUN = {
  command: 'agentes', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 },
} as const

test('/agentes abre e fecha o painel', async ($, on) => {
  const abertos: string[] = []
  motor(on, abertos)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect((await $.command.run(RUN)).text).toBe('Painel de agentes aberto.')
  expect((await $.command.run(RUN)).text).toBe('Painel de agentes fechado.')
})

test('clicar no AGENTES abre, fecha e abre de novo o painel', async ($, on) => {
  const abertos: string[] = []
  motor(on, abertos)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  for (const aberto of [true, false, true]) {
    await ui.press({ key: 'agentes-abrir' })
    expect(abertos.length).toBe(aberto ? 1 : 0)
  }
  await ui.unmount()
})
