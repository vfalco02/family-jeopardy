import { z } from 'zod'
import type { ClientMsg } from './protocol.js'

const trapKind = z.enum(['trapFreeze', 'trapSteal', 'trapHalve'])
const powerUpKind = z.enum([
  'hint',
  'freeze',
  'valueShift',
  'shield',
  'swap',
  'halve',
  'double',
  'trapFreeze',
  'trapSteal',
  'trapHalve',
  'hijack',
  'skip',
])
const shopItemId = z.enum([
  'hint',
  'freeze',
  'valueShift',
  'shield',
  'swap',
  'halve',
  'double',
  'trapFreeze',
  'trapSteal',
  'trapHalve',
  'hijack',
  'skip',
  'mystery',
])
const gameMode = z.enum(['classic', 'wager'])
const gameDifficulty = z.enum(['all', 'family', 'adult', 'extreme'])

const settingsPatch = z
  .object({
    timersEnabled: z.boolean(),
    buzzOpenSec: z.number(),
    buzzStealSec: z.number(),
    buzzAnswerSec: z.number(),
    finalSec: z.number(),
    earlyBuzzFreeze: z.boolean(),
    freezeMs: z.number(),
    dailyDoubles: z.boolean(),
    startingBankroll: z.number(),
    wagerAnswerSec: z.number(),
    juniorHalfPenalty: z.boolean(),
    classicPowerUps: z.boolean(),
    boardSpaces: z.boolean(),
  })
  .partial()

const helloSchema = z.union([
  z.object({ t: z.literal('hello'), role: z.literal('board') }),
  z.object({ t: z.literal('hello'), role: z.literal('host'), pin: z.string() }),
  z.object({ t: z.literal('hello'), role: z.literal('player') }),
])

const otherMsgSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('cursor:move'), dx: z.number(), dy: z.number() }),
  z.object({ t: z.literal('cursor:set'), cat: z.number(), clue: z.number() }),
  z.object({ t: z.literal('cursor:select') }),
  z.object({ t: z.literal('clue:close') }),
  z.object({ t: z.literal('buzz:open') }),
  z.object({ t: z.literal('buzz:lock') }),
  z.object({ t: z.literal('buzz:clear') }),
  z.object({ t: z.literal('buzzer:autoOpen'), enabled: z.boolean() }),
  z.object({
    t: z.literal('buzz'),
    playerId: z.string(),
    by: z.string().optional(),
    clientId: z.string().optional(),
  }),
  z.object({ t: z.literal('player:join'), name: z.string(), memberName: z.string().optional() }),
  z.object({
    t: z.literal('player:claim'),
    playerId: z.string().nullable(),
    memberName: z.string().optional(),
  }),
  z.object({ t: z.literal('game:teamMode'), enabled: z.boolean() }),
  z.object({ t: z.literal('game:mode'), mode: gameMode }),
  z.object({ t: z.literal('game:difficulty'), difficulty: gameDifficulty }),
  z.object({ t: z.literal('player:junior'), id: z.string(), junior: z.boolean() }),
  z.object({
    t: z.literal('power:use'),
    playerId: z.string(),
    kind: powerUpKind,
    targetId: z.string().optional(),
    shift: z.enum(['up', 'down']).optional(),
  }),
  z.object({ t: z.literal('shop:buy'), playerId: z.string(), itemId: shopItemId }),
  z.object({
    t: z.literal('power:trap'),
    playerId: z.string(),
    cat: z.number(),
    clue: z.number(),
    kind: trapKind,
  }),
  z.object({ t: z.literal('power:hijack'), playerId: z.string(), cat: z.number(), clue: z.number() }),
  z.object({
    t: z.literal('board:moveSpecial'),
    round: z.number(),
    kind: z.enum(['dailyDouble', 'hiddenSpace']),
    from: z.object({ cat: z.number(), clue: z.number() }),
    to: z.object({ cat: z.number(), clue: z.number() }),
  }),
  z.object({
    t: z.literal('wager:bet'),
    playerId: z.string(),
    amount: z.number(),
    by: z.string().optional(),
  }),
  z.object({
    t: z.literal('wager:response'),
    playerId: z.string(),
    text: z.string(),
    by: z.string().optional(),
  }),
  z.object({ t: z.literal('wager:mark'), playerId: z.string(), correct: z.boolean() }),
  z.object({ t: z.literal('wager:advance') }),
  z.object({ t: z.literal('dd:player'), playerId: z.string() }),
  z.object({ t: z.literal('dd:wager'), amount: z.number() }),
  z.object({ t: z.literal('qr:toggle') }),
  z.object({ t: z.literal('tv:sound'), enabled: z.boolean() }),
  z.object({ t: z.literal('settings:update'), patch: settingsPatch }),
  z.object({ t: z.literal('award'), playerId: z.string(), correct: z.boolean() }),
  z.object({ t: z.literal('pass') }),
  z.object({ t: z.literal('player:add'), name: z.string() }),
  z.object({ t: z.literal('player:remove'), id: z.string() }),
  z.object({ t: z.literal('score:adjust'), id: z.string(), delta: z.number() }),
  z.object({ t: z.literal('scores:reset') }),
  z.object({ t: z.literal('round:next') }),
  z.object({ t: z.literal('final:start') }),
  z.object({
    t: z.literal('final:wager'),
    playerId: z.string(),
    amount: z.number(),
    by: z.string().optional(),
  }),
  z.object({
    t: z.literal('final:response'),
    playerId: z.string(),
    text: z.string(),
    by: z.string().optional(),
  }),
  z.object({ t: z.literal('final:mark'), playerId: z.string(), correct: z.boolean() }),
  z.object({ t: z.literal('final:revealAnswer') }),
  z.object({ t: z.literal('final:revealPlayer'), playerId: z.string() }),
  z.object({ t: z.literal('final:advance') }),
  z.object({ t: z.literal('game:lobby') }),
  z.object({ t: z.literal('game:start') }),
  z.object({ t: z.literal('game:new') }),
  z.object({ t: z.literal('catalog:get') }),
  z.object({
    t: z.literal('game:build'),
    round1: z.array(z.string()),
    round2: z.array(z.string()),
    finalAnswer: z.string().nullable(),
  }),
  z.object({ t: z.literal('bank:reset') }),
  z.object({ t: z.literal('game:generate'), topics: z.string() }),
  z.object({ t: z.literal('game:useSaved') }),
  z.object({ t: z.literal('game:test') }),
  z.object({ t: z.literal('undo') }),
])

/** Validate an untrusted parsed WebSocket payload against the ClientMsg union. */
export const parseClientMsg = (raw: unknown): ClientMsg | null => {
  if (raw && typeof raw === 'object' && (raw as { t?: unknown }).t === 'hello') {
    const res = helloSchema.safeParse(raw)
    return res.success ? (res.data as ClientMsg) : null
  }
  const res = otherMsgSchema.safeParse(raw)
  return res.success ? (res.data as ClientMsg) : null
}
