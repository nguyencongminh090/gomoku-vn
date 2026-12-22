/**
 * Stylesheet reader for the CSS guard tests (#670). Uses fs on purpose: Vitest hands CSS imports to a test as ''
 * (also with `?raw`), so a guard built on `import.meta.glob` passes without reading anything.
 */
const fs = await import(/* @vite-ignore */ `${'node:fs'}`);

/** A file relative to client-v2, as written. */
export function raw(path: string): string {
  const text: string = fs.readFileSync(path, 'utf8');
  if (!text) throw new Error(`${path} is empty`);
  return text;
}

/** A file relative to client-v2, comments stripped. */
export function source(path: string): string {
  return raw(path).replace(/\/\*[\s\S]*?\*\//g, '');
}

/** A sheet of src/shared/css. */
export const sheet = (name: string): string => source(`src/shared/css/${name}`);

/** Every stylesheet under src/, as paths relative to client-v2. */
export const ALL_SHEETS: string[] = (fs.readdirSync('src', { recursive: true }) as string[])
  .filter((f) => f.endsWith('.css'))
  .map((f) => `src/${f}`)
  .sort();
