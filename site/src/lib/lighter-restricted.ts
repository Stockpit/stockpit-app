// Where Lighter may not be used, from https://lighter.xyz/terms (last updated 29 Dec 2025, read 1 Dec 2026): the notice
// above "Access and restrictions". The test is where a person lives or is located, or where a company is registered,
// not citizenship. Sanctioned people and places are excluded too. Singapore is not in the terms, but Lighter RH refused
// orders sent from Singapore in our 1 Dec probe (code 20558), so Stockpit refuses it as well.

export const LIGHTER_TERMS_URL = 'https://lighter.xyz/terms'

/** `terms`: listed in Lighter's terms. `probe`: not listed, but Lighter refused our orders from there (1 Dec 2026). */
export const RESTRICTED_COUNTRIES: { code: string; name: string; source: 'terms' | 'probe' }[] = [
  { code: 'US', name: 'United States', source: 'terms' },
  { code: 'CA', name: 'Canada', source: 'terms' },
  { code: 'GB', name: 'United Kingdom', source: 'terms' },
  { code: 'CN', name: 'China', source: 'terms' },
  { code: 'KP', name: 'North Korea', source: 'terms' },
  { code: 'RU', name: 'Russia', source: 'terms' },
  { code: 'UA', name: 'Ukraine', source: 'terms' },
  { code: 'CU', name: 'Cuba', source: 'terms' },
  { code: 'IR', name: 'Iran', source: 'terms' },
  { code: 'VE', name: 'Venezuela', source: 'terms' },
  { code: 'SD', name: 'Sudan', source: 'terms' },
  { code: 'BY', name: 'Belarus', source: 'terms' },
  { code: 'MM', name: 'Myanmar', source: 'terms' },
  { code: 'SY', name: 'Syria', source: 'terms' },
  { code: 'SG', name: 'Singapore', source: 'probe' },
]

export const isRestrictedCountry = (code: string) => RESTRICTED_COUNTRIES.some((c) => c.code === code.toUpperCase())

export const restrictedNames = (source?: 'terms' | 'probe') =>
  RESTRICTED_COUNTRIES.filter((c) => !source || c.source === source)
    .map((c) => c.name)
    .join(', ')
