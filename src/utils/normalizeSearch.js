/**
 * Normalise une chaîne pour une comparaison de recherche insensible à la
 * casse et aux accents (ex: "denrees" doit matcher "Denrées"). Équivalent
 * JS natif de PaysMatcher::normalize() côté backend.
 */
export function normalizeSearch(value) {
  return (value || '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Vrai si la recherche correspond à l'expédition : référence, code de suivi,
 * nom ou téléphone de l'expéditeur / du destinataire (objet imbriqué ou
 * champs à plat). Insensible à la casse et aux accents ; les espaces sont
 * ignorés pour les téléphones.
 */
export function expeditionMatchesSearch(exp, search) {
  const term = normalizeSearch(search);
  if (!term || !exp) return !term;
  const digits = term.replace(/[\s.\-+()]/g, '');
  const party = (key, field) => exp[key]?.[field] || exp[`${key}_${field}`];
  const texts = [
    exp.reference,
    exp.code_suivi_expedition,
    party('expediteur', 'nom_prenom'),
    party('destinataire', 'nom_prenom'),
    ...(Array.isArray(exp.colis) ? exp.colis.map((c) => c.code_colis) : []),
  ];
  const phones = [party('expediteur', 'telephone'), party('destinataire', 'telephone')];
  return (
    texts.some((t) => normalizeSearch(t).includes(term)) ||
    (digits.length > 0 && phones.some((p) => (p || '').toString().replace(/[\s.\-+()]/g, '').includes(digits)))
  );
}
