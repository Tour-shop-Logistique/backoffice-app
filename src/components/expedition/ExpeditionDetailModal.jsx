import React, { useState } from 'react';
import {
    CheckCircle2,
    Clock,
    ArrowLeft,
    ChevronRight,
    MapPin,
    Smartphone,
    Wallet,
    ReceiptText,
    ExternalLink,
    Pencil,
    AlertTriangle,
    X,
    Loader2,
} from 'lucide-react';
import Modal from '../common/Modal';
import { getExpeditionStatusLabel, getStatusStyles } from '../../utils/statusTranslations';
import { getCurrencyLabel } from '../../utils/format';
import ConvertedAmount from '../common/ConvertedAmount';
import ColisPhoto from '../common/ColisPhoto';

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

const ExpeditionDetailModal = ({ isOpen, onClose, selectedExpedition, onModifierContact, onSaveContact, onValiderAnnulation }) => {
    const [editingContact, setEditingContact] = useState(null); // null | { type, nom_prenom, telephone, email }
    const [isSaving, setIsSaving] = useState(false);

    const openEdit = (type) => {
        const src = type === 'expediteur' ? (selectedExpedition.expediteur || {}) : (selectedExpedition.destinataire || {});
        setEditingContact({ type, nom_prenom: src.nom_prenom || '', telephone: src.telephone || '', email: src.email || '' });
    };

    const handleSave = async () => {
        if (!onSaveContact || !editingContact) return;
        setIsSaving(true);
        try {
            await onSaveContact(editingContact);
            setEditingContact(null);
        } finally {
            setIsSaving(false);
        }
    };

    if (!selectedExpedition) return null;

    // Tous les montants de cette expédition sont exprimés dans sa propre
    // devise d'origine (celle du pays de départ), pas celle du backoffice
    // qui consulte - voir Expedition::devise_origine côté backend.
    const deviseLabel = getCurrencyLabel(selectedExpedition.devise_origine);

    const getTypeLabel = (type) => {
        if (!type) return 'N/A';
        switch (type.toUpperCase()) {
            case 'SIMPLE': return 'Simple';
            case 'GROUPAGE_DHD_AERIEN': return 'DHD Aérien';
            case 'GROUPAGE_DHD_MARITIME': return 'DHD Maritime';
            case 'GROUPAGE_AFRIQUE': return 'Afrique';
            case 'GROUPAGE_CA': return 'Colis Accompagné';
            default: return type.replace('groupage_', '').replace('_', ' ');
        }
    };

    const acc = selectedExpedition.accounting_details || {};
    const com = selectedExpedition.commission_details || {};
    const fmt = (n) => (Number(n) || 0).toLocaleString();
    const sum = (arr) => arr.reduce((s, v) => s + (Number(v) || 0), 0);

    const roles = Array.isArray(selectedExpedition.backoffice_role) ? selectedExpedition.backoffice_role : [];
    const isDepart = roles.includes('depart');
    const isArrivee = roles.includes('arrivee');
    const roleLabel = isDepart && isArrivee ? 'Départ & Arrivée' : isDepart ? 'Départ' : isArrivee ? 'Arrivée' : null;

    // Ce que touchent les acteurs sur cette expédition, avec le détail des
    // lignes qui composent chaque part. Le total retenu est celui de l'API
    // si présent, sinon la somme des lignes visibles (évite un total à 0 à
    // côté d'un détail non-nul). Regroupé par Départ / Arrivée pour montrer
    // toute la chaîne de chaque côté. Seul le backoffice qui correspond à
    // notre rôle réel sur l'expédition est mis en évidence (fond noir).
    const buildActeur = (actor) => {
        const lines = actor.lines.filter((l) => Number(l.value) > 0);
        const total = Number(actor.apiTotal) > 0 ? Number(actor.apiTotal) : sum(lines.map((l) => l.value));
        return { ...actor, lines, total };
    };

    // Interville : le backoffice centralise le montant de base comme pour
    // l'international et reverse ensuite leur commission aux agences - il a
    // donc bien une part ici (voir Expedition::getAccountingDetailsAttribute).
    const isInterville = selectedExpedition.type_expedition === 'interville';

    const groupesActeurs = [
        {
            key: 'depart',
            title: 'Départ',
            acteurs: [
                {
                    key: 'backoffice_depart',
                    // Un seul backoffice sur toute la course en Interville
                    // (départ = arrivée, même pays), pas de bloc "Backoffice
                    // (Arrivée)" séparé comme en International - et pas de
                    // frais de retard du tout en Interville (pas de délai de
                    // passage par le backoffice, retrait direct à l'agence).
                    label: isInterville ? 'Backoffice' : 'Backoffice (Départ)',
                    highlight: isDepart || isArrivee,
                    apiTotal: acc.backoffice_depart,
                    lines: [
                        { label: 'Montant expédition (base)', value: selectedExpedition.montant_base },
                        { label: "Frais d'emballage (part)", value: com.emballage?.backoffice },
                        { label: 'Frais annexes', value: selectedExpedition.frais_annexes },
                    ],
                },
                {
                    key: 'agence_depart',
                    label: 'Agence de départ',
                    sub: selectedExpedition.agence?.nom_agence,
                    apiTotal: acc.agence_depart,
                    lines: isInterville ? [
                        { label: 'Trajet interville (part)', value: com.trajet_interville?.agence_depart },
                        { label: "Frais d'emballage (part)", value: com.emballage?.agence },
                    ] : [
                        { label: 'Montant expédition (com.)', value: selectedExpedition.montant_prestation },
                        { label: "Frais d'enlèvement (part)", value: com.enlevement?.agence },
                        { label: "Frais d'emballage (part)", value: com.emballage?.agence },
                    ],
                },
                {
                    key: 'livreur_depart',
                    label: 'Livreur départ',
                    apiTotal: acc.livreur_depart,
                    lines: [
                        { label: 'Enlèvement', value: com.enlevement?.livreur },
                    ],
                },
            ].map(buildActeur),
        },
        {
            key: 'arrivee',
            title: 'Arrivée',
            acteurs: [
                ...(isInterville ? [] : [{
                    key: 'backoffice_arrivee',
                    label: 'Backoffice (Arrivée)',
                    highlight: isArrivee,
                    apiTotal: acc.backoffice_arrivee,
                    lines: [
                        { label: 'Frais de retard (part)', value: com.retard?.tourshop },
                    ],
                }]),
                {
                    key: 'agence_arrivee',
                    label: "Agence d'arrivée",
                    apiTotal: acc.agence_arrivee,
                    lines: isInterville ? [
                        { label: 'Trajet interville (part)', value: com.trajet_interville?.agence_arrivee },
                    ] : [
                        { label: 'Frais de livraison (part)', value: com.livraison?.agence },
                        { label: 'Frais de retard (part)', value: com.retard?.agence },
                    ],
                },
                {
                    key: 'livreur_arrivee',
                    label: 'Livreur arrivée',
                    apiTotal: acc.livreur_arrivee,
                    lines: [
                        { label: 'Livraison', value: com.livraison?.livreur },
                    ],
                },
            ].map(buildActeur),
        },
    ];

    // Composition du montant total facturé au client, avant répartition par
    // acteur — répond à "d'où vient ce total ?" (base + prestation + frais
    // annexes/emballage/enlèvement/livraison/retard selon ce qui s'applique).
    const totalLines = [
        { label: 'Montant de base', value: selectedExpedition.montant_base },
        { label: 'Prestation', value: selectedExpedition.montant_prestation },
        { label: "Frais d'emballage", value: selectedExpedition.frais_emballage },
        { label: "Frais d'enlèvement à domicile", value: selectedExpedition.frais_enlevement_domicile },
        { label: 'Frais de livraison à domicile', value: selectedExpedition.frais_livraison_domicile },
        { label: 'Frais de retard de retrait', value: selectedExpedition.frais_retard_retrait },
        { label: 'Frais annexes', value: selectedExpedition.frais_annexes },
    ].filter((l) => Number(l.value) > 0);

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={selectedExpedition.reference}
            subtitle="Détails de l'expédition"
            size="2xl"
            position="right"
        >
            <div className="space-y-5 pb-6 bg-slate-100 -m-6 p-6">
                {/* Statut + type + rôle */}
                <div className="flex items-center flex-wrap gap-2">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-base font-bold border ${getStatusStyles(selectedExpedition.statut_expedition)}`}>
                        {selectedExpedition.statut_expedition === 'accepted' || selectedExpedition.statut_expedition === 'termined' ? <CheckCircle2 size={16} /> : <Clock size={16} />}
                        {getExpeditionStatusLabel(selectedExpedition.statut_expedition)}
                    </span>
                    <span className="text-base font-bold text-slate-600 bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
                        {getTypeLabel(selectedExpedition.type_expedition)}
                    </span>
                    {roleLabel && (
                        <span className="text-base font-bold text-slate-600 bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
                            Notre rôle : {roleLabel}
                        </span>
                    )}
                </div>

                {/* Montant total payé par le client, avec sa composition */}
                <div className="bg-rose-50/60 rounded-lg border border-rose-100 overflow-hidden">
                    <div className="flex items-center justify-between p-4">
                        <div className="flex items-center gap-3">
                            <div className="h-10 w-10 bg-rose-100 rounded-lg flex items-center justify-center text-rose-600 shrink-0">
                                <Wallet size={19} />
                            </div>
                            <p className="text-base font-bold text-rose-900">Total payé par le client</p>
                        </div>
                        <p className="text-xl font-bold text-rose-700">
                            <ConvertedAmount amount={acc.total_client_due} sourceCurrency={selectedExpedition.devise_origine} />
                        </p>
                    </div>
                    {totalLines.length > 0 && (
                        <div className="px-4 pb-4 pt-3 border-t border-rose-100 space-y-1.5">
                            {totalLines.map((line, i) => (
                                <div key={i} className="flex items-center justify-between">
                                    <span className="text-sm text-rose-700/70">{line.label}</span>
                                    <span className="text-sm font-semibold text-rose-800">{fmt(line.value)} {deviseLabel}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Preuves de paiement : les règlements se font hors
                    plateforme, le backoffice les consulte sans intervenir
                    (seule l'agence concernée confirme ou rejette). */}
                {selectedExpedition.preuves_paiement?.length > 0 && (
                    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
                            <ReceiptText size={16} className="text-slate-500" />
                            <p className="text-sm font-bold text-slate-800">Preuves de paiement</p>
                            <span className="text-xs text-slate-400">
                                ({selectedExpedition.preuves_paiement.length})
                            </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                            {selectedExpedition.preuves_paiement.map((preuve) => {
                                const badge = PREUVE_BADGES[preuve.statut] || PREUVE_BADGES.en_attente;
                                return (
                                    <div key={preuve.id} className="px-4 py-3 flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-sm font-medium text-slate-800">
                                                    {PREUVE_OBJETS[preuve.objet_paiement] || preuve.objet_paiement}
                                                </span>
                                                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${badge.className}`}>
                                                    {badge.label}
                                                </span>
                                            </div>
                                            <p className="text-sm font-semibold text-slate-900 mt-0.5">
                                                {fmt(preuve.montant)} {deviseLabel}
                                            </p>
                                            <p className="text-xs text-slate-400 mt-0.5">
                                                {PREUVE_METHODES[preuve.methode_paiement] || preuve.methode_paiement}
                                                {preuve.reference_transaction && ` — ${preuve.reference_transaction}`}
                                            </p>
                                            {preuve.motif_rejet && (
                                                <p className="text-xs text-rose-600 mt-1">Motif : {preuve.motif_rejet}</p>
                                            )}
                                        </div>
                                        {preuve.photo_path && (
                                            <a
                                                href={preuve.photo_path}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors shrink-0"
                                            >
                                                <ExternalLink size={13} />
                                                Voir
                                            </a>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Détail des parts de chaque acteur, groupé par Départ / Arrivée */}
                <div className="space-y-4">
                    {groupesActeurs.map((groupe) => (
                        <div key={groupe.key}>
                            <p className="text-sm font-bold text-slate-400 uppercase tracking-wide px-1 mb-2">
                                Répartition — {groupe.title}
                            </p>
                            <div className="bg-white rounded-lg border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                                {groupe.acteurs.map((actor) => (
                                    <div key={actor.key} className={`px-4 py-3 ${actor.highlight ? 'bg-slate-900' : ''}`}>
                                        <div className="flex items-center justify-between gap-3">
                                            <p className={`text-base font-bold truncate ${actor.highlight ? 'text-white' : 'text-slate-800'}`}>
                                                {actor.label}
                                                {actor.sub && <span className="font-medium text-slate-400"> · {actor.sub}</span>}
                                            </p>
                                            <span className={`text-base font-bold shrink-0 ${actor.highlight ? 'text-white' : 'text-slate-900'}`}>
                                                {fmt(actor.total)} {deviseLabel}
                                            </span>
                                        </div>
                                        {actor.lines.length > 0 ? (
                                            <div className="mt-1.5 space-y-1">
                                                {actor.lines.map((line, i) => (
                                                    <div key={i} className="flex items-center justify-between pl-3">
                                                        <span className={`text-sm ${actor.highlight ? 'text-slate-400' : 'text-slate-500'}`}>{line.label}</span>
                                                        <span className={`text-sm font-semibold ${actor.highlight ? 'text-slate-200' : 'text-slate-600'}`}>{fmt(line.value)} {deviseLabel}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className={`mt-1 pl-3 text-sm italic ${actor.highlight ? 'text-slate-500' : 'text-slate-400'}`}>Aucun gain sur cette expédition</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Expéditeur / Destinataire */}
                {editingContact ? (
                    <div className="bg-white rounded-lg border border-indigo-200 overflow-hidden">
                        <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
                            <div>
                                <p className="text-xs font-bold text-indigo-700 uppercase tracking-wide">Modifier le contact</p>
                                <p className="text-xs text-indigo-500 mt-0.5">{selectedExpedition.reference}</p>
                            </div>
                            <button onClick={() => setEditingContact(null)} className="p-1 rounded text-indigo-400 hover:text-indigo-600 hover:bg-indigo-100 transition-colors">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-4 space-y-4">
                            <div className="flex gap-2">
                                {['expediteur', 'destinataire'].map((t) => (
                                    <button key={t}
                                        onClick={() => openEdit(t)}
                                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${editingContact.type === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                                    >
                                        {t === 'expediteur' ? 'Expéditeur' : 'Destinataire'}
                                    </button>
                                ))}
                            </div>
                            <div className="space-y-3">
                                <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">Nom & Prénom</label>
                                    <input type="text" value={editingContact.nom_prenom}
                                        onChange={(e) => setEditingContact(f => ({ ...f, nom_prenom: e.target.value }))}
                                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
                                    <input type="text" value={editingContact.telephone}
                                        onChange={(e) => setEditingContact(f => ({ ...f, telephone: e.target.value }))}
                                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">Email (optionnel)</label>
                                    <input type="email" value={editingContact.email}
                                        onChange={(e) => setEditingContact(f => ({ ...f, email: e.target.value }))}
                                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <button onClick={() => setEditingContact(null)}
                                    className="flex-1 py-2 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                                >Annuler</button>
                                <button onClick={handleSave} disabled={isSaving || !editingContact.nom_prenom || !editingContact.telephone}
                                    className="flex-1 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                                >
                                    {isSaving ? <><Loader2 size={14} className="animate-spin" /> Enregistrement...</> : 'Enregistrer'}
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-white p-4 rounded-lg border border-slate-200">
                        <div className="flex items-center gap-2.5 mb-3">
                            <div className="h-10 w-10 bg-slate-900 rounded-lg flex items-center justify-center text-white shrink-0">
                                <ArrowLeft className="rotate-180" size={18} />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-slate-400 uppercase tracking-wide">Expéditeur</p>
                                <p className="text-base font-bold text-slate-900 truncate">{selectedExpedition.expediteur?.nom_prenom}</p>
                            </div>
                            {onSaveContact && !['annulee', 'livree'].includes(selectedExpedition.statut_expedition) && (
                                <button onClick={() => openEdit('expediteur')} className="p-1.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors shrink-0" title="Modifier">
                                    <Pencil size={14} />
                                </button>
                            )}
                        </div>
                        <div className="space-y-2 text-base text-slate-600">
                            <div className="flex items-center gap-2">
                                <Smartphone size={16} className="text-slate-400 shrink-0" />
                                {selectedExpedition.expediteur?.telephone}
                            </div>
                            <div className="flex items-start gap-2">
                                <MapPin size={16} className="text-slate-400 shrink-0 mt-0.5" />
                                <span>
                                    {selectedExpedition.expediteur?.adresse}
                                    {selectedExpedition.expediteur?.quartier && `, ${selectedExpedition.expediteur.quartier}`}
                                    <br />
                                    {selectedExpedition.expediteur?.code_postal && (
                                        <span className="text-slate-500">{selectedExpedition.expediteur.code_postal} </span>
                                    )}
                                    {selectedExpedition.expediteur?.ville}
                                    <br />
                                    <span className="text-slate-400 font-medium">{selectedExpedition.pays_depart}</span>
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="bg-white p-4 rounded-lg border border-slate-200">
                        <div className="flex items-center gap-2.5 mb-3">
                            <div className="h-10 w-10 bg-blue-600 rounded-lg flex items-center justify-center text-white shrink-0">
                                <ChevronRight size={18} />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-slate-400 uppercase tracking-wide">Destinataire</p>
                                <p className="text-base font-bold text-slate-900 truncate">{selectedExpedition.destinataire?.nom_prenom}</p>
                            </div>
                            {onSaveContact && !['annulee', 'livree'].includes(selectedExpedition.statut_expedition) && (
                                <button onClick={() => openEdit('destinataire')} className="p-1.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors shrink-0" title="Modifier">
                                    <Pencil size={14} />
                                </button>
                            )}
                        </div>
                        <div className="space-y-2 text-base text-slate-600">
                            <div className="flex items-center gap-2">
                                <Smartphone size={16} className="text-slate-400 shrink-0" />
                                {selectedExpedition.destinataire?.telephone}
                            </div>
                            <div className="flex items-start gap-2">
                                <MapPin size={16} className="text-slate-400 shrink-0 mt-0.5" />
                                <span>
                                    {selectedExpedition.destinataire?.adresse}
                                    {selectedExpedition.destinataire?.quartier && `, ${selectedExpedition.destinataire.quartier}`}
                                    <br />
                                    {selectedExpedition.destinataire?.code_postal && (
                                        <span className="text-slate-500">{selectedExpedition.destinataire.code_postal} </span>
                                    )}
                                    {selectedExpedition.destinataire?.ville}
                                    <br />
                                    <span className="text-slate-400 font-medium">{selectedExpedition.pays_destination}</span>
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
                )}

                {/* Colis */}
                {Array.isArray(selectedExpedition.colis) && selectedExpedition.colis.length > 0 && (
                    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Colis</p>
                            <span className="text-xs text-slate-400">{selectedExpedition.colis.length} colis</span>
                        </div>
                        <ul className="divide-y divide-slate-100">
                            {selectedExpedition.colis.map((c, i) => (
                                <li key={c.id || i} className="flex items-center gap-3 px-4 py-2.5">
                                    {c.photo_url ? (
                                        <ColisPhoto colis={c} size="md" />
                                    ) : (
                                        <div className="w-14 h-14 shrink-0 rounded-lg bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-[10px] text-slate-400 text-center leading-tight">Pas de photo</div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-slate-800 truncate">{c.code_colis || `Colis ${i + 1}`}</p>
                                        <p className="text-xs text-slate-500 truncate">
                                            {[c.designation, c.category?.nom].filter(Boolean).join(' · ') || '—'}
                                        </p>
                                        {Array.isArray(c.articles) && c.articles.length > 0 && (
                                            <p className="text-[11px] text-slate-400 truncate">
                                                {c.articles.map((a) => (typeof a === 'string' ? a : a?.designation)).filter(Boolean).join(', ')}
                                            </p>
                                        )}
                                    </div>
                                    {c.poids != null && (
                                        <span className="shrink-0 text-xs font-semibold text-slate-600 tabular-nums">{c.poids} kg</span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Actions backoffice — annulation uniquement */}
                {(onValiderAnnulation && selectedExpedition.demande_annulation_statut === 'en_attente') && (
                    <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Actions</p>
                        <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 space-y-2">
                            <div className="flex items-center gap-2">
                                <AlertTriangle size={14} className="text-orange-600 shrink-0" />
                                <span className="text-sm font-semibold text-orange-800">
                                    Demande d'annulation ({selectedExpedition.demande_annulation_par === 'client' ? 'Client' : 'Agence'})
                                </span>
                            </div>
                            {selectedExpedition.demande_annulation_motif && (
                                <p className="text-xs text-orange-700 pl-5">Motif : {selectedExpedition.demande_annulation_motif}</p>
                            )}
                            <div className="flex gap-2 pl-5">
                                <button
                                    onClick={() => onValiderAnnulation('rejeter')}
                                    className="flex-1 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                                >Rejeter</button>
                                <button
                                    onClick={() => onValiderAnnulation('accepter')}
                                    className="flex-1 py-1.5 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors"
                                >Accepter l'annulation</button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
};

export default ExpeditionDetailModal;
