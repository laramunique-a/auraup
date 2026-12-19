import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@supabase/supabase-js'
import { supabase, isLocalMode, generateId, supabaseUrl, supabaseAnonKey } from '../services/storage'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { Toast, useToast } from '../components/ui/Toast'
import { PageHeader } from '../components/common/PageHeader'
import { useSpeech } from '../hooks/useSpeech'
import { imageStorageService } from '../services/imageStorage.service'
import { 
  UserPlus, Users, Pencil, Trash2, Plus, Coins, Sparkles, 
  ShieldCheck, BookOpen, Eye, EyeOff, Volume2, Image as ImageIcon, 
  Link as LinkIcon, X, Info, ArrowLeft, ArrowRight, Check, LayoutGrid, List,
  ChevronDown, KeyRound, GraduationCap, FileUp, Award, MessageSquareText,
  Folder, FolderOpen, Globe, Layers, Search, ArrowUpDown, AlertTriangle,
  Calendar, Clock, ArrowRightLeft
} from 'lucide-react'
import type { User } from '../types'
import { officialDeckService, type OfficialDeck, type OfficialCard } from '../services/officialDeck.service'
import { ankiService } from '../services/anki.service'
import { wordsOfTheDayService, type WordOfTheDay } from '../data/wordsOfTheDay'
import { isEnglishText } from '../lib/speechUtils'
import { authService } from '../services/auth.service'
import { 
  getAcademicLevel, 
  getAcademicLevelTheme, 
  addCustomAcademicLevel,
  OFFICIAL_ACADEMIC_LEVELS,
  getAcademicLevelConfig,
  generateNextTurmaCode 
} from '../lib/academicLevels'
import { feedbackService, type FeedbackItem } from '../services/feedback.service'
import { formatXP, getXpRankProgress } from '../lib/xpRanks'

const AVATARS: Record<string, string> = {
  avatar_1: '🦊', avatar_2: '🐨', avatar_3: '🦁',
  avatar_4: '🐼', avatar_5: '🦉', avatar_6: '🦖',
  admin: '👑',
}

const SORT_OPTIONS: Array<{ id: 'az' | 'za' | 'xp_desc' | 'xp_asc' | 'coins_desc' | 'newest' | 'oldest'; label: string; shortLabel: string }> = [
  { id: 'az', label: 'A-Z (Ordem Alfabética)', shortLabel: 'A-Z' },
  { id: 'za', label: 'Z-A (Inversa)', shortLabel: 'Z-A' },
  { id: 'xp_desc', label: 'Maior XP', shortLabel: 'Maior XP' },
  { id: 'xp_asc', label: 'Menor XP', shortLabel: 'Menor XP' },
  { id: 'coins_desc', label: 'Mais Moedas', shortLabel: 'Mais Moedas' },
  { id: 'newest', label: 'Mais Recentes', shortLabel: 'Mais Recentes' },
  { id: 'oldest', label: 'Mais Antigos', shortLabel: 'Mais Antigos' },
]

function getStudentDisplayName(u: any): string {
  return u?.name || u?.full_name || u?.nickname || u?.email?.split('@')[0] || 'Aluno'
}

function normalizeAdminTeacherName(u: any): string {
  const email = (u?.email || '').trim().toLowerCase()
  const rawName = (u?.name || u?.full_name || u?.nickname || '').trim()
  if (email === 'auraenglish7@gmail.com' || rawName === 'Professor Aura' || rawName === 'Professor') {
    return 'Juliano'
  }
  if (email === 'juliantessaro@outlook.com' || rawName === 'Julian Tessaro') {
    return 'Julian'
  }
  return u?.nickname || rawName.split(' ')[0] || email.split('@')[0] || ''
}

function normalizeSearchText(text?: string | null): string {
  if (!text) return ''
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const WEEK_DAYS = [
  { key: 'seg', short: 'Seg', full: 'Segunda-feira' },
  { key: 'ter', short: 'Ter', full: 'Terça-feira' },
  { key: 'qua', short: 'Qua', full: 'Quarta-feira' },
  { key: 'qui', short: 'Qui', full: 'Quinta-feira' },
  { key: 'sex', short: 'Sex', full: 'Sexta-feira' },
  { key: 'sab', short: 'Sáb', full: 'Sábado' },
  { key: 'dom', short: 'Dom', full: 'Domingo' },
] as const

function formatScheduleDays(days?: string[] | null): string {
  if (!Array.isArray(days) || days.length === 0) return ''
  const ordered = WEEK_DAYS.filter(d => days.includes(d.key)).map(d => d.short)
  return ordered.join(', ')
}

function splitScheduleTime(time?: string | null): { start: string; end: string } {
  if (!time) return { start: '', end: '' }
  const parts = time.split('-').map(p => p.trim())
  return {
    start: parts[0] || '',
    end: parts[1] || '',
  }
}

function buildScheduleTime(start: string, end: string): string | null {
  const s = start.trim()
  const e = end.trim()
  if (s && e) return `${s} - ${e}`
  if (s) return s
  if (e) return e
  return null
}

function getScheduleSortMinutes(time?: string | null): number {
  if (!time) return 24 * 60 + 1
  const match = time.match(/(\d{1,2}):(\d{2})/)
  if (!match) return 24 * 60
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
}

function formatLastLogin(iso?: string | null): {
  label: string
  dateText: string
  tone: 'green' | 'blue' | 'neutral' | 'amber' | 'muted'
} {
  if (!iso) {
    return { label: 'Nunca acessou', dateText: '', tone: 'muted' }
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return { label: 'Nunca acessou', dateText: '', tone: 'muted' }
  }

  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((todayStart - targetStart) / (1000 * 60 * 60 * 24))

  const dateText = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const timeText = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

  if (diffDays <= 0) {
    return { label: 'Hoje', dateText: `${dateText} · ${timeText}`, tone: 'green' }
  }
  if (diffDays === 1) {
    return { label: 'Ontem', dateText, tone: 'blue' }
  }
  if (diffDays < 7) {
    return { label: `Há ${diffDays} dias`, dateText, tone: 'neutral' }
  }
  return { label: dateText, dateText: `Há ${diffDays} dias`, tone: 'amber' }
}

export function AdminPage() {
  const { toast, show } = useToast()
  const { speak } = useSpeech()
  const [users, setUsers] = useState<User[]>([])
  const [activeTab, setActiveTab] = useState<'users' | 'levels' | 'schedule' | 'decks' | 'words' | 'feedbacks'>('users')
  const [activeModal, setActiveModal] = useState<'addUser' | 'editUser' | 'deleteUser' | 'addLevel' | 'editLevel' | 'editBalance' | 'viewLeagueUsers' | 'officialDeck' | 'importOfficialDeck' | 'wordOfTheDay' | 'addAcademicLevel' | 'transferStudents' | null>(null)
  
  // Feedbacks e Chamados de Suporte
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([])
  const [loadingFeedbacks, setLoadingFeedbacks] = useState(false)
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'pending' | 'in_review' | 'resolved' | 'bug' | 'suggestion'>('all')
  const [viewingFeedbackImage, setViewingFeedbackImage] = useState<string | null>(null)

  // Importação de Baralho Oficial do Anki
  const [selectedAdminFile, setSelectedAdminFile] = useState<File | null>(null)
  const [importingAdminDeck, setImportingAdminDeck] = useState(false)
  const [adminImportName, setAdminImportName] = useState('')
  const [adminImportDesc, setAdminImportDesc] = useState('')
  const [adminImportLevel, setAdminImportLevel] = useState('Todos')
  const [adminImportPublished, setAdminImportPublished] = useState(true)

  // Novo Usuário Form
  const [newEmail, setNewEmail] = useState('')
  const [newName, setNewName] = useState('')
  const [newInitialPassword, setNewInitialPassword] = useState('aura123')
  const [selectedLevelId, setSelectedLevelId] = useState('')
  const [newTeacherName, setNewTeacherName] = useState('')
  const [showLevelDropdown, setShowLevelDropdown] = useState(false)
  const [showTeacherDropdown, setShowTeacherDropdown] = useState(false)
  const [creating, setCreating] = useState(false)

  // Editar Usuário Form
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [editName, setEditName] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editPassword, setEditPassword] = useState('')
  const [editLevelId, setEditLevelId] = useState('')
  const [editTeacherName, setEditTeacherName] = useState('')
  const [editIsActive, setEditIsActive] = useState(true)
  const [editMustChangePassword, setEditMustChangePassword] = useState(false)
  const [showEditLevelDropdown, setShowEditLevelDropdown] = useState(false)
  const [showEditTeacherDropdown, setShowEditTeacherDropdown] = useState(false)
  const [savingUser, setSavingUser] = useState(false)

  // Pesquisa, Filtros e Ordenação da aba Alunos
  const [studentSearchQuery, setStudentSearchQuery] = useState('')
  const [studentLevelFilter, setStudentLevelFilter] = useState<string>('all')
  const [studentTeacherFilter, setStudentTeacherFilter] = useState<string>('all')
  const [studentSortBy, setStudentSortBy] = useState<'az' | 'za' | 'xp_desc' | 'xp_asc' | 'coins_desc' | 'newest' | 'oldest'>('az')
  const [openFilterDropdown, setOpenFilterDropdown] = useState<'level' | 'teacher' | 'sort' | null>(null)

  // Pesquisa e Filtro da aba Turmas / Níveis
  const [levelSearchQuery, setLevelSearchQuery] = useState('')
  const [levelAcademicFilter, setLevelAcademicFilter] = useState<string>('all')
  const [openLevelFilterDropdown, setOpenLevelFilterDropdown] = useState(false)

  // Excluir Usuário State
  const [userToDelete, setUserToDelete] = useState<User | null>(null)
  const [deletingUser, setDeletingUser] = useState(false)

  // Form Baralho Padrão (2-Step Modal) & Navegação por Pastas / Lista
  const [selectedDeckFolder, setSelectedDeckFolder] = useState<string | null>(null)
  const [deckViewMode, setDeckViewMode] = useState<'folders' | 'list'>('folders')
  const [deckSearchQuery, setDeckSearchQuery] = useState('')
  const [deckLevelFilter, setDeckLevelFilter] = useState<string>('all')
  const [deckSortBy, setDeckSortBy] = useState<'az' | 'za' | 'cards_desc'>('az')
  const [openDeckFilterDropdown, setOpenDeckFilterDropdown] = useState<'level' | 'sort' | null>(null)
  const [expandedDeckFolders, setExpandedDeckFolders] = useState<Record<string, boolean>>({})
  const [deckFormStep, setDeckFormStep] = useState<1 | 2>(1)
  const [officialDecks, setOfficialDecks] = useState<OfficialDeck[]>([])
  const [editingOfficialDeck, setEditingOfficialDeck] = useState<OfficialDeck | null>(null)
  const [offName, setOffName] = useState('')
  const [offDesc, setOffDesc] = useState('')
  const [offLevel, setOffLevel] = useState('Todos')
  const [offPublished, setOffPublished] = useState(true)
  const [offCards, setOffCards] = useState<OfficialCard[]>([{ front: '', back: '', front_audio: false, back_audio: true }])
  const [savingOfficialDeck, setSavingOfficialDeck] = useState(false)

  // Form Palavra do Dia & View Mode
  const [wordsOfTheDay, setWordsOfTheDay] = useState<WordOfTheDay[]>([])
  const [wordViewMode, setWordViewMode] = useState<'grid' | 'list'>('grid')
  const [editingWord, setEditingWord] = useState<WordOfTheDay | null>(null)
  const [wordWord, setWordWord] = useState('')
  const [wordType, setWordType] = useState('substantivo')
  const [wordTranslation, setWordTranslation] = useState('')
  const [wordDefinition, setWordDefinition] = useState('')
  const [wordExample, setWordExample] = useState('')
  const [wordExampleTranslation, setWordExampleTranslation] = useState('')
  const [savingWord, setSavingWord] = useState(false)

const LS_ADMIN_USERS = 'uply_admin_users'
const LS_ADMIN_LEVELS = 'uply_admin_levels'

const DEFAULT_LOCAL_LEVELS: any[] = []

const DEFAULT_LOCAL_STUDENTS: User[] = []

function getLocalAdminUsers(): User[] {
  try {
    const raw = localStorage.getItem(LS_ADMIN_USERS)
    if (raw) return JSON.parse(raw)
    localStorage.setItem(LS_ADMIN_USERS, JSON.stringify(DEFAULT_LOCAL_STUDENTS))
    return DEFAULT_LOCAL_STUDENTS
  } catch {
    return DEFAULT_LOCAL_STUDENTS
  }
}

function saveLocalAdminUsers(usersList: User[]) {
  localStorage.setItem(LS_ADMIN_USERS, JSON.stringify(usersList))
}

function getLocalAdminLevels(): any[] {
  try {
    const raw = localStorage.getItem(LS_ADMIN_LEVELS)
    if (raw) return JSON.parse(raw)
    localStorage.setItem(LS_ADMIN_LEVELS, JSON.stringify(DEFAULT_LOCAL_LEVELS))
    return DEFAULT_LOCAL_LEVELS
  } catch {
    return DEFAULT_LOCAL_LEVELS
  }
}

function saveLocalAdminLevels(levelsList: any[]) {
  localStorage.setItem(LS_ADMIN_LEVELS, JSON.stringify(levelsList))
}

  useEffect(() => {
    loadUsers()
    loadLevels()
    loadOfficialDecks()
    loadWordsOfTheDay()
    loadFeedbacks()
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }, [activeTab])

  async function loadFeedbacks() {
    setLoadingFeedbacks(true)
    try {
      const list = await feedbackService.getFeedbacks()
      setFeedbacks(list)
    } catch {
      // ignore
    } finally {
      setLoadingFeedbacks(false)
    }
  }

  async function handleFeedbackStatus(id: string, newStatus: 'pending' | 'resolved' | 'in_review') {
    await feedbackService.updateStatus(id, newStatus)
    setFeedbacks(prev => prev.map(f => f.id === id ? { ...f, status: newStatus } : f))
    show('Status do chamado atualizado!', 'success')
  }

  async function handleDeleteFeedback(id: string) {
    if (!confirm('Deseja excluir este relato de feedback?')) return
    await feedbackService.deleteFeedback(id)
    setFeedbacks(prev => prev.filter(f => f.id !== id))
    show('Feedback removido!', 'success')
  }

  async function loadUsers() {
    if (isLocalMode || !supabase) {
      const local = getLocalAdminUsers()
      setUsers(local.map(u => ({ ...u, name: u.name || (u as any).full_name || u.nickname })))
      return
    }
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*, level:levels(*)')
        .order('created_at', { ascending: false })
      
      if (error || !data || data.length === 0) {
        const local = getLocalAdminUsers()
        setUsers(local.map(u => ({ ...u, name: u.name || (u as any).full_name || u.nickname })))
        return
      }
      const mapped = data.map((p: any) => ({
        ...p,
        name: p.full_name || p.name || p.nickname || p.email?.split('@')[0],
      }))
      setUsers(mapped)
    } catch {
      const local = getLocalAdminUsers()
      setUsers(local.map(u => ({ ...u, name: u.name || (u as any).full_name || u.nickname })))
    }
  }

  async function loadOfficialDecks() {
    try {
      const decks = await officialDeckService.getOfficialDecks(false)
      setOfficialDecks(decks)
    } catch {
      show('Erro ao carregar baralhos oficiais.', 'error')
    }
  }

  async function loadWordsOfTheDay() {
    try {
      const words = await wordsOfTheDayService.getAllWords()
      setWordsOfTheDay(words.sort((a, b) => a.word.localeCompare(b.word)))
    } catch {
      show('Erro ao carregar palavras do dia.', 'error')
    }
  }

  async function handleCreateUser() {
    if (!newEmail || !newName) return
    if (newInitialPassword.length < 6) {
      show('A senha padrão deve ter no mínimo 6 caracteres.', 'error')
      return
    }

    setCreating(true)
    try {
      const selectedLvl = levels.find(l => l.id === selectedLevelId) || getLocalAdminLevels().find(l => l.id === selectedLevelId)
      const initialXP = selectedLvl ? (selectedLvl.min_xp || 0) : 0
      const trimmedEmail = newEmail.trim().toLowerCase()
      const trimmedName = newName.trim()
      const trimmedPassword = newInitialPassword.trim() || 'aura123'
      const cleanTeacher = newTeacherName.trim() || null

      let createdUserId: string | null = null

      // Tenta registrar no Supabase primeiro para permitir acesso de qualquer aparelho/navegador
      if (supabase) {
        // 1. Prioridade absoluta: SignUp nativo oficial do Supabase GoTrue
        // (Garante encriptação segura, tokens preenchidos e NUNCA corrompe auth.users)
        try {
          const tempClient = createClient(supabaseUrl, supabaseAnonKey, {
            auth: { persistSession: false, autoRefreshToken: false }
          })
          const { data: signUpData, error: signUpErr } = await tempClient.auth.signUp({
            email: trimmedEmail,
            password: trimmedPassword,
            options: {
              data: {
                name: trimmedName,
              }
            }
          })
          if (signUpData?.user?.id) {
            createdUserId = signUpData.user.id
          } else if (signUpErr && (signUpErr.message.includes('already registered') || signUpErr.message.includes('already exist'))) {
            // Se o usuário já existia no Auth, busca id existente para restaurar/atualizar
            const { data: prof } = await supabase
              .from('profiles')
              .select('id')
              .eq('email', trimmedEmail)
              .maybeSingle()
            if (prof?.id) {
              createdUserId = prof.id
            }
          }
        } catch {
          // Fallback
        }

        // 2. Fallback de restauração via RPC caso signUp indique que já existia
        if (!createdUserId) {
          try {
            const { data: rpcUserId, error: rpcErr } = await supabase.rpc('admin_create_student', {
              student_email: trimmedEmail,
              student_password: trimmedPassword,
              student_name: trimmedName,
              student_level_id: selectedLevelId || 'lvl_1',
              student_xp: initialXP,
              student_teacher: cleanTeacher
            })
            if (!rpcErr && rpcUserId) {
              createdUserId = rpcUserId
            }
          } catch {
            // Fallback caso RPC não responda
          }
        }

        // Garante a gravação do perfil no banco Supabase
        if (createdUserId) {
          try {
            await supabase.from('profiles').upsert({ 
              id: createdUserId,
              email: trimmedEmail,
              full_name: trimmedName,
              nickname: trimmedName.split(' ')[0],
              role: 'user',
              level_id: selectedLevelId || 'lvl_1',
              teacher_name: cleanTeacher,
              xp: initialXP,
              must_change_password: true,
              is_active: true
            })
          } catch {
            // ignore
          }
        }
      }

      // Garante também o cadastro e cache no armazenamento local (para modo offline e lista rápida)
      try {
        const newUser = await authService.adminRegisterStudent({
          name: trimmedName,
          email: trimmedEmail,
          initialPassword: trimmedPassword,
          level_id: selectedLevelId || 'lvl_1',
          level: selectedLvl,
          initialXP,
          teacher_name: cleanTeacher
        })
        const currentList = getLocalAdminUsers()
        if (!currentList.some(u => u.email.toLowerCase() === trimmedEmail)) {
          currentList.unshift(newUser)
          saveLocalAdminUsers(currentList)
        }
      } catch {
        // Se já constava localmente, mantém
      }

      setActiveModal(null)
      setNewEmail('')
      setNewName('')
      setNewInitialPassword('aura123')
      setSelectedLevelId('')
      setNewTeacherName('')
      show(`Aluno cadastrado com sucesso com ${initialXP} XP inicial!`, 'success')
      await loadUsers()
    } catch (err: any) {
      show(err.message || 'Erro ao criar usuário.', 'error')
    } finally {
      setCreating(false)
    }
  }

  function handleOpenEditUser(u: User) {
    setEditingUser(u)
    setEditName(getStudentDisplayName(u))
    setEditEmail(u.email)
    setEditPassword('')
    setEditLevelId(u.level_id || u.level?.id || 'lvl_1')
    setEditTeacherName(u.teacher_name || '')
    setEditIsActive(u.is_active !== false)
    setEditMustChangePassword(u.must_change_password ?? false)
    setShowEditLevelDropdown(false)
    setShowEditTeacherDropdown(false)
    setActiveModal('editUser')
  }

  async function handleSaveEditUser() {
    if (!editingUser) return
    if (!editName.trim() || !editEmail.trim()) {
      show('Preencha o nome e o e-mail do aluno.', 'error')
      return
    }

    if (editPassword && editPassword.trim().length > 0 && editPassword.trim().length < 6) {
      show('A nova senha deve ter no mínimo 6 caracteres.', 'error')
      return
    }

    setSavingUser(true)
    try {
      const selectedLvl = levels.find(l => l.id === editLevelId) || levels[0]

      const updated = await authService.adminUpdateStudent(editingUser.id, {
        name: editName.trim(),
        email: editEmail.trim(),
        newPassword: editPassword.trim() || undefined,
        level_id: editLevelId,
        level: selectedLvl,
        teacher_name: editTeacherName.trim() || null,
        is_active: editIsActive,
        must_change_password: editMustChangePassword
      })

      // Atualiza lista local
      const currentList = getLocalAdminUsers()
      const idx = currentList.findIndex(u => u.id === editingUser.id)
      if (idx !== -1) {
        currentList[idx] = { ...currentList[idx], ...updated }
        saveLocalAdminUsers(currentList)
        setUsers([...currentList])
      } else {
        setUsers(prev => prev.map(u => u.id === editingUser.id ? { ...u, ...updated } : u))
      }

      show('Dados do aluno atualizados com sucesso!', 'success')
      setActiveModal(null)
      setEditingUser(null)
      await loadUsers()
    } catch (err: any) {
      show(err.message || 'Erro ao atualizar aluno.', 'error')
    } finally {
      setSavingUser(false)
    }
  }

  async function handleConfirmDeleteUser() {
    if (!userToDelete) return
    setDeletingUser(true)
    try {
      await authService.adminDeleteStudent(userToDelete.id)

      const currentList = getLocalAdminUsers().filter(u => u.id !== userToDelete.id)
      saveLocalAdminUsers(currentList)
      setUsers(prev => prev.filter(u => u.id !== userToDelete.id))

      show(`Aluno ${getStudentDisplayName(userToDelete)} excluído com sucesso.`, 'success')
      setActiveModal(null)
      setUserToDelete(null)
      await loadUsers()
    } catch (err: any) {
      show(err.message || 'Erro ao excluir aluno.', 'error')
    } finally {
      setDeletingUser(false)
    }
  }

  // Official Deck Handlers
  function resetOfficialDeckForm(defaultLevel = 'Todos') {
    setDeckFormStep(1)
    setEditingOfficialDeck(null)
    setOffName('')
    setOffDesc('')
    setOffLevel(defaultLevel)
    setOffPublished(true)
    setOffCards([{ front: '', back: '', front_audio: false, back_audio: true }])
  }

  function openCreateOfficialDeck() {
    resetOfficialDeckForm(selectedDeckFolder || 'Todos')
    setActiveModal('officialDeck')
  }

  async function openEditOfficialDeck(deck: OfficialDeck) {
    setDeckFormStep(1)
    setEditingOfficialDeck(deck)
    setOffName(deck.name)
    setOffDesc(deck.description || '')
    setOffLevel(deck.level || deck.category || 'Todos')
    setOffPublished(deck.is_published)
    
    let cards = deck.cards || []
    if (cards.length === 0) {
      const fullDeck = await officialDeckService.getOfficialDeckById(deck.id)
      if (fullDeck && fullDeck.cards) {
        cards = fullDeck.cards
      }
    }

    setOffCards(cards.length > 0 ? cards.map(c => ({ ...c, front_audio: false, back_audio: c.back_audio !== false })) : [{ front: '', back: '', front_audio: false, back_audio: true }])
    setActiveModal('officialDeck')
  }

  async function handleSaveOfficialDeck() {
    if (!offName.trim()) return
    setSavingOfficialDeck(true)
    const validCards = offCards
      .filter(c => c.front.trim() || c.front_image || c.back.trim() || c.back_image)
      .map(c => ({
        ...c,
        front_audio: false,
        back_audio: c.back_audio && isEnglishText(c.back),
      }))
    
    try {
      if (editingOfficialDeck) {
        await officialDeckService.updateOfficialDeck(editingOfficialDeck.id, {
          name: offName.trim(),
          description: offDesc.trim(),
          level: offLevel,
          category: offLevel,
          is_published: offPublished,
          cards: validCards,
        })
        show('Baralho padrão atualizado! ✨', 'success')
      } else {
        await officialDeckService.createOfficialDeck({
          name: offName.trim(),
          description: offDesc.trim(),
          level: offLevel,
          category: offLevel,
          is_published: offPublished,
          cards: validCards,
        })
        show('Baralho padrão criado com sucesso! 🚀', 'success')
      }
      const targetFolder = offLevel || 'Todos'
      setActiveModal(null)
      resetOfficialDeckForm(targetFolder)
      await loadOfficialDecks()
      setSelectedDeckFolder(targetFolder)
    } catch {
      show('Erro ao salvar baralho padrão.', 'error')
    } finally {
      setSavingOfficialDeck(false)
    }
  }

  async function handleTogglePublish(id: string) {
    try {
      const nextState = await officialDeckService.togglePublish(id)
      show(nextState ? 'Baralho publicado na Loja! 🌐' : 'Baralho ocultado da Loja. 🔒', 'info')
      await loadOfficialDecks()
    } catch {
      show('Erro ao alterar status de publicação.', 'error')
    }
  }

  async function handleDeleteOfficialDeck(id: string) {
    if (!confirm('Excluir este baralho padrão permanentemente?')) return
    try {
      await officialDeckService.deleteOfficialDeck(id)
      show('Baralho padrão removido.', 'success')
      await loadOfficialDecks()
    } catch {
      show('Erro ao excluir baralho padrão.', 'error')
    }
  }

  // Handlers para Importação de Baralho Oficial (Anki)
  function handleAdminFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setSelectedAdminFile(file)
    setAdminImportName(file.name.replace(/\.apkg(\.zip)?$/i, ''))
    setAdminImportDesc('')
    setAdminImportLevel(selectedDeckFolder || 'Todos')
    setAdminImportPublished(true)
    setActiveModal('importOfficialDeck')
  }

  async function handleConfirmAdminImport() {
    if (!selectedAdminFile || !adminImportName.trim()) return
    setImportingAdminDeck(true)
    try {
      const { cards } = await ankiService.parseAnkiFile(selectedAdminFile, adminImportName.trim())
      if (!cards || cards.length === 0) {
        throw new Error('Nenhum card encontrado no arquivo selecionado.')
      }

      const validCards: OfficialCard[] = cards
        .filter(c => c.front.trim() || c.front_image || c.back.trim() || c.back_image)
        .map(c => ({
          front: c.front,
          back: c.back,
          front_image: c.front_image || undefined,
          back_image: c.back_image || undefined,
          front_audio: false,
          back_audio: isEnglishText(c.back),
        }))

      await officialDeckService.createOfficialDeck({
        name: adminImportName.trim(),
        description: adminImportDesc.trim(),
        level: adminImportLevel,
        category: adminImportLevel,
        is_published: adminImportPublished,
        cards: validCards,
      })

      const targetFolder = adminImportLevel || 'Todos'
      show(`${validCards.length} cards importados na pasta "${targetFolder}"! ✨`, 'success')
      setActiveModal(null)
      setSelectedAdminFile(null)
      const input = document.getElementById('anki-admin-import') as HTMLInputElement | null
      if (input) input.value = ''
      await loadOfficialDecks()
      setSelectedDeckFolder(targetFolder)
    } catch (err: any) {
      show(err.message || 'Erro ao importar baralho oficial.', 'error')
    } finally {
      setImportingAdminDeck(false)
    }
  }

  // Word of the Day Handlers
  function resetWordForm() {
    setEditingWord(null)
    setWordWord('')
    setWordType('substantivo')
    setWordTranslation('')
    setWordDefinition('')
    setWordExample('')
    setWordExampleTranslation('')
  }

  function openCreateWord() {
    resetWordForm()
    setActiveModal('wordOfTheDay')
  }

  function openEditWord(word: WordOfTheDay) {
    setEditingWord(word)
    setWordWord(word.word)
    setWordType(word.type || 'substantivo')
    setWordTranslation(word.translation)
    setWordDefinition(word.definition)
    setWordExample(word.example)
    setWordExampleTranslation(word.exampleTranslation)
    setActiveModal('wordOfTheDay')
  }

  async function handleSaveWord() {
    if (!wordWord.trim() || !wordTranslation.trim() || !wordDefinition.trim()) return
    setSavingWord(true)

    const payload = {
      word: wordWord.trim(),
      type: wordType.trim(),
      translation: wordTranslation.trim(),
      definition: wordDefinition.trim(),
      example: wordExample.trim(),
      exampleTranslation: wordExampleTranslation.trim(),
    }

    try {
      if (editingWord && editingWord.id) {
        await wordsOfTheDayService.updateWord(editingWord.id, payload)
        show('Palavra do dia atualizada! ✨', 'success')
      } else {
        await wordsOfTheDayService.addWord(payload)
        show('Palavra do dia adicionada com sucesso! 🚀', 'success')
      }
      setActiveModal(null)
      resetWordForm()
      await loadWordsOfTheDay()
    } catch {
      show('Erro ao salvar palavra do dia.', 'error')
    } finally {
      setSavingWord(false)
    }
  }

  async function handleDeleteWord(id: string) {
    if (!confirm('Excluir esta palavra do dia permanentemente?')) return
    try {
      await wordsOfTheDayService.deleteWord(id)
      show('Palavra do dia removida.', 'success')
      await loadWordsOfTheDay()
    } catch {
      show('Erro ao excluir palavra do dia.', 'error')
    }
  }

  // Handlers para Imagem e Audio nos Cards do Baralho Padrão
  async function handleCardImageUpload(e: React.ChangeEvent<HTMLInputElement>, index: number, side: 'front' | 'back') {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const imageUrl = await imageStorageService.uploadCardImageFile(file)
      const updated = [...offCards]
      if (side === 'front') {
        updated[index].front_image = imageUrl
      } else {
        updated[index].back_image = imageUrl
      }
      setOffCards(updated)
    } catch {
      show('Erro ao processar imagem.', 'error')
    }
  }

  function handleCardImageUrlChange(url: string, index: number, side: 'front' | 'back') {
    const updated = [...offCards]
    if (side === 'front') {
      updated[index].front_image = url.trim() ? url.trim() : undefined
    } else {
      updated[index].back_image = url.trim() ? url.trim() : undefined
    }
    setOffCards(updated)
  }

  async function handleCardPaste(e: React.ClipboardEvent, index: number, side: 'front' | 'back') {
    const items = e.clipboardData?.items
    if (!items) return
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile()
        if (file) {
          e.preventDefault()
          try {
            const imageUrl = await imageStorageService.uploadCardImageFile(file)
            const updated = [...offCards]
            if (side === 'front') {
              updated[index].front_image = imageUrl
            } else {
              updated[index].back_image = imageUrl
            }
            setOffCards(updated)
            show('Imagem enviada e colada no card com sucesso! ✨', 'success')
          } catch {
            show('Erro ao colar imagem.', 'error')
          }
        }
      }
    }
  }

  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [adjustXP, setAdjustXP] = useState<string | number>(0)
  const [adjustCoins, setAdjustCoins] = useState<string | number>(0)
  const [updatingBalance, setUpdatingBalance] = useState(false)

  async function handleUpdateBalance() {
    if (!selectedUser) return
    setUpdatingBalance(true)
    const xpToAdd = parseInt(adjustXP.toString()) || 0
    const coinsToAdd = parseInt(adjustCoins.toString()) || 0

    try {
      if (isLocalMode || !supabase) {
        const currentList = getLocalAdminUsers()
        const idx = currentList.findIndex(u => u.id === selectedUser.id)
        if (idx !== -1) {
          currentList[idx] = {
            ...currentList[idx],
            xp: Math.max(0, (currentList[idx].xp || 0) + xpToAdd),
            coins: Math.max(0, (currentList[idx].coins || 0) + coinsToAdd)
          }
          saveLocalAdminUsers(currentList)
          setUsers([...currentList])
        }

        // Se for o usuário conectado atualmente, sincronizar também uply_user e economia
        const rawUser = localStorage.getItem('uply_user')
        if (rawUser) {
          const currentLogged = JSON.parse(rawUser)
          if (currentLogged.id === selectedUser.id || selectedUser.id === 'user_1') {
            currentLogged.xp = Math.max(0, (currentLogged.xp || 0) + xpToAdd)
            currentLogged.coins = Math.max(0, (currentLogged.coins || 0) + coinsToAdd)
            localStorage.setItem('uply_user', JSON.stringify(currentLogged))
          }
        }
        const savedEco = localStorage.getItem('uply_economy_state')
        if (savedEco) {
          const eco = JSON.parse(savedEco)
          eco.xp = Math.max(0, (eco.xp || 0) + xpToAdd)
          eco.coins = Math.max(0, (eco.coins || 0) + coinsToAdd)
          localStorage.setItem('uply_economy_state', JSON.stringify(eco))
          window.dispatchEvent(new CustomEvent('uply_economy_sync'))
        }

        show('Saldo atualizado com sucesso!', 'success')
        setActiveModal(null)
        return
      }

      try {
        const { error } = await supabase.rpc('add_user_reward', {
          user_id: selectedUser.id,
          xp_to_add: xpToAdd,
          coins_to_add: coinsToAdd
        })
        if (error) {
          await supabase.from('profiles').update({
            xp: Math.max(0, (selectedUser.xp || 0) + xpToAdd),
            coins: Math.max(0, (selectedUser.coins || 0) + coinsToAdd)
          }).eq('id', selectedUser.id)
        }
      } catch {
        await supabase.from('profiles').update({
          xp: Math.max(0, (selectedUser.xp || 0) + xpToAdd),
          coins: Math.max(0, (selectedUser.coins || 0) + coinsToAdd)
        }).eq('id', selectedUser.id)
      }
      show('Saldo atualizado com sucesso!', 'success')
      setActiveModal(null)
      await loadUsers()
    } catch {
      show('Erro ao atualizar saldo.', 'error')
    } finally {
      setUpdatingBalance(false)
    }
  }

  const [levels, setLevels] = useState<any[]>([])
  const [editingLevel, setEditingLevel] = useState<any>(null)
  const [newLevelName, setNewLevelName] = useState('')
  const [newLevelCode, setNewLevelCode] = useState('H001')
  const [newLevelXP, setNewLevelXP] = useState<string | number>(0)
  const [newLevelColor, setNewLevelColor] = useState('#2563EB')
  const [newLevelAcademicLevel, setNewLevelAcademicLevel] = useState<string>(OFFICIAL_ACADEMIC_LEVELS[0].label)
  const [newLevelTeacherName, setNewLevelTeacherName] = useState<string>('')
  const [newLevelScheduleDays, setNewLevelScheduleDays] = useState<string[]>([])
  const [newLevelStartTime, setNewLevelStartTime] = useState<string>('')
  const [newLevelEndTime, setNewLevelEndTime] = useState<string>('')
  const [expandedAcademicLevels, setExpandedAcademicLevels] = useState<Record<string, boolean>>({})
  const [scheduleTeacherFilter, setScheduleTeacherFilter] = useState<string>('all')
  const [scheduleAcademicFilter, setScheduleAcademicFilter] = useState<string>('all')
  const [transferTargetTurmaId, setTransferTargetTurmaId] = useState<string>('')
  const [transferSourceFilter, setTransferSourceFilter] = useState<string>('all')
  const [transferSearchQuery, setTransferSearchQuery] = useState<string>('')
  const [transferSelectedIds, setTransferSelectedIds] = useState<string[]>([])
  const [transferringStudents, setTransferringStudents] = useState<boolean>(false)
  const [availableAcademicLevels, setAvailableAcademicLevels] = useState<string[]>(() => OFFICIAL_ACADEMIC_LEVELS.map(l => l.label))
  const [newAcademicLevelInput, setNewAcademicLevelInput] = useState('')

  function handleAcademicLevelChange(lvlLabel: string) {
    setNewLevelAcademicLevel(lvlLabel)
    const cfg = getAcademicLevelConfig(lvlLabel)
    setNewLevelColor(cfg.color)
    if (!editingLevel) {
      const nextCode = generateNextTurmaCode(cfg.prefix, levels)
      setNewLevelCode(nextCode)
    }
  }

  function handleCreateAcademicLevel() {
    const trimmed = newAcademicLevelInput.trim()
    if (!trimmed) {
      show('Informe o nome do nível pedagógico.', 'error')
      return
    }
    const updated = addCustomAcademicLevel(trimmed)
    setAvailableAcademicLevels([...updated])
    setNewLevelAcademicLevel(trimmed)
    show(`Nível pedagógico "${trimmed}" cadastrado com sucesso!`, 'success')
    setActiveModal(null)
    setNewAcademicLevelInput('')
  }

  const PRESET_COLORS = ['#2563EB', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4']

  const LS_TURMAS_META = 'auraup_turmas_metadata'

  function getTurmasLocalMeta(): Record<string, { code?: string; academic_level?: string; color?: string; teacher_name?: string | null; schedule_days?: string[]; schedule_time?: string | null }> {
    try {
      const raw = localStorage.getItem(LS_TURMAS_META)
      return raw ? JSON.parse(raw) : {}
    } catch {
      return {}
    }
  }

  function saveTurmaLocalMeta(
    id: string,
    meta: {
      code?: string
      academic_level?: string
      color?: string
      teacher_name?: string | null
      schedule_days?: string[]
      schedule_time?: string | null
    }
  ) {
    try {
      const all = getTurmasLocalMeta()
      all[id] = { ...all[id], ...meta }
      localStorage.setItem(LS_TURMAS_META, JSON.stringify(all))
    } catch { /* ignore */ }
  }

  function openCreateTurmaForLevel(acadLevelLabel?: string) {
    setEditingLevel(null)
    const targetLabel = acadLevelLabel || OFFICIAL_ACADEMIC_LEVELS[0].label
    const cfg = getAcademicLevelConfig(targetLabel)
    const nextCode = generateNextTurmaCode(cfg.prefix, levels)
    setNewLevelName('')
    setNewLevelCode(nextCode)
    setNewLevelXP(0)
    setNewLevelColor(cfg.color)
    setNewLevelAcademicLevel(targetLabel)
    setNewLevelTeacherName('')
    setNewLevelScheduleDays([])
    setNewLevelStartTime('')
    setNewLevelEndTime('')
    setActiveModal('addLevel')
  }

  const transferTargetTurma = useMemo(
    () => levels.find(l => l.id === transferTargetTurmaId) || null,
    [levels, transferTargetTurmaId]
  )

  function openTransferStudentsModal(acadLevelLabel?: string) {
    // Se clicado a partir de um nível específico que já possui uma turma com alunos, pré-filtra a origem para facilitar
    if (acadLevelLabel) {
      const levelTurmas = levels.filter(l => getAcademicLevel(l) === acadLevelLabel)
      const firstWithStudents = levelTurmas.find(t =>
        allStudents.some(s => s.level_id === t.id || s.level?.id === t.id)
      )
      setTransferSourceFilter(firstWithStudents ? firstWithStudents.id : 'all')
    } else {
      setTransferSourceFilter('all')
    }
    setTransferTargetTurmaId('')
    setTransferSearchQuery('')
    setTransferSelectedIds([])
    setActiveModal('transferStudents')
  }

  async function handleTransferStudents() {
    if (!transferTargetTurma || transferSelectedIds.length === 0) return
    setTransferringStudents(true)

    const targetId = transferTargetTurma.id
    const targetTeacher = transferTargetTurma.teacher_name?.trim() || null
    const selectedSet = new Set(transferSelectedIds)

    try {
      // 1. Atualização segura no Supabase: altera SOMENTE level_id (e teacher_name se definido na turma destino).
      // NÃO toca em auth.users, decks, cards, reviews, activity, xp, coins, streak ou email.
      if (supabase && !isLocalMode) {
        const updatePayload: Record<string, any> = { level_id: targetId }
        if (targetTeacher) {
          updatePayload.teacher_name = targetTeacher
        }

        let { error } = await supabase
          .from('profiles')
          .update(updatePayload)
          .in('id', transferSelectedIds)

        // Fallback seguro caso a coluna teacher_name não exista
        if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('teacher_name'))) {
          const retry = await supabase
            .from('profiles')
            .update({ level_id: targetId })
            .in('id', transferSelectedIds)
          error = retry.error
        }

        if (error) {
          console.error('Erro ao transferir alunos:', error)
          show('Erro ao transferir alunos. Nenhum dado foi perdido.', 'error')
          return
        }
      }

      // 2. Sincroniza cache local mantendo 100% dos demais campos do aluno
      const currentLocalUsers = getLocalAdminUsers()
      let changedLocal = false
      for (const u of currentLocalUsers) {
        if (selectedSet.has(u.id)) {
          u.level_id = targetId
          u.level = transferTargetTurma
          if (targetTeacher) u.teacher_name = targetTeacher
          changedLocal = true
        }
      }
      if (changedLocal) {
        saveLocalAdminUsers(currentLocalUsers)
      }

      // 3. Atualiza estado em memória imediatamente e recarrega do servidor
      setUsers(prev =>
        prev.map(u =>
          selectedSet.has(u.id)
            ? {
                ...u,
                level_id: targetId,
                level: transferTargetTurma,
                teacher_name: targetTeacher || u.teacher_name,
              }
            : u
        )
      )

      const count = transferSelectedIds.length
      show(
        `${count} ${count === 1 ? 'aluno transferido' : 'alunos transferidos'} com segurança para "${transferTargetTurma.name}"!`,
        'success'
      )
      setActiveModal(null)
      setTransferTargetTurmaId('')
      setTransferSelectedIds([])
      await loadUsers()
    } catch (err) {
      console.error('Erro inesperado ao transferir alunos:', err)
      show('Erro inesperado ao transferir alunos.', 'error')
    } finally {
      setTransferringStudents(false)
    }
  }

  function openEditTurmaModal(lvl: any) {
    setEditingLevel(lvl)
    const cfg = getAcademicLevelConfig(lvl)
    setNewLevelName(lvl.name)
    setNewLevelCode(lvl.code || generateNextTurmaCode(cfg.prefix, levels.filter(l => l.id !== lvl.id)))
    setNewLevelXP(lvl.min_xp)
    setNewLevelColor(lvl.color || cfg.color)
    setNewLevelAcademicLevel(lvl.academic_level || cfg.label)
    setNewLevelTeacherName(lvl.teacher_name || '')
    setNewLevelScheduleDays(Array.isArray(lvl.schedule_days) ? lvl.schedule_days : [])
    const { start, end } = splitScheduleTime(lvl.schedule_time)
    setNewLevelStartTime(start)
    setNewLevelEndTime(end)
    setActiveModal('editLevel')
  }

  async function loadLevels() {
    if (isLocalMode || !supabase) {
      const local = getLocalAdminLevels()
      const localMeta = getTurmasLocalMeta()
      const withCodes = local.map((l: any, idx: number) => {
        const meta = localMeta[l.id] || {}
        const cfg = getAcademicLevelConfig(l)
        const countBefore = local.slice(0, idx).filter((x: any) => getAcademicLevelConfig(x).prefix === cfg.prefix).length
        const teacher = (l.teacher_name !== undefined && l.teacher_name !== null) ? l.teacher_name : (meta.teacher_name || null)
        const scheduleDays = Array.isArray(l.schedule_days) && l.schedule_days.length > 0
          ? l.schedule_days
          : (Array.isArray(meta.schedule_days) ? meta.schedule_days : [])
        const scheduleTime = l.schedule_time || meta.schedule_time || null
        return { 
          ...l, 
          code: l.code || meta.code || `${cfg.prefix}${String(countBefore + 1).padStart(3, '0')}`, 
          color: l.color || meta.color || cfg.color,
          teacher_name: teacher,
          schedule_days: scheduleDays,
          schedule_time: scheduleTime,
        }
      })
      setLevels(withCodes)
      return
    }
    try {
      const { data, error } = await supabase.from('levels').select('*').order('min_xp', { ascending: true })
      if (error || !data || data.length === 0) {
        setLevels(getLocalAdminLevels())
        return
      }
      const localMeta = getTurmasLocalMeta()
      const enriched = data.map((lvl: any, idx: number) => {
        const meta = localMeta[lvl.id] || {}
        const acadLevel = lvl.academic_level || meta.academic_level || getAcademicLevel(lvl)
        const cfg = getAcademicLevelConfig(acadLevel)
        const countBefore = data.slice(0, idx).filter((x: any) => {
          const xMeta = localMeta[x.id] || {}
          const xAcad = x.academic_level || xMeta.academic_level || getAcademicLevel(x)
          return getAcademicLevelConfig(xAcad).prefix === cfg.prefix
        }).length
        const fallbackCode = `${cfg.prefix}${String(countBefore + 1).padStart(3, '0')}`
        const teacher = (lvl.teacher_name !== undefined && lvl.teacher_name !== null) 
          ? lvl.teacher_name 
          : (meta.teacher_name || null)
        const scheduleDays = Array.isArray(lvl.schedule_days) && lvl.schedule_days.length > 0
          ? lvl.schedule_days
          : (Array.isArray(meta.schedule_days) ? meta.schedule_days : [])
        const scheduleTime = lvl.schedule_time || meta.schedule_time || null
        return {
          ...lvl,
          academic_level: acadLevel,
          code: lvl.code || meta.code || fallbackCode,
          color: lvl.color || meta.color || cfg.color,
          teacher_name: teacher,
          schedule_days: scheduleDays,
          schedule_time: scheduleTime,
        }
      })
      setLevels(enriched)
    } catch {
      setLevels(getLocalAdminLevels())
    }
  }

  async function handleCreateLevel() {
    const minXp = parseInt(newLevelXP.toString()) || 0
    const acadLevel = newLevelAcademicLevel || OFFICIAL_ACADEMIC_LEVELS[0].label
    const cfg = getAcademicLevelConfig(acadLevel)
    const code = newLevelCode || generateNextTurmaCode(cfg.prefix, levels)
    const color = newLevelColor || cfg.color
    const teacher = newLevelTeacherName.trim() || null
    const scheduleDays = WEEK_DAYS.filter(d => newLevelScheduleDays.includes(d.key)).map(d => d.key)
    const scheduleTime = buildScheduleTime(newLevelStartTime, newLevelEndTime)

    if (isLocalMode || !supabase) {
      const newLvl = {
        id: 'lvl_' + generateId(),
        name: newLevelName.trim() || `${code} - Nova Turma`,
        code: code,
        min_xp: minXp,
        color: color,
        academic_level: acadLevel,
        teacher_name: teacher,
        schedule_days: scheduleDays,
        schedule_time: scheduleTime,
      }
      const list = getLocalAdminLevels()
      list.push(newLvl)
      list.sort((a, b) => a.min_xp - b.min_xp)
      saveLocalAdminLevels(list)
      saveTurmaLocalMeta(newLvl.id, {
        code,
        academic_level: acadLevel,
        color,
        teacher_name: teacher,
        schedule_days: scheduleDays,
        schedule_time: scheduleTime,
      })
      setLevels(list)
      show('Turma criada!', 'success')
      setActiveModal(null)
      setNewLevelName('')
      setNewLevelXP(0)
      setNewLevelTeacherName('')
      setNewLevelScheduleDays([])
      setNewLevelStartTime('')
      setNewLevelEndTime('')
      return
    }

    const newId = 'lvl_' + generateId()
    const payload: any = {
      id: newId,
      name: newLevelName.trim() || `${code} - Nova Turma`,
      code: code,
      min_xp: minXp,
      color: color,
      academic_level: acadLevel,
      teacher_name: teacher,
      schedule_days: scheduleDays,
      schedule_time: scheduleTime,
    }

    // 1. Tenta salvar tudo (incluindo schedule_days e schedule_time)
    let res = await supabase.from('levels').insert(payload).select()
    let error = res.error
    let createdItem = res.data?.[0]

    // 2. Se falhar porque schedule_days/schedule_time ainda não existem no Supabase, remove-as e mantém o resto
    if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('schedule_days') || error.message?.includes('schedule_time'))) {
      delete payload.schedule_days
      delete payload.schedule_time
      const retrySchedule = await supabase.from('levels').insert(payload).select()
      error = retrySchedule.error
      createdItem = retrySchedule.data?.[0]
    }

    // 3. Se ainda falhar por colunas extras ausentes no schema, remove-as
    if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('code') || error.message?.includes('academic_level') || error.message?.includes('teacher_name'))) {
      delete payload.code
      delete payload.academic_level
      delete payload.teacher_name
      const retry = await supabase.from('levels').insert(payload).select()
      error = retry.error
      createdItem = retry.data?.[0]
    }

    // 4. Fallback estrito: colunas essenciais originais (sempre enviando id)
    if (error) {
      const basicPayload = {
        id: newId,
        name: newLevelName.trim() || `${code} - Nova Turma`,
        min_xp: minXp,
        color: color,
      }
      const retryBasic = await supabase.from('levels').insert(basicPayload).select()
      error = retryBasic.error
      createdItem = retryBasic.data?.[0]
    }

    if (error) {
      console.error('Erro ao criar turma:', error)
      show(`Erro ao criar turma: ${error.message || 'verifique o console'}`, 'error')
    } else {
      if (createdItem?.id) {
        saveTurmaLocalMeta(createdItem.id, {
          code,
          academic_level: acadLevel,
          color,
          teacher_name: teacher,
          schedule_days: scheduleDays,
          schedule_time: scheduleTime,
        })
      }
      show('Turma criada com sucesso!', 'success')
      setActiveModal(null)
      setNewLevelName('')
      setNewLevelXP(0)
      setNewLevelTeacherName('')
      setNewLevelScheduleDays([])
      setNewLevelStartTime('')
      setNewLevelEndTime('')
      loadLevels()
    }
  }

  async function handleUpdateLevel() {
    if (!editingLevel) return
    const minXp = parseInt(newLevelXP.toString()) || 0
    const acadLevel = newLevelAcademicLevel || OFFICIAL_ACADEMIC_LEVELS[0].label
    const cfg = getAcademicLevelConfig(acadLevel)
    const code = newLevelCode || editingLevel.code || generateNextTurmaCode(cfg.prefix, levels.filter(l => l.id !== editingLevel.id))
    const color = newLevelColor || cfg.color
    const teacher = newLevelTeacherName.trim() || null
    const scheduleDays = WEEK_DAYS.filter(d => newLevelScheduleDays.includes(d.key)).map(d => d.key)
    const scheduleTime = buildScheduleTime(newLevelStartTime, newLevelEndTime)

    // Propaga o professor para todos os alunos que pertencem a esta turma
    async function propagateTeacherToStudents(turmaId: string, profName: string | null) {
      if (!profName) return
      // 1. Supabase
      if (supabase && !isLocalMode) {
        try {
          await supabase
            .from('profiles')
            .update({ teacher_name: profName })
            .eq('level_id', turmaId)
        } catch (e) {
          console.error('Erro ao vincular alunos ao professor no Supabase:', e)
        }
      }
      // 2. Local
      const currentUsers = getLocalAdminUsers()
      let updated = false
      for (const u of currentUsers) {
        if (u.level_id === turmaId || u.level?.id === turmaId) {
          u.teacher_name = profName
          updated = true
        }
      }
      if (updated) {
        saveLocalAdminUsers(currentUsers)
        setUsers([...currentUsers])
      }
    }

    if (isLocalMode || !supabase) {
      const list = getLocalAdminLevels()
      const idx = list.findIndex(l => l.id === editingLevel.id)
      if (idx !== -1) {
        list[idx] = {
          ...list[idx],
          name: newLevelName.trim() || list[idx].name,
          code: code,
          min_xp: minXp,
          color: color,
          academic_level: acadLevel,
          teacher_name: teacher,
          schedule_days: scheduleDays,
          schedule_time: scheduleTime,
        }
        list.sort((a, b) => a.min_xp - b.min_xp)
        saveLocalAdminLevels(list)
        saveTurmaLocalMeta(editingLevel.id, {
          code,
          academic_level: acadLevel,
          color,
          teacher_name: teacher,
          schedule_days: scheduleDays,
          schedule_time: scheduleTime,
        })
        setLevels(list)
        await propagateTeacherToStudents(editingLevel.id, teacher)
        show(teacher ? `Turma atualizada e alunos atrelados ao Prof. ${teacher}!` : 'Turma atualizada!', 'success')
        setActiveModal(null)
        setEditingLevel(null)
        setNewLevelName('')
        setNewLevelXP(0)
        setNewLevelTeacherName('')
        setNewLevelScheduleDays([])
        setNewLevelStartTime('')
        setNewLevelEndTime('')
        loadUsers()
      }
      return
    }

    const payload: any = {
      name: newLevelName.trim(),
      code: code,
      min_xp: minXp,
      color: color,
      academic_level: acadLevel,
      teacher_name: teacher,
      schedule_days: scheduleDays,
      schedule_time: scheduleTime,
    }

    // 1. Tenta atualizar com todos os campos (incluindo schedule_days e schedule_time)
    let { error } = await supabase.from('levels').update(payload).eq('id', editingLevel.id)

    // 2. Se falhar porque schedule_days/schedule_time ainda não existem no Supabase, remove-as e tenta novamente
    if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('schedule_days') || error.message?.includes('schedule_time'))) {
      delete payload.schedule_days
      delete payload.schedule_time
      const retrySchedule = await supabase.from('levels').update(payload).eq('id', editingLevel.id)
      error = retrySchedule.error
    }

    // 3. Se ainda falhar por coluna não encontrada (PGRST204 / 42703), remove campos extras
    if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('code') || error.message?.includes('academic_level') || error.message?.includes('teacher_name'))) {
      delete payload.code
      delete payload.academic_level
      delete payload.teacher_name
      const retry = await supabase.from('levels').update(payload).eq('id', editingLevel.id)
      error = retry.error
    }

    // 4. Fallback de garantia: apenas as colunas padrão originais
    if (error) {
      const basicPayload = {
        name: newLevelName.trim(),
        min_xp: minXp,
        color: color,
      }
      const retryBasic = await supabase.from('levels').update(basicPayload).eq('id', editingLevel.id)
      error = retryBasic.error
    }

    if (error) {
      console.error('Erro ao atualizar turma:', error)
      show('Erro ao atualizar turma.', 'error')
    } else {
      // Salva no cache local para persistir cor, código, nível, professor e horários imediatamente
      saveTurmaLocalMeta(editingLevel.id, {
        code,
        academic_level: acadLevel,
        color,
        teacher_name: teacher,
        schedule_days: scheduleDays,
        schedule_time: scheduleTime,
      })

      // Propaga o professor para todos os alunos que fazem parte desta turma
      await propagateTeacherToStudents(editingLevel.id, teacher)

      try {
        await supabase.rpc('sync_league_xp', {
          target_level_id: editingLevel.id,
          new_min_xp: minXp
        })
      } catch { /* ignore */ }

      show(teacher ? `Turma atualizada e alunos atrelados ao Prof. ${teacher}!` : 'Turma atualizada com sucesso!', 'success')
      setActiveModal(null)
      setEditingLevel(null)
      setNewLevelName('')
      setNewLevelXP(0)
      setNewLevelTeacherName('')
      setNewLevelScheduleDays([])
      setNewLevelStartTime('')
      setNewLevelEndTime('')
      loadLevels()
      loadUsers()
    }
  }

  async function handleDeleteLevel() {
    if (!editingLevel) return
    if (!confirm('Tem certeza que deseja remover esta turma?')) return

    if (isLocalMode || !supabase) {
      const list = getLocalAdminLevels().filter(l => l.id !== editingLevel.id)
      saveLocalAdminLevels(list)
      setLevels(list)
      show('Turma removida!', 'success')
      setActiveModal(null)
      setEditingLevel(null)
      return
    }

    const { count, error: countError } = await supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('level_id', editingLevel.id)
    if (countError) return show('Erro ao verificar alunos.', 'error')
    if (count && count > 0) return show(`Não é possível deletar turma com ${count} alunos.`, 'error')
    
    const { error } = await supabase.from('levels').delete().eq('id', editingLevel.id)
    if (error) show('Erro ao deletar turma.', 'error')
    else {
      try {
        const meta = getTurmasLocalMeta()
        delete meta[editingLevel.id]
        localStorage.setItem(LS_TURMAS_META, JSON.stringify(meta))
      } catch { /* ignore */ }
      show('Turma removida!', 'success')
      setActiveModal(null)
      setEditingLevel(null)
      loadLevels()
      loadUsers()
    }
  }

  const [selectedLevelFilter, setSelectedLevelFilter] = useState<string | null>(null)
  const allStudents = useMemo(() => users.filter(u => u.role === 'user'), [users])
  const leagueStudents = users.filter(u => u.role === 'user' && u.level_id === selectedLevelFilter)

  // Lista dinâmica de Professores (apenas perfis com acesso de administrador)
  const adminTeachers = useMemo(() => {
    const teacherSet = new Set<string>()
    teacherSet.add('Juliano')
    teacherSet.add('Julian')
    users
      .filter(u => u.role === 'admin')
      .forEach(admin => {
        const clean = normalizeAdminTeacherName(admin)
        if (clean) teacherSet.add(clean)
      })
    return Array.from(teacherSet)
  }, [users])

  // Alunos filtrados por pesquisa de nome, turma, professor e ordenados
  const filteredStudents = useMemo(() => {
    const query = normalizeSearchText(studentSearchQuery)

    const filtered = allStudents.filter(u => {
      // 1. Filtro por nome / apelido / email (simultâneo conforme digita)
      if (query) {
        const displayName = normalizeSearchText(getStudentDisplayName(u))
        const fullName = normalizeSearchText((u as any).full_name)
        const nickname = normalizeSearchText(u.nickname)
        const email = normalizeSearchText(u.email)
        const matchesQuery =
          displayName.includes(query) ||
          fullName.includes(query) ||
          nickname.includes(query) ||
          email.includes(query)
        if (!matchesQuery) return false
      }

      // 2. Filtro por Turma
      if (studentLevelFilter !== 'all') {
        const userLvlId = u.level_id || u.level?.id || ''
        if (userLvlId !== studentLevelFilter) return false
      }

      // 3. Filtro por Professor (apenas professores válidos cadastrados)
      if (studentTeacherFilter !== 'all') {
        const teacher = (u.teacher_name || '').trim()
        if (teacher.toLowerCase() !== studentTeacherFilter.toLowerCase()) return false
      }

      return true
    })

    // 4. Ordenação
    return [...filtered].sort((a, b) => {
      if (studentSortBy === 'az') {
        return getStudentDisplayName(a).localeCompare(getStudentDisplayName(b), 'pt-BR', { sensitivity: 'base' })
      }
      if (studentSortBy === 'za') {
        return getStudentDisplayName(b).localeCompare(getStudentDisplayName(a), 'pt-BR', { sensitivity: 'base' })
      }
      if (studentSortBy === 'xp_desc') {
        return (b.xp || 0) - (a.xp || 0)
      }
      if (studentSortBy === 'xp_asc') {
        return (a.xp || 0) - (b.xp || 0)
      }
      if (studentSortBy === 'coins_desc') {
        return (b.coins || 0) - (a.coins || 0)
      }
      if (studentSortBy === 'newest') {
        const dateA = a.created_at ? new Date(a.created_at).getTime() : 0
        const dateB = b.created_at ? new Date(b.created_at).getTime() : 0
        return dateB - dateA
      }
      if (studentSortBy === 'oldest') {
        const dateA = a.created_at ? new Date(a.created_at).getTime() : 0
        const dateB = b.created_at ? new Date(b.created_at).getTime() : 0
        return dateA - dateB
      }
      return 0
    })
  }, [allStudents, studentSearchQuery, studentLevelFilter, studentTeacherFilter, studentSortBy])

  const hasActiveStudentFilters =
    studentSearchQuery.trim() !== '' ||
    studentLevelFilter !== 'all' ||
    studentTeacherFilter !== 'all' ||
    studentSortBy !== 'az'

  // Turmas filtradas por pesquisa de nome, código, nível pedagógico ou professor
  const filteredLevels = useMemo(() => {
    const query = normalizeSearchText(levelSearchQuery)
    return levels.filter(lvl => {
      const acadLvl = getAcademicLevel(lvl)
      if (levelAcademicFilter !== 'all' && acadLvl !== levelAcademicFilter) {
        return false
      }
      if (query) {
        const nameMatch = normalizeSearchText(lvl.name).includes(query)
        const codeMatch = normalizeSearchText(lvl.code).includes(query)
        const acadMatch = normalizeSearchText(acadLvl).includes(query)
        const teacherMatch = normalizeSearchText(lvl.teacher_name).includes(query)
        if (!nameMatch && !codeMatch && !acadMatch && !teacherMatch) return false
      }
      return true
    })
  }, [levels, levelSearchQuery, levelAcademicFilter])

  const hasActiveLevelFilters =
    levelSearchQuery.trim() !== '' ||
    levelAcademicFilter !== 'all'

  // Alunos elegíveis para transferência (exclui apenas quem já está na turma de destino escolhida)
  const transferCandidateStudents = useMemo(() => {
    const query = normalizeSearchText(transferSearchQuery)

    return allStudents
      .filter(s => {
        const currentTurmaId = s.level_id || s.level?.id || 'sem_turma'
        if (transferTargetTurmaId && currentTurmaId === transferTargetTurmaId) return false

        if (transferSourceFilter !== 'all' && currentTurmaId !== transferSourceFilter) {
          return false
        }

        if (query) {
          const nameMatch = normalizeSearchText(getStudentDisplayName(s)).includes(query)
          const emailMatch = normalizeSearchText(s.email).includes(query)
          if (!nameMatch && !emailMatch) return false
        }

        return true
      })
      .sort((a, b) =>
        getStudentDisplayName(a).localeCompare(getStudentDisplayName(b), 'pt-BR', { sensitivity: 'base' })
      )
  }, [allStudents, transferTargetTurmaId, transferSourceFilter, transferSearchQuery])

  // Agrupamento em cascata de Turmas por Nível Pedagógico
  const levelsGroupedByAcademicLevel = useMemo(() => {
    const groupsMap = new Map<string, any[]>()

    // Garante a presença de todos os níveis oficiais/cadastrados quando não há filtro restritivo
    const baseLevels = Array.from(
      new Set([...OFFICIAL_ACADEMIC_LEVELS.map(l => l.label), ...availableAcademicLevels])
    )
    baseLevels.forEach(lbl => {
      if (levelAcademicFilter === 'all' || levelAcademicFilter === lbl) {
        groupsMap.set(lbl, [])
      }
    })

    filteredLevels.forEach(lvl => {
      const acadLvl = getAcademicLevel(lvl)
      if (!groupsMap.has(acadLvl)) {
        groupsMap.set(acadLvl, [])
      }
      groupsMap.get(acadLvl)!.push(lvl)
    })

    const officialOrder = OFFICIAL_ACADEMIC_LEVELS.map(l => l.label)
    return Array.from(groupsMap.entries())
      .filter(([, turmas]) => {
        if (levelSearchQuery.trim() !== '') return turmas.length > 0
        return true
      })
      .sort(([a], [b]) => {
        const idxA = officialOrder.indexOf(a)
        const idxB = officialOrder.indexOf(b)
        if (idxA !== -1 && idxB !== -1) return idxA - idxB
        if (idxA !== -1) return -1
        if (idxB !== -1) return 1
        return a.localeCompare(b, 'pt-BR')
      })
      .map(([acadLabel, turmas]) => {
        const theme = getAcademicLevelTheme(acadLabel)
        const cfg = getAcademicLevelConfig(acadLabel)
        const sortedTurmas = [...turmas].sort((a, b) =>
          (a.code || a.name || '').localeCompare(b.code || b.name || '', 'pt-BR', { numeric: true })
        )
        const totalStudentsInLevel = sortedTurmas.reduce(
          (acc, t) => acc + allStudents.filter(s => s.level_id === t.id || s.level?.id === t.id).length,
          0
        )
        return {
          label: acadLabel,
          color: cfg.color || theme.dot,
          theme,
          turmas: sortedTurmas,
          totalStudents: totalStudentsInLevel,
        }
      })
  }, [filteredLevels, availableAcademicLevels, levelAcademicFilter, levelSearchQuery, allStudents])

  // Agenda dos Professores (turmas filtradas por professor/nível e agrupadas por dia da semana)
  const teacherScheduleData = useMemo(() => {
    const matching = levels.filter(lvl => {
      if (scheduleTeacherFilter !== 'all') {
        if (scheduleTeacherFilter === 'unassigned') {
          if (lvl.teacher_name) return false
        } else if ((lvl.teacher_name || '').toLowerCase() !== scheduleTeacherFilter.toLowerCase()) {
          return false
        }
      }
      if (scheduleAcademicFilter !== 'all' && getAcademicLevel(lvl) !== scheduleAcademicFilter) {
        return false
      }
      return true
    })

    const byDay = WEEK_DAYS.map(day => {
      const classes = matching
        .filter(lvl => Array.isArray(lvl.schedule_days) && lvl.schedule_days.includes(day.key))
        .sort((a, b) => {
          const diff = getScheduleSortMinutes(a.schedule_time) - getScheduleSortMinutes(b.schedule_time)
          if (diff !== 0) return diff
          return (a.name || '').localeCompare(b.name || '', 'pt-BR')
        })
      return {
        ...day,
        classes,
      }
    })

    const unscheduled = matching
      .filter(lvl => !Array.isArray(lvl.schedule_days) || lvl.schedule_days.length === 0)
      .sort((a, b) => (a.code || a.name || '').localeCompare(b.code || b.name || '', 'pt-BR', { numeric: true }))

    const totalScheduledSlots = byDay.reduce((acc, d) => acc + d.classes.length, 0)

    return {
      byDay,
      unscheduled,
      totalScheduledSlots,
      totalFilteredClasses: matching.length,
    }
  }, [levels, scheduleTeacherFilter, scheduleAcademicFilter])

  // Combina opções de Níveis (Todos + Ligas do Sistema + Níveis já usados em baralhos)
  const availableLevelOptions = useMemo(() => {
    const set = new Set<string>(['Todos'])
    levels.forEach(l => {
      if (l.name?.trim()) set.add(l.name.trim())
    })
    officialDecks.forEach(d => {
      const lvl = (d.level || d.category || 'Todos').trim()
      if (lvl) set.add(lvl)
    })
    return Array.from(set)
  }, [levels, officialDecks])

  // Estrutura de Pastas por Nível para Baralhos Oficiais
  const deckFolders = useMemo(() => {
    const getDeckCount = (d: OfficialDeck) => d.cards_count ?? d.cards?.length ?? 0
    const sortByName = (a: OfficialDeck, b: OfficialDeck) =>
      a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })

    const assignedDeckIds = new Set<string>()

    // 1. Pasta Global "Todos"
    const globalDecks = officialDecks
      .filter(d => {
        const lvl = (d.level || d.category || 'Todos').trim().toLowerCase()
        if (!lvl || lvl === 'todos') {
          assignedDeckIds.add(d.id)
          return true
        }
        return false
      })
      .sort(sortByName)

    const folders: Array<{
      id: string
      name: string
      subtitle: string
      color: string
      isGlobal: boolean
      decks: OfficialDeck[]
      totalCards: number
    }> = [
      {
        id: 'Todos',
        name: 'Todos os Níveis (Geral)',
        subtitle: 'Visível na Loja para alunos de qualquer turma',
        color: '#3B82F6',
        isGlobal: true,
        decks: globalDecks,
        totalCards: globalDecks.reduce((acc, d) => acc + getDeckCount(d), 0),
      },
    ]

    // 2. Uma pasta para cada Turma / Nível cadastrado
    levels.forEach((l, idx) => {
      const levelDecks = officialDecks
        .filter(d => {
          if (assignedDeckIds.has(d.id)) return false
          const deckLvl = (d.level || d.category || '').trim()
          if (
            deckLvl.toLowerCase() === (l.name || '').trim().toLowerCase() ||
            deckLvl === l.id
          ) {
            assignedDeckIds.add(d.id)
            return true
          }
          return false
        })
        .sort(sortByName)

      folders.push({
        id: l.name,
        name: l.name,
        subtitle: `Nível ${idx + 1} • ${getAcademicLevel(l)}`,
        color: l.color || '#10B981',
        isGlobal: false,
        decks: levelDecks,
        totalCards: levelDecks.reduce((acc, d) => acc + getDeckCount(d), 0),
      })
    })

    // 3. Pastas extras caso algum baralho tenha um nível customizado fora de levels
    const remainingByLevel = new Map<string, OfficialDeck[]>()
    officialDecks.forEach(d => {
      if (assignedDeckIds.has(d.id)) return
      const key = (d.level || d.category || 'Todos').trim() || 'Todos'
      const list = remainingByLevel.get(key) || []
      list.push(d)
      remainingByLevel.set(key, list)
    })

    remainingByLevel.forEach((list, levelName) => {
      const sorted = list.sort(sortByName)
      const theme = getAcademicLevelTheme(levelName)
      folders.push({
        id: levelName,
        name: levelName,
        subtitle: `Nível • ${getAcademicLevel(levelName)}`,
        color: theme.dot || '#8B5CF6',
        isGlobal: false,
        decks: sorted,
        totalCards: sorted.reduce((acc, d) => acc + getDeckCount(d), 0),
      })
    })

    return folders
  }, [officialDecks, levels])

  const totalOfficialCards = useMemo(
    () => officialDecks.reduce((acc, d) => acc + (d.cards_count ?? d.cards?.length ?? 0), 0),
    [officialDecks]
  )
  const activeFolderData = useMemo(
    () => (selectedDeckFolder ? deckFolders.find(f => f.id === selectedDeckFolder) || null : null),
    [deckFolders, selectedDeckFolder]
  )

  const sortOfficialDecks = (list: OfficialDeck[]) => {
    const getDeckCount = (d: OfficialDeck) => d.cards_count ?? d.cards?.length ?? 0
    return [...list].sort((a, b) => {
      if (deckSortBy === 'za') {
        return b.name.localeCompare(a.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
      }
      if (deckSortBy === 'cards_desc') {
        const diff = getDeckCount(b) - getDeckCount(a)
        if (diff !== 0) return diff
      }
      return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
    })
  }

  const filteredDeckFolders = useMemo(() => {
    const query = normalizeSearchText(deckSearchQuery)
    const getDeckCount = (d: OfficialDeck) => d.cards_count ?? d.cards?.length ?? 0

    return deckFolders
      .filter(folder => deckLevelFilter === 'all' || folder.id === deckLevelFilter)
      .map(folder => {
        const folderMatches =
          query !== '' &&
          (normalizeSearchText(folder.name).includes(query) ||
            normalizeSearchText(folder.subtitle).includes(query))

        const matchingDecks =
          query === '' || folderMatches
            ? folder.decks
            : folder.decks.filter(d => {
                const nameMatch = normalizeSearchText(d.name).includes(query)
                const descMatch = normalizeSearchText(d.description).includes(query)
                const levelMatch = normalizeSearchText(d.level || d.category || 'Todos').includes(query)
                return nameMatch || descMatch || levelMatch
              })

        const sortedDecks = sortOfficialDecks(matchingDecks)
        return {
          ...folder,
          decks: sortedDecks,
          totalCards: sortedDecks.reduce((acc, d) => acc + getDeckCount(d), 0),
          _folderMatches: folderMatches,
        }
      })
      .filter(folder => {
        if (query === '') return true
        return folder._folderMatches || folder.decks.length > 0
      })
  }, [deckFolders, deckLevelFilter, deckSearchQuery, deckSortBy])

  const filteredActiveFolderDecks = useMemo(() => {
    if (!activeFolderData) return []
    const query = normalizeSearchText(deckSearchQuery)
    const matching =
      query === ''
        ? activeFolderData.decks
        : activeFolderData.decks.filter(d => {
            const nameMatch = normalizeSearchText(d.name).includes(query)
            const descMatch = normalizeSearchText(d.description).includes(query)
            const levelMatch = normalizeSearchText(d.level || d.category || 'Todos').includes(query)
            return nameMatch || descMatch || levelMatch
          })
    return sortOfficialDecks(matching)
  }, [activeFolderData, deckSearchQuery, deckSortBy])

  const hasActiveDeckFilters =
    deckSearchQuery.trim() !== '' || deckLevelFilter !== 'all' || deckSortBy !== 'az'

  // Lista de Palavras sempre ordenada alfabeticamente
  const sortedWordsOfTheDay = [...wordsOfTheDay].sort((a, b) => a.word.localeCompare(b.word))

  // Lista de Feedbacks filtrados
  const filteredFeedbacks = useMemo(() => {
    return feedbacks.filter(f => {
      if (feedbackFilter === 'pending') return f.status === 'pending'
      if (feedbackFilter === 'in_review') return f.status === 'in_review'
      if (feedbackFilter === 'resolved') return f.status === 'resolved'
      if (feedbackFilter === 'bug') return f.type === 'bug'
      if (feedbackFilter === 'suggestion') return f.type === 'suggestion'
      return true
    })
  }, [feedbacks, feedbackFilter])

  return (
    <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-3.5 sm:py-8 flex-1 w-full">
      {/* Header Padronizado */}
      <PageHeader
        icon={ShieldCheck}
        title={<>Painel <span className="text-blue-600 dark:text-blue-400">Admin</span></>}
        subtitle={<>Gerencie o ecossistema <strong className="text-slate-700 dark:text-slate-300">AuraUP</strong>, <strong className="text-blue-600 dark:text-blue-400">alunos</strong>, <strong className="text-indigo-600 dark:text-indigo-400">turmas</strong>, <strong className="text-amber-600 dark:text-amber-400">baralhos</strong>, <strong className="text-emerald-600 dark:text-emerald-400">palavras</strong> e <strong className="text-rose-600 dark:text-rose-400">feedbacks</strong>.</>}
        actions={
          <div className="w-full sm:w-auto bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700/80 grid grid-cols-3 sm:grid-cols-6 gap-1 shadow-2xs">
            <button
              type="button"
              title="Alunos"
              onClick={() => setActiveTab('users')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 sm:px-3 rounded-lg text-xs sm:text-sm font-heading font-bold transition-all cursor-pointer ${
                activeTab === 'users'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50'
              }`}
            >
              <Users size={15} className="shrink-0" />
              <span className="truncate">Alunos</span>
            </button>

            <button
              type="button"
              title="Turma/Nível"
              onClick={() => setActiveTab('levels')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 sm:px-3 rounded-lg text-xs sm:text-sm font-heading font-bold transition-all cursor-pointer ${
                activeTab === 'levels'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50'
              }`}
            >
              <GraduationCap size={15} className="shrink-0" />
              <span className="truncate">Turma/Nível</span>
            </button>

            <button
              type="button"
              title="Agenda do Professor"
              onClick={() => setActiveTab('schedule')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 sm:px-3 rounded-lg text-xs sm:text-sm font-heading font-bold transition-all cursor-pointer ${
                activeTab === 'schedule'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50'
              }`}
            >
              <Calendar size={15} className="shrink-0" />
              <span className="truncate">Agenda</span>
            </button>

            <button
              type="button"
              title="Baralhos Oficiais"
              onClick={() => setActiveTab('decks')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 sm:px-3 rounded-lg text-xs sm:text-sm font-heading font-bold transition-all cursor-pointer ${
                activeTab === 'decks'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50'
              }`}
            >
              <BookOpen size={15} className="shrink-0" />
              <span className="truncate">Baralhos</span>
            </button>

            <button
              type="button"
              title="Palavras do Dia"
              onClick={() => setActiveTab('words')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 sm:px-3 rounded-lg text-xs sm:text-sm font-heading font-bold transition-all cursor-pointer ${
                activeTab === 'words'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50'
              }`}
            >
              <Sparkles size={15} className="shrink-0" />
              <span className="truncate">Palavras</span>
            </button>

            <button
              type="button"
              title="Feedbacks dos Alunos"
              onClick={() => setActiveTab('feedbacks')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 sm:px-3 rounded-lg text-xs sm:text-sm font-heading font-bold transition-all cursor-pointer relative ${
                activeTab === 'feedbacks'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50'
              }`}
            >
              <MessageSquareText size={15} className="shrink-0" />
              <span className="truncate">Feedbacks</span>
              {feedbacks.filter(f => f.status === 'pending').length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-extrabold shrink-0">
                  {feedbacks.filter(f => f.status === 'pending').length}
                </span>
              )}
            </button>
          </div>
        }
      />

      {/* Grid de Stats Compacto */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-4 mb-5">
        <AdminStatCard icon={<Users size={16} />} label="Alunos ativos" value={allStudents.length} color="blue" />
        <AdminStatCard icon={<GraduationCap size={16} />} label="Turmas / Níveis" value={levels.length} color="indigo" />
        <AdminStatCard icon={<BookOpen size={16} />} label="Baralhos oficiais" value={officialDecks.length} color="amber" />
        <AdminStatCard icon={<Sparkles size={16} />} label="Palavras cadastradas" value={wordsOfTheDay.length} color="emerald" />
        <AdminStatCard icon={<MessageSquareText size={16} />} label="Feedbacks / Chamados" value={feedbacks.length} color="rose" />
      </div>

      {activeTab === 'users' ? (
        <section className="w-full space-y-4">
          <div className="flex items-center justify-between gap-3 pb-1 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-heading font-semibold text-slate-800 dark:text-white">Alunos Cadastrados</h2>
              <span className="text-xs font-heading font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-0.5 rounded-md border border-blue-200/60 dark:border-blue-800 shadow-xs">
                {hasActiveStudentFilters ? (
                  <>
                    Exibindo <span className="font-bold">{filteredStudents.length}</span> de {allStudents.length} alunos
                  </>
                ) : (
                  <>
                    <span className="font-bold">{allStudents.length}</span> {allStudents.length === 1 ? 'aluno' : 'alunos'}
                  </>
                )}
              </span>
            </div>
            <Button 
              variant="primary" 
              size="sm" 
              onClick={() => {
                setNewEmail('')
                setNewName('')
                setNewInitialPassword('aura123')
                setSelectedLevelId('')
                setNewTeacherName('')
                setShowLevelDropdown(false)
                setShowTeacherDropdown(false)
                setActiveModal('addUser')
              }}
            >
              <UserPlus size={15} /> Novo Aluno
            </Button>
          </div>

          {/* Barra de Pesquisa, Filtros e Ordenação de Alunos */}
          <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5 shadow-2xs relative">
            {/* Backdrop para fechar menus de filtro ao clicar fora */}
            {openFilterDropdown && (
              <div
                className="fixed inset-0 z-40 bg-transparent"
                onClick={() => setOpenFilterDropdown(null)}
              />
            )}

            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
              {/* Campo de Pesquisa em Tempo Real */}
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={studentSearchQuery}
                  onChange={e => setStudentSearchQuery(e.target.value)}
                  placeholder="Pesquisar aluno por nome ou e-mail..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
                />
                {studentSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setStudentSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded-full"
                    title="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Controles de Filtros e Ordenação com Menus Customizados */}
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 relative z-40">
                {/* Filtro: Turma */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenFilterDropdown(openFilterDropdown === 'level' ? null : 'level')}
                    className={`h-9 w-full sm:w-auto px-3 rounded-xl text-xs font-semibold border flex items-center justify-between sm:justify-start gap-1.5 transition-all shadow-2xs cursor-pointer ${
                      studentLevelFilter !== 'all'
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                    title="Filtrar por Turma"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <GraduationCap size={14} className={studentLevelFilter !== 'all' ? 'text-indigo-600 dark:text-indigo-400 shrink-0' : 'text-slate-400 shrink-0'} />
                      <span className="truncate max-w-[110px]">
                        {studentLevelFilter === 'all'
                          ? 'Turma: Todas'
                          : levels.find(l => l.id === studentLevelFilter)?.name || 'Turma'}
                      </span>
                    </span>
                    <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openFilterDropdown === 'level' ? 'rotate-180' : ''}`} />
                  </button>

                  {openFilterDropdown === 'level' && (
                    <div className="absolute top-full left-0 mt-1.5 w-60 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden animate-in fade-in zoom-in-95 duration-100 max-h-64 overflow-y-auto">
                      <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                        Filtrar por Turma
                      </div>
                      <button
                        type="button"
                        onClick={() => { setStudentLevelFilter('all'); setOpenFilterDropdown(null) }}
                        className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors ${
                          studentLevelFilter === 'all'
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <GraduationCap size={14} className="text-slate-400" />
                          <span>Todas as Turmas</span>
                        </span>
                        {studentLevelFilter === 'all' && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                      </button>

                      {levels.map(l => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => { setStudentLevelFilter(l.id); setOpenFilterDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors border-t border-slate-100 dark:border-slate-700/40 ${
                            studentLevelFilter === l.id
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: l.color || '#3B82F6' }} />
                            <span className="truncate">{l.code ? `${l.code} - ${l.name}` : l.name}</span>
                          </div>
                          {studentLevelFilter === l.id && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Filtro: Professor */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenFilterDropdown(openFilterDropdown === 'teacher' ? null : 'teacher')}
                    className={`h-9 w-full sm:w-auto px-3 rounded-xl text-xs font-semibold border flex items-center justify-between sm:justify-start gap-1.5 transition-all shadow-2xs cursor-pointer ${
                      studentTeacherFilter !== 'all'
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                    title="Filtrar por Professor"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Users size={14} className={studentTeacherFilter !== 'all' ? 'text-blue-600 dark:text-blue-400 shrink-0' : 'text-slate-400 shrink-0'} />
                      <span className="truncate max-w-[120px]">
                        {studentTeacherFilter === 'all'
                          ? 'Professor: Todos'
                          : `Prof. ${studentTeacherFilter}`}
                      </span>
                    </span>
                    <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openFilterDropdown === 'teacher' ? 'rotate-180' : ''}`} />
                  </button>

                  {openFilterDropdown === 'teacher' && (
                    <div className="absolute top-full left-0 mt-1.5 w-56 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                      <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                        Filtrar por Professor
                      </div>
                      <button
                        type="button"
                        onClick={() => { setStudentTeacherFilter('all'); setOpenFilterDropdown(null) }}
                        className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors ${
                          studentTeacherFilter === 'all'
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Users size={14} className="text-slate-400" />
                          <span>Todos os Professores</span>
                        </span>
                        {studentTeacherFilter === 'all' && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                      </button>

                      {adminTeachers.map(t => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => { setStudentTeacherFilter(t); setOpenFilterDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors border-t border-slate-100 dark:border-slate-700/40 ${
                            studentTeacherFilter === t
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <span>👨‍🏫</span>
                            <span>{t}</span>
                          </span>
                          {studentTeacherFilter === t && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ordenação */}
                <div className="col-span-2 sm:col-span-1 flex items-center gap-1.5 relative">
                  <button
                    type="button"
                    onClick={() => setOpenFilterDropdown(openFilterDropdown === 'sort' ? null : 'sort')}
                    className="h-9 w-full sm:w-auto px-3 rounded-xl text-xs font-semibold border flex items-center justify-between sm:justify-start gap-1.5 transition-all shadow-2xs cursor-pointer bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
                    title="Ordenar lista de alunos"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <ArrowUpDown size={14} className="text-slate-400 shrink-0" />
                      <span className="truncate max-w-[130px]">
                        {SORT_OPTIONS.find(o => o.id === studentSortBy)?.label || 'Ordenar'}
                      </span>
                    </span>
                    <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openFilterDropdown === 'sort' ? 'rotate-180' : ''}`} />
                  </button>

                  {openFilterDropdown === 'sort' && (
                    <div className="absolute top-full right-0 mt-1.5 w-56 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                      <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                        Ordenar Alunos Por
                      </div>
                      {SORT_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => { setStudentSortBy(opt.id); setOpenFilterDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors ${
                            studentSortBy === opt.id
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {studentSortBy === opt.id && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}

                  {hasActiveStudentFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudentSearchQuery('')
                        setStudentLevelFilter('all')
                        setStudentTeacherFilter('all')
                        setStudentSortBy('az')
                        setOpenFilterDropdown(null)
                      }}
                      className="px-2.5 py-2 text-xs font-heading font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 rounded-xl border border-rose-200 dark:border-rose-900 transition-colors shrink-0 cursor-pointer shadow-2xs"
                      title="Limpar todos os filtros"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="card-3d border border-slate-200 dark:border-slate-700 shadow-xs rounded-xl bg-white dark:bg-slate-800 overflow-hidden">
            {/* Tabela para Telas Médias e Grandes (Desktop) */}
            <div className="hidden md:block w-full">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3 sm:px-4">Aluno</th>
                    <th className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">Turma</th>
                    <th className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">Professor</th>
                    <th className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">Último Login</th>
                    <th className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">Saldo</th>
                    <th className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                  {allStudents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        Nenhum aluno cadastrado ainda.
                      </td>
                    </tr>
                  ) : filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        <div className="space-y-2">
                          <p className="text-sm font-medium">Nenhum aluno encontrado com os filtros selecionados.</p>
                          <button
                            type="button"
                            onClick={() => {
                              setStudentSearchQuery('')
                              setStudentLevelFilter('all')
                              setStudentTeacherFilter('all')
                              setStudentSortBy('az')
                            }}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            Limpar filtros de pesquisa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-700/40 transition-colors">
                        <td className="py-2.5 px-3 sm:px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-slate-700 flex items-center justify-center text-sm shrink-0 border border-slate-200/60 dark:border-slate-600 shadow-xs">
                              {AVATARS[u.avatar_id] || '👤'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-heading font-semibold text-slate-800 dark:text-white leading-tight text-xs sm:text-sm">{getStudentDisplayName(u)}</span>
                                {u.is_active === false && (
                                  <span className="text-[9px] uppercase font-bold tracking-wider px-1 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900">
                                    Inativo
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 font-normal truncate">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-heading font-semibold px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 whitespace-nowrap shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: u.level?.color || '#3B82F6' }} />
                            {u.level?.code ? `${u.level.code} · ${u.level.name}` : (u.level?.name || 'Iniciante')}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">
                          {u.teacher_name ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] sm:text-xs font-heading font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800 shadow-2xs whitespace-nowrap">
                              👨‍🏫 {u.teacher_name}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenEditUser(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-heading font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-dashed border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer whitespace-nowrap"
                              title="Clique para definir o professor responsável"
                            >
                              <span>A definir</span>
                              <Pencil size={11} className="opacity-70" />
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">
                          {(() => {
                            const info = formatLastLogin(u.last_login_at)
                            const pillClasses =
                              info.tone === 'green'
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800'
                                : info.tone === 'blue'
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800'
                                  : info.tone === 'amber'
                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800'
                                    : info.tone === 'neutral'
                                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700'
                                      : 'bg-slate-50 dark:bg-slate-900/50 text-slate-400 dark:text-slate-500 border-slate-200/60 dark:border-slate-800'
                            return (
                              <div className="inline-flex flex-col items-center">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-heading font-semibold border ${pillClasses}`}
                                  title={info.dateText || 'Sem registro de acesso'}
                                >
                                  <Clock size={11} className="shrink-0 opacity-80" />
                                  {info.label}
                                </span>
                                {info.dateText && (
                                  <span className="text-[10px] text-slate-400 mt-0.5">{info.dateText}</span>
                                )}
                              </div>
                            )
                          })()}
                        </td>
                        <td className="py-2.5 px-2 sm:px-3 text-center whitespace-nowrap">
                          {(() => {
                            const studentRank = getXpRankProgress(u.xp || 0)
                            return (
                              <div className="inline-flex flex-col items-center gap-1">
                                <div className="inline-flex items-center gap-2 text-xs font-medium">
                                  <div className="flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                                    <Sparkles size={12} className="fill-amber-500 text-amber-500" />
                                    <span className="font-semibold">{formatXP(u.xp || 0)}</span>
                                  </div>
                                  <div className="flex items-center gap-0.5 text-amber-700 dark:text-amber-300">
                                    <Coins size={12} className="fill-amber-500 text-amber-500" />
                                    <span className="font-semibold">{formatXP(u.coins || 0)}</span>
                                  </div>
                                </div>
                                <span
                                  title={`${studentRank.tier.name} • Nível ${studentRank.level}`}
                                  className={`inline-flex items-center gap-1 text-[10px] font-heading font-bold px-1.5 py-0.2 rounded-full border ${studentRank.tier.badgeClass}`}
                                >
                                  <span>{studentRank.tier.emoji}</span>
                                  <span>{studentRank.tier.shortName} · Nv. {studentRank.level}</span>
                                </span>
                              </div>
                            )
                          })()}
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <button 
                              type="button"
                              title="Premiar Aluno com XP ou Moedas"
                              className="px-2 py-1 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition-colors flex items-center gap-1 cursor-pointer"
                              onClick={() => {
                                setSelectedUser(u)
                                setAdjustXP(0); setAdjustCoins(0)
                                setActiveModal('editBalance')
                              }}
                            >
                              <Sparkles size={12} className="text-amber-500" />
                              <span className="hidden sm:inline">Premiar</span>
                            </button>

                            <button 
                              type="button"
                              title="Editar dados do aluno"
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-slate-700 rounded-lg transition-colors border border-transparent hover:border-blue-200 dark:hover:border-blue-800 cursor-pointer"
                              onClick={() => handleOpenEditUser(u)}
                            >
                              <Pencil size={14} />
                            </button>

                            <button 
                              type="button"
                              title="Excluir aluno"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:bg-rose-950/50 rounded-lg transition-colors border border-transparent hover:border-rose-200 dark:hover:border-rose-900 cursor-pointer"
                              onClick={() => {
                                setUserToDelete(u)
                                setActiveModal('deleteUser')
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Lista Otimizada para Mobile / PWA */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {allStudents.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-sm font-medium">
                  Nenhum aluno cadastrado ainda.
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-sm font-medium space-y-2">
                  <p>Nenhum aluno encontrado com os filtros selecionados.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentSearchQuery('')
                      setStudentLevelFilter('all')
                      setStudentTeacherFilter('all')
                      setStudentSortBy('az')
                    }}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Limpar filtros de pesquisa
                  </button>
                </div>
              ) : (
                filteredStudents.map((u) => (
                  <div key={u.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-slate-700 flex items-center justify-center text-base shrink-0 border border-slate-200/60 dark:border-slate-600 shadow-xs">
                          {AVATARS[u.avatar_id] || '👤'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-heading font-bold text-slate-800 dark:text-white text-sm truncate leading-tight">
                              {getStudentDisplayName(u)}
                            </span>
                            {u.is_active === false && (
                              <span className="text-[9px] uppercase font-bold tracking-wider px-1 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900">
                                Inativo
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-normal truncate mt-0.5">{u.email}</div>
                        </div>
                      </div>

                      {/* Botões de Ação Imediatos e Acessíveis no Mobile */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button 
                          type="button"
                          title="Premiar Aluno"
                          onClick={() => {
                            setSelectedUser(u)
                            setAdjustXP(0); setAdjustCoins(0)
                            setActiveModal('editBalance')
                          }}
                          className="w-8 h-8 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
                        >
                          <Sparkles size={14} className="text-amber-500" />
                        </button>

                        <button 
                          type="button"
                          title="Editar Aluno"
                          onClick={() => handleOpenEditUser(u)}
                          className="w-8 h-8 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-slate-700 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-slate-600 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
                        >
                          <Pencil size={14} />
                        </button>

                        <button 
                          type="button"
                          title="Excluir Aluno"
                          onClick={() => {
                            setUserToDelete(u)
                            setActiveModal('deleteUser')
                          }}
                          className="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Linha do Meio: Turma e Professor */}
                    <div className="flex items-center justify-between gap-2 text-xs pt-1.5 border-t border-slate-100/80 dark:border-slate-700/60 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-heading font-semibold px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: u.level?.color || '#3B82F6' }} />
                        {u.level?.code ? `${u.level.code} · ${u.level.name}` : (u.level?.name || 'Iniciante')}
                      </span>

                      {u.teacher_name ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-heading font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800">
                          👨‍🏫 {u.teacher_name}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenEditUser(u)}
                          className="inline-flex items-center gap-1 text-[11px] font-heading font-medium px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-dashed border-amber-300 dark:border-amber-800 cursor-pointer"
                        >
                          A definir <Pencil size={10} className="opacity-70" />
                        </button>
                      )}
                    </div>

                    {/* Linha Inferior: Último Login e Saldo */}
                    <div className="flex items-center justify-between gap-2 text-xs pt-1">
                      {(() => {
                        const info = formatLastLogin(u.last_login_at)
                        return (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                            <Clock size={11} className="text-slate-400 shrink-0" />
                            Último login: <strong className="text-slate-700 dark:text-slate-200">{info.label}</strong>
                          </span>
                        )
                      })()}
                    </div>

                    {/* Linha Inferior: Patente e Saldo */}
                    <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100/60 dark:border-slate-700/40">
                      {(() => {
                        const studentRank = getXpRankProgress(u.xp || 0)
                        return (
                          <span
                            title={`${studentRank.tier.name} • Nível ${studentRank.level}`}
                            className={`inline-flex items-center gap-1 text-[10px] font-heading font-bold px-2 py-0.5 rounded-full border ${studentRank.tier.badgeClass}`}
                          >
                            <span>{studentRank.tier.emoji}</span>
                            <span>{studentRank.tier.shortName} · Nv. {studentRank.level}</span>
                          </span>
                        )
                      })()}
                      <div className="inline-flex items-center gap-2.5 text-xs font-semibold">
                        <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Sparkles size={12} className="fill-amber-500 text-amber-500" />
                          <span>{formatXP(u.xp || 0)} XP</span>
                        </div>
                        <div className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
                          <Coins size={12} className="fill-amber-500 text-amber-500" />
                          <span>{formatXP(u.coins || 0)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      ) : activeTab === 'levels' ? (
        /* Gestão de Turmas / Níveis */
        <section className="w-full space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-heading font-semibold text-slate-800 dark:text-white">Turmas & Níveis Cadastrados</h2>
              <span className="text-xs font-heading font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 rounded-md border border-indigo-200/60 dark:border-indigo-800 shadow-xs">
                <span className="font-bold">
                  {filteredLevels.length === levels.length ? levels.length : `${filteredLevels.length} de ${levels.length}`}
                </span>{' '}
                {levels.length === 1 ? 'turma' : 'turmas'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button 
                variant="secondary" 
                size="sm" 
                onClick={() => {
                  setNewAcademicLevelInput('')
                  setActiveModal('addAcademicLevel')
                }}
              >
                <Award size={15} /> Novo Nível
              </Button>
              <Button 
                variant="primary" 
                size="sm" 
                onClick={() => openCreateTurmaForLevel()}
              >
                <Plus size={15} /> Nova Turma
              </Button>
            </div>
          </div>

          {/* Barra de Pesquisa e Filtro de Turmas */}
          <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 shadow-2xs relative">
            {openLevelFilterDropdown && (
              <div
                className="fixed inset-0 z-40 bg-transparent"
                onClick={() => setOpenLevelFilterDropdown(false)}
              />
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {/* Campo de Pesquisa por Nome, Código ou Nível */}
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={levelSearchQuery}
                  onChange={e => setLevelSearchQuery(e.target.value)}
                  placeholder="Pesquisar turma por nome, código (ex: H001) ou nível..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
                />
                {levelSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setLevelSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded-full cursor-pointer"
                    title="Limpar pesquisa"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Filtro por Nível Pedagógico + Botão Limpar */}
              <div className="flex items-center gap-2 relative z-40">
                <div className="relative flex-1 sm:flex-none">
                  <button
                    type="button"
                    onClick={() => setOpenLevelFilterDropdown(!openLevelFilterDropdown)}
                    className={`h-9 w-full sm:w-auto px-3 rounded-xl text-xs font-semibold border flex items-center justify-between sm:justify-start gap-1.5 transition-all shadow-2xs cursor-pointer ${
                      levelAcademicFilter !== 'all'
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                    title="Filtrar por Nível Pedagógico"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Award size={13} className="shrink-0" />
                      <span className="truncate max-w-[160px]">
                        {levelAcademicFilter === 'all' ? 'Todos os Níveis' : levelAcademicFilter}
                      </span>
                    </span>
                    <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openLevelFilterDropdown ? 'rotate-180' : ''}`} />
                  </button>

                  {openLevelFilterDropdown && (
                    <div className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 w-64 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1.5 max-h-64 overflow-y-auto">
                      <button
                        type="button"
                        onClick={() => { setLevelAcademicFilter('all'); setOpenLevelFilterDropdown(false) }}
                        className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors cursor-pointer ${
                          levelAcademicFilter === 'all' ? 'font-bold text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/30' : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span>Todos os Níveis</span>
                        {levelAcademicFilter === 'all' && <Check size={13} />}
                      </button>
                      {OFFICIAL_ACADEMIC_LEVELS.map(cfg => (
                        <button
                          key={cfg.key}
                          type="button"
                          onClick={() => { setLevelAcademicFilter(cfg.label); setOpenLevelFilterDropdown(false) }}
                          className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors cursor-pointer ${
                            levelAcademicFilter === cfg.label ? 'font-bold text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/30' : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cfg.color }} />
                            <span className="truncate">{cfg.label}</span>
                          </span>
                          {levelAcademicFilter === cfg.label && <Check size={13} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {hasActiveLevelFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setLevelSearchQuery('')
                      setLevelAcademicFilter('all')
                      setOpenLevelFilterDropdown(false)
                    }}
                    className="h-9 px-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                    title="Limpar filtros"
                  >
                    <X size={13} /> Limpar
                  </button>
                )}
              </div>
            </div>
          </div>

          {levelsGroupedByAcademicLevel.length === 0 ? (
            <div className="card-3d p-8 sm:p-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex flex-col items-center text-center gap-3">
              <Search size={36} className="text-slate-300 dark:text-slate-600" />
              <div>
                <h3 className="font-heading font-bold text-slate-700 dark:text-slate-200 text-sm sm:text-base">
                  Nenhuma turma encontrada
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Não há turmas correspondentes ao termo pesquisado ou nível selecionado.
                </p>
              </div>
              {hasActiveLevelFilters && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setLevelSearchQuery('')
                    setLevelAcademicFilter('all')
                  }}
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Controle rápido Expandir / Recolher todos os Níveis */}
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-0.5">
                <span>
                  Clique em um <strong className="text-slate-700 dark:text-slate-200">Nível Pedagógico</strong> para ver as turmas atreladas a ele.
                </span>
                {(() => {
                  const allExpanded = levelsGroupedByAcademicLevel.every(
                    g => expandedAcademicLevels[g.label] ?? false
                  )
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = {}
                        levelsGroupedByAcademicLevel.forEach(g => {
                          next[g.label] = !allExpanded
                        })
                        setExpandedAcademicLevels(prev => ({ ...prev, ...next }))
                      }}
                      className="text-xs font-heading font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                    >
                      {allExpanded ? 'Recolher todos' : 'Expandir todos'}
                    </button>
                  )
                })()}
              </div>

              {/* Visualização em Cascata por Nível Pedagógico */}
              {levelsGroupedByAcademicLevel.map(group => {
                const isExpanded =
                  hasActiveLevelFilters ? true : (expandedAcademicLevels[group.label] ?? false)

                return (
                  <div
                    key={group.label}
                    className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs transition-all"
                  >
                    {/* Card do Nível (Cabeçalho clicável da cascata) */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedAcademicLevels(prev => ({
                          ...prev,
                          [group.label]: !(prev[group.label] ?? false),
                        }))
                      }
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setExpandedAcademicLevels(prev => ({
                            ...prev,
                            [group.label]: !(prev[group.label] ?? false),
                          }))
                        }
                      }}
                      className="w-full px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className="w-3.5 h-11 rounded-lg shrink-0 shadow-2xs"
                          style={{ backgroundColor: group.color }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-heading font-bold text-base sm:text-lg text-slate-900 dark:text-white truncate">
                              {group.label}
                            </h3>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-heading font-semibold px-2.5 py-0.5 rounded-full border ${group.theme.bg} ${group.theme.text} ${group.theme.border}`}
                            >
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: group.color }} />
                              {group.turmas.length} {group.turmas.length === 1 ? 'turma' : 'turmas'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-3 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Users size={12} className="text-blue-500" />
                              <strong className="text-slate-700 dark:text-slate-200">{group.totalStudents}</strong>{' '}
                              {group.totalStudents === 1 ? 'aluno matriculado' : 'alunos matriculados'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation()
                            openTransferStudentsModal(group.label)
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-heading font-bold bg-[#E7F2FF] dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/70 text-[#1769D5] dark:text-blue-300 border border-[#55A8FF]/40 dark:border-blue-700/70 transition-all active:scale-95 cursor-pointer shadow-2xs"
                          title={`Transferir alunos entre turmas (${group.label})`}
                        >
                          <ArrowRightLeft size={13} /> Transferir Alunos
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation()
                            openCreateTurmaForLevel(group.label)
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-heading font-bold bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-200 hover:text-[#1769D5] dark:hover:text-blue-400 border border-slate-200/80 dark:border-slate-700 transition-all active:scale-95 cursor-pointer shadow-2xs"
                          title={`Criar nova turma no nível ${group.label}`}
                        >
                          <Plus size={13} /> Nova Turma
                        </button>
                        <div className="w-8 h-8 rounded-xl bg-slate-100/80 dark:bg-slate-800 flex items-center justify-center text-slate-500">
                          <ChevronDown
                            size={17}
                            className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : 'rotate-0'}`}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Turmas em Cascata dentro do Nível */}
                    {isExpanded && (
                      <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 sm:p-4">
                        {group.turmas.length === 0 ? (
                          <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/60 space-y-2.5">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Nenhuma turma cadastrada no nível <strong>{group.label}</strong> ainda.
                            </p>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openCreateTurmaForLevel(group.label)}
                            >
                              <Plus size={14} /> Criar primeira turma neste nível
                            </Button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            {group.turmas.map(lvl => {
                              const studentsInTurma = allStudents.filter(
                                s => s.level_id === lvl.id || s.level?.id === lvl.id
                              )
                              const daysText = formatScheduleDays(lvl.schedule_days)
                              const hasSchedule = Boolean(daysText || lvl.schedule_time)

                              return (
                                <div
                                  key={lvl.id}
                                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-800 shadow-2xs hover:border-blue-400/70 transition-all flex flex-col justify-between gap-3"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-2.5 min-w-0">
                                      <div
                                        className="w-2.5 h-10 rounded-md shrink-0 mt-0.5"
                                        style={{ backgroundColor: lvl.color || group.color }}
                                      />
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {lvl.code && (
                                            <span
                                              className="px-2 py-0.5 rounded-md text-[11px] font-black tracking-wide shrink-0 shadow-2xs"
                                              style={{
                                                backgroundColor: `${lvl.color || group.color}15`,
                                                color: lvl.color || group.color,
                                                border: `1px solid ${lvl.color || group.color}35`,
                                              }}
                                            >
                                              {lvl.code}
                                            </span>
                                          )}
                                          <h4 className="font-heading font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-snug truncate">
                                            {lvl.name}
                                          </h4>
                                        </div>

                                        {/* Professor Responsável */}
                                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                                          {lvl.teacher_name ? (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-heading font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700/70 px-2 py-0.5 rounded-md border border-slate-200/80 dark:border-slate-600 shadow-2xs">
                                              <GraduationCap size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
                                              Prof. <strong className="text-blue-600 dark:text-blue-400">{lvl.teacher_name}</strong>
                                            </span>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => openEditTurmaModal(lvl)}
                                              className="inline-flex items-center gap-1 text-[11px] font-heading font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/80 px-2 py-0.5 rounded-md border border-amber-300/80 dark:border-amber-700/80 cursor-pointer transition-all shadow-2xs group"
                                              title="Clique para definir o professor responsável"
                                            >
                                              <AlertTriangle size={11} className="text-amber-600 dark:text-amber-400 shrink-0" />
                                              <span>Definir professor</span>
                                              <span className="text-[10px] text-amber-500 group-hover:translate-x-0.5 transition-transform">→</span>
                                            </button>
                                          )}
                                        </div>

                                        {/* Dias e Horário da Turma */}
                                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                          {hasSchedule ? (
                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/50 px-2 py-0.5 rounded-md border border-indigo-200/70 dark:border-indigo-800/70">
                                              <Calendar size={11} className="shrink-0" />
                                              <span>
                                                {daysText || 'Sem dia'}
                                                {lvl.schedule_time ? ` • ${lvl.schedule_time}` : ''}
                                              </span>
                                            </span>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => openEditTurmaModal(lvl)}
                                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 bg-slate-100/70 dark:bg-slate-700/50 px-2 py-0.5 rounded-md border border-dashed border-slate-300 dark:border-slate-600 cursor-pointer transition-colors"
                                              title="Clique para definir dia e horário desta turma"
                                            >
                                              <Clock size={11} className="shrink-0" />
                                              <span>Definir dia/horário →</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => openEditTurmaModal(lvl)}
                                      className="btn-3d-icon w-8 h-8 !rounded-lg text-slate-500 hover:text-blue-600 cursor-pointer shrink-0"
                                      title="Editar Turma"
                                    >
                                      <Pencil size={14} />
                                    </button>
                                  </div>

                                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700/60 text-xs">
                                    <div className="flex items-center gap-2.5">
                                      <span className="font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                        <Users size={13} className="text-blue-500" />
                                        <strong className="text-slate-700 dark:text-slate-200">{studentsInTurma.length}</strong>{' '}
                                        {studentsInTurma.length === 1 ? 'aluno' : 'alunos'}
                                      </span>
                                      <span className="text-[11px] text-slate-400">
                                        {lvl.min_xp} XP
                                      </span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedLevelFilter(lvl.id)
                                        setActiveModal('viewLeagueUsers')
                                      }}
                                      className="text-xs font-heading font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                    >
                                      Ver alunos →
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      ) : activeTab === 'schedule' ? (
        /* Agenda do Professor (Exclusiva do Admin) */
        <section className="w-full space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-2">
                <Calendar size={20} className="text-blue-600 dark:text-blue-400 shrink-0" />
                <h2 className="text-lg sm:text-xl font-heading font-semibold text-slate-800 dark:text-white">
                  Agenda dos Professores
                </h2>
              </div>
              <span className="text-xs font-heading font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-0.5 rounded-md border border-blue-200/60 dark:border-blue-800 shadow-xs">
                <span className="font-bold">{teacherScheduleData.totalScheduledSlots}</span>{' '}
                {teacherScheduleData.totalScheduledSlots === 1 ? 'aula na semana' : 'aulas na semana'}
              </span>
            </div>

            <Button variant="primary" size="sm" onClick={() => openCreateTurmaForLevel()}>
              <Plus size={15} /> Nova Turma
            </Button>
          </div>

          {/* Filtros da Agenda: Professor e Nível */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-heading font-semibold text-slate-500 dark:text-slate-400 mr-1 flex items-center gap-1">
                <GraduationCap size={14} /> Professor:
              </span>
              <button
                type="button"
                onClick={() => setScheduleTeacherFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all cursor-pointer border ${
                  scheduleTeacherFilter === 'all'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                Todos
              </button>
              {adminTeachers.map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setScheduleTeacherFilter(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all cursor-pointer border ${
                    scheduleTeacherFilter === t
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                  }`}
                >
                  Prof. {t}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setScheduleTeacherFilter('unassigned')}
                className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all cursor-pointer border ${
                  scheduleTeacherFilter === 'unassigned'
                    ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 hover:bg-amber-50/70'
                }`}
              >
                Sem professor
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                value={scheduleAcademicFilter}
                onChange={e => setScheduleAcademicFilter(e.target.value)}
                className="h-9 px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="all">Nível: Todos</option>
                {availableAcademicLevels.map(lbl => (
                  <option key={lbl} value={lbl}>{lbl}</option>
                ))}
              </select>

              {(scheduleTeacherFilter !== 'all' || scheduleAcademicFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setScheduleTeacherFilter('all')
                    setScheduleAcademicFilter('all')
                  }}
                  className="h-9 px-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          {/* Grade Semanal (Segunda a Domingo) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {teacherScheduleData.byDay.map(day => (
              <div
                key={day.key}
                className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs flex flex-col"
              >
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200/70 dark:border-slate-700/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-blue-600" />
                    <h3 className="font-heading font-bold text-sm text-slate-800 dark:text-white">
                      {day.full}
                    </h3>
                  </div>
                  <span className="text-[11px] font-heading font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {day.classes.length} {day.classes.length === 1 ? 'turma' : 'turmas'}
                  </span>
                </div>

                <div className="p-3 space-y-2.5 flex-1">
                  {day.classes.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
                      Nenhuma turma agendada para {day.full.toLowerCase()}.
                    </div>
                  ) : (
                    day.classes.map(lvl => {
                      const acadLvl = getAcademicLevel(lvl)
                      const theme = getAcademicLevelTheme(acadLvl)
                      const studentsInTurma = allStudents.filter(
                        s => s.level_id === lvl.id || s.level?.id === lvl.id
                      )

                      return (
                        <div
                          key={`${day.key}-${lvl.id}`}
                          className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/50 hover:border-blue-400/70 transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              <div
                                className="w-1.5 self-stretch rounded-full shrink-0"
                                style={{ backgroundColor: lvl.color || theme.dot }}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-heading font-bold text-indigo-600 dark:text-indigo-400">
                                  <Clock size={12} className="shrink-0" />
                                  <span>{lvl.schedule_time || 'Horário não informado'}</span>
                                </div>
                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                  {lvl.code && (
                                    <span
                                      className="px-1.5 py-0.5 rounded text-[10px] font-black"
                                      style={{
                                        backgroundColor: `${lvl.color || theme.dot}18`,
                                        color: lvl.color || theme.dot,
                                      }}
                                    >
                                      {lvl.code}
                                    </span>
                                  )}
                                  <h4 className="font-heading font-bold text-sm text-slate-900 dark:text-white truncate">
                                    {lvl.name}
                                  </h4>
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => openEditTurmaModal(lvl)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                              title="Editar turma e horário"
                            >
                              <Pencil size={13} />
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-200/60 dark:border-slate-700/60 text-[11px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-1.5 py-0.5 rounded font-semibold border ${theme.bg} ${theme.text} ${theme.border}`}>
                                {acadLvl}
                              </span>
                              {lvl.teacher_name ? (
                                <span className="font-semibold text-slate-600 dark:text-slate-300">
                                  Prof. {lvl.teacher_name}
                                </span>
                              ) : (
                                <span className="font-bold text-amber-600 dark:text-amber-400">
                                  Sem professor
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLevelFilter(lvl.id)
                                setActiveModal('viewLeagueUsers')
                              }}
                              className="font-heading font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              {studentsInTurma.length} {studentsInTurma.length === 1 ? 'aluno' : 'alunos'}
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Turmas sem dia/horário definido */}
          {teacherScheduleData.unscheduled.length > 0 && (
            <div className="rounded-2xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <h3 className="font-heading font-bold text-sm text-amber-900 dark:text-amber-200">
                    Turmas sem dia e horário definidos ({teacherScheduleData.unscheduled.length})
                  </h3>
                </div>
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  Clique em uma turma para configurar a agenda.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {teacherScheduleData.unscheduled.map(lvl => {
                  const acadLvl = getAcademicLevel(lvl)
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => openEditTurmaModal(lvl)}
                      className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/60 hover:border-blue-400 text-left flex items-center justify-between gap-2 transition-all cursor-pointer shadow-2xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {lvl.code && (
                            <span className="text-[10px] font-black text-blue-600 dark:text-blue-400">
                              {lvl.code}
                            </span>
                          )}
                          <span className="font-heading font-bold text-xs sm:text-sm text-slate-800 dark:text-white truncate">
                            {lvl.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {acadLvl} • {lvl.teacher_name ? `Prof. ${lvl.teacher_name}` : 'Sem professor'}
                        </div>
                      </div>
                      <span className="text-[11px] font-heading font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                        Agendar →
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      ) : activeTab === 'decks' ? (
        /* Gestão de Baralhos Padrões (Organização por Pastas de Nível + Modo Lista) */
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 flex-wrap">
              {deckViewMode === 'folders' && activeFolderData && (
                <button
                  type="button"
                  onClick={() => setSelectedDeckFolder(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-heading font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer shadow-2xs"
                >
                  <ArrowLeft size={14} /> Pastas
                </button>
              )}

              <div className="flex items-center gap-2">
                {deckViewMode === 'folders' && activeFolderData ? (
                  activeFolderData.isGlobal ? (
                    <Globe size={20} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  ) : (
                    <FolderOpen size={20} style={{ color: activeFolderData.color }} className="shrink-0" />
                  )
                ) : (
                  <Folder size={20} className="text-amber-500 shrink-0" />
                )}
                <h2 className="text-lg sm:text-xl font-heading font-semibold text-slate-800 dark:text-white">
                  {deckViewMode === 'folders' && activeFolderData
                    ? activeFolderData.name
                    : 'Pastas por Nível (Baralhos Oficiais)'}
                </h2>
              </div>

              <span className="text-xs font-heading font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-0.5 rounded-md border border-amber-200/60 dark:border-amber-800 shadow-xs">
                <span className="font-bold">
                  {deckViewMode === 'folders' && activeFolderData ? activeFolderData.decks.length : officialDecks.length}
                </span>{' '}
                {(deckViewMode === 'folders' && activeFolderData ? activeFolderData.decks.length : officialDecks.length) === 1
                  ? 'baralho'
                  : 'baralhos'}
                {' • '}
                <span className="font-bold">
                  {deckViewMode === 'folders' && activeFolderData ? activeFolderData.totalCards : totalOfficialCards}
                </span>{' '}
                cards
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Toggle Pastas / Lista */}
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setDeckViewMode('folders')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all cursor-pointer ${
                    deckViewMode === 'folders'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Visualização em Pastas"
                >
                  <LayoutGrid size={14} /> Pastas
                </button>
                <button
                  type="button"
                  onClick={() => setDeckViewMode('list')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all cursor-pointer ${
                    deckViewMode === 'list'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Visualização em Lista Expansível"
                >
                  <List size={14} /> Lista
                </button>
              </div>

              <input 
                type="file" 
                id="anki-admin-import" 
                accept=".apkg,.zip" 
                className="hidden" 
                onChange={handleAdminFileSelect} 
              />
              <Button 
                variant="secondary" 
                size="sm" 
                onClick={() => document.getElementById('anki-admin-import')?.click()} 
                disabled={importingAdminDeck}
              >
                <FileUp size={15} /> Importar
              </Button>
              <Button variant="primary" size="sm" onClick={openCreateOfficialDeck}>
                <Plus size={15} /> Criar Baralho Padrão
              </Button>
            </div>
          </div>

          {/* Barra de Pesquisa, Filtro por Nível e Ordenação Alfabética */}
          <div className="relative">
            {openDeckFilterDropdown !== null && (
              <div
                className="fixed inset-0 z-40 bg-transparent"
                onClick={() => setOpenDeckFilterDropdown(null)}
              />
            )}

            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
              {/* Campo de Pesquisa */}
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={deckSearchQuery}
                  onChange={e => setDeckSearchQuery(e.target.value)}
                  placeholder="Pesquisar baralho por nome ou nível..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
                />
                {deckSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setDeckSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded-full"
                    title="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Controles de Filtros e Ordenação */}
              <div className="flex flex-wrap items-center gap-2 relative z-40">
                {/* Filtro: Nível */}
                {(deckViewMode === 'list' || !activeFolderData) && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenDeckFilterDropdown(openDeckFilterDropdown === 'level' ? null : 'level')}
                      className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                        deckLevelFilter !== 'all'
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                      title="Filtrar por Nível"
                    >
                      <GraduationCap size={14} className={deckLevelFilter !== 'all' ? 'text-indigo-600 dark:text-indigo-400 shrink-0' : 'text-slate-400 shrink-0'} />
                      <span className="truncate max-w-[140px]">
                        {deckLevelFilter === 'all'
                          ? 'Nível: Todos'
                          : deckFolders.find(f => f.id === deckLevelFilter)?.name || deckLevelFilter}
                      </span>
                      <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openDeckFilterDropdown === 'level' ? 'rotate-180' : ''}`} />
                    </button>

                    {openDeckFilterDropdown === 'level' && (
                      <div className="absolute top-full left-0 mt-1.5 w-64 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden max-h-64 overflow-y-auto">
                        <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                          Filtrar por Nível
                        </div>
                        <button
                          type="button"
                          onClick={() => { setDeckLevelFilter('all'); setOpenDeckFilterDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors ${
                            deckLevelFilter === 'all'
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <GraduationCap size={14} className="text-slate-400" />
                            <span>Todos os Níveis</span>
                          </span>
                          {deckLevelFilter === 'all' && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>

                        {deckFolders.map(folder => (
                          <button
                            key={folder.id}
                            type="button"
                            onClick={() => { setDeckLevelFilter(folder.id); setOpenDeckFilterDropdown(null) }}
                            className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors border-t border-slate-100 dark:border-slate-700/40 ${
                              deckLevelFilter === folder.id
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: folder.color }} />
                              <span className="truncate">{folder.name}</span>
                            </span>
                            {deckLevelFilter === folder.id && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Filtro: Ordenação */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenDeckFilterDropdown(openDeckFilterDropdown === 'sort' ? null : 'sort')}
                    className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                      deckSortBy !== 'az'
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                    title="Ordenar baralhos"
                  >
                    <ArrowUpDown size={14} className={deckSortBy !== 'az' ? 'text-blue-600 dark:text-blue-400 shrink-0' : 'text-slate-400 shrink-0'} />
                    <span>
                      {deckSortBy === 'az' ? 'Ordem: A → Z' : deckSortBy === 'za' ? 'Ordem: Z → A' : 'Mais cards'}
                    </span>
                    <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openDeckFilterDropdown === 'sort' ? 'rotate-180' : ''}`} />
                  </button>

                  {openDeckFilterDropdown === 'sort' && (
                    <div className="absolute top-full right-0 mt-1.5 w-48 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden">
                      <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                        Ordenação
                      </div>
                      {[
                        { id: 'az' as const, label: 'Alfabética (A → Z)' },
                        { id: 'za' as const, label: 'Alfabética (Z → A)' },
                        { id: 'cards_desc' as const, label: 'Mais cards primeiro' },
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => { setDeckSortBy(opt.id); setOpenDeckFilterDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors ${
                            deckSortBy === opt.id
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {deckSortBy === opt.id && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expandir / Recolher todas no modo Lista */}
                {deckViewMode === 'list' && filteredDeckFolders.length > 0 && (() => {
                  const allExpanded = filteredDeckFolders.every(f => expandedDeckFolders[f.id] ?? true)
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const nextState: Record<string, boolean> = {}
                        filteredDeckFolders.forEach(f => {
                          nextState[f.id] = !allExpanded
                        })
                        setExpandedDeckFolders(prev => ({ ...prev, ...nextState }))
                      }}
                      className="h-9 px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 transition-all shadow-2xs cursor-pointer"
                    >
                      {allExpanded ? 'Recolher todas' : 'Expandir todas'}
                    </button>
                  )
                })()}

                {/* Limpar filtros */}
                {hasActiveDeckFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeckSearchQuery('')
                      setDeckLevelFilter('all')
                      setDeckSortBy('az')
                    }}
                    className="h-9 px-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 transition-colors cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>
          </div>

          {deckViewMode === 'list' ? (
            /* MODO LISTA: PASTAS EXPANSÍVEIS COM BARALHOS EM LISTA */
            filteredDeckFolders.length === 0 ? (
              <div className="card-3d p-10 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                <Search size={36} className="mx-auto text-slate-400 opacity-60" />
                <div>
                  <h3 className="text-sm sm:text-base font-heading font-semibold text-slate-700 dark:text-slate-200">
                    Nenhum baralho encontrado para os filtros aplicados
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Tente buscar por outro nome ou limpar os filtros selecionados.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDeckSearchQuery('')
                    setDeckLevelFilter('all')
                    setDeckSortBy('az')
                  }}
                >
                  Limpar Filtros
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredDeckFolders.map(folder => {
                  const isExpanded =
                    deckSearchQuery.trim() !== '' ? true : (expandedDeckFolders[folder.id] ?? true)
                  return (
                    <div
                      key={folder.id}
                      className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs"
                    >
                      {/* Cabeçalho da Pasta (Clicável para Expandir/Recolher) */}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDeckFolders(prev => ({
                            ...prev,
                            [folder.id]: !(prev[folder.id] ?? true),
                          }))
                        }
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: `${folder.color}18`,
                              border: `1px solid ${folder.color}45`,
                              color: folder.color,
                            }}
                          >
                            {folder.isGlobal ? (
                              <Globe size={18} />
                            ) : isExpanded ? (
                              <FolderOpen size={18} />
                            ) : (
                              <Folder size={18} className="fill-current opacity-85" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: folder.color }}
                              />
                              <h3 className="text-sm sm:text-base font-heading font-bold text-slate-800 dark:text-white truncate">
                                {folder.name}
                              </h3>
                              {folder.isGlobal && (
                                <span className="text-[10px] font-heading font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800">
                                  Pasta Global
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {folder.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-heading font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700">
                            {folder.decks.length} {folder.decks.length === 1 ? 'baralho' : 'baralhos'}
                          </span>
                          <span className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            <Layers size={13} className="text-amber-500" />
                            {folder.totalCards} cards
                          </span>
                          <ChevronDown
                            size={18}
                            className={`text-slate-400 transition-transform duration-200 ${
                              isExpanded ? 'rotate-0' : '-rotate-90'
                            }`}
                          />
                        </div>
                      </button>

                      {/* Lista de Baralhos dentro da Pasta */}
                      {isExpanded && (
                        <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
                          {folder.decks.length === 0 ? (
                            <div className="px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                              Nenhum baralho cadastrado nesta pasta.
                            </div>
                          ) : (
                            folder.decks.map(deck => {
                              const cardsCount = deck.cards_count ?? deck.cards?.length ?? 0
                              return (
                                <div
                                  key={deck.id}
                                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h4 className="text-sm font-heading font-bold text-slate-800 dark:text-white truncate">
                                        {deck.name}
                                      </h4>
                                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
                                        {deck.level || 'Todos'}
                                      </span>
                                      <span
                                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                          deck.is_published
                                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800'
                                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800'
                                        }`}
                                      >
                                        {deck.is_published ? 'PUBLICADO' : 'OCULTO'}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                                      {deck.description || 'Sem descrição.'}
                                    </p>
                                  </div>

                                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                                      <Layers size={12} className="text-amber-500" />
                                      {cardsCount} {cardsCount === 1 ? 'card' : 'cards'}
                                    </span>

                                    <div className="flex items-center gap-1.5">
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleTogglePublish(deck.id)}
                                        title={deck.is_published ? 'Ocultar baralho' : 'Publicar baralho'}
                                      >
                                        {deck.is_published ? <EyeOff size={15} /> : <Eye size={15} />}
                                        <span className="hidden md:inline">
                                          {deck.is_published ? 'Ocultar' : 'Publicar'}
                                        </span>
                                      </Button>
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => openEditOfficialDeck(deck)}
                                        title="Editar baralho"
                                      >
                                        <Pencil size={15} />
                                      </Button>
                                      <Button
                                        variant="danger"
                                        size="sm"
                                        onClick={() => handleDeleteOfficialDeck(deck.id)}
                                        title="Excluir baralho"
                                      >
                                        <Trash2 size={15} />
                                      </Button>
                                    </div>
                                  </div>
                                </div>
                              )
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          ) : !activeFolderData ? (
            /* VISÃO 1: GRADE DE PASTAS POR NÍVEL */
            filteredDeckFolders.length === 0 ? (
              <div className="card-3d p-10 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                <Search size={36} className="mx-auto text-slate-400 opacity-60" />
                <div>
                  <h3 className="text-sm sm:text-base font-heading font-semibold text-slate-700 dark:text-slate-200">
                    Nenhuma pasta ou baralho encontrado
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Ajuste a busca ou limpe os filtros para ver todas as pastas.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDeckSearchQuery('')
                    setDeckLevelFilter('all')
                    setDeckSortBy('az')
                  }}
                >
                  Limpar Filtros
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredDeckFolders.map(folder => (
                  <div
                    key={folder.id}
                    onClick={() => setSelectedDeckFolder(folder.id)}
                    className={`card-3d-interactive p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 dark:hover:border-blue-500 transition-all cursor-pointer flex items-center justify-between gap-3.5 ${
                      folder.isGlobal ? 'sm:col-span-2 lg:col-span-3' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs"
                        style={{
                          backgroundColor: `${folder.color}18`,
                          border: `1px solid ${folder.color}45`,
                          color: folder.color,
                        }}
                      >
                        {folder.isGlobal ? <Globe size={24} /> : <Folder size={24} className="fill-current opacity-85" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: folder.color }}
                          />
                          <h3 className="text-sm sm:text-base font-heading font-bold text-slate-800 dark:text-white truncate">
                            {folder.name}
                          </h3>
                          {folder.isGlobal && (
                            <span className="text-[11px] font-heading font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800">
                              Pasta Global
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {folder.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-heading font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white border border-slate-200/70 dark:border-slate-700">
                        {folder.decks.length} {folder.decks.length === 1 ? 'baralho' : 'baralhos'}
                      </div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-end gap-1">
                        <Layers size={12} className="text-amber-500" />
                        <span>{folder.totalCards} cards</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : filteredActiveFolderDecks.length === 0 ? (
            /* PASTA VAZIA */
            <div className="card-3d p-10 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
              <FolderOpen size={40} className="mx-auto text-slate-400 opacity-60" />
              <div>
                <h3 className="text-sm sm:text-base font-heading font-semibold text-slate-700 dark:text-slate-200">
                  {deckSearchQuery.trim() !== ''
                    ? `Nenhum baralho encontrado em "${activeFolderData.name}" para "${deckSearchQuery}"`
                    : `Nenhum baralho cadastrado na pasta "${activeFolderData.name}"`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {deckSearchQuery.trim() !== ''
                    ? 'Tente outro termo de busca ou limpe o filtro.'
                    : <>Clique em <strong>Importar</strong> (para enviar um arquivo .apkg do Anki) ou em <strong>Criar Baralho Padrão</strong> para adicionar a esta pasta.</>}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                {deckSearchQuery.trim() !== '' ? (
                  <Button variant="secondary" size="sm" onClick={() => setDeckSearchQuery('')}>
                    Limpar Busca
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => document.getElementById('anki-admin-import')?.click()}
                      disabled={importingAdminDeck}
                    >
                      <FileUp size={15} /> Importar neste Nível
                    </Button>
                    <Button variant="primary" size="sm" onClick={openCreateOfficialDeck}>
                      <Plus size={15} /> Criar neste Nível
                    </Button>
                  </>
                )}
              </div>
            </div>
          ) : (
            /* VISÃO 2: BARALHOS DENTRO DA PASTA SELECIONADA */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredActiveFolderDecks.map((deck) => {
                const cardsCount = deck.cards_count ?? deck.cards?.length ?? 0
                return (
                  <div key={deck.id} className="card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <div>
                        <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--accent)', textTransform: 'uppercase', background: 'var(--bg-surface)', padding: '4px 10px', borderRadius: '8px' }}>
                          NÍVEL: {deck.level || 'Todos'}
                        </span>
                        <h3 style={{ fontSize: '1.125rem', fontWeight: 900, marginTop: '0.5rem' }}>{deck.name}</h3>
                      </div>

                      <span style={{ 
                        fontSize: '0.75rem', fontWeight: 800, padding: '4px 10px', borderRadius: '50px', flexShrink: 0,
                        background: deck.is_published ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                        color: deck.is_published ? 'var(--success)' : 'var(--danger)'
                      }}>
                        {deck.is_published ? 'PUBLICADO' : 'OCULTO'}
                      </span>
                    </div>

                    <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', fontWeight: 500, flex: 1 }}>
                      {deck.description || 'Sem descrição.'}
                    </p>

                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                      🎴 {cardsCount} {cardsCount === 1 ? 'card incluso' : 'cards inclusos'}
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', borderTop: '1px solid var(--border)', paddingTop: '1rem', marginTop: 'auto' }}>
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => handleTogglePublish(deck.id)} 
                        style={{ flex: 1 }}
                      >
                        {deck.is_published ? <EyeOff size={16} /> : <Eye size={16} />}
                        {deck.is_published ? 'Ocultar' : 'Publicar'}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => openEditOfficialDeck(deck)}>
                        <Pencil size={16} />
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => handleDeleteOfficialDeck(deck.id)}>
                        <Trash2 size={16} />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      ) : activeTab === 'words' ? (
        /* Gestão de Palavras do Dia (Com Modos Quadros / Lista e Ordem Alfabética) */
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-heading font-semibold text-slate-800 dark:text-white">Palavras do Dia (A-Z)</h2>
              <span className="text-xs font-heading font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-md border border-emerald-200/60 dark:border-emerald-800 shadow-xs">
                <span className="font-bold">{sortedWordsOfTheDay.length}</span> {sortedWordsOfTheDay.length === 1 ? 'palavra' : 'palavras'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Botões de Alternância de Visualização (Quadros / Lista) */}
              <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 flex gap-1">
                <button
                  type="button"
                  onClick={() => setWordViewMode('grid')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-heading font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                    wordViewMode === 'grid'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                  title="Visualização em Quadros"
                >
                  <LayoutGrid size={14} /> Quadros
                </button>

                <button
                  type="button"
                  onClick={() => setWordViewMode('list')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-heading font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                    wordViewMode === 'list'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                  title="Visualização em Lista (Compacta)"
                >
                  <List size={14} /> Lista
                </button>
              </div>

              <Button variant="primary" size="sm" onClick={openCreateWord}>
                <Plus size={15} /> Nova Palavra
              </Button>
            </div>
          </div>

          {wordViewMode === 'grid' ? (
            /* Visualização 1: QUADROS (GRID) */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {sortedWordsOfTheDay.map((w, idx) => (
                <div key={w.id || idx} className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--accent)' }}>{w.word}</h3>
                        <button onClick={() => speak(w.word, 'en-US')} className="btn-icon-soft" style={{ width: '28px', height: '28px' }} title="Ouvir pronúncia">
                          <Volume2 size={14} />
                        </button>
                      </div>
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        {w.type}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button onClick={() => openEditWord(w)} className="btn-icon-soft" title="Editar palavra">
                        <Pencil size={16} />
                      </button>
                      <button onClick={() => w.id && handleDeleteWord(w.id)} className="btn-icon-soft danger" title="Excluir palavra">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  <div style={{ background: 'var(--bg-surface)', padding: '0.75rem', borderRadius: '12px', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: '0.875rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                      {w.translation}
                    </div>
                    <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      {w.definition}
                    </p>
                  </div>

                  <div style={{ fontSize: '0.8125rem', background: 'var(--accent-glow)', padding: '0.75rem', borderRadius: '12px' }}>
                    <p style={{ fontStyle: 'italic', fontWeight: 700, color: 'var(--accent)', marginBottom: '0.25rem' }}>
                      "{w.example}"
                    </p>
                    <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {w.exampleTranslation}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Visualização 2: LISTA COMPACTA (TABELA) */
            <div className="card" style={{ overflow: 'hidden', border: 'none', transform: 'none', boxShadow: 'var(--shadow-md)' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', background: 'var(--bg-surface)' }}>
                      <th style={{ padding: '1rem 1.25rem', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Palavra / Pronúncia</th>
                      <th style={{ padding: '1rem 1.25rem', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Tradução & Classe</th>
                      <th style={{ padding: '1rem 1.25rem', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Definição Explicativa</th>
                      <th style={{ padding: '1rem 1.25rem', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Exemplo em Inglês</th>
                      <th style={{ padding: '1rem 1.25rem', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedWordsOfTheDay.map((w, idx) => (
                      <tr key={w.id || idx} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontWeight: 900, fontSize: '1rem', color: 'var(--accent)' }}>{w.word}</span>
                            <button onClick={() => speak(w.word, 'en-US')} className="btn-icon-soft" style={{ width: '26px', height: '26px' }} title="Ouvir pronúncia">
                              <Volume2 size={13} />
                            </button>
                          </div>
                        </td>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          <div style={{ fontWeight: 800, fontSize: '0.875rem', color: 'var(--text-primary)' }}>{w.translation}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>{w.type}</div>
                        </td>
                        <td style={{ padding: '1rem 1.25rem', fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500, maxWidth: '280px' }}>
                          {w.definition}
                        </td>
                        <td style={{ padding: '1rem 1.25rem', fontSize: '0.8125rem', maxWidth: '280px' }}>
                          <div style={{ fontStyle: 'italic', fontWeight: 700, color: 'var(--accent)' }}>"{w.example}"</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500 }}>{w.exampleTranslation}</div>
                        </td>
                        <td style={{ padding: '1rem 1.25rem', textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'flex-end' }}>
                            <button onClick={() => openEditWord(w)} className="btn-icon-soft" title="Editar palavra">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => w.id && handleDeleteWord(w.id)} className="btn-icon-soft danger" title="Excluir palavra">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : (
        /* Feedbacks & Chamados de Suporte */
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-heading font-semibold text-slate-800 dark:text-white">Feedbacks & Chamados de Suporte</h2>
              <span className="text-xs font-heading font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-2.5 py-0.5 rounded-md border border-rose-200/60 dark:border-rose-800 shadow-xs">
                <span className="font-bold">{feedbacks.filter(f => f.status === 'pending').length}</span> pendentes
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Filtro por status/tipo */}
              <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 flex gap-1 flex-wrap">
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'pending', label: 'Pendentes' },
                  { id: 'in_review', label: 'Em Análise' },
                  { id: 'resolved', label: 'Resolvidos' },
                  { id: 'bug', label: 'Problemas' },
                  { id: 'suggestion', label: 'Sugestões' },
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFeedbackFilter(tab.id as any)}
                    className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${
                      feedbackFilter === tab.id
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <Button variant="ghost" size="sm" onClick={loadFeedbacks} loading={loadingFeedbacks}>
                Atualizar
              </Button>
            </div>
          </div>

          {loadingFeedbacks ? (
            <div className="text-center py-12 text-slate-400 text-sm">Carregando mensagens e chamados...</div>
          ) : filteredFeedbacks.length === 0 ? (
            <div className="card-3d p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
              <MessageSquareText size={36} className="mx-auto text-slate-400 mb-2 opacity-50" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Nenhum feedback encontrado neste filtro.</p>
              <p className="text-xs text-slate-400 mt-1">Os chamados enviados pelos alunos no menu de Ajuda aparecerão aqui.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFeedbacks.map(item => {
                const isBug = item.type === 'bug'
                const statusColor = 
                  item.status === 'resolved' 
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : item.status === 'in_review'
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800'

                const statusLabel = 
                  item.status === 'resolved' ? 'Resolvido' : item.status === 'in_review' ? 'Em Análise' : 'Pendente'

                return (
                  <div key={item.id} className="card-3d p-4 rounded-2xl flex flex-col justify-between gap-3 border border-slate-200/80 dark:border-slate-800">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[11px] font-heading font-semibold px-2 py-0.5 rounded-md border ${
                            isBug 
                              ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-800'
                              : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                          }`}>
                            {isBug ? '🐛 Problema / Bug' : '💡 Sugestão / Feedback'}
                          </span>

                          <span className={`text-[11px] font-heading font-semibold px-2 py-0.5 rounded-md border ${statusColor}`}>
                            {statusLabel}
                          </span>
                        </div>

                        <span className="text-[10px] text-slate-400">
                          {new Date(item.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-800 dark:text-white">{item.user_name || 'Aluno Anônimo'}</span>
                        {item.user_email && <span className="text-slate-400">({item.user_email})</span>}
                      </div>

                      <div className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                        {item.message}
                      </div>

                      {/* Prints / Anexos de Imagens */}
                      {item.images && item.images.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-slate-500">Prints anexados ({item.images.length}):</span>
                          <div className="flex items-center gap-2 flex-wrap">
                            {item.images.map((img, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setViewingFeedbackImage(img.dataUrl)}
                                className="group relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:ring-2 hover:ring-blue-500 transition-all shrink-0 cursor-pointer"
                                title="Clique para ampliar o print"
                              >
                                <img src={img.dataUrl} alt={img.name || `Print ${idx + 1}`} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Informações de Dispositivo / App */}
                      {(item.app_version || item.device_info) && (
                        <div className="text-[10px] text-slate-400 truncate" title={`${item.app_version || ''} | ${item.device_info || ''}`}>
                          📱 {item.app_version ? `v${item.app_version}` : ''} {item.device_info ? `• ${item.device_info}` : ''}
                        </div>
                      )}
                    </div>

                    {/* Ações / Status */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] text-slate-500 font-medium">Mudar status:</span>
                        {item.status !== 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleFeedbackStatus(item.id, 'pending')}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-colors"
                          >
                            Pendente
                          </button>
                        )}
                        {item.status !== 'in_review' && (
                          <button
                            type="button"
                            onClick={() => handleFeedbackStatus(item.id, 'in_review')}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 hover:bg-amber-100 transition-colors"
                          >
                            Em Análise
                          </button>
                        )}
                        {item.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => handleFeedbackStatus(item.id, 'resolved')}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-colors"
                          >
                            Resolvido
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteFeedback(item.id)}
                        className="text-slate-400 hover:text-red-600 transition-colors p-1"
                        title="Excluir este feedback"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Modal Criar/Editar Baralho Padrão (2 Páginas) */}
      {/* Modal Criar/Editar Baralho Padrão (2 Páginas) */}
      <Modal 
        open={activeModal === 'officialDeck'} 
        onClose={() => setActiveModal(null)} 
        title={
          deckFormStep === 1 
            ? (editingOfficialDeck ? "✨ Editar Baralho Padrão" : "✨ Criar Baralho Padrão")
            : `🎴 Cartões do Baralho: ${offName}`
        } 
        maxWidth={deckFormStep === 1 ? "540px" : "680px"}
        footer={
          deckFormStep === 1 ? (
            <div className="w-full flex items-center justify-between gap-2">
              <Button variant="ghost" size="md" onClick={() => setActiveModal(null)}>
                Cancelar
              </Button>
              <div className="flex items-center gap-2">
                {editingOfficialDeck && (
                  <Button variant="secondary" size="md" loading={savingOfficialDeck} onClick={handleSaveOfficialDeck} disabled={!offName.trim()}>
                    Salvar
                  </Button>
                )}
                <Button variant="vibrant" size="md" onClick={() => setDeckFormStep(2)} disabled={!offName.trim()}>
                  Cards <ArrowRight size={16} />
                </Button>
              </div>
            </div>
          ) : (
            <div className="w-full flex items-center justify-between gap-2">
              <Button variant="ghost" size="md" onClick={() => setDeckFormStep(1)}>
                <ArrowLeft size={16} /> Voltar
              </Button>
              <Button variant="vibrant" size="md" loading={savingOfficialDeck} onClick={handleSaveOfficialDeck} disabled={!offName.trim()}>
                <Check size={16} /> {editingOfficialDeck ? 'Salvar' : 'Concluir'}
              </Button>
            </div>
          )
        }
      >
        <div className="space-y-4 py-2">
          {deckFormStep === 1 ? (
            /* 📄 PÁGINA 1: DADOS DO BARALHO */
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nome do Baralho
                </label>
                <input
                  placeholder="Ex: 50 Palavras Essenciais do Inglês"
                  value={offName}
                  onChange={e => setOffName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Descrição Explicativa
                </label>
                <input
                  placeholder="Descreva o propósito deste baralho padrão..."
                  value={offDesc}
                  onChange={e => setOffDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Turma / Nível
                  </label>
                  <select 
                    value={offLevel} 
                    onChange={e => setOffLevel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs cursor-pointer"
                  >
                    {availableLevelOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Status de Publicação
                  </label>
                  <select 
                    value={offPublished ? 'published' : 'hidden'} 
                    onChange={e => setOffPublished(e.target.value === 'published')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs cursor-pointer"
                  >
                    <option value="published">🟢 Publicado (visível para alunos)</option>
                    <option value="hidden">🟡 Rascunho (oculto)</option>
                  </select>
                </div>
              </div>
            </div>
          ) : (
            /* 📄 PÁGINA 2: GERENCIAMENTO DE CARDS */
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <Button variant="ghost" size="sm" onClick={() => setDeckFormStep(1)}>
                  <ArrowLeft size={15} /> Voltar para Dados do Baralho
                </Button>
                <span className="text-xs font-semibold text-slate-400">
                  Etapa 2 de 2
                </span>
              </div>

              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/80 text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium">
                <Info size={18} className="text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <strong className="text-blue-600 dark:text-blue-400 font-semibold">Dica:</strong> Você pode colar (<kbd className="bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono text-[11px]">Ctrl + V</kbd>) imagens diretamente em qualquer card!
                </div>
              </div>

              <div className="flex flex-col gap-3.5 max-h-[360px] overflow-y-auto pr-1">
                {offCards.map((c, i) => (
                  <div key={i} className="bg-slate-50/60 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3 relative">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                        Card #{i + 1}
                      </span>
                      <button 
                        type="button"
                        onClick={() => setOffCards(offCards.filter((_, idx) => idx !== i))}
                        className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center transition-colors cursor-pointer" 
                        title="Remover card"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    {/* Frente Side */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 rounded-xl p-3 sm:p-3.5 flex flex-col gap-2.5">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Imagem (Português)</span>
                      </div>

                      <textarea 
                        placeholder="Ex: Maçã (palavra em português com imagem)" 
                        value={c.front} 
                        onChange={e => {
                          const updated = [...offCards]
                          updated[i].front = e.target.value
                          setOffCards(updated)
                        }} 
                        onPaste={e => handleCardPaste(e, i, 'front')}
                        rows={2}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-xs sm:text-sm text-slate-800 dark:text-white font-medium placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs resize-y"
                      />

                      <div className="flex flex-col gap-2">
                        <div className="flex gap-2 items-center">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-2xs shrink-0">
                            <ImageIcon size={14} className="text-blue-600 dark:text-blue-400" /> Inserir Imagem
                            <input type="file" accept="image/*" onChange={e => handleCardImageUpload(e, i, 'front')} className="hidden" />
                          </label>

                          <div className="relative flex-1">
                            <LinkIcon size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input 
                              type="url"
                              placeholder="ou cole o link da imagem (ex: https://...)" 
                              value={c.front_image && c.front_image.startsWith('http') ? c.front_image : ''}
                              onChange={e => handleCardImageUrlChange(e.target.value, i, 'front')}
                              className="w-full pl-8 pr-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-100 placeholder:text-[11px] placeholder:font-normal placeholder:text-slate-400/80"
                            />
                          </div>
                        </div>

                        {c.front_image && (
                          <div className="relative w-fit mt-1">
                            <img src={c.front_image} alt="Front preview" className="w-20 h-20 rounded-xl object-cover border-2 border-slate-200 dark:border-slate-700 shadow-2xs" />
                            <button 
                              type="button"
                              onClick={() => {
                                const updated = [...offCards]
                                updated[i].front_image = undefined
                                setOffCards(updated)
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full w-5 h-5 flex items-center justify-center cursor-pointer shadow-xs"
                              title="Remover imagem"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Verso Side */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 rounded-xl p-3 sm:p-3.5 flex flex-col gap-2.5">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Resposta (Inglês)</span>
                        
                        <div className="flex gap-2 items-center">
                          <label className={`flex items-center gap-1.5 cursor-pointer text-xs font-semibold ${c.back_audio ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`}>
                            <input 
                              type="checkbox" 
                              checked={!!c.back_audio} 
                              onChange={e => {
                                const updated = [...offCards]
                                updated[i].back_audio = e.target.checked
                                setOffCards(updated)
                              }}
                              className="accent-blue-600 w-3.5 h-3.5 cursor-pointer"
                            />
                            <Volume2 size={14} /> Áudio (Inglês)
                          </label>
                          {c.back_audio && c.back.trim() && isEnglishText(c.back) && (
                            <button onClick={() => speak(c.back.trim(), 'en-US')} className="w-6 h-6 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center cursor-pointer" title="Ouvir pronúncia">
                              <Volume2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      <textarea 
                        placeholder="Ex: Apple (palavra ou frase em inglês)" 
                        value={c.back} 
                        onChange={e => {
                          const updated = [...offCards]
                          updated[i].back = e.target.value
                          setOffCards(updated)
                        }} 
                        onPaste={e => handleCardPaste(e, i, 'back')}
                        rows={2}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-xs sm:text-sm text-slate-800 dark:text-white font-medium placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs resize-y"
                      />

                      <div className="flex flex-col gap-2">
                        <div className="flex gap-2 items-center">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-2xs shrink-0">
                            <ImageIcon size={14} className="text-blue-600 dark:text-blue-400" /> Inserir Imagem
                            <input type="file" accept="image/*" onChange={e => handleCardImageUpload(e, i, 'back')} className="hidden" />
                          </label>

                          <div className="relative flex-1">
                            <LinkIcon size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input 
                              type="url"
                              placeholder="ou cole o link da imagem (ex: https://...)" 
                              value={c.back_image && c.back_image.startsWith('http') ? c.back_image : ''}
                              onChange={e => handleCardImageUrlChange(e.target.value, i, 'back')}
                              className="w-full pl-8 pr-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-100 placeholder:text-[11px] placeholder:font-normal placeholder:text-slate-400/80"
                            />
                          </div>
                        </div>

                        {c.back_image && (
                          <div className="relative w-fit mt-1">
                            <img src={c.back_image} alt="Back preview" className="w-20 h-20 rounded-xl object-cover border-2 border-slate-200 dark:border-slate-700 shadow-2xs" />
                            <button 
                              type="button"
                              onClick={() => {
                                const updated = [...offCards]
                                updated[i].back_image = undefined
                                setOffCards(updated)
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full w-5 h-5 flex items-center justify-center cursor-pointer shadow-xs"
                              title="Remover imagem"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button 
                type="button" 
                onClick={() => setOffCards([...offCards, { front: '', back: '', front_audio: false, back_audio: true }])}
                className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 font-heading font-semibold text-xs sm:text-sm text-slate-600 dark:text-slate-300 transition-colors flex items-center justify-center gap-2 cursor-pointer bg-slate-50/50 dark:bg-slate-800/30"
              >
                <Plus size={16} /> Adicionar Mais Um Card
              </button>
            </div>
          )}
        </div>
      </Modal>

      {/* Modal Importar Baralho Oficial do Anki (.apkg) */}
      <Modal
        open={activeModal === 'importOfficialDeck'}
        onClose={() => !importingAdminDeck && setActiveModal(null)}
        title="📥 Importar Baralho Oficial do Anki (.apkg)"
        maxWidth="540px"
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            <Button variant="ghost" size="md" onClick={() => setActiveModal(null)} disabled={importingAdminDeck}>
              Cancelar
            </Button>
            <Button 
              variant="vibrant" 
              size="md" 
              loading={importingAdminDeck} 
              onClick={handleConfirmAdminImport} 
              disabled={!adminImportName.trim() || importingAdminDeck}
            >
              Começar Importação ⚡
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300">
            O AuraUP vai converter seus cards, imagens e áudios do Anki em um <strong>Baralho Oficial</strong>. Configure as informações abaixo para disponibilizá-lo:
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Nome do Baralho
            </label>
            <input
              placeholder="Ex: 50 Palavras Essenciais do Inglês"
              value={adminImportName}
              onChange={e => setAdminImportName(e.target.value)}
              disabled={importingAdminDeck}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Descrição Explicativa
            </label>
            <input
              placeholder="Descreva o propósito deste baralho padrão..."
              value={adminImportDesc}
              onChange={e => setAdminImportDesc(e.target.value)}
              disabled={importingAdminDeck}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Turma / Nível
              </label>
              <select 
                value={adminImportLevel} 
                onChange={e => setAdminImportLevel(e.target.value)}
                disabled={importingAdminDeck}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs cursor-pointer"
              >
                {availableLevelOptions.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Status de Publicação
              </label>
              <select 
                value={adminImportPublished ? 'published' : 'hidden'} 
                onChange={e => setAdminImportPublished(e.target.value === 'published')}
                disabled={importingAdminDeck}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm text-slate-800 dark:text-white font-medium outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs cursor-pointer"
              >
                <option value="published">🟢 Publicado (visível para alunos na Loja)</option>
                <option value="hidden">🟡 Rascunho (oculto)</option>
              </select>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal Criar/Editar Palavra do Dia */}
      <Modal
        open={activeModal === 'wordOfTheDay'}
        onClose={() => setActiveModal(null)}
        title={editingWord ? "✨ Editar Palavra do Dia" : "✨ Nova Palavra do Dia"}
        maxWidth="560px"
        footer={
          <div className="w-full flex items-center justify-end gap-2.5">
            <Button variant="ghost" size="md" onClick={() => setActiveModal(null)}>
              Cancelar
            </Button>
            <Button 
              variant="primary" 
              size="md" 
              loading={savingWord} 
              onClick={handleSaveWord} 
              disabled={!wordWord.trim() || !wordTranslation.trim() || !wordDefinition.trim()}
            >
              {editingWord ? 'Salvar Alterações' : 'Cadastrar Palavra'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3.5 py-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AdminField 
              label="Palavra em Inglês"
              placeholder="Ex: Resilience"
              value={wordWord}
              onChange={setWordWord}
            />

            <AdminField 
              label="Classe Gramatical"
              placeholder="Ex: substantivo / adjetivo / verbo"
              value={wordType}
              onChange={setWordType}
            />
          </div>

          <AdminField 
            label="Tradução em Português"
            placeholder="Ex: Resiliência"
            value={wordTranslation}
            onChange={setWordTranslation}
          />

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Definição Explicativa
            </label>
            <textarea
              placeholder="Ex: A capacidade de se recuperar rapidamente de dificuldades ou desafios."
              value={wordDefinition}
              onChange={e => setWordDefinition(e.target.value)}
              rows={2}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm font-medium text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 shadow-2xs resize-y"
            />
          </div>

          <AdminField 
            label="Frase de Exemplo (Inglês)"
            placeholder="Ex: Her resilience helped her overcome every obstacle."
            value={wordExample}
            onChange={setWordExample}
          />

          <AdminField 
            label="Tradução da Frase de Exemplo"
            placeholder="Ex: A resiliência dela a ajudou a superar cada obstáculo."
            value={wordExampleTranslation}
            onChange={setWordExampleTranslation}
          />
        </div>
      </Modal>

      {/* Outros Modals */}
      <Modal 
        open={activeModal === 'addUser'} 
        onClose={() => setActiveModal(null)} 
        title="✨ Novo Aluno"
        footer={
          <div className="w-full flex items-center justify-end gap-2.5">
            <Button variant="ghost" size="md" onClick={() => setActiveModal(null)}>Cancelar</Button>
            <Button variant="primary" size="md" loading={creating} onClick={handleCreateUser} disabled={!newEmail || !newName || !selectedLevelId}>
              Cadastrar Aluno
            </Button>
          </div>
        }
      >
        <div className="space-y-3.5 py-1">
          <AdminField label="Nome Completo" value={newName} onChange={setNewName} placeholder="Ex: João Silva" />
          <AdminField label="E-mail" value={newEmail} onChange={setNewEmail} placeholder="aluno@email.com" type="email" />
          
          <AdminField 
            label="Senha Inicial Padrão (mínimo 6 caracteres)" 
            value={newInitialPassword} 
            onChange={setNewInitialPassword} 
            placeholder="Ex: aura123" 
            type="text" 
          />
          
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Turma Obrigatória
            </label>
            <div className="relative">
              <button 
                type="button"
                onClick={() => setShowLevelDropdown(!showLevelDropdown)}
                className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:outline-none transition-all text-slate-900 dark:text-white flex items-center justify-between text-left cursor-pointer shadow-2xs"
              >
                <span>
                  {selectedLevelId ? (
                    (() => {
                      const sel = levels.find(l => l.id === selectedLevelId)
                      return (
                        <span className="flex items-center gap-2">
                          {sel?.code && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-black" style={{ backgroundColor: `${sel.color || '#2563EB'}20`, color: sel.color || '#2563EB' }}>
                              {sel.code}
                            </span>
                          )}
                          <span className="font-semibold text-slate-800 dark:text-white">
                            {sel?.name}
                          </span>
                          <span className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-md border border-amber-200/80 dark:border-amber-800 font-semibold">
                            {sel?.min_xp || 0} XP
                          </span>
                        </span>
                      )
                    })()
                  ) : (
                    <span className="text-slate-400 font-normal text-xs sm:text-sm">Selecione uma turma...</span>
                  )}
                </span>
                <ChevronDown 
                  size={16} 
                  className={`text-slate-400 transition-transform duration-200 ${showLevelDropdown ? 'rotate-180' : ''}`} 
                />
              </button>

              {showLevelDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden py-1 max-h-60 overflow-y-auto">
                  {levels.map(l => (
                    <div 
                      key={l.id} 
                      onClick={() => { 
                        setSelectedLevelId(l.id); 
                        setShowLevelDropdown(false);
                        if (l.teacher_name) {
                          setNewTeacherName(l.teacher_name);
                        }
                      }} 
                      className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors flex items-center justify-between text-xs sm:text-sm text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-700/50 last:border-b-0"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: l.color || '#3B82F6' }} />
                        <span className="font-medium">{l.code ? `${l.code} - ${l.name}` : l.name}</span>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-medium bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md border border-slate-200/60 dark:border-slate-600">
                        Mínimo {l.min_xp} XP
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedLevelId && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 flex items-center gap-1.5 font-medium">
                <Sparkles size={13} className="text-amber-500 shrink-0" />
                <span>O aluno iniciará automaticamente com <strong className="text-amber-600 dark:text-amber-400 font-semibold">{levels.find(l => l.id === selectedLevelId)?.min_xp || 0} XP</strong> (mínimo desta turma).</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Professor Responsável
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowTeacherDropdown(!showTeacherDropdown)}
                className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:outline-none transition-all text-slate-900 dark:text-white flex items-center justify-between text-left cursor-pointer shadow-2xs"
              >
                <span>
                  {newTeacherName ? (
                    <span className="font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                      <span className="text-sm">👨‍🏫</span> {newTeacherName}
                    </span>
                  ) : (
                    <span className="text-slate-400 font-normal text-xs sm:text-sm">Selecione o professor...</span>
                  )}
                </span>
                <ChevronDown
                  size={16}
                  className={`text-slate-400 transition-transform duration-200 ${showTeacherDropdown ? 'rotate-180' : ''}`}
                />
              </button>

              {showTeacherDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden py-1">
                  {adminTeachers.map(t => (
                    <div
                      key={t}
                      onClick={() => { setNewTeacherName(t); setShowTeacherDropdown(false) }}
                      className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors flex items-center justify-between text-xs sm:text-sm text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-700/50 last:border-b-0"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm">👨‍🏫</span>
                        <span className="font-medium">{t}</span>
                      </div>
                      {newTeacherName === t && <Check size={14} className="text-blue-600" />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal Editar Aluno */}
      <Modal 
        open={activeModal === 'editUser'} 
        onClose={() => { setActiveModal(null); setEditingUser(null) }} 
        title="📝 Editar Aluno"
        footer={
          <div className="w-full flex items-center justify-end gap-2.5">
            <Button variant="ghost" size="md" onClick={() => { setActiveModal(null); setEditingUser(null) }}>Cancelar</Button>
            <Button variant="primary" size="md" loading={savingUser} onClick={handleSaveEditUser} disabled={!editName || !editEmail}>
              Salvar Alterações
            </Button>
          </div>
        }
      >
        <div className="space-y-3.5 py-1">
          <AdminField 
            label="Nome Completo" 
            value={editName} 
            onChange={setEditName} 
            placeholder="Ex: João Silva" 
          />
          <AdminField 
            label="E-mail" 
            value={editEmail} 
            onChange={setEditEmail} 
            placeholder="aluno@email.com" 
            type="email" 
          />
          
          <AdminField 
            label="Redefinir Senha (opcional)" 
            value={editPassword} 
            onChange={setEditPassword} 
            placeholder="Deixe em branco para manter a senha atual" 
            type="text" 
          />
          
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Turma do Aluno
            </label>
            <div className="relative">
              <button 
                type="button"
                onClick={() => setShowEditLevelDropdown(!showEditLevelDropdown)}
                className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:outline-none transition-all text-slate-900 dark:text-white flex items-center justify-between text-left cursor-pointer shadow-2xs"
              >
                <span>
                  {editLevelId ? (
                    (() => {
                      const sel = levels.find(l => l.id === editLevelId)
                      return (
                        <span className="flex items-center gap-2">
                          {sel?.code && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-black" style={{ backgroundColor: `${sel.color || '#2563EB'}20`, color: sel.color || '#2563EB' }}>
                              {sel.code}
                            </span>
                          )}
                          <span className="font-semibold text-slate-800 dark:text-white">
                            {sel?.name || 'Selecionar turma...'}
                          </span>
                          <span className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-md border border-amber-200/80 dark:border-amber-800 font-semibold">
                            {sel?.min_xp || 0} XP
                          </span>
                        </span>
                      )
                    })()
                  ) : (
                    <span className="text-slate-400 font-normal text-xs sm:text-sm">Selecione uma turma...</span>
                  )}
                </span>
                <ChevronDown 
                  size={16} 
                  className={`text-slate-400 transition-transform duration-200 ${showEditLevelDropdown ? 'rotate-180' : ''}`} 
                />
              </button>

              {showEditLevelDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden py-1 max-h-60 overflow-y-auto">
                  {levels.map(l => (
                    <div 
                      key={l.id} 
                      onClick={() => { 
                        setEditLevelId(l.id); 
                        setShowEditLevelDropdown(false);
                        if (l.teacher_name) {
                          setEditTeacherName(l.teacher_name);
                        }
                      }} 
                      className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors flex items-center justify-between text-xs sm:text-sm text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-700/50 last:border-b-0"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: l.color || '#3B82F6' }} />
                        <span className="font-medium">{l.code ? `${l.code} - ${l.name}` : l.name}</span>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-medium bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md border border-slate-200/60 dark:border-slate-600">
                        Mínimo {l.min_xp} XP
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Professor Responsável
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowEditTeacherDropdown(!showEditTeacherDropdown)}
                className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:outline-none transition-all text-slate-900 dark:text-white flex items-center justify-between text-left cursor-pointer shadow-2xs"
              >
                <span>
                  {editTeacherName ? (
                    <span className="font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                      <span className="text-sm">👨‍🏫</span> {editTeacherName}
                    </span>
                  ) : (
                    <span className="text-slate-400 font-normal text-xs sm:text-sm">Selecione o professor...</span>
                  )}
                </span>
                <ChevronDown
                  size={16}
                  className={`text-slate-400 transition-transform duration-200 ${showEditTeacherDropdown ? 'rotate-180' : ''}`}
                />
              </button>

              {showEditTeacherDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden py-1">
                  {adminTeachers.map(t => (
                    <div
                      key={t}
                      onClick={() => { setEditTeacherName(t); setShowEditTeacherDropdown(false) }}
                      className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors flex items-center justify-between text-xs sm:text-sm text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-700/50 last:border-b-0"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm">👨‍🏫</span>
                        <span className="font-medium">{t}</span>
                      </div>
                      {editTeacherName === t && <Check size={14} className="text-blue-600" />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Status da Conta */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Status do Acesso</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {editIsActive ? 'Aluno pode fazer login normalmente' : 'Acesso bloqueado temporariamente'}
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input 
                type="checkbox" 
                checked={editIsActive} 
                onChange={e => setEditIsActive(e.target.checked)} 
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-slate-600 peer-checked:bg-blue-600"></div>
            </label>
          </div>

          {/* Exigir Troca de Senha (1º Acesso) */}
          <div className="p-3 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-xl flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <KeyRound size={13} className="text-amber-600 dark:text-amber-400" />
                Exigir Troca de Senha no Próximo Login
              </div>
              <div className="text-[11px] text-amber-700 dark:text-amber-300/80 mt-0.5">
                {editMustChangePassword ? 'O modal bloqueante de 1º acesso abrirá ao logar' : 'Aluno entrará direto no painel'}
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input 
                type="checkbox" 
                checked={editMustChangePassword} 
                onChange={e => setEditMustChangePassword(e.target.checked)} 
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-amber-200 peer-focus:outline-none rounded-full peer dark:bg-amber-900 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-amber-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-amber-800 peer-checked:bg-amber-600"></div>
            </label>
          </div>
        </div>
      </Modal>

      {/* Modal Excluir Aluno */}
      <Modal 
        open={activeModal === 'deleteUser'} 
        onClose={() => { setActiveModal(null); setUserToDelete(null) }} 
        title="🗑️ Excluir Aluno"
        footer={
          <div className="w-full flex items-center justify-end gap-2.5">
            <Button variant="ghost" size="md" onClick={() => { setActiveModal(null); setUserToDelete(null) }}>Cancelar</Button>
            <button 
              type="button"
              disabled={deletingUser}
              onClick={handleConfirmDeleteUser}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer shadow-xs disabled:opacity-50"
            >
              {deletingUser ? 'Excluindo...' : 'Sim, Excluir Aluno'}
            </button>
          </div>
        }
      >
        <div className="space-y-4 py-1">
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-100 dark:bg-rose-900/60 flex items-center justify-center shrink-0 text-rose-600 dark:text-rose-300">
              <Trash2 size={18} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-rose-900 dark:text-rose-200">Atenção: Ação Irreversível</h4>
              <p className="text-xs text-rose-700 dark:text-rose-300 mt-1 leading-relaxed">
                Você está prestes a excluir o aluno <strong className="font-semibold text-rose-950 dark:text-white">{getStudentDisplayName(userToDelete)}</strong> ({userToDelete?.email}).
                Todos os dados de progresso e histórico deste aluno serão removidos da plataforma.
              </p>
            </div>
          </div>
        </div>
      </Modal>

      <Modal 
        open={activeModal === 'editBalance'} 
        onClose={() => setActiveModal(null)} 
        title="🏆 Premiar Aluno"
        footer={
          <div className="w-full flex items-center justify-end gap-2.5">
            <Button variant="ghost" size="md" onClick={() => setActiveModal(null)}>Cancelar</Button>
            <Button variant="primary" size="md" loading={updatingBalance} onClick={handleUpdateBalance}>Confirmar Recompensa</Button>
          </div>
        }
      >
        <div className="space-y-4 py-1">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Premiando <span className="font-extrabold text-slate-900 dark:text-white">{getStudentDisplayName(selectedUser)}</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AdminField label="Adicionar XP" value={adjustXP} onChange={setAdjustXP} type="number" />
            <AdminField label="Adicionar Moedas" value={adjustCoins} onChange={setAdjustCoins} type="number" />
          </div>
        </div>
      </Modal>

      <Modal 
        open={activeModal === 'viewLeagueUsers'} 
        onClose={() => setActiveModal(null)} 
        title="👥 Alunos da Turma"
        footer={
          <Button variant="primary" fullWidth size="md" onClick={() => setActiveModal(null)}>Fechar</Button>
        }
      >
        <div className="space-y-3 py-1">
          {leagueStudents.length === 0 ? (
            <p className="text-center py-8 text-slate-400 font-medium text-sm">Nenhum aluno nesta turma ainda. ✨</p>
          ) : (
            leagueStudents.map(u => (
              <div key={u.id} className="card-3d p-3 flex justify-between items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <div className="flex items-center gap-3">
                  <div className="text-2xl">{AVATARS[u.avatar_id] || '👤'}</div>
                  <div className="font-bold text-sm text-slate-800 dark:text-white">{getStudentDisplayName(u)}</div>
                </div>
                <div className="text-right">
                  <div className="font-extrabold text-amber-600 dark:text-amber-400 text-sm">{u.xp} XP</div>
                  <div className="font-semibold text-blue-600 dark:text-blue-400 text-xs">{u.coins} Moedas</div>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      <Modal 
        open={activeModal === 'addLevel' || activeModal === 'editLevel'} 
        onClose={() => setActiveModal(null)} 
        title={editingLevel ? "📝 Editar Turma" : "🚀 Nova Turma"}
        maxWidth="580px"
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            {editingLevel ? (
              <Button variant="danger" size="md" onClick={handleDeleteLevel}><Trash2 size={16} /> Excluir</Button>
            ) : <div />}
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="md" onClick={() => setActiveModal(null)}>Cancelar</Button>
              <Button variant="primary" size="md" onClick={editingLevel ? handleUpdateLevel : handleCreateLevel}>
                {editingLevel ? 'Salvar Alterações' : 'Criar Turma'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4 py-1">
          {/* Bloco 1: Identificação da Turma (Padrão AuraUP design.md) */}
          <div className="p-4 rounded-2xl border border-[#55A8FF]/30 dark:border-slate-700 bg-gradient-to-br from-white to-[#F2F8FF] dark:from-slate-800/90 dark:to-slate-900 shadow-[0_4px_0_rgba(16,59,143,0.06)] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-heading font-extrabold uppercase tracking-wider text-[#1769D5] dark:text-[#55A8FF] flex items-center gap-1.5">
                <GraduationCap size={14} /> Identificação da Turma
              </span>
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-heading font-black tracking-wide shadow-2xs"
                style={{
                  backgroundColor: `${newLevelColor}18`,
                  color: newLevelColor,
                  border: `1.5px solid ${newLevelColor}45`,
                }}
                title="Código gerado automaticamente com base no nível pedagógico"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: newLevelColor }} />
                {newLevelCode}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200 mb-1.5 block">
                  Nível Pedagógico
                </label>
                <select
                  value={newLevelAcademicLevel}
                  onChange={e => handleAcademicLevelChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-[#15345B] dark:text-white outline-none focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 transition-all shadow-2xs cursor-pointer"
                >
                  {availableAcademicLevels.map(lvlLabel => (
                    <option key={lvlLabel} value={lvlLabel}>{lvlLabel}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200 mb-1.5 block">
                  Nome da Turma
                </label>
                <input
                  type="text"
                  value={newLevelName}
                  onChange={e => setNewLevelName(e.target.value)}
                  placeholder="Ex: Sábado Manhã, VIP Noturno..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-[#15345B] dark:text-white placeholder:text-[#8AA0B8] outline-none focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 transition-all shadow-2xs"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#55708F] dark:text-slate-400">
              Alunos desta turma competirão no ranking com todos os alunos do nível <strong className="text-[#15345B] dark:text-slate-200">{newLevelAcademicLevel}</strong>.
            </p>
          </div>

          {/* Bloco 2: Professor Responsável e XP Mínimo */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 p-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900/70 shadow-[0_3px_0_rgba(16,59,143,0.05)]">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200 flex items-center gap-1.5">
                  <GraduationCap size={13} className="text-[#1769D5]" />
                  Professor Responsável
                </label>
                {!newLevelTeacherName && (
                  <span className="text-[10px] text-amber-800 dark:text-amber-300 font-heading font-bold bg-[#FFD447]/30 dark:bg-amber-950/60 px-2 py-0.5 rounded-lg border border-[#FF9800]/40 flex items-center gap-1">
                    <AlertTriangle size={10} className="text-[#FF9800]" /> Definir
                  </span>
                )}
              </div>
              <select
                value={newLevelTeacherName}
                onChange={e => setNewLevelTeacherName(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border ${!newLevelTeacherName ? 'border-[#FF9800]/60 bg-amber-50/40 dark:bg-amber-950/20' : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800'} text-xs sm:text-sm font-semibold text-[#15345B] dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 transition-all cursor-pointer`}
              >
                <option value="">-- Selecione o Professor --</option>
                {adminTeachers.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="p-3.5 rounded-2xl border border-[#FF9800]/30 dark:border-amber-800/60 bg-gradient-to-br from-amber-50/60 to-white dark:from-amber-950/20 dark:to-slate-900 shadow-[0_3px_0_rgba(255,152,0,0.08)]">
              <label className="text-xs font-heading font-bold text-amber-900 dark:text-amber-300 mb-1.5 flex items-center gap-1.5">
                <Sparkles size={13} className="text-[#FF9800]" />
                XP Mínimo
              </label>
              <input
                type="number"
                value={newLevelXP}
                onChange={e => setNewLevelXP(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#FF9800]/30 dark:border-amber-800/70 bg-white dark:bg-slate-900 text-xs sm:text-sm font-heading font-extrabold text-[#15345B] dark:text-white outline-none focus:border-[#FF9800] focus:ring-2 focus:ring-[#FFB52E]/30 transition-all"
              />
            </div>
          </div>

          {/* Bloco 3: Dias da Semana e Horário (Botões 3D pressionáveis) */}
          <div className="p-4 rounded-2xl border border-[#55A8FF]/30 dark:border-slate-700 bg-[#E7F2FF]/45 dark:bg-slate-800/60 shadow-[0_4px_0_rgba(16,59,143,0.06)] space-y-3.5">
            <div>
              <label className="text-xs font-heading font-extrabold text-[#15345B] dark:text-slate-200 mb-2 flex items-center gap-1.5">
                <Calendar size={14} className="text-[#1769D5] dark:text-[#55A8FF]" />
                Dias da Semana
              </label>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEK_DAYS.map(day => {
                  const selected = newLevelScheduleDays.includes(day.key)
                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() =>
                        setNewLevelScheduleDays(prev =>
                          prev.includes(day.key)
                            ? prev.filter(k => k !== day.key)
                            : [...prev, day.key]
                        )
                      }
                      style={selected ? { background: 'linear-gradient(135deg, #55A8FF 0%, #1769D5 100%)' } : undefined}
                      className={`py-2.5 rounded-xl text-xs font-heading font-extrabold border transition-all cursor-pointer active:translate-y-0.5 ${
                        selected
                          ? 'text-white border-[#103B8F] shadow-[0_3px_0_#103B8F]'
                          : 'bg-white dark:bg-slate-900 text-[#55708F] dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#55A8FF] shadow-[0_2px_0_rgba(16,59,143,0.08)]'
                      }`}
                      title={day.full}
                    >
                      {day.short}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200 mb-1 flex items-center gap-1.5">
                  <Clock size={12} className="text-[#1769D5] dark:text-[#55A8FF]" />
                  Horário de Início
                </label>
                <input
                  type="time"
                  value={newLevelStartTime}
                  onChange={e => setNewLevelStartTime(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-heading font-bold text-[#15345B] dark:text-white outline-none focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 transition-all shadow-2xs"
                />
              </div>
              <div>
                <label className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200 mb-1 flex items-center gap-1.5">
                  <Clock size={12} className="text-[#1769D5] dark:text-[#55A8FF]" />
                  Horário de Término
                </label>
                <input
                  type="time"
                  value={newLevelEndTime}
                  onChange={e => setNewLevelEndTime(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-heading font-bold text-[#15345B] dark:text-white outline-none focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 transition-all shadow-2xs"
                />
              </div>
            </div>
          </div>

          {/* Bloco 4: Cor de Identificação da Turma */}
          <div className="p-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="text-xs font-heading font-bold text-[#15345B] dark:text-slate-200">
              Cor de Identificação
            </label>
            <div className="flex gap-2.5 flex-wrap">
              {PRESET_COLORS.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewLevelColor(c)}
                  className="w-8 h-8 rounded-full cursor-pointer transition-all hover:scale-110 active:scale-95 shadow-[0_3px_0_rgba(0,0,0,0.16)]"
                  style={{
                    background: c,
                    outline: newLevelColor === c ? '3px solid #1769D5' : 'none',
                    outlineOffset: '2px',
                    transform: newLevelColor === c ? 'scale(1.12)' : 'none'
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal: Transferir Alunos Existentes entre Turmas (Padrão AuraUP design.md) */}
      <Modal
        open={activeModal === 'transferStudents'}
        onClose={() => {
          if (transferringStudents) return
          setActiveModal(null)
          setTransferTargetTurmaId('')
          setTransferSelectedIds([])
        }}
        title="🔄 Transferir Alunos entre Turmas"
        maxWidth="620px"
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E7F2FF] dark:bg-blue-950/60 border border-[#55A8FF]/40 text-xs font-heading font-extrabold text-[#1769D5] dark:text-blue-300">
              <Users size={13} />
              <span>{transferSelectedIds.length}</span>{' '}
              {transferSelectedIds.length === 1 ? 'selecionado' : 'selecionados'}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setActiveModal(null)
                  setTransferTargetTurmaId('')
                  setTransferSelectedIds([])
                }}
                disabled={transferringStudents}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={transferringStudents}
                disabled={!transferTargetTurma || transferSelectedIds.length === 0}
                onClick={handleTransferStudents}
              >
                <ArrowRightLeft size={15} /> Confirmar Transferência
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4 py-1">
          {/* Bloco 1: Origem -> Destino com visual 3D AuraUP */}
          <div className="p-4 rounded-2xl border border-[#55A8FF]/35 dark:border-slate-700 bg-gradient-to-br from-white via-[#F2F8FF] to-[#E7F2FF]/70 dark:from-slate-800 dark:to-slate-900 shadow-[0_5px_0_rgba(16,59,143,0.08)] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2.5">
              <div>
                <label className="text-[11px] font-heading font-extrabold uppercase tracking-wider text-[#55708F] dark:text-slate-400 mb-1.5 block">
                  De (Turma de Origem)
                </label>
                <select
                  value={transferSourceFilter}
                  onChange={e => setTransferSourceFilter(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-heading font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#15345B] dark:text-slate-100 outline-none focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 cursor-pointer shadow-2xs"
                >
                  <option value="all">Todas as outras turmas</option>
                  {levels
                    .filter(l => l.id !== transferTargetTurmaId)
                    .map(l => (
                      <option key={l.id} value={l.id}>
                        {l.code ? `${l.code} · ${l.name}` : l.name} ({getAcademicLevel(l)})
                      </option>
                    ))}
                  <option value="sem_turma">Alunos sem turma</option>
                </select>
              </div>

              <div className="hidden sm:flex items-center justify-center pb-1">
                <div
                  className="w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-[0_3px_0_#103B8F]"
                  style={{ background: 'linear-gradient(135deg, #55A8FF 0%, #1769D5 100%)' }}
                >
                  <ArrowRight size={16} />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-heading font-extrabold uppercase tracking-wider text-[#1769D5] dark:text-[#55A8FF] mb-1.5 block">
                  Para (Turma de Destino) *
                </label>
                <select
                  value={transferTargetTurmaId}
                  onChange={e => {
                    const nextTargetId = e.target.value
                    setTransferTargetTurmaId(nextTargetId)
                    if (transferSourceFilter === nextTargetId) {
                      setTransferSourceFilter('all')
                    }
                    setTransferSelectedIds(prev =>
                      prev.filter(id => {
                        const st = allStudents.find(u => u.id === id)
                        return st && (st.level_id || st.level?.id) !== nextTargetId
                      })
                    )
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-heading font-bold border outline-none focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 cursor-pointer shadow-2xs ${
                    !transferTargetTurmaId
                      ? 'border-[#FF9800] bg-amber-50/70 dark:bg-amber-950/30 text-[#15345B] dark:text-white'
                      : 'border-[#1769D5] bg-white dark:bg-slate-900 text-[#15345B] dark:text-white'
                  }`}
                >
                  <option value="">-- Selecione a turma de destino --</option>
                  {levels.map(l => (
                    <option key={l.id} value={l.id}>
                      {l.code ? `${l.code} · ${l.name}` : l.name} ({getAcademicLevel(l)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {transferTargetTurma && (
              <div className="pt-2.5 border-t border-[#55A8FF]/20 dark:border-slate-700/70 flex items-center gap-2 text-xs text-[#55708F] dark:text-slate-300 flex-wrap">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                  style={{ backgroundColor: transferTargetTurma.color || '#1769D5' }}
                />
                <span>
                  Destino: <strong className="font-heading text-[#15345B] dark:text-white">{transferTargetTurma.code ? `${transferTargetTurma.code} · ` : ''}{transferTargetTurma.name}</strong>
                </span>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <span>Nível: <strong className="text-[#15345B] dark:text-slate-200">{getAcademicLevel(transferTargetTurma)}</strong></span>
                {transferTargetTurma.teacher_name && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600">•</span>
                    <span>Prof. <strong className="text-[#1769D5] dark:text-[#55A8FF]">{transferTargetTurma.teacher_name}</strong></span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Selo de Proteção de Dados */}
          <div className="px-3.5 py-2.5 rounded-2xl bg-[#32C875]/10 dark:bg-emerald-950/30 border border-[#32C875]/35 dark:border-emerald-800/60 flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-[#32C875] text-white flex items-center justify-center shrink-0 shadow-2xs">
              <ShieldCheck size={15} />
            </div>
            <p className="text-[11px] text-emerald-950 dark:text-emerald-200 leading-snug">
              <strong>Transferência 100% segura:</strong> altera apenas a turma
              {transferTargetTurma?.teacher_name ? ` e o professor (${transferTargetTurma.teacher_name})` : ''}.
              Login, senha, baralhos, XP, moedas e ofensiva ficam <strong>intactos</strong>.
            </p>
          </div>

          {/* Busca + Seleção rápida */}
          <div className="space-y-2">
            <div className="relative">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8AA0B8]" />
              <input
                type="text"
                value={transferSearchQuery}
                onChange={e => setTransferSearchQuery(e.target.value)}
                placeholder="Pesquisar aluno por nome ou e-mail..."
                className="w-full pl-10 pr-8 py-2.5 rounded-xl text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#15345B] dark:text-white placeholder:text-[#8AA0B8] outline-none focus:border-[#1769D5] focus:ring-2 focus:ring-[#55A8FF]/25 shadow-2xs"
              />
              {transferSearchQuery && (
                <button
                  type="button"
                  onClick={() => setTransferSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between text-xs px-1">
              <span className="font-medium text-[#55708F] dark:text-slate-400">
                <strong className="font-heading text-[#15345B] dark:text-slate-200">{transferCandidateStudents.length}</strong>{' '}
                {transferCandidateStudents.length === 1 ? 'aluno disponível' : 'alunos disponíveis'}
              </span>
              <div className="flex items-center gap-3">
                {transferCandidateStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const visibleIds = transferCandidateStudents.map(s => s.id)
                      setTransferSelectedIds(prev => Array.from(new Set([...prev, ...visibleIds])))
                    }}
                    className="font-heading font-bold text-[#1769D5] dark:text-[#55A8FF] hover:underline cursor-pointer"
                  >
                    Selecionar todos visíveis
                  </button>
                )}
                {transferSelectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTransferSelectedIds([])}
                    className="font-heading font-bold text-[#FF5C65] hover:underline cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Lista de Alunos com visual AuraUP */}
          <div className="max-h-60 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
            {transferCandidateStudents.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#55708F] dark:text-slate-400">
                Nenhum aluno encontrado com os filtros atuais.
              </div>
            ) : (
              transferCandidateStudents.map(student => {
                const checked = transferSelectedIds.includes(student.id)
                const currentTurma = levels.find(l => l.id === (student.level_id || student.level?.id))
                const displayName = getStudentDisplayName(student)
                return (
                  <label
                    key={student.id}
                    className={`px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-all ${
                      checked
                        ? 'bg-[#E7F2FF]/80 dark:bg-blue-950/45'
                        : 'hover:bg-[#F2F8FF]/70 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setTransferSelectedIds(prev =>
                            prev.includes(student.id)
                              ? prev.filter(id => id !== student.id)
                              : [...prev, student.id]
                          )
                        }
                        className="w-4 h-4 rounded border-slate-300 text-[#1769D5] focus:ring-[#55A8FF] cursor-pointer shrink-0"
                      />
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#55A8FF]/20 to-[#1769D5]/20 border border-[#55A8FF]/30 text-[#1769D5] dark:text-[#55A8FF] font-heading font-extrabold text-xs flex items-center justify-center shrink-0">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-heading font-bold text-xs sm:text-sm text-[#15345B] dark:text-white truncate">
                          {displayName}
                        </div>
                        <div className="text-[11px] text-[#55708F] dark:text-slate-400 truncate">
                          {student.email}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className="inline-block text-[10px] font-heading font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#15345B] dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                        {currentTurma ? (currentTurma.code ? `${currentTurma.code} · ${currentTurma.name}` : currentTurma.name) : 'Sem turma'}
                      </span>
                      <span className="text-[10px] font-heading font-extrabold text-[#FF9800]">
                        {student.xp || 0} XP
                      </span>
                    </div>
                  </label>
                )
              })
            )}
          </div>
        </div>
      </Modal>

      {/* Modal: Cadastrar Novo Nível Pedagógico */}
      <Modal 
        open={activeModal === 'addAcademicLevel'} 
        onClose={() => setActiveModal(null)} 
        title="🎓 Cadastrar Novo Nível Pedagógico"
        footer={
          <div className="w-full flex items-center justify-end gap-2">
            <Button variant="ghost" size="md" onClick={() => setActiveModal(null)}>Cancelar</Button>
            <Button variant="primary" size="md" onClick={handleCreateAcademicLevel}>
              <Plus size={16} /> Cadastrar Nível
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-1">
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Cadastre um novo nível pedagógico (ex: <em>Iniciante</em>, <em>Kids</em>, <em>Fluência</em>, <em>Avançado C2</em>). 
            Ele ficará imediatamente disponível para vincular a turmas e no Ranking por Nível da escola.
          </p>

          <AdminField 
            label="Nome do Novo Nível Pedagógico" 
            value={newAcademicLevelInput} 
            onChange={setNewAcademicLevelInput} 
            placeholder="Ex: Iniciante, Kids, Fluência, Business..." 
          />

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Níveis Atualmente Cadastrados:
            </label>
            <div className="flex gap-1.5 flex-wrap">
              {availableAcademicLevels.map(l => {
                const theme = getAcademicLevelTheme(l)
                return (
                  <span 
                    key={l}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-heading font-semibold border ${theme.bg} ${theme.text} ${theme.border}`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: theme.dot }} />
                    {l}
                  </span>
                )
              })}
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal de Visualização de Print / Imagem de Feedback */}
      {viewingFeedbackImage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setViewingFeedbackImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] bg-slate-900 p-2 rounded-2xl shadow-2xl border border-slate-700">
            <button
              onClick={() => setViewingFeedbackImage(null)}
              className="absolute top-3 right-3 z-10 p-1.5 rounded-full bg-slate-800/80 text-white hover:bg-slate-700 transition-colors"
              title="Fechar visualização"
            >
              <X size={20} />
            </button>
            <img 
              src={viewingFeedbackImage} 
              alt="Print ampliado" 
              className="max-h-[82vh] max-w-full rounded-xl object-contain mx-auto"
              onClick={e => e.stopPropagation()} 
            />
          </div>
        </div>
      )}

      {toast && <Toast message={toast.message} type={toast.type} />}
    </div>
  )
}

function AdminStatCard({ icon, label, value, color = 'blue' }: any) {
  const colorMap: Record<string, { bg: string, text: string, border: string }> = {
    blue: { bg: 'bg-blue-50 dark:bg-blue-950/50', text: 'text-blue-600 dark:text-blue-400', border: 'border-blue-200/80 dark:border-blue-800' },
    indigo: { bg: 'bg-indigo-50 dark:bg-indigo-950/50', text: 'text-indigo-600 dark:text-indigo-400', border: 'border-indigo-200/80 dark:border-indigo-800' },
    amber: { bg: 'bg-amber-50 dark:bg-amber-950/50', text: 'text-amber-600 dark:text-amber-400', border: 'border-amber-200/80 dark:border-amber-800' },
    emerald: { bg: 'bg-emerald-50 dark:bg-emerald-950/50', text: 'text-emerald-600 dark:text-emerald-400', border: 'border-emerald-200/80 dark:border-emerald-800' },
    rose: { bg: 'bg-rose-50 dark:bg-rose-950/50', text: 'text-rose-600 dark:text-rose-400', border: 'border-rose-200/80 dark:border-rose-800' },
  }
  const theme = colorMap[color] || colorMap.blue

  return (
    <div className="card-3d px-2.5 py-2 sm:px-4 sm:py-3 flex items-center gap-2 sm:gap-3 rounded-xl shadow-2xs">
      <div className={`w-7 h-7 sm:w-10 sm:h-10 rounded-lg ${theme.bg} ${theme.text} ${theme.border} border flex items-center justify-center shrink-0`}>
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-sm sm:text-xl font-heading font-extrabold text-slate-900 dark:text-white leading-none">{value}</div>
        <div className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 leading-tight truncate">{label}</div>
      </div>
    </div>
  )
}

function AdminField({ label, value, onChange, placeholder, type = 'text', disabled = false }: any) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{label}</label>
      <input 
        type={type} 
        value={value} 
        onChange={e => onChange(e.target.value)} 
        placeholder={placeholder}
        disabled={disabled}
        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 text-xs sm:text-sm font-medium text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all placeholder:text-[11px] sm:placeholder:text-xs placeholder:font-normal placeholder:text-slate-400/80 shadow-2xs disabled:opacity-60 disabled:cursor-not-allowed"
      />
    </div>
  )
}
