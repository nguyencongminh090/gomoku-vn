/** countries.ts — v1's client/js/countries.js (one list of country names), imported instead of copied. */
import CountriesModule from '@shared/js/countries.js';

interface CountriesApi { CODES: string[]; name(code: string, lang: string): string; options(lang: string): Array<{ code: string; name: string }> }
// UMD: CJS exports in a bundle, else window.Countries.
const api = ((CountriesModule as unknown as CountriesApi | undefined)?.options ? CountriesModule : (window as any).Countries) as CountriesApi;

export const COUNTRIES = api;
export const countryOptions = (lang: string): Array<{ code: string; name: string }> => api.options(lang);
export const countryName = (code: string, lang: string): string => api.name(code, lang);
