import { useState, useEffect, useCallback } from 'react'
import type { Card, StudyCard, Rating } from '../types'
import { cardService } from '../services/card.service'
import { reviewService } from '../services/review.service'
import { useAuth } from '../contexts/AuthContext'
import {
  resolveStudyMode,
  MISSION_COMPLETE_CONFIG,
  MISSION_MIXED_CONFIG,
  selectSmartCardIds,
  getDailyMissionStatus,
  type StudyMode,
} from '../lib/studyModes'

// Cache em memória de imagens pré-carregadas e decodificadas para troca instantânea (0ms)
const preloadedImageCache = new Map<string, HTMLImageElement>()
const MAX_PRELOAD_CACHE = 80

function preloadImageUrl(url?: string | null): Promise<void> {
  if (!url || !url.startsWith('http')) return Promise.resolve()
  if (preloadedImageCache.has(url)) return Promise.resolve()

  return new Promise(resolve => {
    const img = new Image()
    img.decoding = 'async'
    const done = () => {
      if (preloadedImageCache.size >= MAX_PRELOAD_CACHE) {
        const firstKey = preloadedImageCache.keys().next().value
        if (firstKey) preloadedImageCache.delete(firstKey)
      }
      preloadedImageCache.set(url, img)
      resolve()
    }
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done).catch(done)
      } else {
        done()
      }
    }
    img.onerror = () => resolve()
    img.src = url
  })
}

function preloadQueueWindow(cards: StudyCard[], windowSize = 8) {
  const slice = cards.slice(0, windowSize)
  for (const card of slice) {
    if (card.front_image) void preloadImageUrl(card.front_image)
    if (card.back_image) void preloadImageUrl(card.back_image)
  }
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export function useStudySession(deckId: string) {
  const { user } = useAuth()
  const mode: StudyMode = resolveStudyMode(deckId)

  const [queue, setQueue] = useState<StudyCard[]>([])
  const [current, setCurrent] = useState<StudyCard | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionDone, setSessionDone] = useState(false)
  const [finishedEarly, setFinishedEarly] = useState(false)
  const [reviewed, setReviewed] = useState(0)
  const [total, setTotal] = useState(0)
  const [missionDeckCount, setMissionDeckCount] = useState(0)

  const [sessionClicks, setSessionClicks] = useState<Record<string, number>>({})
  const [, setGraduatedIds] = useState<Set<string>>(new Set())

  // Estatísticas detalhadas da sessão
  const [startTime, setStartTime] = useState<number>(Date.now())
  const [endTime, setEndTime] = useState<number | null>(null)
  const [ratingCounts, setRatingCounts] = useState<Record<Rating, number>>({ 0: 0, 1: 0, 2: 0, 3: 0 })

  useEffect(() => {
    async function loadSession() {
      if (!user) return
      setLoading(true)
      setSessionDone(false)
      setFinishedEarly(false)

      try {
        let reviews: any[] = []
        let targetCardIds: string[] = []
        let deckCountForMission = 0

        if (mode === 'mission-complete' || mode === 'mission-mixed' || mode === 'total-review') {
          // 1. Carrega apenas os IDs leves de todos os baralhos do usuário + revisões SM-2
          const cardRefs = await cardService.getAllUserCardIds(user.id)
          reviews = await reviewService.getReviewsForDeck('all', user.id)
          const reviewMapForSelection = new Map(reviews.map(r => [r.card_id, r]))

          const byDeck = new Map<string, string[]>()
          for (const ref of cardRefs) {
            const list = byDeck.get(ref.deck_id) || []
            list.push(ref.id)
            byDeck.set(ref.deck_id, list)
          }
          deckCountForMission = byDeck.size

          if (mode === 'mission-complete') {
            // Até 20 cards de CADA baralho ainda NÃO concluído hoje na Missão Completa,
            // ordenando os baralhos pelo que está há MAIS TEMPO sem estudo (rotação justa entre baralhos!)
            const missionStatus = getDailyMissionStatus(user.id)
            const doneDeckSet = new Set(missionStatus.completedDeckIds)
            const todayKey = new Date().toISOString().slice(0, 10)

            const deckEntries: Array<{
              deckId: string
              ids: string[]
              latestReview: string
              dueCount: number
            }> = []

            byDeck.forEach((ids, dId) => {
              if (doneDeckSet.has(dId)) return
              let latestReview = ''
              let dueCount = 0
              for (const cId of ids) {
                const rev = reviewMapForSelection.get(cId)
                if (!rev || !rev.due_date || rev.due_date <= todayKey) {
                  dueCount++
                }
                if (rev?.last_reviewed && rev.last_reviewed > latestReview) {
                  latestReview = rev.last_reviewed
                }
              }
              deckEntries.push({ deckId: dId, ids, latestReview, dueCount })
            })

            // Baralhos nunca estudados ou há mais tempo sem revisão vêm PRIMEIRO;
            // empate favorece quem tem mais cards pendentes/novos
            deckEntries.sort((a, b) => {
              if (a.latestReview !== b.latestReview) {
                return a.latestReview.localeCompare(b.latestReview)
              }
              return b.dueCount - a.dueCount
            })

            const selected: string[] = []
            for (const entry of deckEntries) {
              selected.push(
                ...selectSmartCardIds(entry.ids, reviewMapForSelection, {
                  limit: MISSION_COMPLETE_CONFIG.maxPerDeck,
                  minNewQuota: 5,
                })
              )
            }
            deckCountForMission = deckEntries.length
            targetCardIds = selected
          } else if (mode === 'mission-mixed') {
            // 20 cards misturados de todos os baralhos respeitando rotação inteligente SM-2
            const prioritizedByDeck = shuffleArray(
              Array.from(byDeck.values()).map(ids =>
                selectSmartCardIds(ids, reviewMapForSelection, {
                  limit: MISSION_MIXED_CONFIG.targetCards,
                  minNewQuota: 5,
                })
              )
            )

            const mixed: string[] = []
            let round = 0
            while (mixed.length < MISSION_MIXED_CONFIG.targetCards) {
              let addedInRound = false
              for (const deckList of prioritizedByDeck) {
                if (round < deckList.length) {
                  mixed.push(deckList[round])
                  addedInRound = true
                  if (mixed.length >= MISSION_MIXED_CONFIG.targetCards) break
                }
              }
              if (!addedInRound) break
              round++
            }
            targetCardIds = shuffleArray(mixed)
          } else {
            // Revisão Total: fila inteligente completa (Vencidos -> Novos -> Futuros em rotação)
            const allCardIds = cardRefs.map(c => c.id)
            targetCardIds = selectSmartCardIds(allCardIds, reviewMapForSelection)
          }
        } else {
          // Modo Livre por Baralho: rotação inteligente SM-2 dentro do baralho
          const cardRefs = await cardService.getCardIds(deckId)
          const allCardIds = cardRefs.map(c => c.id)
          reviews = await reviewService.getReviewsForDeck(deckId, user.id)
          const reviewMapForSelection = new Map(reviews.map(r => [r.card_id, r]))
          targetCardIds = selectSmartCardIds(allCardIds, reviewMapForSelection)
          deckCountForMission = 1
        }

        const reviewMap = new Map(reviews.map(r => [r.card_id, r]))

        // 2. Baixa dados completos SOMENTE dos cards selecionados para a sessão
        const fetchedCards: Card[] =
          targetCardIds.length > 0 ? await cardService.getCardsByIds(targetCardIds) : []

        const studyCards: StudyCard[] = fetchedCards.map(c => ({
          ...c,
          review: reviewMap.get(c.id),
        }))

        // 3. Organiza fila final preservando exatamente a ordem inteligente de prioridade e rotação
        const finalQueue: StudyCard[] = [...studyCards]

        setMissionDeckCount(deckCountForMission)
        setTotal(finalQueue.length)
        setReviewed(0)
        setGraduatedIds(new Set())
        setQueue(finalQueue)
        setCurrent(finalQueue[0] || null)
        setStartTime(Date.now())
        setEndTime(null)
        setRatingCounts({ 0: 0, 1: 0, 2: 0, 3: 0 })

        // Pré-carrega imediatamente a foto do 1º card (até 400ms max) e os próximos 8 cards em paralelo
        if (finalQueue.length > 0) {
          preloadQueueWindow(finalQueue, 8)
          const firstImg = finalQueue[0].front_image
          if (firstImg && firstImg.startsWith('http')) {
            await Promise.race([
              preloadImageUrl(firstImg),
              new Promise(r => setTimeout(r, 400)),
            ])
          }
        }

        if (finalQueue.length === 0) {
          setSessionDone(true)
          setEndTime(Date.now())
        }
      } finally {
        setLoading(false)
      }
    }
    loadSession()
  }, [deckId, mode, user])

  // Mantém sempre os próximos 8 cards da fila pré-carregados conforme o aluno avança
  useEffect(() => {
    if (queue.length > 0) {
      preloadQueueWindow(queue, 8)
    }
  }, [queue])

  const finishEarly = useCallback(() => {
    setFinishedEarly(true)
    setSessionDone(true)
    setEndTime(Date.now())
    setCurrent(null)
  }, [])

  async function submitRating(rating: Rating): Promise<{ graduated: boolean; finishedDeckId?: string; isLastCard?: boolean }> {
    if (!user || !current) return { graduated: false }

    setRatingCounts(prev => ({ ...prev, [rating]: (prev[rating] || 0) + 1 }))

    const cardToSave = current
    const clickCount = (sessionClicks[cardToSave.id] || 0) + 1
    const remaining = queue.slice(1)

    // Qualquer nota positiva (1 = Difícil, 2 = Bom, 3 = Fácil) gradua o card
    // Apenas nota 0 (Não Lembrei) recoloca o card na fila para revisão na mesma sessão
    const shouldGraduate = rating >= 1

    if (shouldGraduate) {
      setGraduatedIds(prev => {
        const next = new Set(prev)
        next.add(cardToSave.id)
        setReviewed(next.size)
        return next
      })

      const stillHasCardsOfSameDeck = remaining.some(c => c.deck_id === cardToSave.deck_id)
      const finishedDeckId = !stillHasCardsOfSameDeck ? cardToSave.deck_id : undefined
      const isLastCard = remaining.length === 0

      setQueue(remaining)
      if (isLastCard) {
        setSessionDone(true)
        setEndTime(Date.now())
        setCurrent(null)
      } else {
        setCurrent(remaining[0])
      }

      reviewService.saveReview(user.id, cardToSave.id, rating).catch(err => {
        console.warn('[ReviewService] Erro ao persistir revisão em segundo plano:', err)
      })

      return { graduated: true, finishedDeckId, isLastCard }
    } else {
      // Registra imediatamente o lapso (Não Lembrei) no SM-2 para reduzir ease_factor
      // e resetar repetitions = 0, garantindo que o card volte amanhã no topo da Prioridade 1!
      reviewService.saveReview(user.id, cardToSave.id, 0).catch(err => {
        console.warn('[ReviewService] Erro ao registrar lapso em segundo plano:', err)
      })

      const resetCard: StudyCard = {
        ...cardToSave,
        review: {
          ...(cardToSave.review as any),
          repetitions: 0,
          interval: 1,
          ease_factor: Math.max(1.3, ((cardToSave.review?.ease_factor as number) || 2.5) - 0.2),
        },
      }

      // Na Missão Completa, reinserir o card esquecido dentro do bloco do MESMO baralho!
      let sameDeckEnd = remaining.length
      if (mode === 'mission-complete') {
        const firstOtherIdx = remaining.findIndex(c => c.deck_id !== cardToSave.deck_id)
        sameDeckEnd = firstOtherIdx === -1 ? remaining.length : firstOtherIdx
      }

      const insertPos = Math.min(sameDeckEnd, Math.floor(Math.random() * 2) + 1)
      const newQueue = [...remaining]
      newQueue.splice(insertPos, 0, resetCard)

      setSessionClicks(prev => ({ ...prev, [cardToSave.id]: clickCount }))
      setQueue(newQueue)

      const sameCard = newQueue[0].id === cardToSave.id
      if (sameCard) {
        setCurrent(null)
        setTimeout(() => setCurrent(resetCard), 20)
      } else {
        setCurrent(newQueue[0])
      }

      return { graduated: false }
    }
  }

  const finalEndTime = endTime || Date.now()
  const durationSeconds = Math.max(1, Math.round((finalEndTime - startTime) / 1000))
  const totalAnswers = ratingCounts[0] + ratingCounts[1] + ratingCounts[2] + ratingCounts[3]
  const positiveAnswers = ratingCounts[2] + ratingCounts[3]
  const accuracy = totalAnswers > 0 ? Math.round((positiveAnswers / totalAnswers) * 100) : 100

  return {
    mode,
    current,
    loading,
    sessionDone,
    finishedEarly,
    reviewed,
    total,
    remainingCount: queue.length,
    missionDeckCount,
    submitRating,
    finishEarly,
    sessionStats: {
      durationSeconds,
      ratingCounts,
      totalAnswers,
      accuracy,
    },
  }
}
