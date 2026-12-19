export type RankTierId = 'bronze' | 'prata' | 'ouro' | 'platina' | 'diamante' | 'lendario'

export interface RankTierDefinition {
  id: RankTierId
  name: string
  shortName: string
  emoji: string
  minXp: number
  /** Limite exclusivo para a próxima patente (null = patente máxima) */
  maxXp: number | null
  minLevel: number
  /** Nível máximo dentro da patente (null = infinito) */
  maxLevel: number | null
  xpPerLevel: number
  description: string
  /** Classes Tailwind para selo/badge ao lado do nome */
  badgeClass: string
  /** Classes Tailwind para a borda e destaque do avatar */
  avatarBorderClass: string
  /** Fundo suave para o avatar */
  avatarBgClass: string
  /** Gradiente CSS para barras de progresso */
  progressGradient: string
  /** Classes para cartão/destaque no modal e perfil */
  cardAccentClass: string
}

export interface XpRankProgress {
  xp: number
  level: number
  tier: RankTierDefinition
  nextTier: RankTierDefinition | null
  /** XP acumulado dentro do nível atual */
  currentLevelXp: number
  /** Total de XP necessário para completar o nível atual */
  levelSpanXp: number
  /** XP restante para o próximo nível */
  xpForNextLevel: number
  /** Progresso percentual (0–100) dentro do nível atual */
  progressToNextLevel: number
  /** XP restante para a próxima patente (0 se já estiver na patente máxima) */
  xpToNextTier: number
  /** Progresso percentual (0–100) dentro da patente atual rumo à próxima */
  progressToNextTier: number
}

export const RANK_TIERS: RankTierDefinition[] = [
  {
    id: 'bronze',
    name: 'Bronze',
    shortName: 'Bronze',
    emoji: '🥉',
    minXp: 0,
    maxXp: 2000,
    minLevel: 1,
    maxLevel: 8,
    xpPerLevel: 250,
    description: 'Primeiros passos na jornada AuraUP',
    badgeClass:
      'bg-orange-50 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 border-orange-300/80 dark:border-orange-700/80',
    avatarBorderClass:
      'border-2 border-[#CD7F32] dark:border-orange-500 ring-2 ring-[#CD7F32]/20',
    avatarBgClass: 'bg-orange-50/70 dark:bg-orange-950/40',
    progressGradient: 'linear-gradient(135deg, #E39B57 0%, #B86522 100%)',
    cardAccentClass:
      'border-orange-200 dark:border-orange-800/70 bg-gradient-to-br from-orange-50/70 to-white dark:from-orange-950/25 dark:to-slate-800',
  },
  {
    id: 'prata',
    name: 'Prata',
    shortName: 'Prata',
    emoji: '🥈',
    minXp: 2000,
    maxXp: 8000,
    minLevel: 9,
    maxLevel: 16,
    xpPerLevel: 750,
    description: 'Ritmo consistente de estudos',
    badgeClass:
      'bg-slate-100 dark:bg-slate-700/70 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-500',
    avatarBorderClass:
      'border-2 border-slate-400 dark:border-slate-400 ring-2 ring-slate-400/25',
    avatarBgClass: 'bg-slate-100/80 dark:bg-slate-700/70',
    progressGradient: 'linear-gradient(135deg, #94A3B8 0%, #64748B 100%)',
    cardAccentClass:
      'border-slate-300/80 dark:border-slate-600 bg-gradient-to-br from-slate-50 to-white dark:from-slate-800 dark:to-slate-800/80',
  },
  {
    id: 'ouro',
    name: 'Ouro',
    shortName: 'Ouro',
    emoji: '🥇',
    minXp: 8000,
    maxXp: 22000,
    minLevel: 17,
    maxLevel: 24,
    xpPerLevel: 1750,
    description: 'Domínio sólido e dedicação diária',
    badgeClass:
      'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700',
    avatarBorderClass:
      'border-2 border-amber-400 dark:border-amber-400 ring-2 ring-amber-400/30',
    avatarBgClass: 'bg-amber-50/80 dark:bg-amber-950/40',
    progressGradient: 'linear-gradient(135deg, #FFB52E 0%, #F59E0B 100%)',
    cardAccentClass:
      'border-amber-300/80 dark:border-amber-700/80 bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/30 dark:to-slate-800',
  },
  {
    id: 'platina',
    name: 'Platina',
    shortName: 'Platina',
    emoji: '💠',
    minXp: 22000,
    maxXp: 50000,
    minLevel: 25,
    maxLevel: 32,
    xpPerLevel: 3500,
    description: 'Alto desempenho e vocabulário afiado',
    badgeClass:
      'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-300 border-cyan-300 dark:border-cyan-700',
    avatarBorderClass:
      'border-2 border-cyan-400 dark:border-cyan-400 ring-2 ring-cyan-400/30',
    avatarBgClass: 'bg-cyan-50/80 dark:bg-cyan-950/40',
    progressGradient: 'linear-gradient(135deg, #22D3EE 0%, #0891B2 100%)',
    cardAccentClass:
      'border-cyan-300/80 dark:border-cyan-700/80 bg-gradient-to-br from-cyan-50/80 to-white dark:from-cyan-950/30 dark:to-slate-800',
  },
  {
    id: 'diamante',
    name: 'Diamante',
    shortName: 'Diamante',
    emoji: '💎',
    minXp: 50000,
    maxXp: 100000,
    minLevel: 33,
    maxLevel: 40,
    xpPerLevel: 6250,
    description: 'Elite dos estudantes da escola',
    badgeClass:
      'bg-[#E7F2FF] dark:bg-blue-950/60 text-[#103B8F] dark:text-sky-300 border-[#55A8FF] dark:border-blue-600',
    avatarBorderClass:
      'border-2 border-[#1769D5] dark:border-[#55A8FF] ring-2 ring-[#55A8FF]/35',
    avatarBgClass: 'bg-[#E7F2FF] dark:bg-blue-950/50',
    progressGradient: 'linear-gradient(135deg, #55A8FF 0%, #1769D5 100%)',
    cardAccentClass:
      'border-[#55A8FF]/60 dark:border-blue-700 bg-gradient-to-br from-[#F2F8FF] to-white dark:from-blue-950/35 dark:to-slate-800',
  },
  {
    id: 'lendario',
    name: 'Lendário Aura',
    shortName: 'Lendário',
    emoji: '👑',
    minXp: 100000,
    maxXp: null,
    minLevel: 41,
    maxLevel: null,
    xpPerLevel: 10000,
    description: 'O topo absoluto da maestria em inglês',
    badgeClass:
      'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-violet-400 shadow-2xs',
    avatarBorderClass:
      'border-2 border-violet-500 dark:border-violet-400 ring-2 ring-amber-400/50',
    avatarBgClass:
      'bg-gradient-to-br from-violet-100 to-amber-50 dark:from-violet-950/60 dark:to-amber-950/40',
    progressGradient: 'linear-gradient(135deg, #8B5CF6 0%, #D946EF 50%, #FF9800 100%)',
    cardAccentClass:
      'border-violet-300 dark:border-violet-700 bg-gradient-to-br from-violet-50/80 via-fuchsia-50/40 to-amber-50/50 dark:from-violet-950/40 dark:to-slate-800',
  },
]

export function formatXP(xp: number): string {
  return Math.max(0, Math.floor(xp || 0)).toLocaleString('pt-BR')
}

export function getXpRankProgress(xp: number): XpRankProgress {
  const safeXP = Math.max(0, Math.floor(xp || 0))

  let tierIndex = 0
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (safeXP >= RANK_TIERS[i].minXp) {
      tierIndex = i
      break
    }
  }

  const tier = RANK_TIERS[tierIndex]
  const nextTier = tierIndex < RANK_TIERS.length - 1 ? RANK_TIERS[tierIndex + 1] : null

  const xpInsideTier = safeXP - tier.minXp
  const levelsCompletedInTier = Math.floor(xpInsideTier / tier.xpPerLevel)

  const level =
    tier.maxLevel !== null
      ? Math.min(tier.maxLevel, tier.minLevel + levelsCompletedInTier)
      : tier.minLevel + levelsCompletedInTier

  const currentLevelXp = xpInsideTier % tier.xpPerLevel
  const levelSpanXp = tier.xpPerLevel
  const xpForNextLevel = levelSpanXp - currentLevelXp
  const progressToNextLevel = Math.min(
    100,
    Math.max(0, Math.floor((currentLevelXp / levelSpanXp) * 100))
  )

  let xpToNextTier = 0
  let progressToNextTier = 100

  if (nextTier && tier.maxXp !== null) {
    const tierSpan = tier.maxXp - tier.minXp
    xpToNextTier = Math.max(0, nextTier.minXp - safeXP)
    progressToNextTier = Math.min(
      100,
      Math.max(0, Math.floor((xpInsideTier / tierSpan) * 100))
    )
  }

  return {
    xp: safeXP,
    level,
    tier,
    nextTier,
    currentLevelXp,
    levelSpanXp,
    xpForNextLevel,
    progressToNextLevel,
    xpToNextTier,
    progressToNextTier,
  }
}

export function formatTierXpRange(tier: RankTierDefinition): string {
  if (tier.maxXp === null) {
    return `${formatXP(tier.minXp)}+ XP`
  }
  return `${formatXP(tier.minXp)} – ${formatXP(tier.maxXp - 1)} XP`
}

export function formatTierLevelRange(tier: RankTierDefinition): string {
  if (tier.maxLevel === null) {
    return `Nv. ${tier.minLevel}+`
  }
  return `Nv. ${tier.minLevel}–${tier.maxLevel}`
}
