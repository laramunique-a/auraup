import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useEconomy } from '../contexts/EconomyContext'
import { useDecks } from '../hooks/useDecks'
import { Button } from '../components/ui/Button'
import {
  Coins, Sparkles, Star, ShoppingCart, Check, Layers, BookOpen, Plus,
  Search, X, ArrowUpDown, ChevronDown, GraduationCap, LayoutGrid, List, Filter
} from 'lucide-react'
import { Toast, useToast } from '../components/ui/Toast'
import { PageHeader } from '../components/common/PageHeader'
import { officialDeckService, type OfficialDeck } from '../services/officialDeck.service'

function normalizeSearchText(text?: string | null): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function StorePage() {
  const { user } = useAuth()
  const { coins } = useEconomy()
  const { decks, reload } = useDecks()
  const { toast, show } = useToast()
  
  const [officialDecks, setOfficialDecks] = useState<OfficialDeck[]>([])
  const [loading, setLoading] = useState(true)
  const [claiming, setClaiming] = useState<string | null>(null)
  const [claimedDeckIds, setClaimedDeckIds] = useState<Set<string>>(new Set())

  // Filtros, ordenação e modo de visualização da Loja
  const [searchQuery, setSearchQuery] = useState('')
  const [levelFilter, setLevelFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'claimed'>('all')
  const [sortBy, setSortBy] = useState<'recent' | 'az' | 'za' | 'cards_desc'>('recent')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [openDropdown, setOpenDropdown] = useState<'level' | 'status' | 'sort' | null>(null)

  useEffect(() => {
    async function loadStoreDecks() {
      setLoading(true)
      try {
        // Busca apenas metadados leves (2KB em vez de 15.5MB) para carregamento instantâneo
        const publishedDecks = await officialDeckService.getOfficialDecks(true, false)
        setOfficialDecks(publishedDecks)
      } catch (err) {
        console.error('Erro ao carregar loja:', err)
        show('Erro ao carregar a Loja de Decks.', 'error')
      } finally {
        setLoading(false)
      }
    }
    loadStoreDecks()
  }, [])

  const handleClaimDeck = async (deck: OfficialDeck) => {
    if (!user) return
    setClaiming(deck.id)
    try {
      show(`Adicionando "${deck.name}" aos seus baralhos...`, 'info')
      await officialDeckService.claimOfficialDeckToUser(user.id, deck.id)
      await reload()
      setClaimedDeckIds(prev => new Set(prev).add(deck.id))
      show(`Baralho "${deck.name}" adicionado com sucesso! Já está disponível em seus baralhos. ✨`, 'success')
    } catch (err: any) {
      console.error('Erro ao adicionar baralho:', err)
      show(err?.message || 'Erro ao adicionar o baralho.', 'error')
    } finally {
      setClaiming(null)
    }
  }

  const isAdmin = user?.role === 'admin'
  const userLevelName = user?.level?.name || 'Iniciante'
  const userLevelId = user?.level_id

  const visibleOfficialDecks = useMemo(() => {
    return officialDecks.filter(deck => {
      if (!deck.is_published) return false
      if (isAdmin) return true

      const deckLevel = deck.level || deck.category || 'Todos'
      if (!deckLevel || deckLevel === 'Todos' || deckLevel.toLowerCase() === 'todos') {
        return true
      }
      return (
        deckLevel.toLowerCase() === userLevelName.toLowerCase() ||
        deckLevel === userLevelId
      )
    })
  }, [officialDecks, isAdmin, userLevelName, userLevelId])

  const availableLevels = useMemo(() => {
    const map = new Map<string, string>()
    visibleOfficialDecks.forEach(d => {
      const lvl = (d.level || d.category || 'Todos').trim() || 'Todos'
      const key = lvl.toLowerCase()
      if (!map.has(key)) map.set(key, lvl)
    })
    return Array.from(map.values()).sort((a, b) => {
      if (a.toLowerCase() === 'todos') return -1
      if (b.toLowerCase() === 'todos') return 1
      return a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
    })
  }, [visibleOfficialDecks])

  const userDeckNames = useMemo(
    () => new Set(decks.map(d => d.name.toLowerCase().trim())),
    [decks]
  )

  const isDeckClaimed = (deck: OfficialDeck) =>
    claimedDeckIds.has(deck.id) || userDeckNames.has(deck.name.toLowerCase().trim())

  const filteredAndSortedDecks = useMemo(() => {
    const query = normalizeSearchText(searchQuery)

    const filtered = visibleOfficialDecks.filter(deck => {
      const deckLvl = (deck.level || deck.category || 'Todos').trim() || 'Todos'

      if (levelFilter !== 'all' && deckLvl.toLowerCase() !== levelFilter.toLowerCase()) {
        return false
      }

      const claimed = claimedDeckIds.has(deck.id) || userDeckNames.has(deck.name.toLowerCase().trim())
      if (statusFilter === 'available' && claimed) return false
      if (statusFilter === 'claimed' && !claimed) return false

      if (query !== '') {
        const nameMatch = normalizeSearchText(deck.name).includes(query)
        const descMatch = normalizeSearchText(deck.description).includes(query)
        const levelMatch = normalizeSearchText(deckLvl).includes(query)
        if (!nameMatch && !descMatch && !levelMatch) return false
      }

      return true
    })

    return [...filtered].sort((a, b) => {
      if (sortBy === 'az') {
        return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
      }
      if (sortBy === 'za') {
        return b.name.localeCompare(a.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
      }
      if (sortBy === 'cards_desc') {
        const countA = a.cards_count ?? a.cards?.length ?? 0
        const countB = b.cards_count ?? b.cards?.length ?? 0
        if (countB !== countA) return countB - countA
        return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
      }
      // 'recent': adicionados recentemente primeiro
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0
      if (timeB !== timeA) return timeB - timeA
      return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
    })
  }, [visibleOfficialDecks, searchQuery, levelFilter, statusFilter, sortBy, claimedDeckIds, userDeckNames])

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    levelFilter !== 'all' ||
    statusFilter !== 'all' ||
    sortBy !== 'recent'

  const clearFilters = () => {
    setSearchQuery('')
    setLevelFilter('all')
    setStatusFilter('all')
    setSortBy('recent')
  }

  if (loading) return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 flex justify-center items-center min-h-[60vh]">
      <div className="card-3d w-full max-w-3xl h-96 rounded-3xl animate-pulse bg-slate-100/60 dark:bg-slate-800/60" />
    </div>
  )

  return (
    <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-3.5 sm:py-8 flex-1 w-full">
      {toast && <Toast message={toast.message} type={toast.type} />}
      <PageHeader
        icon={ShoppingCart}
        title={<>Loja de <span className="text-blue-600 dark:text-blue-400">Decks Oficiais</span></>}
        subtitle={<>Adicione baralhos <span className="font-semibold text-slate-700 dark:text-slate-200">prontos e testados</span> à sua conta com <span className="font-semibold text-blue-600 dark:text-blue-400">1 clique</span>. ✨</>}
        actions={
          <div className="flex items-center gap-3 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/80 shadow-2xs w-full sm:w-auto justify-between sm:justify-start shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-700/60 shadow-2xs shrink-0">
                <Coins size={16} className="fill-amber-500 text-amber-500" />
              </div>
              <div className="text-xs font-heading font-semibold text-amber-900 dark:text-amber-300">Suas moedas</div>
            </div>
            <div className="text-base sm:text-lg font-heading font-extrabold text-amber-700 dark:text-amber-400 leading-none">
              {coins}
            </div>
          </div>
        }
      />

      {visibleOfficialDecks.length === 0 ? (
        <div className="card-3d p-12 text-center flex flex-col items-center justify-center gap-3 rounded-xl border-dashed">
          <BookOpen size={40} className="text-slate-400 mb-2 opacity-60" />
          <h2 className="text-lg font-heading font-semibold text-slate-800 dark:text-white">Nenhum baralho disponível no seu nível</h2>
          <p className="text-sm font-normal text-slate-500 dark:text-slate-400 max-w-md">
            Nossos professores estão criando novos baralhos padrões para seu nível. Volte em breve!
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Barra de Pesquisa, Filtros, Ordenação e Tipo de Visualização */}
          <div className="relative">
            {openDropdown !== null && (
              <div
                className="fixed inset-0 z-40 bg-transparent"
                onClick={() => setOpenDropdown(null)}
              />
            )}

            <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
              {/* Campo de Pesquisa */}
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Pesquisar baralho por nome, descrição ou nível..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 transition-all shadow-2xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded-full cursor-pointer"
                    title="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Filtros, Ordenação e Toggle Grade/Lista */}
              <div className="flex flex-wrap items-center gap-2 relative z-40">
                {/* Filtro por Nível (quando houver mais de 1 nível disponível) */}
                {availableLevels.length > 1 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'level' ? null : 'level')}
                      className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                        levelFilter !== 'all'
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                      title="Filtrar por Nível"
                    >
                      <GraduationCap size={14} className={levelFilter !== 'all' ? 'text-indigo-600 dark:text-indigo-400 shrink-0' : 'text-slate-400 shrink-0'} />
                      <span className="truncate max-w-[120px]">
                        {levelFilter === 'all' ? 'Nível: Todos' : levelFilter}
                      </span>
                      <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openDropdown === 'level' ? 'rotate-180' : ''}`} />
                    </button>

                    {openDropdown === 'level' && (
                      <div className="absolute top-full left-0 mt-1.5 w-56 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden max-h-64 overflow-y-auto">
                        <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                          Filtrar por Nível
                        </div>
                        <button
                          type="button"
                          onClick={() => { setLevelFilter('all'); setOpenDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                            levelFilter === 'all'
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <span>Todos os Níveis</span>
                          {levelFilter === 'all' && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>
                        {availableLevels.map(lvl => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => { setLevelFilter(lvl); setOpenDropdown(null) }}
                            className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors border-t border-slate-100 dark:border-slate-700/40 cursor-pointer ${
                              levelFilter === lvl
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                            }`}
                          >
                            <span className="truncate">{lvl}</span>
                            {levelFilter === lvl && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Filtro por Status (Todos / Disponíveis / Já Adicionados) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenDropdown(openDropdown === 'status' ? null : 'status')}
                    className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                      statusFilter !== 'all'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                    title="Filtrar por Status"
                  >
                    <Filter size={13} className={statusFilter !== 'all' ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-slate-400 shrink-0'} />
                    <span>
                      {statusFilter === 'all' ? 'Status: Todos' : statusFilter === 'available' ? 'Disponíveis' : 'Já adicionados'}
                    </span>
                    <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openDropdown === 'status' ? 'rotate-180' : ''}`} />
                  </button>

                  {openDropdown === 'status' && (
                    <div className="absolute top-full left-0 mt-1.5 w-48 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden">
                      <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                        Status na Coleção
                      </div>
                      {[
                        { id: 'all' as const, label: 'Todos os baralhos' },
                        { id: 'available' as const, label: 'Disponíveis para baixar' },
                        { id: 'claimed' as const, label: 'Já adicionados' },
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => { setStatusFilter(opt.id); setOpenDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                            statusFilter === opt.id
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {statusFilter === opt.id && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ordenação (Adicionados recentemente, A-Z, Z-A, Mais cards) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenDropdown(openDropdown === 'sort' ? null : 'sort')}
                    className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                      sortBy !== 'recent'
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                    title="Ordenar baralhos"
                  >
                    <ArrowUpDown size={14} className={sortBy !== 'recent' ? 'text-blue-600 dark:text-blue-400 shrink-0' : 'text-slate-400 shrink-0'} />
                    <span>
                      {sortBy === 'recent'
                        ? 'Mais recentes'
                        : sortBy === 'az'
                          ? 'Ordem: A → Z'
                          : sortBy === 'za'
                            ? 'Ordem: Z → A'
                            : 'Mais cards'}
                    </span>
                    <ChevronDown size={13} className={`text-slate-400 transition-transform shrink-0 ${openDropdown === 'sort' ? 'rotate-180' : ''}`} />
                  </button>

                  {openDropdown === 'sort' && (
                    <div className="absolute top-full right-0 mt-1.5 w-52 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden">
                      <div className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700/60">
                        Ordenar por
                      </div>
                      {[
                        { id: 'recent' as const, label: 'Adicionados recentemente' },
                        { id: 'az' as const, label: 'Alfabética (A → Z)' },
                        { id: 'za' as const, label: 'Alfabética (Z → A)' },
                        { id: 'cards_desc' as const, label: 'Mais cards primeiro' },
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => { setSortBy(opt.id); setOpenDropdown(null) }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                            sortBy === opt.id
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {sortBy === opt.id && <Check size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Tipo de Visualização (Grade / Lista) */}
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 h-9">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-heading font-semibold transition-all cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Visualização em Grade"
                  >
                    <LayoutGrid size={14} /> <span className="hidden sm:inline">Grade</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-heading font-semibold transition-all cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Visualização em Lista"
                  >
                    <List size={14} /> <span className="hidden sm:inline">Lista</span>
                  </button>
                </div>

                {/* Botão Limpar Filtros */}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="h-9 px-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 transition-colors cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {/* Contador de resultados */}
            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Exibindo <strong className="text-slate-700 dark:text-slate-200">{filteredAndSortedDecks.length}</strong>{' '}
                {filteredAndSortedDecks.length === 1 ? 'baralho' : 'baralhos'}
                {filteredAndSortedDecks.length !== visibleOfficialDecks.length && (
                  <> de <strong className="text-slate-700 dark:text-slate-200">{visibleOfficialDecks.length}</strong></>
                )}
              </span>
            </div>
          </div>

          {filteredAndSortedDecks.length === 0 ? (
            <div className="card-3d p-10 text-center flex flex-col items-center justify-center gap-3 rounded-2xl border-dashed">
              <Search size={36} className="text-slate-400 opacity-60" />
              <h2 className="text-base sm:text-lg font-heading font-semibold text-slate-800 dark:text-white">
                Nenhum baralho encontrado
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md">
                Tente buscar por outro nome ou limpar os filtros selecionados.
              </p>
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Limpar Filtros
              </Button>
            </div>
          ) : viewMode === 'list' ? (
            /* VISUALIZAÇÃO EM LISTA */
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-2xs">
              {filteredAndSortedDecks.map(deck => {
                const claimed = isDeckClaimed(deck)
                const count = deck.cards_count ?? deck.cards?.length ?? 0

                return (
                  <div
                    key={deck.id}
                    className="p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-50 to-amber-50 dark:from-slate-800 dark:to-slate-700 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center text-xl shrink-0">
                        📚
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-heading font-semibold text-sm sm:text-base text-slate-800 dark:text-white truncate">
                            {deck.name}
                          </h3>
                          <span className="text-[10px] font-heading font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800">
                            {deck.level || 'Todos'}
                          </span>
                          <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-heading font-semibold px-2 py-0.5 rounded-md bg-blue-600/10 text-blue-700 dark:text-blue-300">
                            <Star size={10} className="fill-current" /> Oficial Aura
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                          {deck.description || 'Baralho oficial preparado para impulsionar sua fluência e retenção.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="text-xs text-slate-600 dark:text-slate-300 font-medium flex items-center gap-1 bg-slate-100/80 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                        <Layers size={13} className="text-blue-600 dark:text-blue-400" />
                        <span className="font-semibold">{count}</span> cards
                      </span>

                      {claimed ? (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-heading font-bold flex items-center gap-1.5 border border-emerald-200 dark:border-emerald-800">
                          <Check size={14} /> Já Adicionado
                        </div>
                      ) : (
                        <Button
                          variant="orange"
                          size="sm"
                          loading={claiming === deck.id}
                          onClick={() => handleClaimDeck(deck)}
                        >
                          <Plus size={15} /> Adicionar
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            /* VISUALIZAÇÃO EM GRADE (Original) */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredAndSortedDecks.map((deck) => {
                const claimed = isDeckClaimed(deck)
                const count = deck.cards_count ?? deck.cards?.length ?? 0

                return (
                  <div 
                    key={deck.id} 
                    className="card-3d-interactive p-5 sm:p-6 flex flex-col justify-between gap-4 rounded-xl"
                  >
                    {/* Banner / Category */}
                    <div className="w-full h-28 rounded-lg bg-gradient-to-br from-blue-50/60 to-amber-50/50 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center relative overflow-hidden border border-slate-100 dark:border-slate-700">
                      <Sparkles size={40} className="text-blue-500 opacity-10 absolute" />
                      <div className="absolute top-2.5 right-2.5 bg-blue-600 text-white px-2 py-0.5 rounded-md text-[11px] font-heading font-semibold flex items-center gap-1 shadow-xs">
                        <Star size={10} className="fill-white" /> Oficial Aura
                      </div>
                      <div className="text-4xl">📚</div>
                    </div>
                    
                    <div className="flex-1">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-xs font-heading font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800">
                          Nível: <span className="font-bold">{deck.level || 'Todos'}</span>
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                          <Layers size={13} className="text-blue-600 dark:text-blue-400" /> <span className="font-semibold text-slate-700 dark:text-slate-300">{count}</span> cards
                        </span>
                      </div>

                      <h3 className="font-heading font-semibold text-base sm:text-lg text-slate-800 dark:text-white mb-1 leading-snug">
                        {deck.name}
                      </h3>
                      <p className="text-xs sm:text-sm font-normal text-slate-500 dark:text-slate-400 line-clamp-2">
                        {deck.description || 'Baralho oficial preparado para impulsionar sua fluência e retenção.'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      {claimed ? (
                        <div className="w-full py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-heading font-bold flex items-center justify-center gap-1.5 border border-emerald-200 dark:border-emerald-800">
                          <Check size={16} /> Já Adicionado aos Seus Decks
                        </div>
                      ) : (
                        <Button 
                          variant="orange" 
                          size="sm" 
                          fullWidth 
                          loading={claiming === deck.id}
                          onClick={() => handleClaimDeck(deck)}
                        >
                          <Plus size={16} /> Adicionar à Minha Coleção (Grátis)
                        </Button>
                      )}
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
}
