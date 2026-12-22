import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const NOW = Date.parse('2026-12-22T12:00:00Z')
const props = { scroll: { offset: 0, bodyRows: 40 }, view: {} }
const faixa = (bodyColumns: number) => ({
  plugin: 'ribbon-agentes', component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns, ...props },
}) as const
const PANE = {
  plugin: 'ribbon-agentes', component: 'Pane', requestId: 'conferir',
  props: { title: 'Conferir', isFocused: false, bodyColumns: 60, placement: 'dock', ...props },
} as const
const RUN = {
  command: 'conferir', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 },
} as const

const saida = (itens: unknown[]) => `@@CONFERIR@@\n${JSON.stringify({ pc: 'PC', quando: '2026-12-22T14:32:10', itens })}\n`
const PENDENTE = saida([
  { id: 'painel', nome: 'Painel', estado: 'atencao', resumo: '1 commit(s) sem push', detalhes: ['1 commit(s) sem push'] },
  { id: 'skills', nome: 'Skills', estado: 'ok', resumo: 'instaladas iguais à fonte', detalhes: [] },
  { id: 'extrator', nome: 'Extrator', estado: 'erro', resumo: 'não consegui conferir: x', detalhes: [] },
])

type Resposta = { exitCode: number; stdout: string; stderr: string }
const motor = (on: Parameters<TestBody>[1], resposta: () => Resposta | Promise<Resposta>) => {
  const v = { abertos: [] as string[], rodadas: [] as (readonly string[])[], pedidos: [] as { text: string; consent?: string }[] }
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 50_000, window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 20 }] } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: NOW }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', (_, e) => { v.abertos.push(e.id); return { value: { isPlaced: true } } })
  on('ui.close', () => { v.abertos.length = 0; return { value: undefined } })
  on('ui.panes', () => ({ value: v.abertos.map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }))
  on('process.run', async (_, e) => { v.rodadas.push(e.argv); return { value: await resposta() } as never })
  on('prompt.submit', (_, e) => { v.pedidos.push(e as never); return { text: e.text } })
  return v
}
const ok = (stdout: string): Resposta => ({ exitCode: 0, stdout, stderr: '' })
// Existe no ambiente dos testes, mas não nos tipos dele.
const { setTimeout } = globalThis as unknown as { setTimeout: (f: (v?: unknown) => void, ms: number) => void }
/** Espera a conferência, que roda sem segurar o clique. */
const ate = async (f: () => Promise<boolean>) => {
  for (let i = 0; i < 200; i++) {
    if (await f()) return
    await new Promise(r => setTimeout(r, 10))
  }
  throw new Error('não chegou ao estado esperado')
}

for (const cols of [150, 110, 60]) {
  test(`o botão Conferir aparece uma vez com ${cols} colunas`, async ($, on) => {
    motor(on, () => ok(PENDENTE))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount({ ...faixa(cols), surface })
      expect((await ui.find({ type: 'Button', key: 'conferir-abrir' }))?.props.label).toBe('Conferir')
      expect(JSON.stringify(await ui.drawn()).split('"key":"conferir-abrir"').length).toBe(2)
      await ui.unmount()
    }
  })
}

test('o clique abre o painel e confere; o segundo fecha', async ($, on) => {
  const v = motor(on, () => ok(PENDENTE))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...faixa(150), surface: 'desktop' })
  await ui.press({ key: 'conferir-abrir' })
  expect(v.abertos).toEqual(['conferir'])
  await ate(async () => v.rodadas.length === 1)
  await ui.press({ key: 'conferir-abrir' })
  expect(v.abertos).toEqual([])
  expect(v.rodadas.length).toBe(1)
  await ui.unmount()
})

test('o painel mostra o resultado e Rever a conversa envia um pedido', async ($, on) => {
  const v = motor(on, () => ok(PENDENTE))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect((await $.command.run(RUN)).text).toBe('Painel Conferir aberto.')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ate(async () => !!(await ui.find({ type: 'Text', text: /2 de 3 para ver · conferido às 14:32/ })))
    expect(await ui.find({ type: 'Text', text: /1 commit\(s\) sem push/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /não consegui conferir: x/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /instaladas iguais à fonte/ })).toBeDefined()
    if (surface === 'desktop') await ui.press({ key: 'conferir-rever' })
    await ui.unmount()
  }
  expect(v.pedidos.length).toBe(1)
  const texto = v.pedidos[0]?.text ?? ''
  expect(texto.includes('conferir-pendencias')).toBe(true)
  expect(texto.includes('- Painel: 1 commit(s) sem push')).toBe(true)
  expect(texto.includes('Skills:')).toBe(false)
})

test('clicar de novo durante a conferência não roda outra', async ($, on) => {
  let soltar = () => {}
  const v = motor(on, () => new Promise<Resposta>(r => { soltar = () => r(ok(PENDENTE)) }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)
  await ate(async () => v.rodadas.length === 1)
  await $.command.run(RUN)
  await $.command.run(RUN)
  expect(v.abertos).toEqual(['conferir'])
  expect(v.rodadas.length).toBe(1)
  // Terminada, o botão "Conferir de novo" volta e roda a segunda.
  soltar()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ate(async () => !!(await ui.find({ type: 'Button', key: 'conferir-de-novo' })))
  void ui.press({ key: 'conferir-de-novo' })
  await ate(async () => v.rodadas.length === 2)
  soltar()
  await ui.unmount()
})

test('durante a conferência o painel não mostra botões', async ($, on) => {
  on('state.get', (_, e, next) => (e.key === 'conferir'
    ? { value: { value: { fase: 'conferindo', itens: [], hora: '', erro: '' }, version: 1 } }
    : next(e)) as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Conferindo/ })).toBeDefined()
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

for (const [nome, r, msg] of [
  ['sem o script', { exitCode: 3, stdout: '', stderr: '' }, /não tem o script/],
  ['com saída inválida', { exitCode: 1, stdout: '@@CONFERIR@@\n{quebrado', stderr: 'erro tal' }, /não devolveu o resultado. erro tal/],
] as const) {
  test(`${nome}, o painel diz o motivo`, async ($, on) => {
    motor(on, () => r)
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await $.command.run(RUN)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ate(async () => !!(await ui.find({ type: 'Text', text: msg })))
    expect(await ui.find({ type: 'Button', key: 'conferir-de-novo' })).toBeDefined()
    await ui.unmount()
  })
}
