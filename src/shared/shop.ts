import type { GameMode, HiddenSpaceKind, PowerInventory, PowerUpKind, TrapKind } from './types.js'

export type ShopItemId = PowerUpKind | 'mystery'
export type ShopTier = 'low' | 'mid' | 'high' | 'top' | 'mystery'

export type ShopItem = {
  id: ShopItemId
  icon: string
  name: string
  short: string
  help: string
  cost: number
  tier: ShopTier
  group: 'boost' | 'mischief' | 'board' | 'mystery'
  timingWager: string
  timingClassic: string
  /** Only usable in Classic Mode (excluded from Wager Mode shop & Mystery Box). */
  classicOnly?: boolean
}

export const MAX_HAND_SIZE = 5
export const STARTING_COINS = 300
export const JUNIOR_STARTING_COINS = 500
export const CLUE_PARTICIPATION_COINS = 75
export const JUNIOR_PARTICIPATION_COINS = 100
export const CORRECT_BONUS_COINS = 125
export const HALFTIME_COINS = 150
export const JUNIOR_HALFTIME_COINS = 250
export const LAST_PLACE_BOOST_COINS = 400
export const HAZARD_TAX_CASH = 200
export const FREEZE_POWER_MS = 3000
export const HAZARD_FREEZE_MS = 2500

export const TRAP_KINDS: TrapKind[] = ['trapFreeze', 'trapSteal', 'trapHalve']

export const isTrapKind = (kind: string): kind is TrapKind =>
  kind === 'trapFreeze' || kind === 'trapSteal' || kind === 'trapHalve'

export const HIDDEN_SPACE_META: Record<
  HiddenSpaceKind,
  { icon: string; name: string; label: string; tone: 'bonus' | 'hazard' }
> = {
  coins: { icon: '🪙', name: 'Bonus Stash', label: 'Bonus Stash (+250 coins)', tone: 'bonus' },
  freeCard: { icon: '🎁', name: 'Free Card', label: 'Free Card', tone: 'bonus' },
  tax: { icon: '💸', name: 'Tax Hazard', label: 'Tax Hazard (-$200)', tone: 'hazard' },
  sticky: { icon: '❄️', name: 'Sticky Buzzer', label: 'Sticky Buzzer / ½ Bet', tone: 'hazard' },
  robinHood: {
    icon: '🏹',
    name: 'Robin Hood',
    label: 'Robin Hood (+200 coins to last place)',
    tone: 'hazard',
  },
}

export const ALL_POWER_KINDS: PowerUpKind[] = [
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
]

export const SHOP_CATALOG: ShopItem[] = [
  {
    id: 'hint',
    icon: '💡',
    name: 'Hint',
    short: 'Letter clue',
    help: 'Privately shows word count & first letters (e.g. H _ _ _  A _ _ _ _) on your phone only.',
    cost: 200,
    tier: 'low',
    group: 'boost',
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
  },
  {
    id: 'freeze',
    icon: '❄️',
    name: 'Freeze 3s',
    short: '3s buzz freeze',
    help: "Freezes an opponent's buzzer for 3 seconds the moment buzzers open.",
    cost: 250,
    tier: 'low',
    group: 'mischief',
    timingWager: 'Classic Mode only',
    timingClassic: 'Before anyone buzzes',
    classicOnly: true,
  },
  {
    id: 'valueShift',
    icon: '📊',
    name: 'Value Shift',
    short: '±50% value',
    help: 'Boost (+50%) or shrink (−50%) the current clue value (or table max bet in Wager Mode).',
    cost: 300,
    tier: 'low',
    group: 'boost',
    timingWager: 'Before clue reveals',
    timingClassic: 'Before anyone buzzes',
  },
  {
    id: 'mystery',
    icon: '🎁',
    name: 'Mystery Box',
    short: 'Weighted spin!',
    help: 'Weighted random draw: 45% Low, 35% Mid, 15% High/Top jackpot, 5% Double Drop (2 cards!).',
    cost: 350,
    tier: 'mystery',
    group: 'mystery',
    timingWager: 'Opens immediately',
    timingClassic: 'Opens immediately',
  },
  {
    id: 'shield',
    icon: '🛡️',
    name: 'Shield',
    short: '$0 if wrong',
    help: 'Emergency save — lose $0 if your answer is wrong on this clue.',
    cost: 400,
    tier: 'mid',
    group: 'boost',
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
  },
  {
    id: 'swap',
    icon: '🔄',
    name: 'Swap Clue',
    short: 'New question',
    help: 'Vetoes the open clue and deals a brand-new unplayed clue of the same category & difficulty.',
    cost: 450,
    tier: 'mid',
    group: 'boost',
    timingWager: 'After clue reveals',
    timingClassic: 'Before anyone buzzes',
  },
  {
    id: 'halve',
    icon: '✂️',
    name: 'Halve',
    short: 'Cut bet ½',
    help: "Slices an opponent's locked wager (or Classic payout) in half on this clue.",
    cost: 450,
    tier: 'mid',
    group: 'mischief',
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
  },
  {
    id: 'trapFreeze',
    icon: '🪤',
    name: 'Freeze Trap',
    short: 'Trap: sit out',
    help: 'Secretly trap an unplayed tile (overrides any existing trap or hidden space). First rival who picks it is frozen out for that clue!',
    cost: 500,
    tier: 'mid',
    group: 'board',
    timingWager: 'On board screen',
    timingClassic: 'On board screen',
  },
  {
    id: 'double',
    icon: '🔥',
    name: '2× Double',
    short: 'Double win',
    help: 'Doubles your payout if you get it right (normal risk if you miss).',
    cost: 600,
    tier: 'high',
    group: 'boost',
    timingWager: 'Before clue reveals',
    timingClassic: 'Before anyone buzzes',
  },
  {
    id: 'hijack',
    icon: '🔀',
    name: 'Hijack Pick',
    short: 'Steal pick',
    help: 'Override whoever is picking and immediately open any unplayed square you choose!',
    cost: 700,
    tier: 'high',
    group: 'board',
    timingWager: 'On board screen',
    timingClassic: 'On board screen',
  },
  {
    id: 'trapSteal',
    icon: '🏴‍☠️',
    name: 'Steal 25% Trap',
    short: 'Trap: steal 25%',
    help: 'Secretly trap an unplayed tile (overrides any existing trap or hidden space). First rival who picks it hands over 25% of their score to you!',
    cost: 750,
    tier: 'high',
    group: 'board',
    timingWager: 'On board screen',
    timingClassic: 'On board screen',
  },
  {
    id: 'skip',
    icon: '🧊',
    name: 'Sit Out',
    short: 'Freeze rival',
    help: "Force an opponent to sit out this entire clue. Can't hit the same player twice in a row.",
    cost: 800,
    tier: 'top',
    group: 'mischief',
    timingWager: 'Before clue reveals',
    timingClassic: 'Before anyone buzzes',
  },
  {
    id: 'trapHalve',
    icon: '💥',
    name: 'Lose 50% Trap',
    short: 'Trap: wipe 50%',
    help: 'Secretly trap an unplayed tile (overrides any existing trap or hidden space). First rival who picks it loses 50% of their entire score!',
    cost: 950,
    tier: 'top',
    group: 'board',
    timingWager: 'On board screen',
    timingClassic: 'On board screen',
  },
]

export const SHOP_BY_ID: Record<ShopItemId, ShopItem> = Object.fromEntries(
  SHOP_CATALOG.map((item) => [item.id, item]),
) as Record<ShopItemId, ShopItem>

export const shopItemsForMode = (mode: GameMode): ShopItem[] =>
  SHOP_CATALOG.filter((item) => !(mode === 'wager' && item.classicOnly))

export const emptyPowers = (): PowerInventory => ({
  hint: 0,
  freeze: 0,
  valueShift: 0,
  shield: 0,
  swap: 0,
  halve: 0,
  double: 0,
  trapFreeze: 0,
  trapSteal: 0,
  trapHalve: 0,
  hijack: 0,
  skip: 0,
})

export const totalHandCount = (inv?: Partial<PowerInventory>): number =>
  ALL_POWER_KINDS.reduce((sum, k) => sum + Math.max(0, inv?.[k] ?? 0), 0)

export const startingCoins = (junior?: boolean): number =>
  junior ? JUNIOR_STARTING_COINS : STARTING_COINS

/**
 * Weighted Mystery Box draw:
 * - 45% Low tier
 * - 35% Mid tier
 * - 15% High / Top jackpot
 * -  5% Double Drop (1 Low + 1 Mid/High card!)
 */
export const drawMysteryCards = (mode: GameMode, rng = Math.random): PowerUpKind[] => {
  const low: PowerUpKind[] = mode === 'wager' ? ['hint', 'valueShift'] : ['hint', 'freeze', 'valueShift']
  const mid: PowerUpKind[] = ['shield', 'swap', 'halve', 'trapFreeze']
  const high: PowerUpKind[] = ['double', 'hijack', 'trapSteal', 'skip', 'trapHalve']
  const pick = (arr: PowerUpKind[]) => arr[Math.floor(rng() * arr.length)]!

  const r = rng()
  if (r < 0.45) return [pick(low)]
  if (r < 0.80) return [pick(mid)]
  if (r < 0.95) return [pick(high)]
  return [pick(low), pick(rng() < 0.6 ? mid : high)]
}
