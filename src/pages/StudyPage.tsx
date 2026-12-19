import { useParams, useNavigate } from 'react-router-dom'
import { useEffect, useState, useRef } from 'react'
import { useStudySession } from '../hooks/useStudySession'
import { useDecks } from '../hooks/useDecks'
import { useAuth } from '../contexts/AuthContext'
import { useEconomy } from '../contexts/EconomyContext'
import { profileService } from '../services/profile.service'
import { reviewService } from '../services/review.service'
import { useSpeech } from '../hooks/useSpeech'
import { FlashCard } from '../components/study/FlashCard'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import {
  ArrowLeft, Home, Clock, Target, BookOpen, Trophy, Zap, Flame,
  Sparkles, Coins, BarChart3, AlertTriangle
} from 'lucide-react'
import type { Rating } from '../types'
import {
  CHECKPOINT_BATCH_SIZE,
  CARD_REWARD_XP,
  CARD_REWARD_COINS,
  MISSION_COMPLETE_CONFIG,
  MISSION_MIXED_CONFIG,
  isMissionMode,
  getDailyMissionStatus,
  markDailyMissionCompleted,
  markMissionCompleteDeckDone,
} from '../lib/studyModes'

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
}

function playRewardSound(rating: Rating) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    if (rating === 3) {
      osc.frequency.setValueAtTime(523.25, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.08)
      osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.16)
      gain.gain.setValueAtTime(0.15, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35)
      osc.start()
      osc.stop(ctx.currentTime + 0.35)
    } else if (rating === 2) {
      osc.frequency.setValueAtTime(440, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(587.33, ctx.currentTime + 0.12)
      gain.gain.setValueAtTime(0.12, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25)
      osc.start()
      osc.stop(ctx.currentTime + 0.25)
    } else if (rating === 1) {
      osc.frequency.setValueAtTime(392, ctx.currentTime)
      gain.gain.setValueAtTime(0.1, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2)
      osc.start()
      osc.stop(ctx.currentTime + 0.2)
    }
  } catch {
    // Ignore audio errors
  }
}

export function StudyPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { addReward: addEconomyReward, recordActivity } = useEconomy()
  const {
    mode,
    current,
    loading,
    sessionDone,
    finishedEarly,
    reviewed,
    total,
    remainingCount,
    missionDeckCount,
    submitRating,
    finishEarly,
    sessionStats,
  } = useStudySession(id!)
  const { decks, refreshStats, recordReviewLocally } = useDecks()
  const { stop } = useSpeech()

  const missionMode = isMissionMode(mode)
  const missionReward =
    mode === 'mission-complete'
      ? { xp: MISSION_COMPLETE_CONFIG.rewardXPPerDeck, coins: MISSION_COMPLETE_CONFIG.rewardCoinsPerDeck }
      : { xp: MISSION_MIXED_CONFIG.rewardXP, coins: MISSION_MIXED_CONFIG.rewardCoins }

  const [sessionXP, setSessionXP] = useState(0)
  const [sessionCoins, setSessionCoins] = useState(0)
  const [floatingXP, setFloatingXP] = useState<{ text: string; id: number } | null>(null)
  const [checkpointOpen, setCheckpointOpen] = useState(false)
  const [lastCheckpointCount, setLastCheckpointCount] = useState(0)
  const [missionDeckPopup, setMissionDeckPopup] = useState<{ deckName: string; decksDone: number } | null>(null)
  const [completedDecksInSession, setCompletedDecksInSession] = useState(0)
  const [exitMissionConfirmOpen, setExitMissionConfirmOpen] = useState(false)
  const [missionAlreadyClaimedToday, setMissionAlreadyClaimedToday] = useState(false)
  const [missionBlockedOnEntry, setMissionBlockedOnEntry] = useState(false)
  const missionRewardGrantedRef = useRef(false)

  // Checa bloqueio exclusivo das missões ao entrar na sessão
  useEffect(() => {
    missionRewardGrantedRef.current = false
    setSessionXP(0)
    setSessionCoins(0)
    setCheckpointOpen(false)
    setLastCheckpointCount(0)
    setMissionDeckPopup(null)
    setCompletedDecksInSession(0)
    setExitMissionConfirmOpen(false)

    if (user?.id && missionMode) {
      const status = getDailyMissionStatus(user.id)
      const isBlocked =
        mode === 'mission-complete' ? status.completeBlocked : status.expressBlocked
      setMissionAlreadyClaimedToday(isBlocked)
      setMissionBlockedOnEntry(isBlocked)
    } else {
      setMissionAlreadyClaimedToday(false)
      setMissionBlockedOnEntry(false)
    }
  }, [user?.id, mode, missionMode])

  // Abre pop-up de checkpoint a cada 20 cards em Revisão Total e Modo Livre (quando ainda há mais cards)
  useEffect(() => {
    if (
      !missionMode &&
      !sessionDone &&
      reviewed > 0 &&
      reviewed % CHECKPOINT_BATCH_SIZE === 0 &&
      remainingCount > 0 &&
      reviewed !== lastCheckpointCount
    ) {
      setLastCheckpointCount(reviewed)
      setCheckpointOpen(true)
    }
  }, [missionMode, sessionDone, reviewed, remainingCount, lastCheckpointCount])

  // Ao finalizar sessão: atualiza stats/streak e credita recompensa única das Missões (se 100% concluída)
  useEffect(() => {
    if (sessionDone && user) {
      refreshStats()
      recordActivity()
      reviewService.logActivity(user.id, 1)
      profileService.updateStreak(user.id)

      // Missão Express entrega recompensa única ao concluir todos os 20 cards
      // (Missão Completa já premia a cada baralho concluído em handleRating!)
      if (
        mode === 'mission-mixed' &&
        !finishedEarly &&
        total > 0 &&
        reviewed >= total &&
        !missionRewardGrantedRef.current
      ) {
        missionRewardGrantedRef.current = true
        const currentStatus = getDailyMissionStatus(user.id)

        if (!currentStatus.expressBlocked) {
          setSessionXP(MISSION_MIXED_CONFIG.rewardXP)
          setSessionCoins(MISSION_MIXED_CONFIG.rewardCoins)
          addEconomyReward(MISSION_MIXED_CONFIG.rewardXP, MISSION_MIXED_CONFIG.rewardCoins)
          profileService.addReward(user.id, MISSION_MIXED_CONFIG.rewardXP, MISSION_MIXED_CONFIG.rewardCoins)
          markDailyMissionCompleted(user.id, 'mission-mixed')
        } else {
          setMissionAlreadyClaimedToday(true)
        }
      }
    }
  }, [
    sessionDone,
    user,
    refreshStats,
    recordActivity,
    missionMode,
    finishedEarly,
    total,
    reviewed,
    mode,
    missionReward.xp,
    missionReward.coins,
    addEconomyReward,
  ])

  useEffect(() => {
    return () => {
      stop()
    }
  }, [stop])

  const handleRating = async (rating: Rating) => {
    if (checkpointOpen || missionDeckPopup) return
    stop()
    playRewardSound(rating)

    const currentCard = current
    if (currentCard && user) {
      recordReviewLocally(currentCard.deck_id, rating)
      reviewService.logActivity(user.id, 1)

      // Revisão Total e Modo Livre pontuam o MESMO XP para Difícil, Bom e Fácil (+5 XP / +1 moeda);
      // apenas Não Lembrei (0) não pontua (0 XP) e volta na fila.
      if (!missionMode) {
        const xp = rating >= 1 ? CARD_REWARD_XP : 0
        const coins = rating >= 1 ? CARD_REWARD_COINS : 0

        if (xp > 0 || coins > 0) {
          setSessionXP(prev => prev + xp)
          setSessionCoins(prev => prev + coins)
          addEconomyReward(xp, coins)
          profileService.addReward(user.id, xp, coins)

          setFloatingXP({ text: `+${xp} XP ⭐`, id: Date.now() })
          setTimeout(() => setFloatingXP(null), 900)
        }
      }
    }

    const res = await submitRating(rating)

    // Missão Completa Diária: valida e credita XP + moedas a cada baralho (até 20 cards) concluído!
    if (mode === 'mission-complete' && user && res.graduated && res.finishedDeckId) {
      const deckName = decks.find(d => d.id === res.finishedDeckId)?.name || 'Baralho'
      const xpGain = MISSION_COMPLETE_CONFIG.rewardXPPerDeck
      const coinsGain = MISSION_COMPLETE_CONFIG.rewardCoinsPerDeck

      setSessionXP(prev => prev + xpGain)
      setSessionCoins(prev => prev + coinsGain)
      addEconomyReward(xpGain, coinsGain)
      profileService.addReward(user.id, xpGain, coinsGain)
      markMissionCompleteDeckDone(user.id, res.finishedDeckId, Boolean(res.isLastCard))

      const nextDecksDone = completedDecksInSession + 1
      setCompletedDecksInSession(nextDecksDone)

      setFloatingXP({ text: `+${xpGain} XP 🏆`, id: Date.now() })
      setTimeout(() => setFloatingXP(null), 1100)

      if (!res.isLastCard) {
        setMissionDeckPopup({ deckName, decksDone: nextDecksDone })
      }
    }
  }

  const handleExitClick = () => {
    stop()
    if (missionMode && !sessionDone && total > 0 && reviewed < total && !missionAlreadyClaimedToday) {
      setExitMissionConfirmOpen(true)
      return
    }
    navigate('/')
  }

  // Informações do bloco atual (20 em 20 para Revisão Total / Modo Livre)
  const currentBatchIndex = Math.floor(reviewed / CHECKPOINT_BATCH_SIZE)
  const currentBatchStart = currentBatchIndex * CHECKPOINT_BATCH_SIZE
  const currentBatchTarget = missionMode
    ? total
    : Math.min(total, currentBatchStart + CHECKPOINT_BATCH_SIZE)
  const currentBatchSize = Math.max(1, currentBatchTarget - currentBatchStart)
  const currentBatchDone = missionMode ? reviewed : Math.max(0, reviewed - currentBatchStart)

  const progressPercent =
    total > 0
      ? Math.min(100, Math.max(currentBatchDone > 0 ? (currentBatchDone / currentBatchSize) * 100 : 4, 4))
      : 0

  const currentDeckName =
    mode === 'free-deck'
      ? decks.find(d => d.id === id)?.name || 'Modo Livre'
      : current?.deck_id
        ? decks.find(d => d.id === current.deck_id)?.name
        : undefined

  const modeBadge =
    mode === 'mission-complete'
      ? {
          icon: <Trophy size={13} className="shrink-0" />,
          label: 'Missão Completa',
          detail: `+${MISSION_COMPLETE_CONFIG.rewardXPPerDeck} XP por baralho concluído`,
          classes:
            'bg-gradient-to-r from-[#FFB52E]/20 to-[#FF9800]/20 text-amber-800 dark:text-amber-300 border-[#FF9800]/40',
        }
      : mode === 'mission-mixed'
        ? {
            icon: <Zap size={13} className="shrink-0" />,
            label: 'Missão Express',
            detail: missionAlreadyClaimedToday
              ? 'Recompensa diária já resgatada'
              : `+${MISSION_MIXED_CONFIG.rewardXP} XP ao concluir ${total} cards`,
            classes:
              'bg-[#E7F2FF] dark:bg-blue-950/60 text-[#1769D5] dark:text-[#55A8FF] border-[#55A8FF]/40',
          }
        : mode === 'total-review'
          ? {
              icon: <Flame size={13} className="shrink-0" />,
              label: 'Revisão Total',
              detail: `Bloco ${currentBatchIndex + 1} • +${CARD_REWARD_XP} XP/card`,
              classes:
                'bg-[#E7F2FF] dark:bg-blue-950/60 text-[#103B8F] dark:text-[#55A8FF] border-[#55A8FF]/40',
            }
          : {
              icon: <BookOpen size={13} className="shrink-0" />,
              label: currentDeckName || 'Modo Livre',
              detail: `Bloco ${currentBatchIndex + 1} • +${CARD_REWARD_XP} XP/card`,
              classes:
                'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300/60 dark:border-emerald-800',
            }

  if (missionMode && missionBlockedOnEntry) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-aura-bg p-4">
        <div className="card-3d p-6 sm:p-8 max-w-md w-full text-center space-y-4">
          <div
            className="w-16 h-16 mx-auto rounded-2xl text-white flex items-center justify-center text-3xl shadow-[0_4px_0_#1e8f52]"
            style={{ background: 'linear-gradient(135deg, #32C875 0%, #22A85E 100%)' }}
          >
            🏆
          </div>
          <div>
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-heading font-extrabold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 mb-2">
              Missão Diária Já Cumprida
            </span>
            <h2 className="text-xl sm:text-2xl font-heading font-extrabold text-[#15345B] dark:text-white">
              Você já concluiu sua missão de hoje!
            </h2>
            <p className="text-xs sm:text-sm text-[#55708F] dark:text-slate-300 mt-1.5 leading-relaxed">
              É possível realizar apenas <strong>1 missão principal por dia</strong> (Completa ou Express).
              Amanhã ambas estarão disponíveis novamente! Enquanto isso, você pode continuar pontuando na <strong>Revisão Total</strong> ou no <strong>Modo Livre</strong>.
            </p>
          </div>
          <div className="space-y-2.5 pt-2">
            <Button variant="orange" size="md" fullWidth onClick={() => navigate('/study/all')}>
              <Flame size={16} /> Ir para Revisão Total (+5 XP/card)
            </Button>
            <Button variant="secondary" size="md" fullWidth onClick={() => navigate('/')}>
              <Home size={16} /> Voltar ao Início
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-aura-bg">
        <div className="text-center card-3d p-8 max-w-sm">
          <div className="w-16 h-16 mx-auto mb-4 border-4 border-aura-blue/30 border-t-aura-blue rounded-full animate-spin" />
          <p className="font-heading font-black text-aura-text-primary text-lg">
            Preparando seus cards... ✨
          </p>
        </div>
      </div>
    )
  }

  // --------------------------------------------------------------------------
  // TELA DE CELEBRAÇÃO E MÉTRICAS DE CONCLUSÃO
  // --------------------------------------------------------------------------
  if (sessionDone) {
    const isEmptyMission = total === 0
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-aura-bg p-3.5 sm:p-6 py-6 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-[calc(env(safe-area-inset-top,0px)+16px)] relative overflow-y-auto">
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-10 left-1/4 text-3xl animate-bounce">🎉</div>
          <div className="absolute top-20 right-1/4 text-2xl animate-pulse">⭐</div>
          <div className="absolute top-1/3 left-10 text-3xl animate-float-smooth">✨</div>
          <div className="absolute bottom-20 right-10 text-4xl animate-bounce">🔥</div>
          <div className="absolute top-12 right-12 text-2xl">🎊</div>
        </div>

        <div className="card-3d p-5 sm:p-8 max-w-lg w-full text-center relative z-10 animate-pop-in space-y-4 sm:space-y-6 my-auto">
          <div className="w-20 h-20 sm:w-24 sm:h-24 aspect-square mx-auto bg-gradient-to-tr from-[#FF9800] to-[#FFB52E] rounded-3xl flex items-center justify-center text-4xl sm:text-5xl shadow-3d-orange animate-float-smooth border-2 border-white shrink-0">
            {isEmptyMission ? '📚' : '🏆'}
          </div>

          <div>
            <span className="badge-xp text-xs mb-1.5 inline-block">
              {isEmptyMission
                ? 'SEM CARDS PARA ESTUDAR'
                : mode === 'mission-complete'
                  ? 'MISSÃO COMPLETA CONCLUÍDA!'
                  : mode === 'mission-mixed'
                    ? 'MISSÃO EXPRESS CONCLUÍDA!'
                    : mode === 'total-review'
                      ? 'REVISÃO TOTAL FINALIZADA!'
                      : 'TREINO FINALIZADO!'}
            </span>
            <h2 className="text-2xl sm:text-4xl font-heading font-extrabold text-aura-text-primary tracking-tight">
              {isEmptyMission ? 'Adicione um baralho!' : 'Mandou Bem Demais! 🎉'}
            </h2>
            <p className="text-aura-text-secondary text-xs sm:text-sm font-bold mt-1">
              {isEmptyMission ? (
                'Você ainda não possui cards nos seus baralhos. Visite a Loja ou crie seu primeiro baralho!'
              ) : mode === 'mission-complete' ? (
                <>
                  Você concluiu <strong className="text-aura-blue font-extrabold">{completedDecksInSession}</strong>{' '}
                  {completedDecksInSession === 1 ? 'baralho' : 'baralhos'} ({reviewed} cards) na Missão Completa!
                  {finishedEarly && remainingCount > 0 && (
                    <span className="block text-[11px] font-semibold text-[#55708F] dark:text-slate-400 mt-1">
                      Você ainda pode voltar hoje para concluir os baralhos restantes e ganhar mais XP!
                    </span>
                  )}
                </>
              ) : (
                <>
                  Você estudou com sucesso <strong className="text-aura-blue font-extrabold">{reviewed} cards</strong> nesta rodada.
                </>
              )}
            </p>
            {missionMode && missionAlreadyClaimedToday && !isEmptyMission && (
              <p className="text-[11px] font-heading font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3 py-1.5 mt-2 inline-block">
                ✅ Treino extra concluído! A recompensa diária desta missão já havia sido resgatada hoje.
              </p>
            )}
          </div>

          {!isEmptyMission && (
            <>
              {/* Recompensas XP & Moedas */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="card-3d p-3 sm:p-4 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-slate-800 border border-amber-200 dark:border-amber-800/60 text-center">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 mx-auto rounded-xl sm:rounded-2xl bg-amber-100 dark:bg-amber-900/60 flex items-center justify-center text-lg sm:text-xl mb-1 shadow-sm">
                    ⭐
                  </div>
                  <div className="text-xl sm:text-2xl font-heading font-extrabold text-aura-orange">+{sessionXP} XP</div>
                  <div className="text-[10px] sm:text-[11px] font-heading font-bold uppercase text-aura-text-muted">Experiência</div>
                </div>

                <div className="card-3d p-3 sm:p-4 bg-gradient-to-br from-blue-50 to-sky-50 dark:from-blue-950/30 dark:to-slate-800 border border-blue-200 dark:border-blue-800/60 text-center">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 mx-auto rounded-xl sm:rounded-2xl bg-blue-100 dark:bg-blue-900/60 flex items-center justify-center text-lg sm:text-xl mb-1 shadow-sm">
                    🟡
                  </div>
                  <div className="text-xl sm:text-2xl font-heading font-extrabold text-aura-blue">+{sessionCoins}</div>
                  <div className="text-[10px] sm:text-[11px] font-heading font-bold uppercase text-aura-text-muted">Moedas Ganhas</div>
                </div>
              </div>

              {/* Estatísticas da Sessão */}
              <div className="card-3d p-3.5 sm:p-5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left space-y-3 sm:space-y-4">
                <div className="flex justify-between items-center text-xs font-heading font-bold uppercase tracking-wider text-aura-text-muted">
                  <span>📊 Métricas do Treino</span>
                  <span className="text-aura-green font-extrabold">Retenção: <strong>{sessionStats.accuracy}%</strong></span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:gap-3 text-xs font-bold">
                  <div className="flex items-center gap-2">
                    <Clock size={15} className="text-aura-blue shrink-0" />
                    <span className="truncate">Tempo: {formatDuration(sessionStats.durationSeconds)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Target size={15} className="text-aura-green shrink-0" />
                    <span className="truncate">Cards: <strong className="font-extrabold">{reviewed}</strong></span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5 sm:gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <div className="text-center p-1.5 sm:p-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                    <div className="font-black text-xs sm:text-sm">{sessionStats.ratingCounts[0]}</div>
                    <div className="text-[9px] sm:text-[10px] font-bold">Não Lembrei</div>
                  </div>
                  <div className="text-center p-1.5 sm:p-2 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300">
                    <div className="font-black text-xs sm:text-sm">{sessionStats.ratingCounts[1]}</div>
                    <div className="text-[9px] sm:text-[10px] font-bold">Difícil</div>
                  </div>
                  <div className="text-center p-1.5 sm:p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300">
                    <div className="font-black text-xs sm:text-sm">{sessionStats.ratingCounts[2]}</div>
                    <div className="text-[9px] sm:text-[10px] font-bold">Bom</div>
                  </div>
                  <div className="text-center p-1.5 sm:p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                    <div className="font-black text-xs sm:text-sm">{sessionStats.ratingCounts[3]}</div>
                    <div className="text-[9px] sm:text-[10px] font-bold">Fácil</div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Ações */}
          <div className="space-y-2.5 pt-1">
            <Button
              variant="orange"
              size="lg"
              fullWidth
              onClick={() => navigate('/')}
            >
              <Home size={18} /> Voltar ao Início 🚀
            </Button>
            {mode === 'free-deck' && id && (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => navigate(`/deck/${id}`)}
              >
                <BookOpen size={16} /> Gerenciar Este Baralho
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  // --------------------------------------------------------------------------
  // TELA DE ESTUDO ATIVA
  // --------------------------------------------------------------------------
  return (
    <div className="min-h-[100dvh] bg-aura-bg flex flex-col justify-between p-3.5 sm:p-6 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] pt-[calc(env(safe-area-inset-top,0px)+8px)] relative overflow-x-hidden">
      {/* Logo AuraUP no Desktop/Web */}
      <div className="hidden md:flex items-center absolute top-4 left-5 lg:top-6 lg:left-8 select-none pointer-events-none opacity-95 transition-opacity">
        <img
          src="/logo-login.png"
          alt="AuraUP"
          className="w-24 lg:w-32 h-auto object-contain drop-shadow-sm"
        />
      </div>

      {/* XP Floating Toast */}
      {floatingXP && (
        <div
          key={floatingXP.id}
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 animate-xp-rise pointer-events-none"
        >
          <div className="badge-xp text-base sm:text-lg px-5 py-2 sm:px-6 sm:py-2.5 shadow-2xl">
            {floatingXP.text}
          </div>
        </div>
      )}

      {/* Header com Barra de Progresso + Identificação do Modo */}
      <header className="max-w-xl mx-auto w-full space-y-2 py-1 sm:py-2 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={handleExitClick}
            className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center shadow-xs active:scale-95 cursor-pointer shrink-0"
            title="Sair do estudo"
          >
            <ArrowLeft size={18} />
          </button>

          {/* Barra de Progresso Tátil */}
          <div className="flex-1 px-1">
            <div className="w-full h-3 sm:h-3.5 bg-slate-200/90 dark:bg-slate-700 rounded-md overflow-hidden p-0.5 border border-slate-300/80 dark:border-slate-600 shadow-inner relative flex items-center">
              <div
                className="h-full bg-gradient-to-r from-[#32C875] via-emerald-400 to-[#32C875] rounded-sm transition-all duration-500 ease-out relative shadow-[inset_0_2px_0_rgba(255,255,255,0.45)]"
                style={{ width: `${progressPercent}%` }}
              >
                <div className="absolute inset-x-2 top-0.5 h-0.5 bg-white/40 rounded-sm pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Contador */}
          <span className="text-xs font-heading font-bold text-[#1769D5] dark:text-blue-300 bg-[#E7F2FF] dark:bg-blue-950/60 px-2.5 py-1 rounded-xl border border-[#55A8FF]/40 dark:border-blue-800 shadow-xs shrink-0">
            {missionMode ? (
              <>
                <span className="font-extrabold">{Math.min(reviewed + 1, total)}</span> / {total}
              </>
            ) : (
              <>
                <span className="font-extrabold">{Math.min(currentBatchDone + 1, currentBatchSize)}</span> / {currentBatchSize}
              </>
            )}
          </span>
        </div>

        {/* Faixa de Identificação do Modo Atual */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-heading font-bold border shadow-2xs ${modeBadge.classes}`}>
            {modeBadge.icon}
            <span>{modeBadge.label}</span>
            <span className="opacity-60">•</span>
            <span className="font-semibold">{modeBadge.detail}</span>
          </span>

          {!missionMode && (
            <span className="inline-flex items-center gap-2 text-[11px] font-heading font-bold text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-800/80 px-2.5 py-1 rounded-xl border border-slate-200/80 dark:border-slate-700">
              <span className="inline-flex items-center gap-1 text-[#FF9800]">
                <Sparkles size={11} /> +{sessionXP} XP
              </span>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <span className="text-slate-500 dark:text-slate-400">
                Total: {reviewed}/{total}
              </span>
            </span>
          )}

          {mode === 'mission-complete' && currentDeckName && (
            <span className="text-[11px] font-heading font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
              📚 {currentDeckName}
            </span>
          )}
        </div>
      </header>

      {/* Logo AuraUP no PWA/Mobile */}
      <div className="flex md:hidden items-center justify-center pt-1 pb-1 shrink-0 select-none pointer-events-none">
        <img
          src="/logo-login.png"
          alt="AuraUP"
          className="w-20 sm:w-24 h-auto object-contain opacity-95 drop-shadow-xs"
        />
      </div>

      {/* Área Central: Título + Flashcard 3D */}
      <main className="flex-1 flex flex-col items-center justify-center my-1.5 sm:my-3 w-full">
        <div className="w-full max-w-xl text-center mb-2 sm:mb-3.5 shrink-0">
          <h1 className="text-base sm:text-xl font-heading font-bold text-slate-800 dark:text-slate-100 tracking-tight">
            Você se lembra dessa?
          </h1>
        </div>

        {current && (
          <FlashCard
            key={current.id}
            card={current}
            onRating={handleRating}
          />
        )}
      </main>

      {/* Footer Dica */}
      <footer className="max-w-xl mx-auto w-full text-center text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400 py-1 sm:py-2 shrink-0">
        Repita em <span className="text-slate-700 dark:text-slate-200 font-semibold">voz alta</span> para acelerar a <span className="text-blue-600 dark:text-blue-400 font-semibold">retenção neural</span> 🎧
      </footer>

      {/* ========================================================================== */}
      {/* POP-UP DE CHECKPOINT A CADA 20 CARDS (Revisão Total e Modo Livre)         */}
      {/* ========================================================================== */}
      <Modal
        open={checkpointOpen}
        onClose={() => setCheckpointOpen(false)}
        title={`🎯 ${reviewed} Cards Estudados!`}
        maxWidth="460px"
      >
        <div className="space-y-4 text-center py-1">
          <div
            className="w-16 h-16 mx-auto rounded-2xl text-white flex items-center justify-center text-3xl shadow-[0_5px_0_#C26D00]"
            style={{ background: 'linear-gradient(135deg, #FFB52E 0%, #FF9800 100%)' }}
          >
            🔥
          </div>

          <div>
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-heading font-extrabold uppercase tracking-wider bg-[#E7F2FF] dark:bg-blue-950/60 text-[#1769D5] dark:text-[#55A8FF] border border-[#55A8FF]/35 mb-2">
              Bloco de {CHECKPOINT_BATCH_SIZE} cards concluído!
            </span>
            <h3 className="text-xl font-heading font-extrabold text-[#15345B] dark:text-white">
              Excelente ritmo! Quer continuar?
            </h3>
            <p className="text-xs sm:text-sm text-[#55708F] dark:text-slate-300 mt-1">
              Você já revisou <strong>{reviewed} cards</strong> e ainda há{' '}
              <strong className="text-[#1769D5] dark:text-[#55A8FF]">{remainingCount}</strong>{' '}
              {remainingCount === 1 ? 'card restante' : 'cards restantes'} na fila.
            </p>
          </div>

          {/* Resumo acumulado até o momento */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 dark:from-amber-950/30 dark:to-slate-900 border border-[#FF9800]/30 shadow-[0_3px_0_rgba(255,152,0,0.08)]">
              <div className="flex items-center justify-center gap-1 text-lg font-heading font-extrabold text-[#FF9800]">
                <Sparkles size={16} /> +{sessionXP} XP
              </div>
              <div className="text-[10px] font-heading font-bold uppercase text-amber-800/70 dark:text-amber-300/80">
                Acumulado
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-gradient-to-br from-[#E7F2FF] to-white dark:from-blue-950/30 dark:to-slate-900 border border-[#55A8FF]/35 shadow-[0_3px_0_rgba(23,105,213,0.08)]">
              <div className="flex items-center justify-center gap-1 text-lg font-heading font-extrabold text-[#1769D5] dark:text-[#55A8FF]">
                <Coins size={16} /> +{sessionCoins}
              </div>
              <div className="text-[10px] font-heading font-bold uppercase text-[#55708F] dark:text-slate-400">
                Moedas
              </div>
            </div>
          </div>

          {/* Botões de decisão */}
          <div className="space-y-2.5 pt-1">
            <Button
              variant="orange"
              size="lg"
              fullWidth
              onClick={() => setCheckpointOpen(false)}
            >
              Continuar Jornada (+{Math.min(CHECKPOINT_BATCH_SIZE, remainingCount)} cards) 🚀
            </Button>
            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={() => {
                setCheckpointOpen(false)
                finishEarly()
              }}
            >
              <BarChart3 size={16} /> Finalizar e Ver Métricas
            </Button>
          </div>
        </div>
      </Modal>

      {/* ========================================================================== */}
      {/* POP-UP DE BARALHO CONCLUÍDO NA MISSÃO COMPLETA (+120 XP / +15 moedas)     */}
      {/* ========================================================================== */}
      <Modal
        open={Boolean(missionDeckPopup)}
        onClose={() => setMissionDeckPopup(null)}
        title="🏆 Baralho Concluído na Missão!"
        maxWidth="460px"
      >
        {missionDeckPopup && (
          <div className="space-y-4 text-center py-1">
            <div
              className="w-16 h-16 mx-auto rounded-2xl text-white flex items-center justify-center text-3xl shadow-[0_5px_0_#C26D00]"
              style={{ background: 'linear-gradient(135deg, #FFB52E 0%, #FF9800 100%)' }}
            >
              🏆
            </div>

            <div>
              <span className="inline-block px-3 py-1 rounded-full text-[11px] font-heading font-extrabold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 mb-2">
                +{MISSION_COMPLETE_CONFIG.rewardXPPerDeck} XP • +{MISSION_COMPLETE_CONFIG.rewardCoinsPerDeck} moedas garantidos!
              </span>
              <h3 className="text-xl font-heading font-extrabold text-[#15345B] dark:text-white">
                "{missionDeckPopup.deckName}" concluído!
              </h3>
              <p className="text-xs sm:text-sm text-[#55708F] dark:text-slate-300 mt-1">
                Você já completou <strong>{missionDeckPopup.decksDone} de {missionDeckCount}</strong>{' '}
                {missionDeckCount === 1 ? 'baralho' : 'baralhos'} desta sessão. Deseja seguir para o próximo baralho ou finalizar por agora?
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 dark:from-amber-950/30 dark:to-slate-900 border border-[#FF9800]/30 shadow-[0_3px_0_rgba(255,152,0,0.08)]">
                <div className="flex items-center justify-center gap-1 text-lg font-heading font-extrabold text-[#FF9800]">
                  <Sparkles size={16} /> +{sessionXP} XP
                </div>
                <div className="text-[10px] font-heading font-bold uppercase text-amber-800/70 dark:text-amber-300/80">
                  Garantido hoje
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-gradient-to-br from-[#E7F2FF] to-white dark:from-blue-950/30 dark:to-slate-900 border border-[#55A8FF]/35 shadow-[0_3px_0_rgba(23,105,213,0.08)]">
                <div className="flex items-center justify-center gap-1 text-lg font-heading font-extrabold text-[#1769D5] dark:text-[#55A8FF]">
                  <Coins size={16} /> +{sessionCoins}
                </div>
                <div className="text-[10px] font-heading font-bold uppercase text-[#55708F] dark:text-slate-400">
                  Moedas
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <Button
                variant="orange"
                size="lg"
                fullWidth
                onClick={() => setMissionDeckPopup(null)}
              >
                Continuar Próximo Baralho 🚀
              </Button>
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => {
                  setMissionDeckPopup(null)
                  finishEarly()
                }}
              >
                <BarChart3 size={16} /> Finalizar por Agora e Ver Métricas
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ========================================================================== */}
      {/* CONFIRMAÇÃO DE SAÍDA DURANTE MISSÃO INCOMPLETA                            */}
      {/* ========================================================================== */}
      <Modal
        open={exitMissionConfirmOpen}
        onClose={() => setExitMissionConfirmOpen(false)}
        title="⚠️ Sair da Missão?"
        maxWidth="440px"
        footer={
          <div className="w-full flex items-center justify-end gap-2">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setExitMissionConfirmOpen(false)
                navigate('/')
              }}
            >
              Sair agora
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setExitMissionConfirmOpen(false)}
            >
              Continuar Missão 🔥
            </Button>
          </div>
        }
      >
        <div className="space-y-3 py-1">
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-[#FF9800]/40 flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-[#FF9800] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-200 leading-relaxed">
              {mode === 'mission-complete' ? (
                <>
                  Se você sair antes de terminar o <strong>baralho atual</strong>, não receberá os{' '}
                  <strong>+{missionReward.xp} XP e +{missionReward.coins} moedas</strong> deste baralho.
                  {completedDecksInSession > 0 && (
                    <> Os <strong>{completedDecksInSession}</strong> {completedDecksInSession === 1 ? 'baralho já concluído' : 'baralhos já concluídos'} já estão garantidos!</>
                  )}
                </>
              ) : (
                <>
                  Esta missão só entrega os{' '}
                  <strong>+{missionReward.xp} XP e +{missionReward.coins} moedas</strong>{' '}
                  quando você conclui <strong>100% dos cards</strong> ({reviewed} de {total} concluídos até agora).
                </>
              )}
            </p>
          </div>
          <p className="text-xs text-[#55708F] dark:text-slate-400">
            Os cards que você já revisou ficam salvos na sua repetição espaçada.
          </p>
        </div>
      </Modal>
    </div>
  )
}
