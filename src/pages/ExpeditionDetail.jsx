import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchExpeditionDetail } from '../redux/slices/backofficeSlice';
import { showNotification } from '../redux/slices/uiSlice';
import {
    ArrowLeft, Loader2, AlertCircle, CheckCircle2, Clock, Wallet,
    User, MapPin, Phone, Mail, Pencil, X, Building2, Package,
    ReceiptText, ExternalLink, ChevronRight, AlertTriangle, Info,
    Calendar, Hash, Layers,
} from 'lucide-react';
import { getExpeditionStatusLabel, getStatusStyles } from '../utils/statusTranslations';
import { getCurrencyLabel } from '../utils/format';
import ConvertedAmount from '../components/common/ConvertedAmount';
import ColisPhoto from '../components/common/ColisPhoto';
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
    en_attente: { label: 'En attente', className: 'bg-amber-50 text-amber-700 border-amber-200' },
    confirmee: { label: 'Confirmée', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    rejetee: { label: 'Rejetée', className: 'bg-rose-50 text-rose-700 border-rose-200' },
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

const fmt = (n) => (Number(n) || 0).toLocaleString();

const InfoRow = ({ icon: Icon, label, value }) => {
    if (!value) return null;
    return (
        <div className="flex items-start gap-2">
            <Icon size={14} className="text-slate-300 mt-0.5 shrink-0" />
            <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">{label}</p>
                <p className="text-sm font-bold text-slate-700">{value}</p>
            </div>
        </div>
    );
};

const ContactCard = ({ title, color, data, pays, onEdit, canEdit }) => (
    <div className={`bg-white p-5 rounded-lg border border-slate-200 ${color === 'blue' ? 'border-t-4 border-t-blue-400' : 'border-t-4 border-t-emerald-400'}`}>
        <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded flex items-center justify-center shrink-0 ${color === 'blue' ? 'bg-blue-50 text-blue-600 border border-blue-100' : 'bg-emerald-50 text-emerald-600 border border-emerald-100'}`}>
                    <User size={16} />
                </div>
                <div>
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wide">{title}</p>
                    <p className="text-base font-bold text-slate-900">{data?.nom_prenom || '—'}</p>
                </div>
            </div>
            {canEdit && (
                <button onClick={onEdit} className="p-1.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors" title="Modifier">
                    <Pencil size={14} />
                </button>
            )}
        </div>
        <div className="space-y-2.5 pt-3 border-t border-slate-100">
            <InfoRow icon={Phone} label="Téléphone" value={data?.telephone} />
            <InfoRow icon={Mail} label="Email" value={data?.email} />
            <InfoRow icon={MapPin} label="Adresse" value={[data?.adresse, data?.quartier, data?.code_postal ? `${data.code_postal} ${data?.ville}` : data?.ville, pays].filter(Boolean).join(', ')} />
        </div>
    </div>
);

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

    const load = async () => {
        setIsLoading(true);
        setError(null);
        try {
            const result = await dispatch(fetchExpeditionDetail(id)).unwrap();
            setExpedition(result);
        } catch (err) {
            setError(err);
        } finally {
            setIsLoading(false);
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

    if (isLoading) return (
        <div className="flex flex-col items-center justify-center min-h-[60vh]">
            <Loader2 className="h-12 w-12 text-slate-900 animate-spin mb-4" strokeWidth={1.5} />
            <p className="text-slate-500 font-bold text-xs uppercase tracking-widest">Chargement de l'expédition...</p>
        </div>
    );

    if (error || !expedition) return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 text-center">
            <div className="p-5 rounded-3xl mb-6 bg-rose-50 text-rose-500 border border-rose-100">
                <AlertCircle size={48} strokeWidth={1.5} />
            </div>
            <h2 className="text-2xl font-bold text-slate-900">Expédition introuvable</h2>
            <button onClick={() => navigate(-1)} className="mt-6 inline-flex items-center gap-2 px-6 py-3 bg-slate-900 text-white rounded-lg text-xs font-bold uppercase tracking-widest hover:bg-slate-800 transition-all">
                <ArrowLeft size={16} /> Retour
            </button>
        </div>
    );

    const acc = expedition.accounting_details || {};
    const deviseLabel = getCurrencyLabel(expedition.devise_origine);
    const roles = Array.isArray(expedition.backoffice_role) ? expedition.backoffice_role : [];
    const isDepart = roles.includes('depart');
    const isArrivee = roles.includes('arrivee');
    const canEdit = !['annulee', 'livree', 'termined'].includes(expedition.statut_expedition);

    const totalLines = [
        { label: 'Montant de base', value: expedition.montant_base },
        { label: 'Prestation', value: expedition.montant_prestation },
        { label: "Frais d'emballage", value: expedition.frais_emballage },
        { label: "Frais d'enlèvement à domicile", value: expedition.frais_enlevement_domicile },
        { label: 'Frais de livraison à domicile', value: expedition.frais_livraison_domicile },
        { label: 'Frais de retard de retrait', value: expedition.frais_retard_retrait },
        { label: 'Frais annexes', value: expedition.frais_annexes },
    ].filter(l => Number(l.value) > 0);

    return (
        <div className="w-full space-y-6 pb-12 animate-in fade-in slide-in-from-bottom-4 duration-700">

            {/* HEADER */}
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-4 pb-6 border-b border-slate-100">
                <div className="flex items-center gap-4">
                    <button onClick={() => navigate(-1)} className="group p-2.5 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-300 transition-all active:scale-95">
                        <ArrowLeft size={20} className="group-hover:-translate-x-0.5 transition-transform" />
                    </button>
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">{expedition.reference}</h1>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold border ${getStatusStyles(expedition.statut_expedition)}`}>
                                {expedition.statut_expedition === 'termined' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                                {getExpeditionStatusLabel(expedition.statut_expedition)}
                            </span>
                            <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded">{getTypeLabel(expedition.type_expedition)}</span>
                            {(isDepart || isArrivee) && (
                                <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded">
                                    Notre rôle : {isDepart && isArrivee ? 'Départ & Arrivée' : isDepart ? 'Départ' : 'Arrivée'}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-3 text-sm text-slate-500">
                    <Calendar size={14} />
                    {expedition.created_at ? new Date(expedition.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}
                </div>
            </header>

            {/* TOTAL CLIENT */}
            <div className="bg-gradient-to-br from-rose-50 to-white border border-rose-100 rounded-lg overflow-hidden">
                <div className="flex items-center justify-between p-5">
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 bg-rose-100 rounded-lg flex items-center justify-center text-rose-600 shrink-0">
                            <Wallet size={20} />
                        </div>
                        <p className="text-base font-bold text-rose-900">Total payé par le client</p>
                    </div>
                    <p className="text-2xl font-bold text-rose-700">
                        <ConvertedAmount amount={acc.total_client_due} sourceCurrency={expedition.devise_origine} />
                    </p>
                </div>
                {totalLines.length > 0 && (
                    <div className="px-5 pb-4 pt-3 border-t border-rose-100 grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-1.5">
                        {totalLines.map((line, i) => (
                            <div key={i} className="flex items-center justify-between gap-2">
                                <span className="text-xs text-rose-700/70">{line.label}</span>
                                <span className="text-xs font-semibold text-rose-800 shrink-0">{fmt(line.value)} {deviseLabel}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* CONTACTS */}
            {editingContact ? (
                <div className="bg-white rounded-lg border border-indigo-200 overflow-hidden">
                    <div className="px-5 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-bold text-indigo-700 uppercase tracking-wide">Modifier le contact</p>
                            <p className="text-xs text-indigo-500 mt-0.5">{expedition.reference}</p>
                        </div>
                        <button onClick={() => setEditingContact(null)} className="p-1 rounded text-indigo-400 hover:text-indigo-600 hover:bg-indigo-100 transition-colors">
                            <X size={16} />
                        </button>
                    </div>
                    <div className="p-5 space-y-4">
                        <div className="flex gap-2">
                            {['expediteur', 'destinataire'].map(t => (
                                <button key={t} onClick={() => openEdit(t)}
                                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${editingContact.type === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                                >
                                    {t === 'expediteur' ? 'Expéditeur' : 'Destinataire'}
                                </button>
                            ))}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {[
                                { key: 'nom_prenom', label: 'Nom & Prénom', type: 'text' },
                                { key: 'telephone', label: 'Téléphone', type: 'text' },
                                { key: 'email', label: 'Email', type: 'email' },
                                { key: 'adresse', label: 'Adresse', type: 'text' },
                                { key: 'quartier', label: 'Quartier', type: 'text' },
                                { key: 'ville', label: 'Ville', type: 'text' },
                                { key: 'code_postal', label: 'Code postal', type: 'text' },
                            ].map(({ key, label, type }) => (
                                <div key={key}>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                                    <input type={type} value={editingContact[key]}
                                        onChange={e => setEditingContact(f => ({ ...f, [key]: e.target.value }))}
                                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                            ))}
                        </div>
                        <div className="flex gap-3 pt-2">
                            <button onClick={() => setEditingContact(null)} className="flex-1 py-2.5 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors">Annuler</button>
                            <button onClick={handleSave} disabled={isSaving || !editingContact.nom_prenom || !editingContact.telephone}
                                className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                            >
                                {isSaving ? <><Loader2 size={14} className="animate-spin" />Enregistrement...</> : 'Enregistrer'}
                            </button>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <ContactCard title="Expéditeur" color="blue" data={expedition.expediteur} pays={expedition.pays_depart} canEdit={canEdit} onEdit={() => openEdit('expediteur')} />
                    <ContactCard title="Destinataire" color="green" data={expedition.destinataire} pays={expedition.pays_destination} canEdit={canEdit} onEdit={() => openEdit('destinataire')} />
                </div>
            )}

            {/* AGENCE + INFOS */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white rounded-lg border border-slate-200 border-t-4 border-t-purple-400 p-5">
                    <div className="flex items-center gap-2 mb-3">
                        <Building2 size={16} className="text-purple-500" />
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Agence de départ</p>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{expedition.agence?.nom_agence || '—'}</p>
                    {expedition.agence?.telephone && <p className="text-xs text-slate-500 mt-1">{expedition.agence.telephone}</p>}
                </div>
                {expedition.agence_arrivee && (
                    <div className="bg-white rounded-lg border border-slate-200 border-t-4 border-t-blue-400 p-5">
                        <div className="flex items-center gap-2 mb-3">
                            <Building2 size={16} className="text-blue-500" />
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Agence d'arrivée</p>
                        </div>
                        <p className="text-sm font-bold text-slate-900">{expedition.agence_arrivee.nom_agence}</p>
                    </div>
                )}
                <div className="bg-white rounded-lg border border-slate-200 border-t-4 border-t-slate-300 p-5">
                    <div className="flex items-center gap-2 mb-3">
                        <Hash size={16} className="text-slate-400" />
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Code suivi</p>
                    </div>
                    <p className="text-sm font-bold text-slate-900 font-mono">{expedition.code_suivi_expedition || <span className="text-slate-400 italic font-sans font-normal">Non renseigné</span>}</p>
                </div>
            </div>

            {/* COLIS */}
            {Array.isArray(expedition.colis) && expedition.colis.length > 0 && (
                <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Package size={16} className="text-slate-500" />
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Colis</p>
                        </div>
                        <span className="text-xs text-slate-400">{expedition.colis.length} colis</span>
                    </div>
                    <ul className="divide-y divide-slate-100">
                        {expedition.colis.map((c, i) => (
                            <li key={c.id || i}>
                                <Link
                                    to={`/parcels/control/${c.code_colis}`}
                                    className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 transition-colors group"
                                >
                                    {c.photo_url ? (
                                        <ColisPhoto colis={c} size="md" />
                                    ) : (
                                        <div className="w-14 h-14 shrink-0 rounded-lg bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-[10px] text-slate-400 text-center leading-tight">Pas de photo</div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-bold text-slate-800 group-hover:text-indigo-600 transition-colors">{c.code_colis || `Colis ${i + 1}`}</p>
                                        <p className="text-xs text-slate-500 truncate">
                                            {[c.designation, c.category?.nom].filter(Boolean).join(' · ') || '—'}
                                        </p>
                                        <div className="flex items-center gap-2 mt-1">
                                            {c.is_blocked && <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">Bloqué</span>}
                                            {c.is_controlled && !c.is_blocked && <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">Contrôlé</span>}
                                            {!c.is_controlled && !c.is_blocked && <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">En attente</span>}
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <p className="text-xs font-semibold text-slate-600 tabular-nums">{c.poids} kg</p>
                                        <ChevronRight size={16} className="text-slate-300 group-hover:text-indigo-400 mt-1 ml-auto transition-colors" />
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* PREUVES DE PAIEMENT */}
            {expedition.preuves_paiement?.length > 0 && (
                <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
                        <ReceiptText size={16} className="text-slate-500" />
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Preuves de paiement</p>
                        <span className="text-xs text-slate-400">({expedition.preuves_paiement.length})</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                        {expedition.preuves_paiement.map((preuve) => {
                            const badge = PREUVE_BADGES[preuve.statut] || PREUVE_BADGES.en_attente;
                            return (
                                <div key={preuve.id} className="px-5 py-3 flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-sm font-medium text-slate-800">
                                                {PREUVE_OBJETS[preuve.objet_paiement] || preuve.objet_paiement}
                                            </span>
                                            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${badge.className}`}>{badge.label}</span>
                                        </div>
                                        <p className="text-sm font-semibold text-slate-900 mt-0.5">{fmt(preuve.montant)} {deviseLabel}</p>
                                        <p className="text-xs text-slate-400 mt-0.5">
                                            {PREUVE_METHODES[preuve.methode_paiement] || preuve.methode_paiement}
                                            {preuve.reference_transaction && ` — ${preuve.reference_transaction}`}
                                        </p>
                                        {preuve.motif_rejet && <p className="text-xs text-rose-600 mt-1">Motif : {preuve.motif_rejet}</p>}
                                    </div>
                                    {preuve.photo_path && (
                                        <a href={preuve.photo_path} target="_blank" rel="noopener noreferrer"
                                            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors shrink-0"
                                        >
                                            <ExternalLink size={13} /> Voir
                                        </a>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* RÉPARTITION FINANCIÈRE */}
            {acc.total_client_due > 0 && (
                <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
                        <Layers size={16} className="text-slate-500" />
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Répartition financière</p>
                    </div>
                    <div className="divide-y divide-slate-100">
                        {[
                            { label: isDepart && isArrivee ? 'Backoffice' : 'Backoffice (Départ)', value: acc.backoffice_depart, highlight: isDepart },
                            { label: 'Backoffice (Arrivée)', value: acc.backoffice_arrivee, highlight: isArrivee, skip: expedition.type_expedition === 'interville' },
                            { label: `Agence de départ — ${expedition.agence?.nom_agence || ''}`, value: acc.agence_depart },
                            { label: `Agence d'arrivée`, value: acc.agence_arrivee },
                            { label: 'Livreur départ', value: acc.livreur_depart },
                            { label: 'Livreur arrivée', value: acc.livreur_arrivee },
                        ].filter(a => !a.skip && Number(a.value) > 0).map((actor, i) => (
                            <div key={i} className={`px-5 py-3 flex items-center justify-between ${actor.highlight ? 'bg-slate-900' : ''}`}>
                                <p className={`text-sm font-semibold ${actor.highlight ? 'text-white' : 'text-slate-700'}`}>{actor.label}</p>
                                <p className={`text-sm font-bold tabular-nums ${actor.highlight ? 'text-white' : 'text-slate-900'}`}>{fmt(actor.value)} {deviseLabel}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ExpeditionDetail;
