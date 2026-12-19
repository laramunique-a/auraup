import { getStudyDayKey } from './sm2'

export type StudyMode =
  | 'mission-complete'
  | 'mission-mixed'
  | 'total-review'
  | 'free-deck'

export const CHECKPOINT_BATCH_SIZE = 20

export const MISSION_COMPLETE_CONFIG = {
  routeId: 'mission-complete',
  title: 'Missão Completa Diária',
  shortTitle: 'Missão Completa',
  maxPerDeck: 20,
  rewardXP: 250,
  rewardCoins: 40,
} as const

export const MISSION_MIXED_CONFIG = {
  routeId: 'mission-mixed',
  title: 'Missão Express (Misturada)',
  shortTitle: 'Missão Express',
  targetCards: 20,
  rewardXP: 80,
  rewardCoins: 12,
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

export interface DailyMissionStatus {
  completeDone: boolean
  mixedDone: boolean
}

function getStorageKey(userId: string): string {
  return `auraup_daily_missions_${userId}_${getStudyDayKey()}`
}

export function getDailyMissionStatus(userId?: string): DailyMissionStatus {
  if (!userId) return { completeDone: false, mixedDone: false }
  try {
    const raw = localStorage.getItem(getStorageKey(userId))
    if (!raw) return { completeDone: false, mixedDone: false }
    const parsed = JSON.parse(raw)
    return {
      completeDone: Boolean(parsed.completeDone),
      mixedDone: Boolean(parsed.mixedDone),
    }
  } catch {
    return { completeDone: false, mixedDone: false }
  }
}

export function markDailyMissionCompleted(
  userId: string,
  mode: 'mission-complete' | 'mission-mixed'
): DailyMissionStatus {
  const current = getDailyMissionStatus(userId)
  const next: DailyMissionStatus = {
    completeDone: current.completeDone || mode === 'mission-complete',
    mixedDone: current.mixedDone || mode === 'mission-mixed',
  }
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(next))
    window.dispatchEvent(new CustomEvent('auraup_missions_updated'))
  } catch {
    // ignore storage errors
  }
  return next
}
