import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Conferencia, ItemConferido } from '../types'
import { GREEN } from './ritmo'
import { BG, MUTED, ORANGE, TEXT } from './cache-art'

// Painel "Conferir": o que falta atualizar (commit, push, skills, memórias, sincronização
// entre os PCs). Quem confere é o sincronizar.ps1 -Modo Conferir, da pasta Sincronizar do
// OneDrive, que não muda nenhum arquivo e não gasta tokens. Só o botão "Rever a conversa"
// chama o Claude, com a skill conferir-pendencias.
//
// O resultado fica só no estado da sessão: este repositório é público.

type On = Parameters<Register>[0]

const VAZIA: Conferencia = { fase: 'parada', itens: [], hora: '', erro: '' }
const conferencia = atom({ plugin: 'ribbon-agentes', key: 'conferir' } as const, VAZIA)

export const PANE_CONFERIR = 'conferir'
const TITULO = 'Conferir'
const LIMITE_MS = 60_000
const MARCA = '@@CONFERIR@@'
/** Código de saída quando o PC não tem o script. */
const SEM_SCRIPT = 3
const VERMELHO = '#e5484d'

const COMANDO = [
  `if (-not $env:OneDriveCommercial) { exit ${SEM_SCRIPT} }`,
  "$f = Join-Path $env:OneDriveCommercial 'Claude.AI\\Sincronizar\\sincronizar.ps1'",
  `if (-not (Test-Path -LiteralPath $f)) { exit ${SEM_SCRIPT} }`,
  '& $f -Modo Conferir',
].join('; ')

const ESTADOS = ['ok', 'atencao', 'erro']

/** Lê a saída do script; null quando ela não traz um resultado válido. */
export const lerSaida = (saida: string): { itens: ItemConferido[]; hora: string } | null => {
  const i = saida.indexOf(MARCA)
  if (i < 0) return null
  try {
    const d = JSON.parse(saida.slice(i + MARCA.length)) as { quando?: unknown; itens?: unknown }
    if (!Array.isArray(d.itens)) return null
    const itens = d.itens
      .filter(x => x && typeof x.nome === 'string' && ESTADOS.includes(x.estado))
      .map((x): ItemConferido => ({
        id: String(x.id),
        nome: x.nome,
        estado: x.estado,
        resumo: String(x.resumo ?? ''),
        detalhes: Array.isArray(x.detalhes) ? x.detalhes.map(String) : [],
      }))
    return itens.length > 0 ? { itens, hora: String(d.quando ?? '').slice(11, 16) } : null
  } catch {
    return null
  }
}

/** O pedido do botão "Rever a conversa", com o que o painel achou. */
export const pedidoDeRevisao = (c: Conferencia): string => {
  const pend = c.itens.filter(i => i.estado !== 'ok')
  const lista = pend.map(i => `- ${i.nome}: ${(i.detalhes.length > 0 ? i.detalhes : [i.resumo]).join('; ')}`)
  return [
    'Use a skill conferir-pendencias: reveja esta conversa e diga o que falta atualizar (skills, memórias, CLAUDE.md, pendências, commit, push). Pergunte o que fazer antes de executar.',
    lista.length > 0 ? `O painel Conferir mostrou às ${c.hora}:\n${lista.join('\n')}` : `O painel Conferir não achou pendência às ${c.hora}.`,
  ].join('\n\n')
}

// Do módulo, não do estado: depois de uma recarga nada está rodando.
let rodando = false
let pedindo = false

async function conferir($: EngineInterface): Promise<void> {
  if (rodando) return
  rodando = true
  const falha = (erro: string) => update($, conferencia, c => ({ ...c, fase: 'falha' as const, erro }))
  try {
    await update($, conferencia, c => ({ ...c, fase: 'conferindo' as const, erro: '' }))
    const r = await $.process.run(
      ['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', COMANDO],
      { timeoutMs: LIMITE_MS },
    )
    const lido = lerSaida(r.stdout)
    if (lido) await update($, conferencia, () => ({ fase: 'pronta' as const, ...lido, erro: '' }))
    else if (r.exitCode === SEM_SCRIPT) await falha('Este PC não tem o script da pasta Sincronizar do OneDrive.')
    else await falha(`O script não devolveu o resultado. ${r.stderr.trim().slice(0, 300)}`.trim())
  } catch (e) {
    await falha(`Não consegui rodar o script: ${e instanceof Error ? e.message : String(e)}`)
  } finally {
    rodando = false
  }
}

/** Abre o painel e confere, ou fecha se já está aberto; true quando termina aberto. */
export async function alternarConferir($: EngineInterface): Promise<boolean> {
  if ((await $.ui.panes()).some(p => p.id === PANE_CONFERIR && p.isPlaced)) {
    await $.ui.close({ id: PANE_CONFERIR })
    return false
  }
  await $.ui.open({ id: PANE_CONFERIR, title: TITULO })
  // Sem esperar: o painel mostra o andamento.
  void conferir($)
  return true
}

/** No início da sessão: o comando /conferir; uma conferência interrompida por recarga não fica presa. */
export async function iniciarConferir($: EngineInterface): Promise<void> {
  await $.command.register({ name: 'conferir', description: 'Mostra o que falta atualizar: commit, push, skills, memórias e sincronização' })
  await update($, conferencia, c => (c.fase === 'conferindo' && !rodando ? { ...c, fase: 'parada' as const } : c))
}

async function rever($: EngineInterface): Promise<void> {
  if (pedindo) return
  pedindo = true
  try {
    await $.prompt.submit({ text: pedidoDeRevisao(await read($, conferencia)), consent: 'Clicou em Rever a conversa' })
  } finally {
    pedindo = false
  }
}

const SINAL = { ok: '✓', atencao: '!', erro: '✗' } as const
const COR = { ok: GREEN, atencao: ORANGE, erro: VERMELHO } as const

export const registrarConferir = (on: On): void => {
  on('command.run', { command: 'conferir' }, async $ => ({
    text: (await alternarConferir($)) ? 'Painel Conferir aberto.' : 'Painel Conferir fechado.',
  }))

  on('ui.render', { component: 'Pane', requestId: PANE_CONFERIR }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const c = await read($, conferencia)
    const conferindo = c.fase === 'conferindo'
    const pend = c.itens.filter(i => i.estado !== 'ok').length
    const titulo = conferindo
      ? 'Conferindo… (leva alguns segundos)'
      : c.itens.length === 0
        ? 'Ainda não conferido nesta sessão.'
        : `${pend === 0 ? 'Tudo em dia' : `${pend} de ${c.itens.length} para ver`} · conferido às ${c.hora}`

    return (
      <Box flexDirection="column" backgroundColor={BG} paddingX={1} gap={1}>
        <Text color={TEXT} bold>{titulo}</Text>
        {c.fase === 'falha' ? <Text color={VERMELHO}>{c.erro}</Text> : null}
        {c.itens.length > 0 ? (
          <Box key="itens" flexDirection="column">
            {c.itens.map(i => (
              <Box key={`item-${i.id}`} flexDirection="column">
                <Box flexDirection="row" gap={1}>
                  <Text color={conferindo ? MUTED : COR[i.estado]} bold>{SINAL[i.estado]}</Text>
                  <Text color={TEXT} bold>{i.nome}</Text>
                  {i.estado === 'ok' ? <Text color={MUTED}>{i.resumo}</Text> : null}
                </Box>
                {i.estado === 'ok' ? null : (
                  <Box key="detalhes" flexDirection="column" paddingLeft={2}>
                    {(i.detalhes.length > 0 ? i.detalhes : [i.resumo]).map(d => <Text color={MUTED}>{d}</Text>)}
                  </Box>
                )}
              </Box>
            ))}
          </Box>
        ) : null}
        {conferindo ? null : (
          <Box key="botoes" flexDirection="row" flexWrap="wrap" gap={1}>
            <Button key="conferir-de-novo" label="Conferir de novo" onPress={() => { void conferir($) }} />
            <Button key="conferir-rever" label="Rever a conversa" onPress={() => rever($)} />
          </Box>
        )}
        <Text color={MUTED}>Conferir não gasta tokens. "Rever a conversa" chama o Claude, que pergunta antes de mudar algo.</Text>
      </Box>
    )
  })
}
