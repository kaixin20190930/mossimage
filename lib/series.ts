import { z } from 'zod';
import { validateLayout } from './generation';

import { origins, type Version } from './series-events';
export { origins, type Origin, type SeriesTags } from './series-events';

const fieldSchema = z.object({
  key: z.string(),
  label: z.enum(['text', 'object']),
  name: z.string(),
  caption: z.string(),
  value: z.string(),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
});
export type Field = z.infer<typeof fieldSchema>;
export type Box = Field['bbox'];
const style = 'Flat, sharp screen print';
const palette = 'Deep navy background, pale yellow lettering';
export const jazz: Field[] = [
  {
    key: 'title',
    label: 'text',
    name: 'Headline',
    value: 'NIGHT JAZZ',
    caption: 'Large pale yellow headline centered at the very top',
    bbox: [-453, -449, -290, 449],
  },
  {
    key: 'art',
    label: 'object',
    name: 'Illustration',
    value: 'One bright red trumpet',
    caption: 'One bright red trumpet in the middle',
    bbox: [-244, -335, 180, 335],
  },
  {
    key: 'date',
    label: 'text',
    name: 'Date',
    value: 'MAY 18',
    caption: 'Centered date in pale yellow bold letters below the trumpet',
    bbox: [235, -360, 320, 360],
  },
  {
    key: 'time',
    label: 'text',
    name: 'Time',
    value: '19:30',
    caption: 'Time on its own line centered near the lower edge',
    bbox: [352, -250, 448, 250],
  },
];

export const initialPoster = { fields: jazz, style, palette };
const posterSchema = z
  .object({ fields: z.array(fieldSchema).min(4).max(50), style: z.string(), palette: z.string() })
  .refine((p) => jazz.every((f, i) => p.fields[i].key === f.key && p.fields[i].label === f.label));
export type Poster = z.infer<typeof posterSchema>;
export const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
export function core(p: Poster): [string, string] {
  return [normalize(p.fields[0].value), normalize(p.fields[1].value)];
}
export function edition(p: Poster, previous?: string[]): Version {
  const current = core(p);
  if (!current.every(Boolean)) return 'sample';
  if (previous && previous.every((value, i) => value === current[i])) return 'revision';
  if (current[0] === 'vinyl night' && current[1] === 'one red vinyl record') return 'sample';
  if (core(initialPoster).every((value, i) => value === current[i])) return 'sample';
  return previous ? 'next' : 'custom';
}

export function layoutJSON(fields: Field[], summary: string, poster?: Poster, extra?: Record<string, unknown>) {
  const original = poster && JSON.stringify(poster) === JSON.stringify(initialPoster);
  const caption = !poster
    ? summary
    : original
      ? 'A printed square jazz night poster, front view. Deep navy background, pale yellow lettering with a single tomato-red trumpet illustration in the middle. Flat, sharp screen print. No extra copy or logos.'
      : `An event poster for ${fields[0].value.trim()}, front view. ${poster.palette.trim()}. Illustration of ${fields[1].value.trim()}. ${poster.style.trim()}. No extra copy or logos.`;
  return JSON.stringify({
    summary: { ...extra, caption },
    items: fields.map((f, i) =>
      f.label === 'object'
        ? { label: f.label, caption: original ? f.caption : f.value.trim(), bbox: f.bbox }
        : {
            label: f.label,
            caption:
              poster && !original
                ? ['Large bold headline', 'Illustration', 'Bold event date', 'Event time'][i] || f.name
                : f.caption,
            text: f.value.trim(),
            bbox: f.bbox,
          },
    ),
    bbox_format: 'yxyx',
    bbox_coord_space: 'abs_centralized',
  });
}

export function layoutWarnings(fields: Field[]) {
  const notes = new Set<string>();
  fields.forEach(({ name, label, value, bbox: [t, l, b, r] }, i) => {
    if (Math.max(-t, -l, b, r) > 480) notes.add('Move boxes away from the edges to leave a print margin.');
    const units = Array.from(value).reduce((n, c) => n + (/[^\x00-\x7F]/.test(c) ? 1 : 0.56), 0);
    if (label === 'text' && (b - t < 32 || units * Math.max(32, (b - t) * 0.58) > r - l))
      notes.add(`${name} may be crowded. Shorten the text or enlarge the box.`);
    if (fields.slice(0, i).some(({ bbox: [y, x, v, u] }) => t < v && b > y && l < u && r > x))
      notes.add('Some regions overlap. Separate them if the illustration might hide the text.');
  });
  return Array.from(notes);
}

// Only the current tab can resume a private poster. No payment or generation authority.
const key = 'moss-poster-v1';
const lifetime = 15 * 60 * 1000;
let expiry: ReturnType<typeof setTimeout> | undefined;
function expireAt(time: number) {
  if (typeof window === 'undefined') return;
  clearTimeout(expiry);
  expiry = setTimeout(
    () => {
      try {
        if (JSON.parse(sessionStorage.getItem(key) || 'null')?.expires === time) clearPoster();
      } catch {
        clearPoster();
      }
    },
    Math.max(0, time - Date.now()),
  );
}
const savedSchema = z.object({
  owner: z.string().min(1),
  expires: z.number(),
  poster: posterSchema,
  previous: z.tuple([z.string(), z.string()]).optional(),
  origin: z.enum(origins),
  seed: z.string(),
  size: z.enum(['square', 'portrait', 'landscape']),
  intent: z.string().uuid().optional(),
});
export type Draft = z.infer<typeof savedSchema>;
export function clearPoster() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Memory only. */
  }
}
export function storePoster(draft: Omit<Draft, 'expires'>) {
  try {
    const saved = { ...draft, expires: Date.now() + lifetime };
    sessionStorage.setItem(key, JSON.stringify(saved));
    expireAt(saved.expires);
    return saved.expires;
  } catch {
    clearPoster();
    return 0;
  }
}
export function readPoster(owner?: string) {
  try {
    const saved = savedSchema.parse(JSON.parse(sessionStorage.getItem(key) || 'null'));
    if (owner && saved.owner === owner && saved.expires > Date.now() && saved.expires <= Date.now() + lifetime) {
      expireAt(saved.expires);
      return saved;
    }
  } catch {
    /* Expired, corrupt or unavailable. */
  }
  clearPoster();
}
export function checkLayout(output: string, fields: Field[], poster?: Poster) {
  if (!fields.length || fields.some((f) => !f.value.trim()))
    return 'Fill each region or remove unused optional regions.';
  if (poster && (!poster.style.trim() || !poster.palette.trim()))
    return 'Add a style and palette under Art direction.';
  try {
    validateLayout(output, 'square');
    return '';
  } catch (error) {
    return (error as Error).message;
  }
}
