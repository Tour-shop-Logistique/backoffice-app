import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * Actions d'annulation backoffice, partagées par le modal d'aperçu et la page détail :
 * - demande en attente : accepter, ou rejeter avec motif ;
 * - sinon, colis au backoffice (en_transit_entrepot, hors Interville) : annulation directe avec motif.
 * Ne rend rien si aucune action n'est possible.
 */
const AnnulationActions = ({ expedition, onValider, onAnnuler, busy = false, className = '' }) => {
    const [motif, setMotif] = useState('');
    const [isOpen, setIsOpen] = useState(false);

    const hasDemande = onValider && expedition.demande_annulation_statut === 'en_attente';
    const canAnnuler = onAnnuler
        && expedition.statut_expedition === 'en_transit_entrepot'
        && String(expedition.type_expedition || '').toLowerCase() !== 'interville';

    if (!hasDemande && !canAnnuler) return null;

    const textareaCls = 'w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none';
    const btnCls = 'flex-1 h-9 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50';

    return (
        <div className={`bg-white rounded-lg border border-slate-200 p-4 space-y-3 ${className}`}>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</p>

            {hasDemande ? (
                <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 space-y-2">
                    <div className="flex items-center gap-2">
                        <AlertTriangle size={14} className="text-orange-600 shrink-0" />
                        <span className="text-sm font-semibold text-orange-800">
                            Demande d'annulation ({expedition.demande_annulation_par === 'client' ? 'Client' : 'Agence'})
                        </span>
                    </div>
                    {expedition.demande_annulation_motif && (
                        <p className="text-xs text-orange-700 pl-5">Motif : {expedition.demande_annulation_motif}</p>
                    )}
                    <textarea
                        value={motif}
                        onChange={(e) => setMotif(e.target.value)}
                        rows={2}
                        maxLength={500}
                        placeholder="Motif du rejet (obligatoire pour rejeter)"
                        className={`${textareaCls} border-orange-200 focus:border-orange-400`}
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                        <button
                            onClick={() => onValider('rejeter', motif.trim())}
                            disabled={!motif.trim() || busy}
                            className={`${btnCls} bg-slate-100 text-slate-700 hover:bg-slate-200`}
                        >Rejeter</button>
                        <button
                            onClick={() => onValider('valider')}
                            disabled={busy}
                            className={`${btnCls} bg-red-600 text-white hover:bg-red-700`}
                        >Accepter l'annulation</button>
                    </div>
                </div>
            ) : !isOpen ? (
                <button
                    onClick={() => setIsOpen(true)}
                    className="w-full h-9 rounded-lg text-xs font-semibold border border-red-200 text-red-600 hover:bg-red-50 transition-colors"
                >Annuler l'expédition</button>
            ) : (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-2">
                    <p className="text-xs text-red-700">
                        Le départ n'est pas encore validé. L'expédition sortira de la comptabilité mais restera visible dans l'historique. Un encaissement déjà fait par l'agence n'est pas annulé.
                    </p>
                    <textarea
                        value={motif}
                        onChange={(e) => setMotif(e.target.value)}
                        rows={2}
                        maxLength={500}
                        placeholder="Motif de l'annulation (obligatoire)"
                        className={`${textareaCls} border-red-200 focus:border-red-400`}
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                        <button
                            onClick={() => { setIsOpen(false); setMotif(''); }}
                            className={`${btnCls} bg-white border border-slate-200 text-slate-700 hover:bg-slate-50`}
                        >Retour</button>
                        <button
                            onClick={() => onAnnuler(motif.trim())}
                            disabled={!motif.trim() || busy}
                            className={`${btnCls} bg-red-600 text-white hover:bg-red-700`}
                        >Confirmer l'annulation</button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AnnulationActions;
