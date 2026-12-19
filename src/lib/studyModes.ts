import { getStudyDayKey } from './sm2'
import type { Review } from '../types'

export type StudyMode =
  | 'mission-complete'
  | 'mission-mixed'
  | 'total-review'
  | 'free-deck'

export const CHECKPOINT_BATCH_SIZE = 20

// Pontuação uniforme por card (Revisão Total e Modo Livre):
// Difícil (1), Bom (2) e Fácil (3) pontuam igualmente; apenas Não Lembrei (0) = 0 XP.
export const CARD_REWARD_XP = 5
export const CARD_REWARD_COINS = 1

export const MISSION_COMPLETE_CONFIG = {
  routeId: 'mission-complete',
  title: 'Missão Completa Diária',
  shortTitle: 'Missão Completa',
  maxPerDeck: 20,
  rewardXPPerDeck: 120,
  rewardCoinsPerDeck: 15,
} as const

export const MISSION_MIXED_CONFIG = {
  routeId: 'mission-mixed',
  title: 'Missão Express (Misturada)',
  shortTitle: 'Missão Express',
  targetCards: 20,
  rewardXP: 80,
  rewardCoins: 10,
} as const

export function resolveStudyMode(routeId?: string): StudyMode {
  if (routeId === 'mission-complete') return 'mission-complete'
  if (routeId === 'mission-mixed') return 'mission-mixed'
  if (routeId === 'all' || routeId === 'total-review') return 'total-review'
  return 'free-deck'
}

export function isMissionMode(mode: StudyMode): boolean {
  return mode === 'mission-complete' || mode === 'mission-mixed'
}

/**
 * Seleção e rotação inteligente de cards respeitando SM-2:
 *
 * 1. VENCIDOS (já revisados e com due_date <= hoje):
 *    Ordenados por atraso (due_date mais antiga), dificuldade (menor ease_factor)
 *    e revisão mais antiga (last_reviewed). Garante que Difícil / Não Lembrei
 *    voltem no dia seguinte enquanto Fácil sai da fila por vários dias.
 *
 * 2. NOVOS (ainda sem registro em reviews):
 *    Mantêm ordem natural do baralho. Quando limit está definido (ex: 20),
 *    reserva até `minNewQuota` (padrão 5) vagas para cards novos se existirem,
 *    impedindo que cards novos fiquem esquecidos atrás de um acúmulo de vencidos.
 *
 * 3. FUTUROS / JÁ EM DIA (due_date > hoje):
 *    Só entram se Vencidos + Novos não preencherem o limite (ou para estudo contínuo).
 *    Ordenados pelo `last_reviewed` MAIS ANTIGO primeiro (rotação garantida:
 *    nunca repete sempre os mesmos cards!).
 */
export function selectSmartCardIds(
  cardIdsInOrder: string[],
  reviewMap: Map<string, Partial<Review>>,
  options?: {
    limit?: number
    minNewQuota?: number
  }
): string[] {
  const today = getStudyDayKey()
  const limit = options?.limit
  const minNewQuota = options?.minNewQuota ?? 5

  const dueReviewed: Array<{ id: string; dueDate: string; ease: number; lastReviewed: string }> = []
  const neverStudied: string[] = []
  const futureReviewed: Array<{ id: string; lastReviewed: string; dueDate: string; ease: number }> = []

  for (const id of cardIdsInOrder) {
    const rev = reviewMap.get(id)
    if (!rev) {
      neverStudied.push(id)
      continue
    }

    const dueDate = rev.due_date || today
    const ease = typeof rev.ease_factor === 'number' ? rev.ease_factor : 2.5
    const lastReviewed = rev.last_reviewed || ''

    if (dueDate <= today) {
      dueReviewed.push({ id, dueDate, ease, lastReviewed })
    } else {
      futureReviewed.push({ id, lastReviewed, dueDate, ease })
    }
  }

  // Prioridade 1: Mais atrasado -> Mais difícil (ease menor) -> Revisado há mais tempo
  dueReviewed.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate)
    if (a.ease !== b.ease) return a.ease - b.ease
    return a.lastReviewed.localeCompare(b.lastReviewed)
  })

  // Prioridade 3: Revisado há mais tempo (rotação justa!) -> Mais perto de vencer -> Mais difícil
  futureReviewed.sort((a, b) => {
    if (a.lastReviewed !== b.lastReviewed) return a.lastReviewed.localeCompare(b.lastReviewed)
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate)
    return a.ease - b.ease
  })

  if (!limit || limit >= cardIdsInOrder.length) {
    // Sem limite fixo (Revisão Total / Modo Livre):
    // Intercala os novos após os vencidos prioritários e, por fim, os futuros em rotação
    return [
      ...dueReviewed.map(x => x.id),
      ...neverStudied,
      ...futureReviewed.map(x => x.id),
    ]
  }

  // Com limite (ex: 20 cards por baralho na Missão Completa):
  // Garante espaço para vencidos urgentes + reserva cota para novos não ficarem esquecidos
  const reservedNew = Math.min(neverStudied.length, minNewQuota, limit)
  const maxDueSlots = Math.max(0, limit - reservedNew)

  const pickedDue = dueReviewed.slice(0, maxDueSlots).map(x => x.id)
  const remainingAfterDue = limit - pickedDue.length

  const pickedNew = neverStudied.slice(0, remainingAfterDue)
  const remainingAfterNew = limit - pickedDue.length - pickedNew.length

  // Se ainda sobrar vaga e houver mais vencidos que ficaram além da cota inicial, puxa-os antes dos futuros
  const extraDue =
    remainingAfterNew > 0
      ? dueReviewed.slice(pickedDue.length, pickedDue.length + remainingAfterNew).map(x => x.id)
      : []
  const remainingAfterExtraDue = remainingAfterNew - extraDue.length

  // Por fim, se ainda faltar para completar o limite, puxa os futuros em ordem de rotação (mais antigos)
  const pickedFuture =
    remainingAfterExtraDue > 0
      ? futureReviewed.slice(0, remainingAfterExtraDue).map(x => x.id)
      : []

  return [...pickedDue, ...extraDue, ...pickedNew, ...pickedFuture]
}

export interface DailyMissionStatus {
  completeDone: boolean
  mixedDone: boolean
  completedDeckIds: string[]
  completedMode: 'mission-complete' | 'mission-mixed' | null
  anyDone: boolean
  expressBlocked: boolean
  completeBlocked: boolean
}

function getStorageKey(userId: string): string {
  return `auraup_daily_missions_${userId}_${getStudyDayKey()}`
}

export function getDailyMissionStatus(userId?: string): DailyMissionStatus {
  const empty: DailyMissionStatus = {
    completeDone: false,
    mixedDone: false,
    completedDeckIds: [],
    completedMode: null,
    anyDone: false,
    expressBlocked: false,
    completeBlocked: false,
  }
  if (!userId) return empty
  try {
    const raw = localStorage.getItem(getStorageKey(userId))
    if (!raw) return empty
    const parsed = JSON.parse(raw)
    const completeDone = Boolean(parsed.completeDone)
    const mixedDone = Boolean(parsed.mixedDone)
    const completedDeckIds: string[] = Array.isArray(parsed.completedDeckIds)
      ? parsed.completedDeckIds
      : []
    const hasCompleteProgress = completeDone || completedDeckIds.length > 0
    const completedMode: 'mission-complete' | 'mission-mixed' | null =
      parsed.completedMode ||
      (hasCompleteProgress ? 'mission-complete' : mixedDone ? 'mission-mixed' : null)

    return {
      completeDone,
      mixedDone,
      completedDeckIds,
      completedMode,
      anyDone: completeDone || mixedDone,
      // Se já concluiu ao menos 1 baralho da Completa OU já fez a Express, Express fica bloqueada hoje
      expressBlocked: mixedDone || hasCompleteProgress,
      // Se já fez a Express OU concluiu 100% da Completa, Completa fica bloqueada hoje
      completeBlocked: mixedDone || completeDone,
    }
  } catch {
    return empty
  }
}

export function markDailyMissionCompleted(
  userId: string,
  mode: 'mission-complete' | 'mission-mixed'
): DailyMissionStatus {
  const current = getDailyMissionStatus(userId)
  const completeDone = current.completeDone || mode === 'mission-complete'
  const mixedDone = current.mixedDone || mode === 'mission-mixed'
  const next = {
    completeDone,
    mixedDone,
    completedDeckIds: current.completedDeckIds,
    completedMode: current.completedMode || mode,
  }
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(next))
    window.dispatchEvent(new CustomEvent('auraup_missions_updated'))
  } catch {
    // ignore storage errors
  }
  return getDailyMissionStatus(userId)
}

export function markMissionCompleteDeckDone(
  userId: string,
  deckId: string,
  allDecksFinished: boolean
): DailyMissionStatus {
  const current = getDailyMissionStatus(userId)
  const nextDeckIds = Array.from(new Set([...current.completedDeckIds, deckId]))
  const next = {
    completeDone: current.completeDone || allDecksFinished,
    mixedDone: current.mixedDone,
    completedDeckIds: nextDeckIds,
    completedMode: current.completedMode || 'mission-complete',
  }
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(next))
    window.dispatchEvent(new CustomEvent('auraup_missions_updated'))
  } catch {
    // ignore storage errors
  }
  return getDailyMissionStatus(userId)
}
