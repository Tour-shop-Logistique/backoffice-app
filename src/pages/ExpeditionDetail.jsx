import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { fetchExpeditionDetail } from '../redux/slices/backofficeSlice';
import { showNotification } from '../redux/slices/uiSlice';
import {
    ArrowLeft, Loader2, AlertCircle, CheckCircle2, Clock,
    MapPin, Phone, Mail, Pencil, X, Building2, Package, Home,
    ReceiptText, ExternalLink, ChevronRight, Calendar, Hash, Layers,
    Truck, Plane, Ship, Wallet,
} from 'lucide-react';
import { getExpeditionStatusLabel, getStatusStyles } from '../utils/statusTranslations';
import { getCurrencyLabel } from '../utils/format';
import ConvertedAmount from '../components/common/ConvertedAmount';
import ColisPhoto from '../components/common/ColisPhoto';
import AnnulationActions from '../components/expedition/AnnulationActions';
import api from '../services/api';

const PREUVE_OBJETS = {
    montant_expedition: "Montant de l'expédition",
    frais_annexes: 'Frais annexes',
    frais_enlevement: "Frais d'enlèvement",
    frais_livraison: 'Frais de livraison',
    tout_compris: 'Tout compris',
    remboursement: 'Remboursement',
    autre: 'Autre',
};

const PREUVE_METHODES = {
    mobile_money: 'Mobile Money',
    bank_transfer: 'Virement bancaire',
    cash: 'Espèces',
    card: 'Carte bancaire',
    other: 'Autre',
};

const PREUVE_BADGES = {
    en_attente: { label: 'En attente', className: 'bg-amber-50 text-amber-700' },
    confirmee: { label: 'Confirmée', className: 'bg-emerald-50 text-emerald-700' },
    rejetee: { label: 'Rejetée', className: 'bg-rose-50 text-rose-700' },
};

const getTypeLabel = (type) => {
    if (!type) return 'N/A';
    switch (type.toUpperCase()) {
        case 'SIMPLE': return 'Simple (LD)';
        case 'GROUPAGE_DHD_AERIEN': return 'DHD Aérien';
        case 'GROUPAGE_DHD_MARITIME': return 'DHD Maritime';
        case 'GROUPAGE_AFRIQUE': return 'Afrique';
        case 'GROUPAGE_CA': return 'Colis Accompagné';
        case 'INTERVILLE': return 'Interville';
        default: return type.replace(/groupage_|_/gi, ' ').trim();
    }
};

const CONTACT_FIELDS = [
    { key: 'nom_prenom', label: 'Nom & prénom', type: 'text' },
    { key: 'telephone', label: 'Téléphone', type: 'text' },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'adresse', label: 'Adresse', type: 'text' },
    { key: 'quartier', label: 'Quartier', type: 'text' },
    { key: 'ville', label: 'Ville', type: 'text' },
    { key: 'code_postal', label: 'Code postal', type: 'text' },
];

const fmt = (n) => (Number(n) || 0).toLocaleString('fr-FR');

const Card = ({ icon: Icon, title, aside, children, className = '' }) => (
    <section className={`bg-white border border-slate-200 rounded-xl shadow-sm ${className}`}>
        {title && (
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Icon size={16} className="text-slate-500" />
                    {title}
                </h3>
                {aside}
            </div>
        )}
        {children}
    </section>
);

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

const PartyBlock = ({ role, tone, data, pays, canEdit, onEdit }) => {
    const p = data || {};
    return (
        <div className="p-5">
            <div className="flex items-center justify-between gap-2">
                <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wide ${tone}`}>{role}</span>
                {canEdit && (
                    <button onClick={onEdit} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors">
                        <Pencil size={13} /> Modifier
                    </button>
                )}
            </div>
            <p className="text-base font-semibold text-slate-900 mt-2 break-words">{p.nom_prenom || '—'}</p>
            <div className="mt-2 divide-y divide-slate-100">
                <InfoRow icon={Phone} label="Téléphone">{p.telephone}</InfoRow>
                <InfoRow icon={Mail} label="Email">{p.email}</InfoRow>
                <InfoRow icon={MapPin} label="Ville / Pays">{[p.ville, pays].filter(Boolean).join(', ')}</InfoRow>
                <InfoRow icon={Home} label="Adresse">{[p.adresse, p.quartier, p.code_postal].filter(Boolean).join(', ')}</InfoRow>
            </div>
        </div>
    );
};

const ColisStatus = ({ c }) => {
    if (c.is_blocked) return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700">Bloqué</span>;
    if (c.is_controlled) return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700">Contrôlé</span>;
    return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700">En attente</span>;
};

const ExpeditionDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const [expedition, setExpedition] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    // Formulaire édition contact inline
    const [editingContact, setEditingContact] = useState(null);
    const [isSaving, setIsSaving] = useState(false);

    // Seule la dernière requête lancée met à jour l'écran (évite qu'une
    // réponse en retard ou en échec écrase une réponse plus récente).
    const lastRequest = useRef(0);
    const load = async () => {
        const req = ++lastRequest.current;
        setIsLoading(true);
        setError(null);
        try {
            const result = await dispatch(fetchExpeditionDetail(id)).unwrap();
            if (req !== lastRequest.current) return;
            if (!result) throw new Error('Expédition introuvable.');
            setExpedition(result);
        } catch (err) {
            if (req !== lastRequest.current) return;
            setError(err);
        } finally {
            if (req === lastRequest.current) setIsLoading(false);
        }
    };

    useEffect(() => { load(); }, [id]);

    const openEdit = (type) => {
        const src = type === 'expediteur' ? (expedition.expediteur || {}) : (expedition.destinataire || {});
        setEditingContact({ type, nom_prenom: src.nom_prenom || '', telephone: src.telephone || '', email: src.email || '', adresse: src.adresse || '', ville: src.ville || '', code_postal: src.code_postal || '', quartier: src.quartier || '' });
    };

    const handleSave = async () => {
        if (!editingContact) return;
        setIsSaving(true);
        try {
            const payload = { [editingContact.type]: { ...editingContact } };
            delete payload[editingContact.type].type;
            await api.put(`/backoffice/expedition/${expedition.id}/modifier-contact`, payload);
            await load();
            setEditingContact(null);
            dispatch(showNotification({ type: 'success', message: 'Contact mis à jour.' }));
        } catch {
            dispatch(showNotification({ type: 'error', message: 'Erreur lors de la mise à jour.' }));
        } finally {
            setIsSaving(false);
        }
    };

    const [isAnnulationBusy, setIsAnnulationBusy] = useState(false);
    const runAnnulation = async (url, payload, successMsg) => {
        if (isAnnulationBusy) return;
        setIsAnnulationBusy(true);
        try {
            await api.put(`/backoffice/expedition/${expedition.id}/${url}`, payload);
            dispatch(showNotification({ type: 'success', message: successMsg }));
            await load();
        } catch (err) {
            dispatch(showNotification({ type: 'error', message: err.response?.data?.message || "L'opération a échoué." }));
        } finally {
            setIsAnnulationBusy(false);
        }
    };
    const handleValiderAnnulation = (action, motifRejet) => runAnnulation(
        'valider-annulation',
        { action, ...(action === 'rejeter' ? { motif_rejet: motifRejet } : {}) },
        action === 'valider' ? 'Annulation validée.' : "Demande d'annulation rejetée.",
    );
    const handleAnnuler = (motif) => runAnnulation('annuler', { motif }, 'Expédition annulée.');

    if (isLoading) return (
        <div className="flex flex-col items-center justify-center min-h-[60vh]">
            <Loader2 className="h-10 w-10 text-slate-900 animate-spin mb-3" strokeWidth={1.5} />
            <p className="text-sm text-slate-500">Chargement de l'expédition…</p>
        </div>
    );

    if (error || !expedition) return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 text-center">
            <div className="p-4 rounded-2xl mb-5 bg-rose-50 text-rose-500">
                <AlertCircle size={40} strokeWidth={1.5} />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Impossible d'afficher l'expédition</h2>
            {/* Message réel du serveur : distingue une vraie absence d'une panne réseau passagère. */}
            <p className="text-sm text-slate-500 mt-2 max-w-md">{typeof error === 'string' ? error : (error?.message || 'Expédition introuvable.')}</p>
            <div className="mt-5 flex gap-2">
                <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 px-5 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-50 transition-colors">
                    <ArrowLeft size={16} /> Retour
                </button>
                <button onClick={load} className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-lg text-sm font-semibold hover:bg-slate-800 transition-colors">
                    Réessayer
                </button>
            </div>
        </div>
    );

    const acc = expedition.accounting_details || {};
    const deviseLabel = getCurrencyLabel(expedition.devise_origine);
    const roles = Array.isArray(expedition.backoffice_role) ? expedition.backoffice_role : [];
    const isDepart = roles.includes('depart');
    const isArrivee = roles.includes('arrivee');
    const canEdit = !['cancelled', 'refused', 'termined'].includes(expedition.statut_expedition);
    const typeKey = String(expedition.type_expedition || '').toLowerCase();
    const colis = Array.isArray(expedition.colis) ? expedition.colis : [];
    const totalPoids = colis.reduce((s, c) => s + (Number(c.poids) || 0), 0);

    const totalLines = [
        {
            // montant_base est déjà diminué de la remise promo (financée par le backoffice).
            label: Number(expedition.montant_remise_promotion) > 0
                ? `Montant de base (après promo −${Number(expedition.montant_remise_promotion).toLocaleString('fr-FR')})`
                : 'Montant de base',
            value: expedition.montant_base,
        },
        { label: 'Prestation', value: expedition.montant_prestation },
        { label: "Frais d'emballage", value: expedition.frais_emballage },
        { label: "Enlèvement à domicile", value: expedition.frais_enlevement_domicile },
        { label: 'Livraison à domicile', value: expedition.frais_livraison_domicile },
        { label: 'Retard de retrait', value: expedition.frais_retard_retrait },
        { label: 'Frais annexes', value: expedition.frais_annexes },
    ].filter(l => Number(l.value) > 0);

    const repartition = [
        { label: isDepart && isArrivee ? 'Backoffice' : 'Backoffice (départ)', value: acc.backoffice_depart, highlight: isDepart },
        { label: 'Backoffice (arrivée)', value: acc.backoffice_arrivee, highlight: isArrivee, skip: typeKey === 'interville' },
        { label: 'Agence de départ', value: acc.agence_depart },
        { label: "Agence d'arrivée", value: acc.agence_arrivee },
        { label: 'Livreur départ', value: acc.livreur_depart },
        { label: 'Livreur arrivée', value: acc.livreur_arrivee },
    ].filter(a => !a.skip && Number(a.value) > 0);

    const TransportIcon = typeKey.includes('maritime') ? Ship : typeKey.includes('aerien') ? Plane : Truck;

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
                        <p className="text-xs font-medium text-slate-500">Expédition</p>
                        <h1 className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tracking-tight break-all">{expedition.reference}</h1>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${getStatusStyles(expedition.statut_expedition)}`}>
                                {expedition.statut_expedition === 'termined' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                                {getExpeditionStatusLabel(expedition.statut_expedition)}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700">{getTypeLabel(expedition.type_expedition)}</span>
                            {(isDepart || isArrivee) && (
                                <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-900 text-white">
                                    Notre rôle : {isDepart && isArrivee ? 'départ & arrivée' : isDepart ? 'départ' : 'arrivée'}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-2 text-sm text-slate-500 sm:self-start sm:pt-6">
                    <Calendar size={15} />
                    {expedition.created_at ? new Date(expedition.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}
                </div>
            </header>

            {/* Trajet */}
            <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="px-5 py-5 bg-gradient-to-r from-blue-50/60 via-white to-emerald-50/60">
                    <div className="flex items-center gap-3 sm:gap-4">
                        <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">Départ</p>
                            <p className="text-base sm:text-lg font-bold text-slate-900 truncate capitalize">{(expedition.expediteur?.ville || '—').toLowerCase()}</p>
                            <p className="text-xs sm:text-sm text-slate-500 truncate">{expedition.pays_depart || '—'}</p>
                        </div>
                        <div className="flex items-center flex-[1.2] min-w-[90px]">
                            <span className="w-3 h-3 rounded-full border-[3px] border-blue-500 bg-white shrink-0" />
                            <span className="flex-1 border-t-2 border-dashed border-slate-300" />
                            <span className="flex flex-col items-center shrink-0 px-1">
                                <span className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center shadow-md">
                                    <TransportIcon size={16} />
                                </span>
                                <span className="hidden sm:block text-[10px] font-semibold text-slate-500 mt-1 whitespace-nowrap">{getTypeLabel(expedition.type_expedition)}</span>
                            </span>
                            <span className="flex-1 border-t-2 border-dashed border-slate-300" />
                            <span className="w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100 shrink-0" />
                        </div>
                        <div className="min-w-0 flex-1 text-right">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Arrivée</p>
                            <p className="text-base sm:text-lg font-bold text-slate-900 truncate capitalize">{(expedition.destinataire?.ville || '—').toLowerCase()}</p>
                            <p className="text-xs sm:text-sm text-slate-500 truncate">{expedition.pays_destination || '—'}</p>
                        </div>
                    </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-t border-slate-100">
                    <div className="px-5 py-3 flex items-start gap-3">
                        <Building2 size={16} className="text-blue-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-xs text-slate-500">Agence de départ</p>
                            <p className="text-sm font-semibold text-slate-900 truncate">{expedition.agence?.nom_agence || '—'}</p>
                            {expedition.agence?.telephone && <p className="text-xs text-slate-500">{expedition.agence.telephone}</p>}
                        </div>
                    </div>
                    <div className="px-5 py-3 flex items-start gap-3">
                        <Building2 size={16} className="text-emerald-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-xs text-slate-500">Agence d'arrivée</p>
                            <p className={`text-sm font-semibold truncate ${expedition.agence_arrivee ? 'text-slate-900' : 'text-slate-400'}`}>{expedition.agence_arrivee?.nom_agence || 'Non assignée'}</p>
                        </div>
                    </div>
                    <div className="px-5 py-3 flex items-start gap-3">
                        <Hash size={16} className="text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-xs text-slate-500">Code de suivi</p>
                            <p className={`text-sm font-semibold font-mono truncate ${expedition.code_suivi_expedition ? 'text-slate-900' : 'text-slate-400 font-sans'}`}>{expedition.code_suivi_expedition || 'Non renseigné'}</p>
                        </div>
                    </div>
                </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Colonne principale */}
                <div className="lg:col-span-2 space-y-5">

                    {/* Contacts */}
                    {editingContact ? (
                        <Card
                            icon={Pencil}
                            title="Modifier le contact"
                            aside={(
                                <button onClick={() => setEditingContact(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors" aria-label="Fermer">
                                    <X size={16} />
                                </button>
                            )}
                        >
                            <div className="p-5 space-y-4">
                                <div className="inline-flex w-full sm:w-auto p-1 rounded-lg bg-slate-100">
                                    {['expediteur', 'destinataire'].map(t => (
                                        <button key={t} onClick={() => openEdit(t)}
                                            className={`flex-1 sm:flex-none px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${editingContact.type === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                        >
                                            {t === 'expediteur' ? 'Expéditeur' : 'Destinataire'}
                                        </button>
                                    ))}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {CONTACT_FIELDS.map(({ key, label, type }) => (
                                        <label key={key} className="block">
                                            <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
                                            <input type={type} value={editingContact[key]}
                                                onChange={e => setEditingContact(f => ({ ...f, [key]: e.target.value }))}
                                                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                            />
                                        </label>
                                    ))}
                                </div>
                                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                                    <button onClick={() => setEditingContact(null)} className="px-4 py-2.5 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors">Annuler</button>
                                    <button onClick={handleSave} disabled={isSaving || !editingContact.nom_prenom || !editingContact.telephone}
                                        className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                                    >
                                        {isSaving ? <><Loader2 size={14} className="animate-spin" />Enregistrement…</> : 'Enregistrer'}
                                    </button>
                                </div>
                            </div>
                        </Card>
                    ) : (
                        <section className="bg-white border border-slate-200 rounded-xl shadow-sm grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100">
                            <PartyBlock role="Expéditeur" tone="bg-blue-50 text-blue-700" data={expedition.expediteur} pays={expedition.pays_depart} canEdit={canEdit} onEdit={() => openEdit('expediteur')} />
                            <PartyBlock role="Destinataire" tone="bg-emerald-50 text-emerald-700" data={expedition.destinataire} pays={expedition.pays_destination} canEdit={canEdit} onEdit={() => openEdit('destinataire')} />
                        </section>
                    )}

                    {/* Colis */}
                    {colis.length > 0 && (
                        <Card
                            icon={Package}
                            title="Colis"
                            aside={<span className="text-xs font-medium text-slate-500">{colis.length} colis · {fmt(totalPoids)} kg</span>}
                        >
                            <ul className="divide-y divide-slate-100">
                                {colis.map((c, i) => (
                                    <li key={c.id || i}>
                                        <Link
                                            to={`/parcels/control/${c.code_colis}`}
                                            className="flex items-center gap-3 sm:gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors group"
                                        >
                                            {c.photo_url ? (
                                                <ColisPhoto colis={c} size="md" />
                                            ) : (
                                                <div className="w-14 h-14 shrink-0 rounded-lg bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-slate-300">
                                                    <Package size={20} strokeWidth={1.5} />
                                                </div>
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-semibold text-slate-900 truncate">{c.designation || `Colis ${i + 1}`}</p>
                                                <p className="text-xs text-slate-500 font-mono truncate">{c.code_colis}{c.category?.nom ? <span className="font-sans"> · {c.category.nom}</span> : null}</p>
                                                <div className="mt-1.5"><ColisStatus c={c} /></div>
                                            </div>
                                            <span className="text-sm font-semibold text-slate-700 tabular-nums shrink-0">{fmt(c.poids)} kg</span>
                                            <ChevronRight size={16} className="text-slate-300 group-hover:text-slate-600 shrink-0 transition-colors" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    )}

                    {/* Preuves de paiement */}
                    {expedition.preuves_paiement?.length > 0 && (
                        <Card
                            icon={ReceiptText}
                            title="Preuves de paiement"
                            aside={<span className="text-xs font-medium text-slate-500">{expedition.preuves_paiement.length}</span>}
                        >
                            <ul className="divide-y divide-slate-100">
                                {expedition.preuves_paiement.map((preuve) => {
                                    const badge = PREUVE_BADGES[preuve.statut] || PREUVE_BADGES.en_attente;
                                    return (
                                        <li key={preuve.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-sm font-medium text-slate-900">{PREUVE_OBJETS[preuve.objet_paiement] || preuve.objet_paiement}</span>
                                                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${badge.className}`}>{badge.label}</span>
                                                </div>
                                                <p className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">{fmt(preuve.montant)} {deviseLabel}</p>
                                                <p className="text-xs text-slate-500 mt-0.5">
                                                    {PREUVE_METHODES[preuve.methode_paiement] || preuve.methode_paiement}
                                                    {preuve.reference_transaction && ` · ${preuve.reference_transaction}`}
                                                </p>
                                                {preuve.motif_rejet && <p className="text-xs text-rose-600 mt-1">Motif : {preuve.motif_rejet}</p>}
                                            </div>
                                            {preuve.photo_path && (
                                                <a href={preuve.photo_path} target="_blank" rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors shrink-0"
                                                >
                                                    <ExternalLink size={13} /> Voir
                                                </a>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </Card>
                    )}
                </div>

                {/* Colonne latérale */}
                <aside className="space-y-5">
                    <AnnulationActions
                        key={`${expedition.id}-${expedition.statut_expedition}-${expedition.demande_annulation_statut}`}
                        expedition={expedition}
                        onValider={handleValiderAnnulation}
                        onAnnuler={handleAnnuler}
                        busy={isAnnulationBusy}
                        className="rounded-xl shadow-sm"
                    />

                    {/* Montant */}
                    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-slate-100">
                            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                                <Wallet size={16} className="text-slate-500" />
                                Montant client
                            </h3>
                        </div>
                        {totalLines.length > 0 && (
                            <div className="px-5 py-3 space-y-2">
                                {totalLines.map((line) => (
                                    <div key={line.label} className="flex items-center justify-between gap-3 text-sm">
                                        <span className="text-slate-600">{line.label}</span>
                                        <span className="font-medium text-slate-900 tabular-nums whitespace-nowrap">{fmt(line.value)} {deviseLabel}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="bg-slate-900 px-5 py-4 flex items-center justify-between gap-3">
                            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Total payé</span>
                            <span className="text-xl font-bold text-white tabular-nums text-right">
                                <ConvertedAmount amount={acc.total_client_due} sourceCurrency={expedition.devise_origine} />
                            </span>
                        </div>
                    </section>

                    {/* Répartition */}
                    {repartition.length > 0 && (
                        <Card icon={Layers} title="Répartition">
                            <ul className="px-5 py-2">
                                {repartition.map((actor) => (
                                    <li key={actor.label} className="flex items-center justify-between gap-3 py-2">
                                        <span className={`text-sm ${actor.highlight ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                                            {actor.label}
                                            {actor.highlight && <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-900 text-white align-middle">Nous</span>}
                                        </span>
                                        <span className={`text-sm tabular-nums whitespace-nowrap ${actor.highlight ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>{fmt(actor.value)} {deviseLabel}</span>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    )}
                </aside>
            </div>
        </div>
    );
};

export default ExpeditionDetail;
