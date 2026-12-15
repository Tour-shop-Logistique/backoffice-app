import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ROUTES } from '../routes';
import { fetchBackofficeExpeditions } from '../redux/slices/backofficeSlice';
import { format, subDays, isWithinInterval, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { getCurrencyLabel } from '../utils/format';
import { expeditionMatchesSearch } from '../utils/normalizeSearch';
import {
  Search,
  MapPin ,
  Filter,
  RefreshCw,
  Download,
  ChevronDown,
  ChevronRight,
  Package,
  DollarSign,
  TrendingUp,
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
  FileDown
} from 'lucide-react';
import Modal from '../components/common/Modal';
import ConvertedAmount from '../components/common/ConvertedAmount';
import ViewDetailsButton from '../components/common/ViewDetailsButton';
import ExpeditionDetailModal from '../components/expedition/ExpeditionDetailModal';
import ColisPhoto from '../components/common/ColisPhoto';
import StatCard from '../components/agence/StatCard';
import { getExpeditionStatusLabel, getStatusStyles } from '../utils/statusTranslations';
import { PDF_COLORS, formatPDFNumber, pdfFileSlug, startReport, drawKpis, drawTable, finishReport } from '../utils/pdfHelper';
import api from '../services/api';

const Historique = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { expeditions, expeditionsMeta, isLoadingExpeditions, expeditionsError, hasLoadedExpeditions } = useSelector((state) => state.backoffice);
  const [currentPage, setCurrentPage] = useState(1);
  
  console.log('Expeditions from Redux:', expeditions);
  console.log('isLoadingExpeditions:', isLoadingExpeditions);
  console.log('expeditionsError:', expeditionsError);
  console.log('hasLoadedExpeditions:', hasLoadedExpeditions);
  
  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // all, depart, arrivee
  const [selectedExpedition, setSelectedExpedition] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Onglet Extraville/International (financier, avec gain backoffice) vs
  // Interville (lecture seule, le backoffice n'y intervient jamais et n'a
  // aucun gain dessus, cahier des charges §8.1) - mêmes expéditions déjà
  // chargées, juste un filtre + affichage différent, pas un second fetch.
  // Initialisable via ?tab=interville (ex: depuis la carte du dashboard).
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'interville' ? 'interville' : 'international');

  useEffect(() => {
    loadExpeditions(currentPage, searchTerm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage]);

  // Recherche avec debounce : reset page 1 et recharge depuis le backend
  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrentPage(1);
      loadExpeditions(1, searchTerm);
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  const loadExpeditions = async (page = 1, search = '') => {
    if (isRefreshing || isLoadingExpeditions) return;

    setIsRefreshing(true);
    try {
      const params = { page };
      if (search && search.trim()) params.search = search.trim();
      await dispatch(fetchBackofficeExpeditions(params)).unwrap();
      setLastUpdated(new Date());
    } catch (error) {
      console.error("Erreur lors du chargement des expéditions:", error);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handlePageChange = (page) => {
    if (page < 1 || page > (expeditionsMeta?.last_page ?? 1)) return;
    setCurrentPage(page);
  };

  // Modifier contact
  const [isModifierContactOpen, setIsModifierContactOpen] = useState(false);
  const [contactForm, setContactForm] = useState({ type: 'expediteur', nom_prenom: '', telephone: '', email: '' });
  const [isSavingContact, setIsSavingContact] = useState(false);

  const handleOpenModifierContact = useCallback(() => {
    if (!selectedExpedition) return;
    const src = selectedExpedition.expediteur || {};
    setContactForm({ type: 'expediteur', nom_prenom: src.nom_prenom || '', telephone: src.telephone || '', email: src.email || '' });
    setIsModifierContactOpen(true);
  }, [selectedExpedition]);

  const handleSwitchContactType = (type) => {
    if (!selectedExpedition) return;
    const src = type === 'expediteur' ? (selectedExpedition.expediteur || {}) : (selectedExpedition.destinataire || {});
    setContactForm({ type, nom_prenom: src.nom_prenom || '', telephone: src.telephone || '', email: src.email || '' });
  };

  const handleSaveContact = async () => {
    if (!selectedExpedition) return;
    setIsSavingContact(true);
    try {
      const payload = { [contactForm.type]: { nom_prenom: contactForm.nom_prenom, telephone: contactForm.telephone, email: contactForm.email || null } };
      const response = await api.put(`/backoffice/expedition/${selectedExpedition.id}/modifier-contact`, payload);
      if (response.data?.success) {
        await loadExpeditions(currentPage);
        setIsModifierContactOpen(false);
      }
    } catch (err) {
      console.error('Erreur modification contact:', err);
    } finally {
      setIsSavingContact(false);
    }
  };

  // Valider annulation
  const [isValidatingAnnulation, setIsValidatingAnnulation] = useState(false);

  const handleValiderAnnulation = useCallback(async (action) => {
    if (!selectedExpedition) return;
    setIsValidatingAnnulation(true);
    try {
      await api.put(`/backoffice/expedition/${selectedExpedition.id}/valider-annulation`, { action });
      await loadExpeditions(currentPage);
      setSelectedExpedition(null);
    } catch (err) {
      console.error('Erreur validation annulation:', err);
    } finally {
      setIsValidatingAnnulation(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExpedition, currentPage]);

  // Filtrer les expéditions selon le terme de recherche ET le mode (Toutes / Départs / Arrivées)
  const filteredExpeditions = useMemo(() => {
    if (!expeditions || !Array.isArray(expeditions)) return [];

    return expeditions.filter((exp) => {
      // Deux onglets distincts : International (financier, gain backoffice)
      // et Interville (lecture seule, jamais de gain) - jamais mélangés,
      // une ligne à gain toujours nul fausserait les stats/l'export PDF
      // de l'onglet International.
      const isInterville = exp.type_expedition === 'interville';
      if (activeTab === 'interville' && !isInterville) return false;
      if (activeTab === 'international' && isInterville) return false;

      // Filtre par mode (toutes / depart / arrivee) basé sur backoffice_role
      // - non pertinent pour Interville (toujours vide, pas de rôle backoffice)
      if (activeTab === 'international' && filterMode !== "all") {
        const roles = Array.isArray(exp.backoffice_role) ? exp.backoffice_role : [];
        if (!roles.includes(filterMode)) return false;
      }

      // La recherche texte est gérée côté backend (param search=...).
      // On ne filtre plus en local pour ne pas masquer des résultats
      // qui seraient sur d'autres pages.
      return true;
    });
  }, [expeditions, filterMode, activeTab]);

  // Calculer les totaux
  const totals = useMemo(() => {
    if (!filteredExpeditions || !Array.isArray(filteredExpeditions)) {
      return {
        totalGain: 0,
        count: 0,
        departCount: 0,
        arriveeCount: 0
      };
    }
    
    return filteredExpeditions.reduce((acc, exp) => {
      const gain = exp.backoffice_gain || 0;
      acc.totalGain += gain;
      acc.count += 1;
      
      // Compter par rôle
      if (exp.backoffice_role && Array.isArray(exp.backoffice_role)) {
        if (exp.backoffice_role.includes('depart')) acc.departCount += 1;
        if (exp.backoffice_role.includes('arrivee')) acc.arriveeCount += 1;
      }
      
      return acc;
    }, {
      totalGain: 0,
      count: 0,
      departCount: 0,
      arriveeCount: 0
    });
  }, [filteredExpeditions]);

  // Export PDF
  const exportToPDF = async () => {
    const devise = getCurrencyLabel();
    const isInterville = activeTab === 'interville';
    const modeLabel = isInterville ? null : ({ depart: 'Départs', arrivee: 'Arrivées' }[filterMode] || 'Toutes les expéditions');
    const subtitle = [isInterville ? 'Interville' : 'International', modeLabel].filter(Boolean).join(' · ');
    const dateOf = (exp) => new Date(exp.date_expedition_depart || exp.created_at);
    const rows = [...filteredExpeditions].sort((a, b) => dateOf(a) - dateOf(b));
    const dates = rows.map(dateOf);

    const ctx = await startReport({
      title: 'Historique des expéditions',
      subtitle,
      meta: [
        ...(dates.length ? [{ label: 'Période', value: `${format(dates[0], 'dd/MM/yyyy')} - ${format(dates[dates.length - 1], 'dd/MM/yyyy')}` }] : []),
        { label: 'Expéditions', value: String(rows.length) },
      ],
    });

    drawKpis(ctx, isInterville
      ? [
          { label: 'Expéditions', value: String(rows.length), highlight: true },
          { label: 'Agences concernées', value: String(new Set(rows.map((e) => e.agence?.id).filter(Boolean)).size) },
        ]
      : [
          { label: 'Gain backoffice', value: formatPDFNumber(totals.totalGain), devise, highlight: true, sub: rows.length ? `Moy. ${formatPDFNumber(totals.totalGain / rows.length)} ${devise} / exp.` : '' },
          { label: 'Expéditions', value: String(rows.length) },
          { label: 'En départ', value: String(totals.departCount), color: PDF_COLORS.agences },
          { label: 'En arrivée', value: String(totals.arriveeCount), color: PDF_COLORS.livreurs },
        ]);

    const roleLabel = (exp) => (Array.isArray(exp.backoffice_role) && exp.backoffice_role.length
      ? exp.backoffice_role.map((r) => (r === 'depart' ? 'Départ' : 'Arrivée')).join(' + ')
      : '—');

    drawTable(ctx, {
      head: [[
        'Date', 'Référence', 'Agence', 'Destination', 'Statut',
        ...(isInterville ? [] : ['Rôle', { content: `Gain (${devise})`, styles: { halign: 'right' } }]),
      ]],
      body: rows.length
        ? rows.map((exp) => [
            format(dateOf(exp), 'dd/MM/yyyy'),
            exp.reference || '—',
            exp.agence?.nom_agence || '—',
            exp.pays_destination || '—',
            getExpeditionStatusLabel(exp.statut_expedition) || '—',
            ...(isInterville ? [] : [roleLabel(exp), formatPDFNumber(exp.backoffice_gain || 0)]),
          ])
        : [[{ content: 'Aucune expédition.', colSpan: isInterville ? 5 : 7, styles: { halign: 'center', textColor: PDF_COLORS.muted, fontStyle: 'italic' } }]],
      foot: rows.length && !isInterville ? [[
        { content: `TOTAL · ${rows.length} expédition${rows.length > 1 ? 's' : ''}`, colSpan: 6 },
        { content: formatPDFNumber(totals.totalGain), styles: { halign: 'right' } },
      ]] : undefined,
      columnStyles: {
        0: { cellWidth: 19 },
        1: { cellWidth: 30, fontStyle: 'bold' },
        ...(isInterville ? {} : { 5: { cellWidth: 24 }, 6: { cellWidth: 26, halign: 'right', fontStyle: 'bold', textColor: PDF_COLORS.backoffice } }),
      },
    });

    finishReport(ctx, `Historique_${pdfFileSlug(subtitle)}_${format(new Date(), 'yyyy-MM-dd')}`);
  };

  return (
    <div className="space-y-4 pb-6 md:space-y-6 md:pb-12 font-sans">

      {/* STICKY HEADER & SEARCH */}
      <div className="sticky top-[-24px] md:top-[-32px] z-30 bg-[#f1f5f9] -mx-6 px-6 py-3 md:-mx-8 md:px-8 space-y-4 pt-4 lg:pt-2 pb-3">
        {/* HEADER SECTION */}
        <header className="space-y-3 md:space-y-0 text-black">
          <div className="md:flex md:items-center md:justify-between">
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
                Historique des Expéditions
              </h1>
              <p className="text-sm md:text-base text-slate-500 mt-0.5 font-medium">
                {activeTab === 'interville'
                  ? "Expéditions Interville, gérées entièrement par les agences"
                  : "Toutes les expéditions où votre backoffice a intervenu"}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-3 md:mt-0">
              {activeTab === 'international' && (
              <div className="flex bg-white rounded-lg border border-slate-200 p-1 shadow-sm">
                <div className="flex items-center flex-1 px-1 sm:px-3 gap-1 sm:gap-2">
                  <button
                    onClick={() => setFilterMode("all")}
                    className={`flex-1 sm:flex-none px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap ${
                      filterMode === "all"
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Toutes
                  </button>
                  <button
                    onClick={() => setFilterMode("depart")}
                    className={`flex-1 sm:flex-none px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap ${
                      filterMode === "depart"
                        ? "bg-orange-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Départs
                  </button>
                  <button
                    onClick={() => setFilterMode("arrivee")}
                    className={`flex-1 sm:flex-none px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap ${
                      filterMode === "arrivee"
                        ? "bg-purple-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Arrivées
                  </button>
                </div>
                <button
                  onClick={() => loadExpeditions()}
                  disabled={isLoadingExpeditions || isRefreshing}
                  className="p-2 bg-white text-slate-600 border-l border-slate-200 hover:bg-slate-50 transition-all active:scale-95 disabled:opacity-50 shrink-0"
                >
                  {isLoadingExpeditions || isRefreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                </button>
              </div>
              )}
              {activeTab === 'interville' && (
                <button
                  onClick={() => loadExpeditions()}
                  disabled={isLoadingExpeditions || isRefreshing}
                  className="p-2.5 bg-white text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-all active:scale-95 disabled:opacity-50 shrink-0 shadow-sm"
                >
                  {isLoadingExpeditions || isRefreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                </button>
              )}

              {activeTab === 'international' && (
                <button
                  onClick={exportToPDF}
                  disabled={filteredExpeditions.length === 0}
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold uppercase tracking-widest hover:bg-slate-800 transition-all active:scale-95 shadow-md shadow-slate-900/10 disabled:opacity-50 shrink-0"
                >
                  <FileDown size={14} />
                  Exporter PDF
                </button>
              )}

              {/* Onglets International / Interville : toujours en dernier sur la ligne */}
              <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 w-fit">
                <button
                  onClick={() => setActiveTab('international')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                    activeTab === 'international' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  International
                </button>
                <button
                  onClick={() => setActiveTab('interville')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                    activeTab === 'interville' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Interville
                </button>
              </div>
            </div>
          </div>
        </header>
      </div>

      {/* Statistiques - pas de "Rôle" (départ/arrivée) côté Interville, un
          seul backoffice gère toute la course, mais il a bien une part
          (montant de base) comme en International, voir Total gagné. */}
      {activeTab === 'international' ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
          <StatCard
            label="Total expéditions"
            value={totals.count}
            icon={Package}
            colorClass="text-slate-900"
            unit=""
          />

          <StatCard
            label="Total gagné"
            value={totals.totalGain}
            unit={getCurrencyLabel()}
            icon={DollarSign}
            colorClass="text-emerald-600"
          />

          <StatCard
            label="En départ"
            value={totals.departCount}
            icon={MapPin}
            colorClass="text-orange-600"
            unit=""
          />

          <StatCard
            label="En arrivée"
            value={totals.arriveeCount}
            icon={MapPin}
            colorClass="text-purple-600"
            unit=""
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
          <StatCard
            label="Total expéditions"
            value={totals.count}
            icon={Package}
            colorClass="text-slate-900"
            unit=""
          />
          <StatCard
            label="Total colis"
            value={filteredExpeditions.reduce((sum, exp) => sum + (Array.isArray(exp.colis) ? exp.colis.length : 0), 0)}
            icon={Package}
            colorClass="text-indigo-600"
            unit=""
          />
          <StatCard
            label="Part Backoffice"
            value={totals.totalGain}
            unit={getCurrencyLabel()}
            icon={DollarSign}
            colorClass="text-emerald-600"
          />
        </div>
      )}

        {/* Tableau des expéditions */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden text-black transition-all">
        {/* Table Header Summary */}
        <div className="px-4 py-3 md:px-6 md:py-4 border-b border-slate-100 bg-slate-50/10">
          <div className="flex flex-col md:flex-row md:items-center gap-3 md:items-center justify-between">
            <div className="flex items-center justify-between md:justify-start gap-4">
              <span className="text-sm font-bold text-slate-500 uppercase tracking-widest whitespace-nowrap">
                {filteredExpeditions.length} expéditions trouvées
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="text"
                  placeholder="Référence, code colis, expéditeur, destinataire..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-11 pr-4 py-2.5 border border-slate-200 rounded-lg text-base focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-64"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Table/List Content */}
        {isLoadingExpeditions ? (
          <div className="flex flex-col items-center justify-center py-24 px-6">
            <Loader2 className="animate-spin text-slate-900 mb-4" size={40} strokeWidth={1.5} />
            <p className="text-sm text-slate-600 font-medium">Chargement des expéditions...</p>
          </div>
        ) : filteredExpeditions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 px-6">
            <Package className="text-slate-300 mb-4" size={48} strokeWidth={1.5} />
            <p className="text-sm text-slate-600 font-medium">Aucune expédition trouvée</p>
            <p className="text-xs text-slate-500 mt-2">Essayez de modifier vos filtres ou votre recherche</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 text-left text-sm font-bold text-slate-500 uppercase tracking-wider">
                    Expédition
                  </th>
                  {activeTab === 'interville' ? (
                    <>
                      <th className="px-6 py-3.5 text-left text-sm font-bold text-slate-500 uppercase tracking-wider">
                        Trajet
                      </th>
                      <th className="px-6 py-3.5 text-left text-sm font-bold text-slate-500 uppercase tracking-wider">
                        Agence d'arrivée
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="px-6 py-3.5 text-left text-sm font-bold text-slate-500 uppercase tracking-wider">
                        Destination
                      </th>
                      <th className="px-6 py-3.5 text-left text-sm font-bold text-slate-500 uppercase tracking-wider">
                        Rôle
                      </th>
                      <th className="px-6 py-3.5 text-right text-sm font-bold text-slate-500 uppercase tracking-wider">
                        Gain
                      </th>
                    </>
                  )}
                  <th className="px-6 py-3.5 text-left text-sm font-bold text-slate-500 uppercase tracking-wider">
                    Statut
                  </th>
                  <th className="px-6 py-3.5 text-center text-sm font-bold text-slate-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExpeditions.map((exp) => {
                  const searchLower = searchTerm.toLowerCase();
                  const colisList = Array.isArray(exp.colis) ? exp.colis : [];

                  return (
                  <React.Fragment key={exp.id}>
                  <tr className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1">
                        <span className="font-bold text-slate-900 text-base">📦 {exp.reference}</span>
                        <span className="text-sm text-slate-500">
                          {exp.agence?.nom_agence || 'N/A'} · {
                            format(
                              new Date(exp.date_expedition_depart || exp.created_at),
                              'dd MMM yyyy',
                              { locale: fr }
                            )
                          }
                        </span>
                      </div>
                    </td>
                    {activeTab === 'interville' ? (
                      <>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2 text-base text-slate-700">
                            <MapPin size={16} className="text-slate-400 shrink-0" />
                            {exp.commune_depart_nom || '—'} → {exp.commune_arrivee_nom || '—'}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-base text-slate-700">
                            {exp.agence_arrivee?.nom_agence || 'Non choisie'}
                          </span>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2 text-base text-slate-700">
                            <MapPin size={16} className="text-slate-400 shrink-0" />
                            {exp.pays_destination || 'N/A'}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex gap-1.5">
                            {(exp.backoffice_role || []).map((role, i) => (
                              <span
                                key={i}
                                className={`inline-flex items-center px-2.5 py-1 rounded-md text-sm font-semibold ${
                                  role === 'depart'
                                    ? 'bg-orange-100 text-orange-700'
                                    : 'bg-purple-100 text-purple-700'
                                }`}
                              >
                                {role === 'depart' ? 'Départ' : 'Arrivée'}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <ConvertedAmount amount={exp.backoffice_gain} sourceCurrency={exp.devise_origine} className="font-bold text-emerald-600 text-base" />
                        </td>
                      </>
                    )}
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-sm font-semibold ${getStatusStyles(exp.statut_expedition)}`}>
                        {getExpeditionStatusLabel(exp.statut_expedition)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <ViewDetailsButton onClick={() => setSelectedExpedition(exp)} />
                    </td>
                  </tr>
                  {colisList.map((c) => {
                    const isMatch = !!searchTerm && c.code_colis?.toLowerCase().includes(searchLower);
                    const goToColis = () =>
                      navigate(ROUTES.PARCEL_CONTROL.replace(':code', c.code_colis), { state: { from: 'history' } });
                    return (
                    <tr
                      key={c.id}
                      onClick={goToColis}
                      className={`group cursor-pointer border-l-4 transition-colors ${
                        isMatch
                          ? 'border-l-blue-500 bg-blue-100/80 hover:bg-blue-200/60'
                          : 'border-l-slate-400 bg-slate-200/70 hover:bg-slate-300/60'
                      }`}
                    >
                      <td className="pl-10 pr-6 py-2" colSpan={4}>
                        <div
                          className={`flex items-center gap-2 text-xs group-hover:underline underline-offset-2 ${
                            isMatch ? 'text-blue-700' : 'text-slate-600'
                          }`}
                        >
                          <span className={isMatch ? 'text-blue-300' : 'text-slate-400'}>↳</span>
                          {c.photo_url ? <ColisPhoto colis={c} size="xs" /> : <Package size={12} className="shrink-0" />}
                          <span className="font-semibold">{c.code_colis}</span>
                          {c.designation && <span className="font-normal">· {c.designation}</span>}
                        </div>
                      </td>
                      <td className="px-6 py-2" colSpan={1}>
                        {c.is_blocked ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-100 text-red-700">
                            Écarté
                          </span>
                        ) : c.is_received_by_backoffice ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-700">
                            Reçu backoffice
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-200 text-slate-600">
                            En attente
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-2 text-right" colSpan={1}>
                        <ChevronRight size={14} className={`inline-block ${isMatch ? 'text-blue-400' : 'text-slate-400'} group-hover:translate-x-0.5 transition-transform`} />
                      </td>
                    </tr>
                    );
                  })}
                  </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {expeditionsMeta && expeditionsMeta.last_page > 1 && (
        <div className="flex items-center justify-between px-4 py-3 bg-white border border-slate-200 rounded-xl">
          <span className="text-xs text-slate-500">
            Page <span className="font-bold text-slate-900">{expeditionsMeta.current_page}</span> sur <span className="font-bold text-slate-900">{expeditionsMeta.last_page}</span>
            {' '}— {expeditionsMeta.total} expéditions
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handlePageChange(expeditionsMeta.current_page - 1)}
              disabled={expeditionsMeta.current_page === 1 || isLoadingExpeditions}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Précédent
            </button>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-900 text-xs font-bold">
              {expeditionsMeta.current_page} / {expeditionsMeta.last_page}
            </span>
            <button
              onClick={() => handlePageChange(expeditionsMeta.current_page + 1)}
              disabled={expeditionsMeta.current_page === expeditionsMeta.last_page || isLoadingExpeditions}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Suivant
            </button>
          </div>
        </div>
      )}

      {/* Footer avec dernières infos */}
      {lastUpdated && (
        <div className="text-center text-xs text-slate-500">
          Dernière mise à jour: {format(lastUpdated, 'HH:mm:ss')}
        </div>
      )}

      {/* Modal détails */}
      <ExpeditionDetailModal
        isOpen={!!selectedExpedition}
        onClose={() => setSelectedExpedition(null)}
        selectedExpedition={selectedExpedition}
        onModifierContact={handleOpenModifierContact}
        onValiderAnnulation={!isValidatingAnnulation ? handleValiderAnnulation : undefined}
      />

      {/* Modal modifier contact */}
      {isModifierContactOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Modifier le contact</h3>
            <div className="flex gap-2">
              {['expediteur', 'destinataire'].map((t) => (
                <button key={t}
                  onClick={() => handleSwitchContactType(t)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${contactForm.type === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                >
                  {t === 'expediteur' ? 'Expéditeur' : 'Destinataire'}
                </button>
              ))}
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nom & Prénom</label>
                <input type="text" value={contactForm.nom_prenom}
                  onChange={(e) => setContactForm(f => ({ ...f, nom_prenom: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
                <input type="text" value={contactForm.telephone}
                  onChange={(e) => setContactForm(f => ({ ...f, telephone: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email (optionnel)</label>
                <input type="email" value={contactForm.email}
                  onChange={(e) => setContactForm(f => ({ ...f, email: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setIsModifierContactOpen(false)}
                className="flex-1 py-2 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
              >Annuler</button>
              <button onClick={handleSaveContact} disabled={isSavingContact || !contactForm.nom_prenom || !contactForm.telephone}
                className="flex-1 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >{isSavingContact ? 'Enregistrement...' : 'Enregistrer'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Historique;
