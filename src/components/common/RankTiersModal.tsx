import { CheckCircle2, Sparkles, Trophy } from 'lucide-react'
import { Modal } from '../ui/Modal'
import {
  RANK_TIERS,
  formatTierLevelRange,
  formatTierXpRange,
  formatXP,
  getXpRankProgress,
} from '../../lib/xpRanks'

interface RankTiersModalProps {
  open: boolean
  onClose: () => void
  currentXp: number
  isAdmin?: boolean
}

export function RankTiersModal({
  open,
  onClose,
  currentXp,
  isAdmin = false,
}: RankTiersModalProps) {
  const progress = getXpRankProgress(currentXp)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="🏅 Patentes & Níveis AuraUP"
      maxWidth="560px"
      closeOnBackdropClick
    >
      <div className="space-y-4">
        {/* Resumo do progresso atual do aluno */}
        {!isAdmin && (
          <div className={`p-4 rounded-2xl border shadow-2xs space-y-2.5 ${progress.tier.cardAccentClass}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-heading font-extrabold px-2.5 py-1 rounded-full border ${progress.tier.badgeClass}`}>
                  <span>{progress.tier.emoji}</span>
                  <span>{progress.tier.name}</span>
                </span>
                <span className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200">
                  Nível {progress.level}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-heading font-extrabold text-[#1769D5] dark:text-sky-300">
                <Sparkles size={13} className="text-[#FF9800] fill-[#FF9800]" />
                {formatXP(progress.xp)} XP
              </span>
            </div>

            {progress.nextTier ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#55708F] dark:text-slate-300">
                  <span>Rumo a {progress.nextTier.emoji} {progress.nextTier.name}</span>
                  <span className="font-heading font-extrabold text-[#FF9800]">
                    Faltam {formatXP(progress.xpToNextTier)} XP
                  </span>
                </div>
                <div className="w-full h-2.5 bg-white/80 dark:bg-slate-700/80 rounded-full overflow-hidden p-0.5 border border-slate-200/80 dark:border-slate-600">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(4, progress.progressToNextTier)}%`,
                      background: progress.tier.progressGradient,
                    }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs font-semibold text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                <Trophy size={14} className="text-amber-500 shrink-0" />
                Você alcançou a patente máxima da escola! Continue subindo de nível infinito.
              </p>
            )}
          </div>
        )}

        <p className="text-xs text-[#55708F] dark:text-slate-400 leading-relaxed">
          Conforme você acumula XP estudando seus cards e missões diárias, seu <strong className="text-[#15345B] dark:text-slate-200">Nível</strong> e sua <strong className="text-[#15345B] dark:text-slate-200">Patente</strong> evoluem automaticamente e aparecem para toda a escola no Ranking.
        </p>

        {/* Lista das 6 patentes */}
        <div className="space-y-2.5">
          {RANK_TIERS.map((tier) => {
            const isCurrent = !isAdmin && progress.tier.id === tier.id
            const isUnlocked = !isAdmin && progress.xp >= tier.minXp

            return (
              <div
                key={tier.id}
                className={`p-3 sm:p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                  isCurrent
                    ? `${tier.cardAccentClass} ring-2 ring-[#1769D5]/25 dark:ring-sky-400/25 shadow-xs`
                    : 'bg-white dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 shadow-2xs ${tier.avatarBorderClass} ${tier.avatarBgClass}`}
                  >
                    {tier.emoji}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-heading font-extrabold text-sm text-[#15345B] dark:text-white">
                        {tier.name}
                      </span>
                      <span className="text-[10px] font-heading font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                        {formatTierLevelRange(tier)}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-heading font-extrabold px-1.5 py-0.5 rounded-md bg-[#1769D5] text-white">
                          Sua patente
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#55708F] dark:text-slate-400 truncate mt-0.5">
                      {tier.description}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                  <span className={`inline-flex items-center gap-1 text-[11px] font-heading font-extrabold px-2 py-0.5 rounded-lg border ${tier.badgeClass}`}>
                    {formatTierXpRange(tier)}
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold flex items-center gap-1">
                    {isUnlocked && !isCurrent && (
                      <CheckCircle2 size={11} className="text-[#32C875]" />
                    )}
                    {formatXP(tier.xpPerLevel)} XP / nível
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}
