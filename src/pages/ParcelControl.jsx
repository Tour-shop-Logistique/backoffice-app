import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { ROUTES } from '../routes';
import { useDispatch, useSelector } from 'react-redux';
import { fetchParcelByCode, clearCurrentParcel, setCurrentParcel, controlParcels, receiveParcels, blockParcels } from '../redux/slices/parcelSlice';
import { fetchAgences } from '../redux/slices/agenceSlice';
import { showNotification } from '../redux/slices/uiSlice';
import Modal from '../components/common/Modal';
import useHasPermission from '../hooks/useHasPermission';
import {
    ArrowLeft,
    Truck,
    Plane,
    Ship,
    Loader2,
    Building2,
    MapPin,
    Scale,
    Package,
    ShieldCheck,
    Phone,
    Calendar,
    AlertCircle,
    CreditCard,
    Gauge,
    BadgeCheck,
    CheckCircle,
    Info,
    Clock,
    PackageCheck,
    Layers,
    Mail,
    Home,
    MessageCircle,
    Briefcase,
    ExternalLink,
} from 'lucide-react';
import ColisPhoto from '../components/common/ColisPhoto';

// Statuts à partir desquels l'expédition a effectivement quitté son pays de
// départ (confirmé par le backoffice de départ) — miroir de
// ExpeditionStatus::hasDepartedOrigin() côté backend et de la même liste
// dans IncomingParcels.jsx. Avant ces statuts, l'agence peut être assignée
// par anticipation mais la réception reste bloquée.
const DEPARTED_STATUSES = [
    'depart_expedition_succes',
    'arrivee_expedition_succes',
    'recu_agence_destination',
    'en_cours_livraison',
    'termined',
];
const hasDepartedOrigin = (statut) => DEPARTED_STATUSES.includes(statut);

const TYPE_LABELS = {
    simple: 'Livraison directe',
    groupage_dhd_aerien: 'DHD Aérien',
    groupage_dhd_maritime: 'DHD Maritime',
    groupage_afrique: 'Groupage Afrique',
    groupage_ca: 'Colis accompagné',
    interville: 'Interville',
};

// Ligne d'information (icône + libellé + valeur), masquée si la valeur est vide.
const InfoRow = ({ icon: Icon, label, children }) => {
    if (!children) return null;
    return (
        <div className="flex items-start gap-3 py-2">
            <Icon size={15} className="text-slate-400 mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="text-sm font-medium text-slate-900 break-words">{children}</p>
            </div>
        </div>
    );
};

const PartyBlock = ({ role, tone, party = {}, pays, showId = false }) => {
    const p = party || {};
    const adresse = [p.adresse, p.quartier, p.code_postal].filter(Boolean).join(', ');
    const piece = p.numero_piece_identite
        ? `${p.numero_piece_identite}${p.date_expiration_piece_identite ? ` · exp. ${new Date(p.date_expiration_piece_identite).toLocaleDateString('fr-FR')}` : ''}`
        : null;
    return (
        <div className="p-5">
            <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wide ${tone}`}>{role}</span>
            <p className="text-base font-semibold text-slate-900 mt-2 break-words">{p.nom_prenom || '—'}</p>
            {p.societe && <p className="flex items-center gap-1.5 text-sm text-slate-500 mt-0.5"><Briefcase size={13} />{p.societe}</p>}
            <div className="mt-2 divide-y divide-slate-100">
                <InfoRow icon={Phone} label="Téléphone">{p.telephone}</InfoRow>
                <InfoRow icon={MessageCircle} label="WhatsApp">{p.whatsapp_number}</InfoRow>
                <InfoRow icon={Mail} label="Email">{p.email}</InfoRow>
                <InfoRow icon={MapPin} label="Ville / Pays">{[p.ville, pays].filter(Boolean).join(', ')}</InfoRow>
                <InfoRow icon={Home} label="Adresse">{adresse}</InfoRow>
                {showId && <InfoRow icon={CreditCard} label="Pièce d'identité">{piece}</InfoRow>}
            </div>
        </div>
    );
};

const ParcelControl = () => {
    const { code } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const dispatch = useDispatch();
    const canBlock = useHasPermission('colis.block');
    const canReceive = useHasPermission('colis.receive');
    const canControl = useHasPermission('colis.control');
    const {
        todoList, historyList, incomingList, currentParcel,
        isLoadingDetail, detailError,
        isBulkControlling, isBulkBlocking, isBulkReceiving
    } = useSelector(state => state.parcels);
    const { agences, hasLoaded: agencesLoaded, isLoading: isLoadingAgences } = useSelector(state => state.agences);
    const [isValidating, setIsValidating] = useState(false);
    const [isAgencyModalOpen, setIsAgencyModalOpen] = useState(false);

    // L'agence de réception, désormais choisie par le backoffice de départ
    // au contrôle avant départ - ici on ne fait que la lire (lecture seule),
    // plus d'assignation possible depuis la fiche détail d'un colis.
    const selectedAgencyId = currentParcel?.agence_destination_id || '';

    // Block State
    const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
    const [blockReason, setBlockReason] = useState('');

    const isFromIncoming = location.state?.from === 'incoming';

    const handleValidate = async () => {
        if (!currentParcel?.code_colis) return;

        if (isFromIncoming) {
            setIsAgencyModalOpen(true);
            return;
        }

        setIsValidating(true);
        try {
            await dispatch(controlParcels([currentParcel.code_colis])).unwrap();

            dispatch(showNotification({
                type: 'success',
                message: `Le colis ${currentParcel.code_colis} a été validé avec succès.`
            }));
        } catch (err) {
            dispatch(showNotification({
                type: 'error',
                message: err.message || 'Erreur lors de la validation du colis.'
            }));
        } finally {
            setIsValidating(false);
        }
    };

    const confirmReceive = async () => {
        if (!selectedAgencyId || !currentParcel?.code_colis) return;

        setIsValidating(true);
        try {
            await dispatch(receiveParcels({
                colis_assignments: { [currentParcel.code_colis]: selectedAgencyId }
            })).unwrap();

            dispatch(showNotification({
                type: 'success',
                message: `Le colis ${currentParcel.code_colis} a été réceptionné avec succès.`
            }));

            setIsAgencyModalOpen(false);
        } catch (err) {
            dispatch(showNotification({
                type: 'error',
                message: err.message || 'Erreur lors de la réception du colis.'
            }));
        } finally {
            setIsValidating(false);
        }
    };

    const handleConfirmBlock = async () => {
        if (!blockReason.trim() || !currentParcel?.code_colis) {
            dispatch(showNotification({
                type: 'error',
                message: "Veuillez renseigner un motif pour écarter ce colis."
            }));
            return;
        }

        try {
            await dispatch(blockParcels({
                codes: [currentParcel.code_colis],
                motif_blocage: blockReason
            })).unwrap();

            dispatch(showNotification({
                type: 'warning',
                message: `Le colis ${currentParcel.code_colis} a été écarté avec succès.`
            }));

            setIsBlockModalOpen(false);
            setBlockReason('');
        } catch (err) {
            dispatch(showNotification({
                type: 'error',
                message: err.message || 'Erreur lors du blocage du colis.'
            }));
        }
    };

    useEffect(() => {
        if (!code) return;

        // 1. Si on a déjà le bon colis dans currentParcel, on ne bouge pas
        if (currentParcel && currentParcel.code_colis === code) return;

        // 2. On regarde si le colis est présent dans l'une des listes cachées
        const parcelFromTodo = todoList.items?.find(p => p.code_colis === code);
        const parcelFromHistory = historyList.items?.find(p => p.code_colis === code);
        const parcelFromIncoming = incomingList.items?.find(p => p.code_colis === code);
        const parcelFromList = parcelFromTodo || parcelFromHistory || parcelFromIncoming;

        if (parcelFromList) {
            // On utilise les données déjà présentes (pas d'API call)
            dispatch(setCurrentParcel(parcelFromList));
        } else {
            // 3. Sinon (scan nouveau, refresh, ou lien direct), on appelle l'API
            dispatch(fetchParcelByCode(code));
        }

        // Toujours charger les agences pour la sélection si besoin (avec garde)
        if (!agencesLoaded && !isLoadingAgences) {
            dispatch(fetchAgences());
        }

        return () => {
            // On ne clear pas forcément ici pour permettre la navigation fluide, 
            // mais l'initialState de currentParcel est null au départ.
        };
    }, [dispatch, code, agencesLoaded, isLoadingAgences]);

    const getStatusInfo = (status) => {
        switch (status) {
            case 'en_transit_entrepot':
                return { label: 'À contrôler', styles: 'bg-amber-100 text-amber-700 border-amber-200', icon: ShieldCheck };
            case 'depart_expedition_succes':
                return { label: 'Validé / Expédié', styles: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: BadgeCheck };
            case 'recu_agence_depart':
                return { label: 'Reçu Agence', styles: 'bg-blue-100 text-blue-700 border-blue-200', icon: Building2 };
            default:
                return { label: status?.replace(/_/g, ' ') || 'Inconnu', styles: 'bg-slate-100 text-slate-700 border-slate-200', icon: Info };
        }
    };

    if (isLoadingDetail) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh]">
                <Loader2 className="h-12 w-12 text-slate-900 animate-spin mb-4" strokeWidth={1.5} />
                <p className="text-slate-500 font-bold text-xs uppercase tracking-widest">Recherche du colis {code}...</p>
            </div>
        );
    }

    if (detailError) {
        const isNotFound = detailError === 'Colis introuvable.' || (typeof detailError === 'object' && detailError.message === 'Colis introuvable.');
        const errorMessage = typeof detailError === 'string' ? detailError : (detailError.message || detailError.error || 'Une erreur est survenue');

        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 text-center animate-in fade-in duration-500">
                <div className={`p-5 rounded-3xl mb-6 shadow-xl border ${isNotFound ? 'bg-amber-50 text-amber-500 border-amber-100' : 'bg-rose-50 text-rose-500 border-rose-100'}`}>
                    {isNotFound ? <Info size={48} strokeWidth={1.5} /> : <AlertCircle size={48} strokeWidth={1.5} />}
                </div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                    {isNotFound ? 'Colis non répertorié' : 'Accès Restreint'}
                </h2>
                <p className="text-slate-500 mt-3 max-w-md text-sm font-medium leading-relaxed">
                    {isNotFound
                        ? `Le code ${code} n'a pas été trouvé dans notre système ou n'est pas encore synchronisé.`
                        : `Impossible d'accéder aux détails du colis ${code}. Raison : ${errorMessage}`
                    }
                </p>
                <button
                    onClick={() => navigate(-1)}
                    className="mt-6 inline-flex items-center gap-2 px-6 py-3 bg-slate-900 text-white rounded-lg text-xs font-bold uppercase tracking-widest hover:bg-slate-800 transition-all shadow-lg active:scale-95"
                >
                    <ArrowLeft size={22} /> Retour à la liste
                </button>
            </div>
        );
    }

    if (!currentParcel) return null;

    const status = getStatusInfo(currentParcel.expedition?.statut_expedition);
    const exp = currentParcel.expedition || {};
    const typeKey = String(exp.type_expedition || '').toLowerCase();
    const serviceLabel = TYPE_LABELS[typeKey] || typeKey.replace(/_/g, ' ') || 'Standard';
    const hasDims = [currentParcel.longueur, currentParcel.largeur, currentParcel.hauteur].some((v) => Number(v) > 0);
    const dims = hasDims ? `${Number(currentParcel.longueur) || 0} × ${Number(currentParcel.largeur) || 0} × ${Number(currentParcel.hauteur) || 0}` : null;
    const articles = (currentParcel.articles || []).map((a) => (typeof a === 'string' ? a : a?.designation)).filter(Boolean);
    const dateEnvoi = exp.created_at ? new Date(exp.created_at) : null;
    const busy = isValidating || isBulkBlocking || isBulkReceiving || isBulkControlling;
    const departed = hasDepartedOrigin(exp.statut_expedition);
    const paiements = [
        { label: 'Expédition', paid: exp.statut_paiement_expedition === 'paye', todo: 'À régler à l\'arrivée' },
        { label: 'Frais annexes (douane)', paid: exp.statut_paiement_frais === 'paye', todo: 'En attente' },
    ];

    return (
        <div className="w-full max-w-6xl mx-auto space-y-5 pb-12 animate-in fade-in duration-300">

            {/* En-tête */}
            <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pt-2">
                <div className="flex items-start gap-3 min-w-0">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-2.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-300 transition-colors shrink-0"
                        aria-label="Retour"
                    >
                        <ArrowLeft size={18} />
                    </button>
                    <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-500">{isFromIncoming ? 'Réception du colis' : 'Contrôle du colis'}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <h1 className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tracking-tight break-all">{currentParcel.code_colis}</h1>
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border capitalize ${status.styles}`}>
                                <status.icon size={13} />
                                {status.label}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex gap-2 w-full sm:w-auto">
                    {!currentParcel.is_controlled && !currentParcel.is_blocked && canBlock && (
                        <button
                            onClick={() => setIsBlockModalOpen(true)}
                            disabled={busy}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-rose-600 bg-white border border-rose-200 hover:bg-rose-50 transition-colors disabled:opacity-50"
                        >
                            {isBulkBlocking ? <Loader2 size={16} className="animate-spin" /> : <AlertCircle size={16} />}
                            Écarter
                        </button>
                    )}

                    {!(currentParcel.is_controlled && !isFromIncoming && !currentParcel.is_blocked) && (isFromIncoming ? canReceive : canControl) && (
                        <button
                            onClick={handleValidate}
                            disabled={busy || (isFromIncoming && (!selectedAgencyId || !departed))}
                            title={isFromIncoming && !departed
                                ? "L'expédition n'a pas encore été confirmée en transit par le backoffice de départ"
                                : (isFromIncoming && !selectedAgencyId ? "Sélectionnez d'abord l'agence de réception" : '')}
                            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-colors disabled:opacity-50 ${currentParcel.is_blocked ? 'bg-amber-500 hover:bg-amber-600' : 'bg-slate-900 hover:bg-slate-800'}`}
                        >
                            {isValidating || isBulkReceiving || isBulkControlling ? <Loader2 size={16} className="animate-spin" /> :
                                currentParcel.is_blocked ? <ShieldCheck size={16} /> : <PackageCheck size={16} />}
                            {currentParcel.is_blocked ? 'Débloquer et valider' : (isFromIncoming ? 'Réceptionner' : 'Valider')}
                        </button>
                    )}
                </div>
            </header>

            {/* Colis écarté */}
            {currentParcel.is_blocked && (
                <div className="flex items-start gap-3 p-4 rounded-xl bg-rose-50 border border-rose-200">
                    <AlertCircle size={20} className="text-rose-600 shrink-0 mt-0.5" />
                    <div>
                        <p className="text-sm font-semibold text-rose-900">Colis écarté</p>
                        <p className="text-sm text-rose-700 mt-0.5">{currentParcel.motif_blocage || 'Aucun motif précisé.'}</p>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Colonne principale */}
                <div className="lg:col-span-2 space-y-5">

                    {/* Le colis */}
                    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                        <div className="flex flex-col sm:flex-row">
                            <div className="sm:w-56 shrink-0 bg-slate-50 border-b sm:border-b-0 sm:border-r border-slate-100 p-4 flex items-center justify-center">
                                {currentParcel.photo_url ? (
                                    <ColisPhoto colis={currentParcel} size="full" />
                                ) : (
                                    <div className="w-full h-40 sm:h-52 rounded-lg border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400">
                                        <Package size={32} strokeWidth={1.5} />
                                        <span className="text-xs font-medium mt-2">Pas de photo</span>
                                    </div>
                                )}
                            </div>

                            <div className="flex-1 min-w-0 p-5 sm:p-6">
                                <p className="text-xs font-medium text-slate-500">Désignation</p>
                                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5 break-words">{currentParcel.designation || 'Non spécifiée'}</h2>
                                {currentParcel.category?.nom && (
                                    <p className="text-sm text-slate-500 mt-1">{currentParcel.category.nom}</p>
                                )}

                                {articles.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mt-3">
                                        {articles.map((a, i) => (
                                            <span key={i} className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">{a}</span>
                                        ))}
                                    </div>
                                )}

                                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-px mt-5 rounded-lg overflow-hidden border border-slate-200 bg-slate-200">
                                    {[
                                        { icon: Scale, label: 'Poids', value: `${Number(currentParcel.poids) || 0} kg` },
                                        { icon: Gauge, label: 'Dimensions', value: dims ? `${dims} cm` : 'Non renseignées', muted: !dims },
                                        { icon: Layers, label: 'Service', value: serviceLabel },
                                    ].map((s) => (
                                        <div key={s.label} className="bg-white px-4 py-3 flex sm:block items-center justify-between gap-3">
                                            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                                <s.icon size={14} className="text-slate-400" />
                                                {s.label}
                                            </dt>
                                            <dd className={`text-sm sm:text-base font-semibold sm:mt-1 capitalize ${s.muted ? 'text-slate-400' : 'text-slate-900'}`}>{s.value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        </div>
                    </section>

                    {/* Trajet : expéditeur → destinataire */}
                    <section className="bg-white border border-slate-200 rounded-xl shadow-sm">
                        <div className="px-5 py-5 border-b border-slate-100 bg-gradient-to-r from-blue-50/60 via-white to-emerald-50/60 rounded-t-xl">
                            <div className="flex items-center gap-3 sm:gap-4">
                                <div className="min-w-0 flex-1">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">Départ</p>
                                    <p className="text-base sm:text-lg font-bold text-slate-900 truncate capitalize">{(exp.expediteur?.ville || '—').toLowerCase()}</p>
                                    <p className="text-xs sm:text-sm text-slate-500 truncate">{exp.pays_depart || '—'}</p>
                                </div>

                                {/* Ligne de trajet : point de départ - service - point d'arrivée */}
                                <div className="flex items-center flex-[1.2] min-w-[90px]">
                                    <span className="w-3 h-3 rounded-full border-[3px] border-blue-500 bg-white shrink-0" />
                                    <span className="flex-1 border-t-2 border-dashed border-slate-300" />
                                    <span className="flex flex-col items-center shrink-0 px-1">
                                        <span className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center shadow-md">
                                            {typeKey.includes('maritime') ? <Ship size={16} /> : typeKey.includes('aerien') ? <Plane size={16} /> : <Truck size={16} />}
                                        </span>
                                        <span className="hidden sm:block text-[10px] font-semibold text-slate-500 mt-1 whitespace-nowrap">{serviceLabel}</span>
                                    </span>
                                    <span className="flex-1 border-t-2 border-dashed border-slate-300" />
                                    <span className="w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100 shrink-0" />
                                </div>

                                <div className="min-w-0 flex-1 text-right">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Arrivée</p>
                                    <p className="text-base sm:text-lg font-bold text-slate-900 truncate capitalize">{(exp.destinataire?.ville || '—').toLowerCase()}</p>
                                    <p className="text-xs sm:text-sm text-slate-500 truncate">{exp.pays_destination || '—'}</p>
                                </div>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100">
                            <PartyBlock role="Expéditeur" tone="bg-blue-50 text-blue-700" party={exp.expediteur} pays={exp.pays_depart} showId />
                            <PartyBlock role="Destinataire" tone="bg-emerald-50 text-emerald-700" party={exp.destinataire} pays={exp.pays_destination} />
                        </div>
                    </section>
                </div>

                {/* Colonne latérale */}
                <aside className="space-y-5">
                    <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
                            <Building2 size={16} className="text-slate-500" />
                            Agence de départ
                        </h3>
                        <p className="text-base font-semibold text-slate-900">{exp.agence?.nom_agence || '—'}</p>
                        <div className="mt-2 divide-y divide-slate-100">
                            <InfoRow icon={Phone} label="Contact">{exp.agence?.telephone}</InfoRow>
                            <InfoRow icon={Calendar} label="Date d'envoi">
                                {dateEnvoi && dateEnvoi.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </InfoRow>
                        </div>

                        {isFromIncoming && !currentParcel.is_received_by_backoffice && (
                            <div className="mt-3 pt-3 border-t border-slate-100">
                                <p className="text-xs font-medium text-slate-500 mb-1.5">Agence de réception</p>
                                {/* Choisie par le backoffice de départ au contrôle avant départ : lecture seule. */}
                                {selectedAgencyId ? (
                                    <p className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900">
                                        {agences.find(a => a.id === selectedAgencyId)?.nom_agence || 'Agence assignée'}
                                    </p>
                                ) : (
                                    <p className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-sm font-semibold text-rose-700">
                                        Non renseignée par le backoffice de départ
                                    </p>
                                )}
                            </div>
                        )}
                    </section>

                    <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
                            <CreditCard size={16} className="text-slate-500" />
                            Paiement
                        </h3>
                        <div className="space-y-2.5">
                            {paiements.map((p) => (
                                <div key={p.label} className="flex items-center justify-between gap-3">
                                    <span className="text-sm text-slate-600">{p.label}</span>
                                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${p.paid ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                                        {p.paid ? <CheckCircle size={12} /> : <Clock size={12} />}
                                        {p.paid ? 'Payé' : p.todo}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </section>

                    {exp.id && (
                        <Link
                            to={ROUTES.EXPEDITION_DETAIL.replace(':id', exp.id)}
                            className="flex items-center justify-between gap-3 p-4 bg-white border border-slate-200 rounded-xl shadow-sm hover:border-indigo-300 hover:bg-indigo-50 transition-all group"
                        >
                            <div>
                                <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Expédition</p>
                                <p className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors mt-0.5">{exp.reference || `#${exp.id}`}</p>
                            </div>
                            <ExternalLink size={16} className="text-slate-300 group-hover:text-indigo-500 shrink-0 transition-colors" />
                        </Link>
                    )}
                </aside>
            </div>

            {/* --- MODALS --- */}
            <Modal
                isOpen={isAgencyModalOpen}
                onClose={() => setIsAgencyModalOpen(false)}
                title="Confirmer la Réception"
                subtitle="Confirmation de l'entrée en entrepôt central"
                size="md"
                onConfirm={confirmReceive}
                confirmDisabled={!selectedAgencyId}
                isLoading={isBulkReceiving || isValidating}
                confirmLabel="Confirmer la Réception"
            >
                <div className="space-y-6">
                    <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl text-xs font-medium text-blue-700 leading-relaxed">
                        Veuillez confirmer la réception physique de ce colis pour valider son statut.
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">
                            Agence de réception
                        </label>
                        {selectedAgencyId ? (
                            <div className="w-full px-5 py-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm font-bold text-emerald-900">
                                {agences.find(a => a.id === selectedAgencyId)?.nom_agence || 'Agence assignée'}
                            </div>
                        ) : (
                            <div className="w-full px-5 py-4 bg-rose-50 border border-rose-200 rounded-xl text-sm font-bold text-rose-600">
                                Non renseignée par le backoffice de départ
                            </div>
                        )}
                    </div>
                </div>
            </Modal>

            <Modal
                isOpen={isBlockModalOpen}
                onClose={() => setIsBlockModalOpen(false)}
                title="Signaler une Anomalie"
                subtitle={`Colis ID: ${currentParcel.code_colis}`}
                size="sm"
                onConfirm={handleConfirmBlock}
                isLoading={isBulkBlocking}
                confirmLabel="Mettre en Opposition"
                confirmVariant="danger"
            >
                <textarea
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="Précisez le motif du blocage (poids, non-conformité...)"
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:ring-2 focus:ring-rose-500/5 focus:border-rose-500 transition-all outline-none min-h-[150px] resize-none"
                />
            </Modal>
        </div>
    );
};

export default ParcelControl;
