import { format } from 'date-fns';

// Socle commun de tous les exports PDF du backoffice : même en-tête, mêmes
// cartes chiffrées, même tableau, même pied de page numéroté. Chaque export
// assemble ces briques via un contexte `ctx` ({ doc, autoTable, y, ... })
// dont `y` avance au fil des blocs dessinés.

export const PDF_COLORS = {
  ink: [15, 23, 42],
  muted: [100, 116, 139],
  line: [226, 232, 240],
  soft: [248, 250, 252],
  white: [255, 255, 255],
  backoffice: [5, 150, 105],
  agences: [234, 88, 12],
  livreurs: [79, 70, 229],
  autres: [203, 213, 225],
  violet: [124, 58, 237],
  paye: [5, 150, 105],
  nonPaye: [220, 38, 38],
};

const C = PDF_COLORS;
const M = 12;

export const formatPDFNumber = (value) => {
  // Arrondi à 2 décimales : une somme de flottants (ex. 1085572.3000000003)
  // ne doit jamais sortir brute, le regex de milliers insérerait des espaces
  // dans la partie décimale. Espace simple : jsPDF/helvetica ne rend pas
  // l'espace insécable fine produite par toLocaleString('fr-FR').
  const [entier, decimales] = (Math.round((Number(value) || 0) * 100) / 100).toFixed(2).split('.');
  const groupe = entier.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return decimales === '00' ? groupe : `${groupe},${decimales}`;
};

export const formatPDFPercent = (part, total) =>
  (total > 0 ? `${((part / total) * 100).toFixed(1).replace('.', ',')} %` : '0 %');

const text = (doc, value, x, y, { size = 8, bold = false, color = C.ink, ...opts } = {}) => {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(Array.isArray(value) ? value : String(value), x, y, opts);
};

const hline = (doc, x1, x2, y, color = C.line, width = 0.2) => {
  doc.setDrawColor(...color);
  doc.setLineWidth(width);
  doc.line(x1, y, x2, y);
};

// Réduit la police jusqu'à ce que le texte tienne dans la largeur dispo.
const fitFontSize = (doc, value, maxWidth, start, min) => {
  let size = start;
  doc.setFontSize(size);
  while (size > min && doc.getTextWidth(value) > maxWidth) {
    size -= 0.5;
    doc.setFontSize(size);
  }
  return size;
};

const ensureSpace = (ctx, height) => {
  if (ctx.y + height <= ctx.H - 16) return;
  ctx.doc.addPage();
  drawRunningHeader(ctx);
  ctx.y = 20;
};

const drawRunningHeader = (ctx) => {
  const { doc, W, title, subtitle } = ctx;
  text(doc, title, M, 10, { size: 8, bold: true });
  if (subtitle) text(doc, subtitle, W - M, 10, { size: 8, color: C.muted, align: 'right' });
  hline(doc, M, W - M, 13);
};

/**
 * Ouvre un rapport et dessine son en-tête. `meta` : [{ label, value }]
 * affichés en colonnes à droite du titre, ou sous lui s'ils manquent de place.
 */
export const startReport = async ({ title, subtitle = '', meta = [], orientation = 'portrait' }) => {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const ctx = { doc, autoTable, title, subtitle, W, H, CW: W - M * 2, y: 0 };

  doc.setFillColor(...C.ink);
  doc.rect(0, 0, W, 3, 'F');
  text(doc, 'TOUR SHOP', M, 14, { size: 8, bold: true, color: C.muted, charSpace: 1.2 });
  text(doc, title, M, 24, { size: 20, bold: true });
  if (subtitle) text(doc, subtitle, M, 31, { size: 9, color: C.muted });

  const items = [...meta, { label: 'Édité le', value: format(new Date(), 'dd/MM/yyyy HH:mm') }];
  doc.setFont('helvetica', 'bold');
  const cols = items.map((m) => {
    doc.setFontSize(9);
    const vw = doc.getTextWidth(String(m.value));
    doc.setFontSize(6.5);
    return { ...m, w: Math.max(vw, doc.getTextWidth(m.label.toUpperCase())) + 8 };
  });
  const metaW = cols.reduce((s, c) => s + c.w, 0);
  doc.setFontSize(20);
  const titleW = doc.getTextWidth(title);

  const inline = M + titleW + 12 + metaW <= W - M;
  let x = inline ? W - M - metaW : M;
  const labelY = inline ? 17 : 39;
  cols.forEach((c) => {
    text(doc, c.label.toUpperCase(), x, labelY, { size: 6.5, color: C.muted, charSpace: 0.4 });
    text(doc, c.value, x, labelY + 6, { size: 9, bold: true });
    x += c.w;
  });

  const dividerY = inline ? 37 : 50;
  hline(doc, M, W - M, dividerY, C.line, 0.3);
  ctx.y = dividerY + 6;
  return ctx;
};

/**
 * Rangée de cartes chiffrées : [{ label, value, devise?, color?, sub?, highlight? }].
 * `highlight` = carte foncée pour le chiffre principal du rapport.
 */
export const drawKpis = (ctx, kpis) => {
  const { doc, CW } = ctx;
  const gap = 4;
  const h = 25;
  const w = (CW - gap * (kpis.length - 1)) / kpis.length;
  ensureSpace(ctx, h);
  const y = ctx.y;

  kpis.forEach((k, i) => {
    const x = M + i * (w + gap);
    const color = k.color || C.ink;
    const dark = !!k.highlight;

    doc.setFillColor(...(dark ? C.ink : C.soft));
    doc.setDrawColor(...(dark ? C.ink : C.line));
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');
    if (!dark) {
      doc.setFillColor(...color);
      doc.rect(x, y + 3, 1.2, h - 6, 'F');
    }

    text(doc, k.label.toUpperCase(), x + 5, y + 7, { size: 6.5, color: dark ? C.autres : C.muted, charSpace: 0.4 });

    const value = String(k.value);
    const devise = k.devise ? ` ${k.devise}` : '';
    doc.setFont('helvetica', 'bold');
    const size = fitFontSize(doc, value + devise, w - 10, 15, 8);
    text(doc, value, x + 5, y + 15.5, { size, bold: true, color: dark ? C.white : color });
    if (devise) {
      doc.setFontSize(size);
      doc.setFont('helvetica', 'bold');
      const vw = doc.getTextWidth(value);
      text(doc, devise, x + 5 + vw, y + 15.5, { size: Math.max(size * 0.55, 6), color: dark ? C.autres : C.muted });
    }
    if (k.sub) text(doc, k.sub, x + 5, y + 21.5, { size: 7, color: dark ? C.autres : C.muted });
  });

  ctx.y = y + h + 8;
};

/** Titre de section avec texte optionnel aligné à droite ([{ text, color }]). */
export const drawSectionTitle = (ctx, title, right = []) => {
  const { doc, W } = ctx;
  ensureSpace(ctx, 12);
  text(doc, title, M, ctx.y, { size: 9, bold: true });
  let x = W - M;
  [...right].reverse().forEach((r) => {
    text(doc, r.text, x, ctx.y, { size: 7.5, color: r.color || C.muted, align: 'right' });
    doc.setFontSize(7.5);
    x -= doc.getTextWidth(r.text) + 6;
  });
  ctx.y += 4;
};

/**
 * Barre horizontale empilée + légende : segments [{ label, value, color }]
 * rapportés à `total` ; le reste éventuel apparaît en gris "Autres".
 */
export const drawBreakdown = (ctx, { total, segments, devise = '' }) => {
  const { doc, CW } = ctx;
  ensureSpace(ctx, 14);
  const barY = ctx.y;
  const reste = Math.max(total - segments.reduce((s, x) => s + x.value, 0), 0);
  const all = reste > total * 0.001 ? [...segments, { label: 'Autres', value: reste, color: C.autres }] : segments;

  doc.setFillColor(...C.line);
  doc.rect(M, barY, CW, 4, 'F');
  if (total > 0) {
    let x = M;
    all.forEach((s) => {
      const w = (s.value / total) * CW;
      if (w <= 0) return;
      doc.setFillColor(...s.color);
      doc.rect(x, barY, w, 4, 'F');
      x += w;
    });
  }

  let lx = M;
  const ly = barY + 9;
  all.forEach((s) => {
    doc.setFillColor(...s.color);
    doc.rect(lx, ly - 2.2, 2.5, 2.5, 'F');
    const label = `${s.label} `;
    text(doc, label, lx + 4, ly, { size: 7, bold: true });
    doc.setFont('helvetica', 'bold');
    const lw = doc.getTextWidth(label);
    const detail = `${formatPDFPercent(s.value, total)} · ${formatPDFNumber(s.value)}${devise ? ` ${devise}` : ''}`;
    text(doc, detail, lx + 4 + lw, ly, { size: 7, color: C.muted });
    lx += 4 + lw + doc.getTextWidth(detail) + 10;
  });

  ctx.y = ly + 8;
};

/** Paragraphe d'information discret (notes, mentions). */
export const drawNote = (ctx, value) => {
  const { doc, CW } = ctx;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const lines = doc.splitTextToSize(value, CW);
  ensureSpace(ctx, lines.length * 3.5 + 2);
  text(doc, lines, M, ctx.y, { size: 7.5, color: C.muted, lineHeightFactor: 1.4 });
  ctx.y += lines.length * 3.5 + 4;
};

/**
 * Tableau au style commun. Accepte les options jspdf-autotable habituelles
 * (head, body, foot, columnStyles, didParseCell...) ; startY, marges,
 * thème et en-tête de suite de page sont gérés ici.
 * `stackedColumns` : index de colonnes "titre\ndétail" dessinées avec la
 * 1re ligne en gras et les suivantes en petit gris (ex. référence + statut).
 * Ces colonnes doivent rester en fontSize 6.5 normal pour que la hauteur
 * de ligne calculée par autotable corresponde au rendu.
 */
export const drawTable = (ctx, { stackedColumns = [], ...options }) => {
  const { doc, autoTable } = ctx;
  const stacked = new Set(stackedColumns);
  const columnStyles = { ...options.columnStyles };
  stacked.forEach((i) => { columnStyles[i] = { ...columnStyles[i], fontSize: 6.5, fontStyle: 'normal' }; });

  autoTable(doc, {
    startY: ctx.y,
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    theme: 'plain',
    margin: { top: 18, left: M, right: M, bottom: 16 },
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: C.ink, valign: 'middle', lineColor: C.line },
    headStyles: { fillColor: C.ink, textColor: 255, fontStyle: 'bold', fontSize: 7 },
    footStyles: { fillColor: C.soft, textColor: C.ink, fontStyle: 'bold', fontSize: 8, lineWidth: { top: 0.4 }, lineColor: C.ink },
    bodyStyles: { lineWidth: { bottom: 0.1 } },
    alternateRowStyles: { fillColor: C.soft },
    ...options,
    columnStyles,
    willDrawCell: (data) => {
      if (data.section === 'body' && stacked.has(data.column.index) && data.cell.text.length) {
        data.cell.stackedLines = data.cell.text;
        data.cell.text = [];
      }
      options.willDrawCell?.(data);
    },
    didDrawCell: (data) => {
      const lines = data.cell.stackedLines;
      if (lines) {
        const [first, ...rest] = lines;
        const x = data.cell.x + data.cell.padding('left');
        const h = 3 + rest.length * 2.7;
        let y = data.cell.y + (data.cell.height - h) / 2 + 2.4;
        text(doc, first, x, y, { size: 7.5, bold: true });
        rest.forEach((line) => {
          y += 2.7;
          text(doc, line, x, y, { size: 6.5, color: C.muted });
        });
      }
      options.didDrawCell?.(data);
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) drawRunningHeader(ctx);
      options.didDrawPage?.(data);
    },
  });
  ctx.y = doc.lastAutoTable.finalY + 8;
};

/** Pied de page numéroté sur chaque page, puis téléchargement. */
export const finishReport = (ctx, filename) => {
  const { doc, W, H, title } = ctx;
  const total = doc.getNumberOfPages();
  const edition = format(new Date(), "dd/MM/yyyy 'à' HH:mm");
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    hline(doc, M, W - M, H - 10);
    text(doc, `Tour Shop · ${title} · Généré le ${edition}`, M, H - 5.5, { size: 7, color: C.muted });
    text(doc, `Page ${i} / ${total}`, W - M, H - 5.5, { size: 7, color: C.muted, align: 'right' });
  }
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
};

export const pdfFileSlug = (value) =>
  String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

/**
 * Export générique d'un tableau (pages de configuration, ExportButton.jsx) :
 * sert à reconstituer une config à la main en cas d'incident, pas de cartes
 * chiffrées. `columns` : [{ header, key }], `rows` : objets déjà aplatis.
 */
export const exportTableToPDF = async (columns, rows, { title, subtitle = '', filename }) => {
  const ctx = await startReport({
    title,
    subtitle,
    meta: [{ label: 'Lignes', value: String(rows.length) }],
    orientation: columns.length > 6 ? 'landscape' : 'portrait',
  });
  drawTable(ctx, {
    head: [columns.map((c) => c.header)],
    body: rows.length
      ? rows.map((row) => columns.map((c) => String(row[c.key] ?? '')))
      : [[{ content: 'Aucune donnée.', colSpan: columns.length, styles: { halign: 'center', textColor: C.muted, fontStyle: 'italic' } }]],
  });
  finishReport(ctx, `${filename}-${format(new Date(), 'yyyy-MM-dd')}`);
};
