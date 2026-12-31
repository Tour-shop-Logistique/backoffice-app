import React, { useEffect, useMemo, useState } from "react";
import { useDispatch } from "react-redux";
import { BadgePercent, PlusCircle, RefreshCw, Loader2, Power } from "lucide-react";
import api from "../services/api";
import Modal from "../components/common/Modal";
import DeleteModal from "../components/common/DeleteModal";
import RowActions from "../components/common/RowActions";
import SearchableDropdown from "../components/common/SearchableDropdown";
import useHasPermission from "../hooks/useHasPermission";
import { COUNTRY_OPTIONS, getCountryName } from "../utils/countries";
import { getCurrencyLabel } from "../utils/format";
import { showNotification } from "../redux/slices/uiSlice";

// Promotions de tarif du backoffice (voir tourshop-backend/docs/specs-promotions.md) :
// remise automatique sur le montant d'expédition, financée par le backoffice
// (déduite de sa part, jamais de celle de l'agence).

const TYPES = [
  { value: "", label: "Tous les types" },
  { value: "simple", label: "Livraison directe (LD)" },
  { value: "groupage_dhd_aerien", label: "DHD Aérien" },
  { value: "groupage_dhd_maritime", label: "DHD Maritime" },
  { value: "groupage_afrique", label: "Groupage Afrique" },
  { value: "groupage_ca", label: "Colis Accompagnés" },
  { value: "interville", label: "Interville" },
];
const typeLabel = (v) => TYPES.find((t) => t.value === (v || ""))?.label || v;

const VIDE = { titre: "", type_expedition: "", code_pays_destination: "", type_reduction: "pourcentage", valeur: "", date_debut: "", date_fin: "", actif: true };
const EXEMPLE_PRIX = 50000;

const nombre = (n) => Number(n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const dateFr = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : null);

function statut(p) {
  if (!p.actif) return { label: "Désactivée", cls: "bg-slate-100 text-slate-600" };
  const today = new Date().toISOString().slice(0, 10);
  if (p.date_debut && String(p.date_debut).slice(0, 10) > today) return { label: "À venir", cls: "bg-amber-50 text-amber-700" };
  if (p.date_fin && String(p.date_fin).slice(0, 10) < today) return { label: "Expirée", cls: "bg-rose-50 text-rose-700" };
  return { label: "En cours", cls: "bg-teal-50 text-teal-700" };
}

const reductionLabel = (p) => (p.type_reduction === "pourcentage" ? `-${nombre(p.valeur)} %` : `-${nombre(p.valeur)} ${getCurrencyLabel()}`);

const periodeLabel = (p) => {
  const debut = dateFr(p.date_debut);
  const fin = dateFr(p.date_fin);
  if (!debut && !fin) return "Sans limite";
  if (debut && fin) return `Du ${debut} au ${fin}`;
  return debut ? `À partir du ${debut}` : `Jusqu'au ${fin}`;
};

const PromotionsTarifs = () => {
  const dispatch = useDispatch();
  const canCreate = useHasPermission("promotions_tarifs.create");
  const canEdit = useHasPermission("promotions_tarifs.edit");
  const canDelete = useHasPermission("promotions_tarifs.delete");
  const canToggle = useHasPermission("promotions_tarifs.toggle_status");

  const [promotions, setPromotions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [form, setForm] = useState(null); // null = modal fermé ; {id?} = création/modification
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toggling, setToggling] = useState(null);

  const notifier = (type, message) => dispatch(showNotification({ type, message }));

  const charger = async () => {
    setIsLoading(true);
    try {
      const { data } = await api.get("/tarification/list-promotions-tarifs");
      setPromotions(data.promotions || []);
    } catch (e) {
      notifier("error", e.message || "Impossible de charger les promotions.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { charger(); }, []);

  const ouvrir = (p = null) => {
    setErrors({});
    setForm(p ? {
      id: p.id,
      titre: p.titre || "",
      type_expedition: p.type_expedition || "",
      code_pays_destination: p.code_pays_destination || "",
      type_reduction: p.type_reduction,
      valeur: String(p.valeur ?? ""),
      date_debut: p.date_debut ? String(p.date_debut).slice(0, 10) : "",
      date_fin: p.date_fin ? String(p.date_fin).slice(0, 10) : "",
      actif: !!p.actif,
    } : { ...VIDE });
  };

  const set = (champ, valeur) => setForm((f) => ({ ...f, [champ]: valeur }));

  const enregistrer = async (e) => {
    e?.preventDefault();
    setIsSaving(true);
    setErrors({});
    const payload = {
      titre: form.titre.trim(),
      type_expedition: form.type_expedition || null,
      code_pays_destination: form.code_pays_destination || null,
      type_reduction: form.type_reduction,
      valeur: form.valeur,
      date_debut: form.date_debut || null,
      date_fin: form.date_fin || null,
      actif: form.actif,
    };
    try {
      if (form.id) await api.put(`/tarification/edit-promotion-tarif/${form.id}`, payload);
      else await api.post("/tarification/add-promotion-tarif", payload);
      notifier("success", form.id ? "Promotion mise à jour." : "Promotion créée.");
      setForm(null);
      charger();
    } catch (err) {
      setErrors(err.response?.data?.errors || {});
      notifier("error", err.message || "Enregistrement impossible.");
    } finally {
      setIsSaving(false);
    }
  };

  const basculer = async (p) => {
    setToggling(p.id);
    try {
      const { data } = await api.put(`/tarification/status-promotion-tarif/${p.id}`);
      setPromotions((list) => list.map((x) => (x.id === p.id ? { ...x, actif: data.promotion?.actif ?? !x.actif } : x)));
      notifier("success", data.message || "Statut mis à jour.");
    } catch (err) {
      notifier("error", err.message || "Changement de statut impossible.");
    } finally {
      setToggling(null);
    }
  };

  const supprimer = async () => {
    setIsDeleting(true);
    try {
      await api.delete(`/tarification/delete-promotion-tarif/${toDelete.id}`);
      notifier("success", "Promotion supprimée.");
      setPromotions((list) => list.filter((x) => x.id !== toDelete.id));
      setToDelete(null);
    } catch (err) {
      notifier("error", err.message || "Suppression impossible.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Aperçu sur un prix d'exemple, même calcul que PromotionTarif::calculerRemise.
  const apercu = useMemo(() => {
    const v = parseFloat(form?.valeur);
    if (!form || !(v > 0)) return null;
    const remise = Math.min(form.type_reduction === "pourcentage" ? (EXEMPLE_PRIX * v) / 100 : v, EXEMPLE_PRIX);
    return { avant: EXEMPLE_PRIX, apres: EXEMPLE_PRIX - remise };
  }, [form]);

  const champErreur = (k) => (errors[k] ? <p className="text-xs text-rose-600 mt-1">{[].concat(errors[k])[0]}</p> : null);
  const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:ring-2 focus:ring-teal-100 outline-none";
  const labelCls = "block text-xs font-semibold text-slate-600 mb-1";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Remise appliquée automatiquement aux expéditions de vos agences. Elle est déduite de votre part (tarif de base), jamais de celle de l'agence.
        </p>
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={charger} className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} /> Actualiser
          </button>
          {canCreate && (
            <button type="button" onClick={() => ouvrir()} className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700">
              <PlusCircle size={16} /> Nouvelle promotion
            </button>
          )}
        </div>
      </div>

      {isLoading && promotions.length === 0 ? (
        <div className="flex justify-center py-16"><Loader2 className="animate-spin text-teal-600" size={28} /></div>
      ) : promotions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <BadgePercent className="mx-auto text-slate-300" size={36} />
          <p className="mt-3 text-sm font-semibold text-slate-700">Aucune promotion</p>
          <p className="text-sm text-slate-500">Créez une promotion pour réduire le prix d'un type d'expédition ou d'une destination.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {promotions.map((p) => {
            const s = statut(p);
            return (
              <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{p.titre}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {typeLabel(p.type_expedition)} · {p.code_pays_destination ? getCountryName(p.code_pays_destination) || p.code_pays_destination : "Toutes destinations"}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${s.cls}`}>{s.label}</span>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-semibold text-teal-700">{reductionLabel(p)}</span>
                  <span className="text-xs text-slate-500">{periodeLabel(p)}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Utilisations</p>
                    <p className="font-semibold text-slate-900">{p.nombre_utilisations || 0}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Total remis</p>
                    <p className="font-semibold text-slate-900">{nombre(p.total_remises)} {getCurrencyLabel()}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {canToggle ? (
                    <button
                      type="button"
                      onClick={() => basculer(p)}
                      disabled={toggling === p.id}
                      className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${p.actif ? "bg-slate-100 text-slate-700 hover:bg-slate-200" : "bg-teal-50 text-teal-700 hover:bg-teal-100"}`}
                    >
                      {toggling === p.id ? <Loader2 size={15} className="animate-spin" /> : <Power size={15} />}
                      {p.actif ? "Désactiver" : "Activer"}
                    </button>
                  ) : <span />}
                  <RowActions
                    onEdit={canEdit ? () => ouvrir(p) : undefined}
                    onDelete={canDelete && !(p.nombre_utilisations > 0) ? () => setToDelete(p) : undefined}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? "Modifier la promotion" : "Nouvelle promotion"}
        subtitle="Appliquée automatiquement dans les devis et à l'enregistrement"
        size="lg"
        confirmFormId="promotion-form"
        confirmLabel={form?.id ? "Enregistrer" : "Créer"}
        isLoading={isSaving}
      >
        {form && (
          <form id="promotion-form" onSubmit={enregistrer} className="space-y-4">
            <div>
              <label className={labelCls}>Titre</label>
              <input className={inputCls} value={form.titre} onChange={(e) => set("titre", e.target.value)} placeholder="Ex : Fêtes de fin d'année" required />
              {champErreur("titre")}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Type d'expédition</label>
                <select className={inputCls} value={form.type_expedition} onChange={(e) => set("type_expedition", e.target.value)}>
                  {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Destination</label>
                <SearchableDropdown
                  value={form.code_pays_destination}
                  onChange={(v) => set("code_pays_destination", v || "")}
                  options={[{ label: "Toutes destinations", value: "" }, ...COUNTRY_OPTIONS.map((c) => ({ label: c.label, value: c.id }))]}
                  placeholder="Toutes destinations"
                  themeColor="emerald"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Réduction</label>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  {[["pourcentage", "Pourcentage"], ["montant", "Montant fixe"]].map(([v, l]) => (
                    <button key={v} type="button" onClick={() => set("type_reduction", v)}
                      className={`rounded-lg py-2 text-sm font-semibold ${form.type_reduction === v ? "bg-white text-teal-700 shadow-sm" : "text-slate-500"}`}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelCls}>Valeur ({form.type_reduction === "pourcentage" ? "%" : getCurrencyLabel()})</label>
                <input type="number" min="0" step="0.01" max={form.type_reduction === "pourcentage" ? 100 : undefined}
                  className={inputCls} value={form.valeur} onChange={(e) => set("valeur", e.target.value)} required />
                {champErreur("valeur")}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Début (optionnel)</label>
                <input type="date" className={inputCls} value={form.date_debut} onChange={(e) => set("date_debut", e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>Fin (optionnel)</label>
                <input type="date" className={inputCls} value={form.date_fin} min={form.date_debut || undefined} onChange={(e) => set("date_fin", e.target.value)} />
                {champErreur("date_fin")}
              </div>
            </div>

            <label className="flex items-center gap-3 text-sm text-slate-700">
              <input type="checkbox" className="h-4 w-4 accent-teal-600" checked={form.actif} onChange={(e) => set("actif", e.target.checked)} />
              Promotion active
            </label>

            {apercu && (
              <div className="rounded-xl bg-teal-50 p-3 text-sm text-teal-800">
                Exemple : <span className="line-through text-teal-600/70">{nombre(apercu.avant)}</span>{" "}
                <span className="font-semibold">{nombre(apercu.apres)} {getCurrencyLabel()}</span>
                <p className="text-xs text-teal-700/80 mt-1">La remise ne dépasse jamais votre tarif de base. Les frais d'enlèvement, de livraison et annexes ne sont pas réduits.</p>
              </div>
            )}

            {form.id && (
              <p className="text-xs text-slate-500">Les expéditions déjà enregistrées gardent la remise obtenue à leur création.</p>
            )}
          </form>
        )}
      </Modal>

      <DeleteModal
        isOpen={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={supprimer}
        isLoading={isDeleting}
        itemName={toDelete?.titre}
        message="Cette promotion n'a encore été appliquée à aucune expédition."
      />
    </div>
  );
};

export default PromotionsTarifs;
