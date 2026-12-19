import { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useEconomy } from '../contexts/EconomyContext'
import { Button } from '../components/ui/Button'
import { Toast, useToast } from '../components/ui/Toast'
import { PageHeader } from '../components/common/PageHeader'
import { RankTiersModal } from '../components/common/RankTiersModal'
import { formatXP } from '../lib/xpRanks'
import { 
  Save, Sparkles, Fingerprint, Lock, KeyRound, 
  Eye, EyeOff, ShieldCheck, AlertCircle, Award, Trophy 
} from 'lucide-react'

const AVATARS = [
  { id: 'avatar_1', emoji: '🦊', label: 'Raposa' },
  { id: 'avatar_2', emoji: '🐨', label: 'Coala' },
  { id: 'avatar_3', emoji: '🦁', label: 'Leão' },
  { id: 'avatar_4', emoji: '🐼', label: 'Panda' },
  { id: 'avatar_5', emoji: '🦉', label: 'Coruja' },
  { id: 'avatar_6', emoji: '🦖', label: 'Dino' },
]

export function ProfilePage() {
  const { user, updateUser, changePassword } = useAuth()
  const { xp, level, xpForNextLevel, progressToNextLevel, rank } = useEconomy()
  const { toast, show } = useToast()
  const [showRanksModal, setShowRanksModal] = useState(false)
  
  // Perfil
  const [nickname, setNickname] = useState(user?.nickname || user?.name || '')
  const [selectedAvatar, setSelectedAvatar] = useState(user?.avatar_id || 'avatar_1')
  const [updatingProfile, setUpdatingProfile] = useState(false)

  // Alteração de Senha
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [updatingPassword, setUpdatingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  async function handleUpdateProfile() {
    if (!nickname.trim()) {
      show('Por favor, digite um apelido ou nome.', 'error')
      return
    }
    setUpdatingProfile(true)
    try {
      updateUser({
        nickname: nickname.trim(),
        name: nickname.trim(),
        avatar_id: selectedAvatar,
      })
      show('Alterações salvas!', 'success')
    } catch (err: any) {
      show(err.message || 'Erro ao atualizar perfil.', 'error')
    } finally {
      setUpdatingProfile(false)
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault()
    setPasswordError(null)

    if (!currentPassword) {
      setPasswordError('Informe sua senha atual.')
      return
    }

    if (newPassword.length < 6) {
      setPasswordError('A nova senha deve ter no mínimo 6 caracteres.')
      return
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('A nova senha e a confirmação não conferem.')
      return
    }

    setUpdatingPassword(true)
    try {
      await changePassword(currentPassword, newPassword)
      show('Senha atualizada com sucesso! 🔐', 'success')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err: any) {
      setPasswordError(err.message || 'Erro ao alterar senha.')
    } finally {
      setUpdatingPassword(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-3.5 sm:px-6 py-3.5 sm:py-8 space-y-5 flex-1 w-full">
      {toast && <Toast message={toast.message} type={toast.type} />}

      {/* Header Padronizado */}
      <PageHeader
        icon={Fingerprint}
        title={<>Meu <span className="text-blue-600 dark:text-blue-400">Perfil</span></>}
        subtitle="Personalize seu avatar, apelido e gerencie a segurança de acesso."
      />

      {/* 0. SEÇÃO: Patente & Progresso de XP */}
      <section className={`card-3d p-5 sm:p-6 rounded-2xl border space-y-4 ${rank.tier.cardAccentClass}`}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shadow-xs shrink-0 ${rank.tier.avatarBorderClass} ${rank.tier.avatarBgClass}`}
            >
              {AVATARS.find(a => a.id === selectedAvatar)?.emoji || '🦊'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`inline-flex items-center gap-1 text-xs font-heading font-extrabold px-2.5 py-0.5 rounded-full border ${rank.tier.badgeClass}`}>
                  <span>{rank.tier.emoji}</span>
                  <span>{rank.tier.name}</span>
                </span>
                <span className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200">
                  Nível {level}
                </span>
              </div>
              <p className="text-xs text-[#55708F] dark:text-slate-400 mt-1">
                {rank.tier.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-heading font-extrabold px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-800 text-[#1769D5] dark:text-sky-300 border border-[#55A8FF]/40 dark:border-slate-700 shadow-2xs">
              <Sparkles size={13} className="text-[#FF9800] fill-[#FF9800]" />
              {formatXP(xp)} XP
            </span>
            <button
              type="button"
              onClick={() => setShowRanksModal(true)}
              className="inline-flex items-center gap-1.5 text-xs font-heading font-bold px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 text-[#15345B] dark:text-white border border-slate-200 dark:border-slate-700 hover:border-[#1769D5] transition-all cursor-pointer shadow-2xs active:scale-95"
            >
              <Award size={14} className="text-[#FF9800]" />
              <span>Ver patentes</span>
            </button>
          </div>
        </div>

        {/* Progresso do Nível Atual */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-xs font-semibold text-[#55708F] dark:text-slate-300">
            <span>Progresso do Nível {level}</span>
            <span className="font-heading font-bold text-[#FF9800]">
              Faltam {formatXP(xpForNextLevel)} XP para o Nível {level + 1}
            </span>
          </div>
          <div className="w-full h-2.5 bg-white/80 dark:bg-slate-700/80 rounded-full overflow-hidden p-0.5 border border-slate-200/80 dark:border-slate-600">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(5, progressToNextLevel)}%`,
                background: rank.tier.progressGradient,
              }}
            />
          </div>
        </div>

        {/* Progresso para a Próxima Patente */}
        {rank.nextTier ? (
          <div className="space-y-1.5 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
            <div className="flex items-center justify-between text-xs font-semibold text-[#55708F] dark:text-slate-300 gap-2 flex-wrap">
              <span>
                Próxima patente: <strong className="text-[#15345B] dark:text-white">{rank.nextTier.emoji} {rank.nextTier.name}</strong>
              </span>
              <span className="font-heading font-bold text-[#1769D5] dark:text-sky-400">
                Faltam {formatXP(rank.xpToNextTier)} XP ({rank.progressToNextTier}%)
              </span>
            </div>
            <div className="w-full h-2 bg-white/80 dark:bg-slate-700/80 rounded-full overflow-hidden border border-slate-200/80 dark:border-slate-600">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.max(4, rank.progressToNextTier)}%`,
                  background: rank.tier.progressGradient,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="pt-2 border-t border-violet-200/60 dark:border-violet-800/60 flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
            <Trophy size={15} className="text-amber-500 shrink-0" />
            <span>Você alcançou a patente máxima Lendário Aura! Continue evoluindo seus níveis.</span>
          </div>
        )}
      </section>

      {/* 1. SEÇÃO: Identidade de Estudo */}
      <section className="card-3d p-6 sm:p-7 flex flex-col gap-5 rounded-2xl">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-200/60 dark:border-blue-800 shrink-0 shadow-xs">
            <Sparkles size={18} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-white leading-tight">Identidade de Estudo</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Como você aparece no ranking e nos cards</p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Escolha seu Avatar
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {AVATARS.map(av => (
              <button
                key={av.id}
                type="button"
                onClick={() => setSelectedAvatar(av.id)}
                className={`aspect-square text-3xl flex items-center justify-center rounded-xl transition-all cursor-pointer ${
                  selectedAvatar === av.id 
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-2 border-blue-600 shadow-xs scale-105' 
                    : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:scale-102 shadow-xs'
                }`}
                title={av.label}
              >
                {av.emoji}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Apelido no Ranking
          </label>
          <input 
            type="text"
            value={nickname}
            onChange={e => setNickname(e.target.value)}
            placeholder="Ex: Pedro, Sarah, Aluno Pro"
            className="w-full px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-medium text-xs sm:text-sm text-slate-900 dark:text-white outline-none transition-all placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80"
          />
        </div>

        <Button
          variant="primary"
          size="md"
          fullWidth
          loading={updatingProfile}
          onClick={handleUpdateProfile}
          className="mt-1"
        >
          <Save size={17} /> Salvar alterações
        </Button>
      </section>

      {/* 2. SEÇÃO: Segurança & Alteração de Senha */}
      <section className="card-3d p-6 sm:p-7 flex flex-col gap-5 rounded-2xl">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200/60 dark:border-indigo-800 shrink-0 shadow-xs">
            <Lock size={18} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-white leading-tight">Senha</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Altere sua senha de acesso à plataforma a qualquer momento</p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Senha Atual
            </label>
            <div className="relative">
              <KeyRound size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type={showPasswords ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                placeholder="Digite sua senha atual"
                className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80"
              />
              <button
                type="button"
                onClick={() => setShowPasswords(!showPasswords)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                tabIndex={-1}
              >
                {showPasswords ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nova Senha (mínimo 6 caracteres)
              </label>
              <div className="relative">
                <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Nova senha"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirmar Nova Senha
              </label>
              <div className="relative">
                <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80"
                />
              </div>
            </div>
          </div>

          {passwordError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          <Button
            type="submit"
            variant="secondary"
            size="md"
            fullWidth
            loading={updatingPassword}
            disabled={!currentPassword || newPassword.length < 6 || newPassword !== confirmPassword}
            className="mt-1"
          >
            <ShieldCheck size={17} /> Atualizar Minha Senha
          </Button>
        </form>
      </section>

      <RankTiersModal
        open={showRanksModal}
        onClose={() => setShowRanksModal(false)}
        currentXp={xp}
        isAdmin={user?.role === 'admin'}
      />
    </div>
  )
}
