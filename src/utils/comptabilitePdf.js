import { format } from 'date-fns';
import { getCurrencyLabel } from './format';
import { getExpeditionStatusLabel } from './statusTranslations';
import {
  PDF_COLORS as C, formatPDFNumber, formatPDFPercent, pdfFileSlug,
  startReport, drawKpis, drawSectionTitle, drawBreakdown, drawTable, finishReport,
} from './pdfHelper';

const TYPE_LABELS = {
  simple: 'Simple',
  groupage_dhd_aerien: 'DHD Aérien',
  groupage_dhd_maritime: 'DHD Maritime',
  groupage_afrique: 'Afrique',
  groupage_ca: 'Colis accompagné',
  interville: 'Interville',
  ld: 'Livraison domicile',
};

const MODE_LABELS = { depart: 'Départs', reception: 'Arrivées' };

// Même découpage par rôle que les totaux de l'écran Comptabilité : en
// Arrivées on ne garde que les parts d'arrivée, en Départs celles de départ.
const partsFor = (acc, mode) => {
  const pick = (k) => Number(acc[k]) || 0;
  if (mode === 'reception') {
    return { backoffice: pick('backoffice_arrivee'), agences: pick('agence_arrivee'), livreurs: pick('livreur_arrivee') };
  }
  if (mode === 'depart') {
    return { backoffice: pick('backoffice_depart'), agences: pick('agence_depart'), livreurs: pick('livreur_depart') };
  }
  return {
    backoffice: pick('backoffice_depart') + pick('backoffice_arrivee'),
    agences: pick('agence_depart') + pick('agence_arrivee'),
    livreurs: pick('livreur_depart') + pick('livreur_arrivee'),
  };
};

/**
 * Rapport comptable détaillé par expédition. Utilisé par la page
 * Comptabilité (réseau entier) et par le détail d'une agence (`agence`
 * renseigné : titre et périmètre adaptés).
 */
export const generateComptabilitePDF = async ({ items, filterMode = null, accountingScope, dateDebut, dateFin, pays, agence = null }) => {
  const devise = getCurrencyLabel();
  const scopeLabel = accountingScope === 'interville' ? 'Interville' : accountingScope === 'international' ? 'International' : null;
  const modeLabel = MODE_LABELS[filterMode] || 'Toutes les expéditions';
  const subtitle = agence ? agence : [scopeLabel, modeLabel].filter(Boolean).join(' · ');
  const period = `${format(new Date(dateDebut), 'dd/MM/yyyy')} - ${format(new Date(dateFin), 'dd/MM/yyyy')}`;

  const dateOf = (exp) => new Date(exp.date_expedition_depart || exp.created_at);
  const rows = [...items]
    .sort((a, b) => dateOf(a) - dateOf(b))
    .map((exp) => {
      const acc = exp.accounting_details || {};
      return {
        exp,
        total: Number(acc.total_client_due) || 0,
        ...partsFor(acc, filterMode),
        expPaye: exp.statut_paiement_expedition === 'paye',
        fraisPaye: exp.statut_paiement_frais === 'paye',
      };
    });

  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const total = sum('total');
  const backoffice = sum('backoffice');
  const agences = sum('agences');
  const livreurs = sum('livreurs');
  const nbPayes = rows.filter((r) => r.expPaye).length;
  const encaisse = rows.filter((r) => r.expPaye).reduce((s, r) => s + r.total, 0);
  const nbNonPayes = rows.length - nbPayes;

  const ctx = await startReport({
    title: agence ? 'Rapport comptable agence' : 'Rapport comptable',
    subtitle,
    orientation: 'landscape',
    meta: [
      { label: 'Période', value: period },
      { label: 'Pays', value: (pays || '—').toUpperCase() },
      { label: 'Expéditions', value: String(rows.length) },
    ],
  });

  drawKpis(ctx, [
    { label: 'Total client (dû)', value: formatPDFNumber(total), devise, highlight: true, sub: rows.length ? `Moy. ${formatPDFNumber(total / rows.length)} ${devise} / exp.` : '' },
    { label: 'Part backoffice', value: formatPDFNumber(backoffice), devise, color: C.backoffice, sub: `${formatPDFPercent(backoffice, total)} du total` },
    { label: agence ? 'Part agence' : 'Part agences', value: formatPDFNumber(agences), devise, color: C.agences, sub: `${formatPDFPercent(agences, total)} du total` },
    { label: 'Part livreurs', value: formatPDFNumber(livreurs), devise, color: C.livreurs, sub: `${formatPDFPercent(livreurs, total)} du total` },
    { label: 'Expéditions', value: String(rows.length), sub: `${nbPayes} payée${nbPayes > 1 ? 's' : ''} · ${nbNonPayes} non payée${nbNonPayes > 1 ? 's' : ''}` },
  ]);

  drawSectionTitle(ctx, 'Répartition du total client', [
    { text: `Encaissé : ${formatPDFNumber(encaisse)} ${devise} (${nbPayes})`, color: C.paye },
    { text: `Reste à encaisser : ${formatPDFNumber(total - encaisse)} ${devise} (${nbNonPayes})`, color: C.nonPaye },
  ]);
  drawBreakdown(ctx, {
    total,
    devise,
    segments: [
      { label: 'Backoffice', value: backoffice, color: C.backoffice },
      { label: agence ? 'Agence' : 'Agences', value: agences, color: C.agences },
      { label: 'Livreurs', value: livreurs, color: C.livreurs },
    ],
  });

  const right = { halign: 'right' };
  const center = { halign: 'center' };
  drawTable(ctx, {
    head: [[
      'Date', 'Référence', 'Agence', 'Trajet', 'Type',
      { content: `Total client (${devise})`, styles: right },
      { content: 'Backoffice', styles: right },
      { content: agence ? 'Agence' : 'Agences', styles: right },
      { content: 'Livreurs', styles: right },
      { content: 'Paiement exp.', styles: center },
      { content: 'Frais', styles: center },
    ]],
    body: rows.length
      ? rows.map((r) => [
          format(dateOf(r.exp), 'dd/MM/yyyy'),
          `${r.exp.reference || '—'}\n${getExpeditionStatusLabel(r.exp.statut_expedition) || ''}`,
          r.exp.agence?.nom_agence || '—',
          `${r.exp.code_pays_depart || '?'} > ${r.exp.code_pays_destination || '?'}`,
          TYPE_LABELS[r.exp.type_expedition?.toLowerCase()] || r.exp.type_expedition || '—',
          formatPDFNumber(r.total),
          formatPDFNumber(r.backoffice),
          formatPDFNumber(r.agences),
          formatPDFNumber(r.livreurs),
          r.expPaye ? 'Payé' : 'Non payé',
          r.fraisPaye ? 'Payé' : 'Non payé',
        ])
      : [[{ content: 'Aucune expédition sur cette période.', colSpan: 11, styles: { halign: 'center', textColor: C.muted, fontStyle: 'italic' } }]],
    foot: rows.length ? [[
      { content: `TOTAL · ${rows.length} expédition${rows.length > 1 ? 's' : ''}`, colSpan: 5 },
      { content: formatPDFNumber(total), styles: right },
      { content: formatPDFNumber(backoffice), styles: right },
      { content: formatPDFNumber(agences), styles: right },
      { content: formatPDFNumber(livreurs), styles: right },
      { content: `${nbPayes} / ${rows.length} payées`, colSpan: 2, styles: center },
    ]] : undefined,
    stackedColumns: [1],
    columnStyles: {
      0: { cellWidth: 19 },
      1: { cellWidth: 36 },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 15, halign: 'center' },
      4: { cellWidth: 24 },
      5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 23, halign: 'right', textColor: C.backoffice },
      7: { cellWidth: 21, halign: 'right', textColor: C.agences },
      8: { cellWidth: 21, halign: 'right', textColor: C.livreurs },
      9: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      10: { cellWidth: 17, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && rows.length && (data.column.index === 9 || data.column.index === 10)) {
        data.cell.styles.textColor = data.cell.raw === 'Payé' ? C.paye : C.nonPaye;
      }
    },
  });

  finishReport(ctx, `Rapport_comptable_${pdfFileSlug(agence || subtitle)}_${dateDebut}_${dateFin}`);
};
