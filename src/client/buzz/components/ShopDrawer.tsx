import type { ClientMsg } from '../../../shared/protocol.js'
import {
  ALL_POWER_KINDS,
  MAX_HAND_SIZE,
  SHOP_BY_ID,
  shopItemsForMode,
  totalHandCount,
  type ShopItem,
  type ShopTier,
} from '../../../shared/shop.js'
import type { GameMode, Player, PowerUpKind } from '../../../shared/types.js'

const TIER_LABEL: Record<ShopTier, string> = {
  low: 'Low',
  mystery: 'Mystery Box',
  mid: 'Mid',
  high: 'High',
  top: 'Top',
}

export function ShopDrawer({
  me,
  gameMode,
  mysteryReveal,
  onDismissMystery,
  onPlaySound,
  onClose,
  send,
}: {
  me: Player
  gameMode: GameMode
  mysteryReveal: { id: string; cards: PowerUpKind[] } | null
  onDismissMystery: () => void
  onPlaySound: () => void
  onClose: () => void
  send: (m: ClientMsg) => void
}) {
  const coins = me.coins ?? 0
  const inv = me.powerUps
  const handCount = totalHandCount(inv)
  const handFull = handCount >= MAX_HAND_SIZE
  const items = shopItemsForMode(gameMode)
  const heldKinds = ALL_POWER_KINDS.filter((k) => (inv?.[k] ?? 0) > 0)

  const handleBuy = (item: ShopItem) => {
    if (coins < item.cost || handFull) return
    onPlaySound()
    send({ t: 'shop:buy', playerId: me.id, itemId: item.id })
  }

  const mysteryText = (() => {
    if (!mysteryReveal || mysteryReveal.cards.length === 0) return null
    const labels = mysteryReveal.cards.map((k) => {
      const meta = SHOP_BY_ID[k]
      return `${meta.icon} ${meta.name}`
    })
    if (labels.length >= 2) {
      return `💥 DOUBLE DROP! ${labels.join(' + ')}!`
    }
    return `🎉 Mystery Box revealed: ${labels[0]}!`
  })()

  return (
    <div
      className="buzz-modal-backdrop shop-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Power-Up Shop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="buzz-modal shop-drawer">
        <div className="buzz-modal-head shop-head">
          <div className="buzz-modal-title-wrap">
            <h2 className="buzz-modal-title">🛒 Power-Up Shop</h2>
            <div className="shop-wallet-row">
              <span className="coin-pill lg">🪙 {coins}</span>
              <span className={`hand-pill lg${handFull ? ' full' : ''}`}>
                🃏 Hand {handCount}/{MAX_HAND_SIZE}
              </span>
              {handFull && <span className="hand-full-tag">Hand Full ({MAX_HAND_SIZE}/{MAX_HAND_SIZE})</span>}
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="Close shop"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="shop-body">
          <div className="my-hand-box">
            <div className="my-hand-label">My Hand ({handCount}/{MAX_HAND_SIZE})</div>
            {heldKinds.length > 0 ? (
              <div className="hand-pills">
                {heldKinds.map((k) => {
                  const meta = SHOP_BY_ID[k]
                  const count = inv?.[k] ?? 0
                  return (
                    <span key={k} className={`held-pill ${meta.group}`}>
                      {meta.icon} {meta.name}
                      {count > 1 ? ` ×${count}` : ''}
                    </span>
                  )
                })}
              </div>
            ) : (
              <div className="my-hand-empty">No cards yet — spend 🪙 Brawl Coins below!</div>
            )}
          </div>

          {mysteryText && (
            <div className="mystery-reveal-banner" role="status" aria-live="polite">
              <span className="mystery-reveal-text">{mysteryText}</span>
              <button
                type="button"
                className="mystery-dismiss"
                aria-label="Dismiss reveal"
                onClick={onDismissMystery}
              >
                ✕
              </button>
            </div>
          )}

          <div className="shop-list">
            {items.map((item) => {
              const isMystery = item.id === 'mystery'
              const owned = isMystery ? 0 : (inv?.[item.id as PowerUpKind] ?? 0)
              const canAfford = coins >= item.cost
              const disabled = !canAfford || handFull
              const timing = gameMode === 'wager' ? item.timingWager : item.timingClassic

              return (
                <div
                  key={item.id}
                  className={`shop-card tier-${item.tier} group-${item.group}${isMystery ? ' mystery-featured' : ''}`}
                >
                  <div className="shop-card-info">
                    <div className="shop-card-top">
                      <span className="shop-card-name">
                        {item.icon} {item.name}
                      </span>
                      <span className={`tier-badge tier-${item.tier}`}>
                        {TIER_LABEL[item.tier]}
                      </span>
                      {!isMystery && owned > 0 && (
                        <span className="owned-badge">×{owned}</span>
                      )}
                    </div>
                    <p className="shop-card-desc">{item.help}</p>
                    {isMystery && (
                      <div className="mystery-odds">
                        45% Low · 35% Mid · 15% Jackpot · 5% 2× Drop!
                      </div>
                    )}
                    <div className="shop-card-timing">⏱ {timing}</div>
                  </div>

                  <button
                    type="button"
                    className={`shop-buy-btn${isMystery ? ' mystery' : ''}`}
                    disabled={disabled}
                    onClick={() => handleBuy(item)}
                  >
                    <span className="buy-price">🪙 {item.cost}</span>
                    <span className="buy-verb">{handFull ? 'Full' : 'Buy'}</span>
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
