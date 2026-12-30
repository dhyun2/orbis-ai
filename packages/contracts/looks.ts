import type { Look } from './domain.ts';
// Each preset is also a complete fallback for projects saved before avatars existed.
const presets = new Map<string, [string, string, string]>([
  ['producer', ['fox', 'vest', '#3875ce']],
  ['game_planner', ['owl', 'scarf', '#ec6552']],
  ['combat_planner', ['tiger', 'sport', '#33876e']],
  ['balance_planner', ['panda', 'vest', '#af6ed4']],
  ['story_writer', ['rabbit', 'overall', '#e68637']],
  ['art_director', ['cat', 'overall', '#ce537c']],
  ['ux_designer', ['frog', 'stripe', '#7958b7']],
  ['unity_engineer', ['penguin', 'hoodie', '#45bda7']],
  ['audio_director', ['wolf', 'hoodie', '#f1ad27']],
  ['marketing_lead', ['chick', 'scarf', '#ec87af']],
  ['qa_reviewer', ['raccoon', 'sport', '#4ba3d1']],
  ['integrator', ['bear', 'overall', '#da493b']],
  ['director', ['puppy', 'scarf', '#654897']],
  ['planner', ['otter', 'vest', '#38a7a1']],
  ['developer', ['squirrel', 'stripe', '#708f37']],
  ['assistant', ['axolotl', 'hoodie', '#c06c41']],
]);
const looks = [...presets.values()];
export const animals = Object.freeze(looks.map(([animal]) => animal));
export const outfits = Object.freeze([...new Set(looks.map(([, outfit]) => outfit))]);
export const lookColors = Object.freeze(looks.map(([, , color]) => color));

export function defaultLook(id: string): Look {
  const index = presets.has(id)
    ? 0
    : Array.from(String(id)).reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 0);
  const [animal, outfit, color] = presets.get(id) ?? looks[index % looks.length];
  return { animal, outfit, color };
}

export function validLook(raw: unknown): raw is Look {
  const look = raw as Partial<Look> | null;
  return (
    !!look &&
    typeof look.animal === 'string' &&
    typeof look.outfit === 'string' &&
    animals.includes(look.animal) &&
    outfits.includes(look.outfit) &&
    typeof look.color === 'string' &&
    /^#[a-f0-9]{6}$/i.test(look.color)
  );
}

function pick<T>(values: readonly T[]) {
  return values[Math.floor(Math.random() * values.length)];
}

function freshColor(used: Set<string>) {
  const remaining = lookColors.filter((color) => !used.has(color));
  if (remaining.length) return pick(remaining);
  // An odd step visits every 24-bit color without relying on repeated random draws.
  // Keep the same mid-tone contrast against the cream shirts and dark outlines.
  let rgb = Math.floor(Math.random() * 0x1000000);
  for (let i = 0; i < 0x1000000; i++, rgb = (rgb + 0x9e3779) & 0xffffff) {
    const r = rgb >> 16,
      g = (rgb >> 8) & 255,
      b = rgb & 255;
    const light = (3 * r + 6 * g + b) / 10;
    if (light < 92 || light > 194 || Math.max(r, g, b) - Math.min(r, g, b) < 77) continue;
    const color = '#' + rgb.toString(16).padStart(6, '0');
    if (!used.has(color)) return color;
  }
  throw new RangeError('사용할 수 있는 옷 색상이 없습니다.');
}

export function randomLook(roles: readonly (Look | { id?: string; look?: Look })[] = []): Look {
  const used = roles.map((role) =>
    'look' in role && validLook(role.look)
      ? role.look
      : validLook(role)
        ? role
        : defaultLook(role.id ?? ''),
  );
  // The director walks between desks and does not occupy a staff slot.
  const director = defaultLook('director');
  const usedColors = new Set([director.color, ...used.map((look) => look.color.toLowerCase())]);
  const usedAnimals = new Set(used.map((look) => look.animal));
  const unique = animals.filter((animal) => !usedAnimals.has(animal));
  const staff = unique.filter((animal) => animal !== director.animal);
  const pool = staff.length ? staff : unique;
  const usedPairs = new Set([director, ...used].map((look) => look.animal + '/' + look.outfit));
  const unused = looks
    .flatMap(([animal]) => outfits.map((outfit) => ({ animal, outfit })))
    .filter((pair) => !usedPairs.has(pair.animal + '/' + pair.outfit));
  const pair = pool.length
    ? pick(unused.filter((candidate) => pool.includes(candidate.animal)))
    : unused.length
      ? pick(unused)
      : { animal: pick(animals), outfit: pick(outfits) };
  return { ...pair, color: freshColor(usedColors) };
}
