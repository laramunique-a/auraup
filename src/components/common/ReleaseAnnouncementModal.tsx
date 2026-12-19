import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { X } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'

const RELEASE_ANNOUNCEMENT_ID = '2026_12_patentes_e_estudos_v1'

function getStorageKey(userId: string): string {
  return `auraup_release_seen_${RELEASE_ANNOUNCEMENT_ID}_${userId}`
}

function hasSeenAnnouncement(userId: string): boolean {
  try {
    return localStorage.getItem(getStorageKey(userId)) === '1'
  } catch {
    return false
  }
}

function markAnnouncementSeen(userId: string): void {
  try {
    localStorage.setItem(getStorageKey(userId), '1')
  } catch {
    // ignore storage errors
  }
}

export function ReleaseAnnouncementModal() {
  const { user } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)

  const isAuthPage =
    location.pathname === '/login' || location.pathname === '/auth'
  const isStudyPage = location.pathname.startsWith('/study')
  const isBlockedByFirstLogin = Boolean(user?.must_change_password)

  useEffect(() => {
    if (!user?.id || isAuthPage || isStudyPage || isBlockedByFirstLogin) {
      setOpen(false)
      return
    }

    if (!hasSeenAnnouncement(user.id)) {
      setOpen(true)
    } else {
      setOpen(false)
    }
  }, [user?.id, isAuthPage, isStudyPage, isBlockedByFirstLogin])

  useEffect(() => {
    if (!open) return

    document.body.classList.add('modal-open')
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss()
      }
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.classList.remove('modal-open')
      document.body.style.overflow = originalOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, user?.id])

  function handleDismiss() {
    if (user?.id) {
      markAnnouncementSeen(user.id)
    }
    setOpen(false)
  }

  if (!open || !user) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center p-3.5 sm:p-4 bg-slate-900/75 backdrop-blur-xs animate-fade-in"
      onClick={handleDismiss}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auraup-release-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] max-h-[90dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-2xl animate-pop-in"
      >
        {/* Cabeçalho colorido estilo AuraUP */}
        <div
          className="px-5 py-4 text-white flex items-start justify-between gap-3 shrink-0 relative"
          style={{
            background: 'linear-gradient(135deg, #55A8FF 0%, #1769D5 65%, #103B8F 100%)',
          }}
        >
          <div className="min-w-0 pr-6">
            <span className="inline-block text-[11px] font-heading font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/20 mb-1.5">
              Novidades no AuraUP
            </span>
            <h2
              id="auraup-release-modal-title"
              className="text-lg sm:text-xl font-heading font-extrabold leading-tight"
            >
              ✨ O app ficou ainda melhor!
            </h2>
            <p className="text-xs text-blue-100 mt-0.5">
              Veja rapidinho o que mudou para você:
            </p>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fechar novidades"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-90"
          >
            <X size={16} />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto custom-scrollbar">
          {/* Bloco 1: Patentes e Níveis */}
          <div className="p-3.5 rounded-xl border border-[#55A8FF]/40 bg-[#F2F8FF] dark:bg-blue-950/35 dark:border-blue-800/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-heading font-extrabold text-[#15345B] dark:text-white flex items-center gap-1.5">
                <span>🏅</span> Novas Patentes e Níveis
              </h3>
              <span className="text-[11px] font-heading font-extrabold px-2 py-0.5 rounded-full bg-[#32C875]/15 text-[#1F9E59] dark:text-[#32C875]">
                Seu XP foi mantido!
              </span>
            </div>
            <p className="text-xs text-[#55708F] dark:text-slate-300 leading-relaxed">
              <strong className="text-[#15345B] dark:text-white">Seu XP agora desbloqueia 6 patentes!</strong> Evolua de{' '}
              <strong className="text-[#15345B] dark:text-white">🥉 Bronze</strong> até{' '}
              <strong className="text-[#15345B] dark:text-white">👑 Lendário Aura</strong> com níveis renovados e seu selo em destaque no Ranking.
            </p>
          </div>

          {/* Bloco 2: Novos Modos de Estudo */}
          <div className="p-3.5 rounded-xl border border-[#FF9800]/35 bg-amber-50/70 dark:bg-amber-950/25 dark:border-amber-800/70 space-y-2">
            <h3 className="text-sm font-heading font-extrabold text-[#15345B] dark:text-white flex items-center gap-1.5">
              <span>🎯</span> Novos Modos de Estudo
            </h3>
            <ul className="space-y-1.5 text-xs text-[#55708F] dark:text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="shrink-0">🏆</span>
                <span>
                  <strong className="text-[#15345B] dark:text-white">Escolha 1 Missão Diária por dia:</strong>{' '}
                  <em>Completa</em> (+120 XP por baralho) ou <em>Express</em> (20 cards misturados, +80 XP).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="shrink-0">⚡</span>
                <span>
                  <strong className="text-[#15345B] dark:text-white">Revisão Total e Modo Livre:</strong> sessões de{' '}
                  <strong className="text-[#15345B] dark:text-white">20 em 20 cards</strong>, valendo{' '}
                  <strong className="text-[#15345B] dark:text-white">+5 XP por card</strong> acertado.
                </span>
              </li>
            </ul>
          </div>

          {/* Botão principal */}
          <button
            type="button"
            onClick={handleDismiss}
            className="w-full py-2.5 px-4 rounded-xl text-sm font-heading font-extrabold text-white cursor-pointer transition-transform active:scale-[0.98]"
            style={{
              background: 'linear-gradient(135deg, #FFB52E 0%, #FF9800 100%)',
              boxShadow: '0 3px 0 #C26D00',
            }}
          >
            Entendi, bora estudar! 🚀
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
