import React from 'react';
import { Dices } from 'lucide-react';
import { animals, defaultLook, lookColors, outfits, randomLook, validLook } from '@studio/contracts';
import { mix, palette, portraits } from './VoxelAnimal.mjs';
import './animals.css';

// Adjacent pixels of one color share a path so the map stays light even with many desks.
function draw(strips, mirrored = true) {
  const rows = strips.split('|');
  const paths = new Map();
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    const pixels = mirrored ? [...row].reverse().join('') + row : row;
    for (const match of pixels.matchAll(/([^.])\1*/g)) {
      const key = match[1];
      const start = match.index - (mirrored ? row.length : 0);
      const width = match[0].length;
      paths.set(
        key,
        (paths.get(key) || '') + 'M' + start + ' ' + y + 'h' + width + 'v1h-' + width + 'Z',
      );
    }
  }
  return { height: rows.length, paths: [...paths] };
}

const pets = Object.fromEntries(
  animals.map((key) => {
    const art = portraits[key];
    return [key, { ...art, face: draw(art.face), tail: draw(art.tail, false) }];
  }),
);

const clothes = {
  vest: [
    '조끼',
    'cccccc@|bwwcccs@|ywwccccl@|dwwcllcl@|wwclcccc@|ccclccdd@|ycclc@ff@|cccld@ss@|dddddd@@',
  ],
  scarf: [
    '스카프',
    'ccccc@@|llllllc@|wwwwwww@|dddlcccc@|ccccllll@|ccccccc@|ccllc@ff@|ccccd@ss@|dddddd@@',
  ],
  sport: [
    '점퍼',
    'ddddd@|wcccccc@|wccwclll@|wcccyccc@|wccccccc@|wcccccww@|wcwdc@ff@|wcccd@ss@|dddddd@@',
  ],
  overall: [
    '멜빵바지',
    'wwwcc@|wwwlcww@|wwwlcwww@|cccyccww@|ccccccww@|clllccdd@|clcdc@ff@|ccccc@ss@|dddddd@@',
  ],
  stripe: [
    '줄무늬 티',
    'ddddd@|ccccccc@|wwwwwwww@|cccccccc@|cccccccc@|wwwwwwww@|ccccc@ff@|ccccc@ss@|dddddd@@',
  ],
  hoodie: [
    '후드티',
    'cccccdd@|cccllllc@|ddcclcc@|cwcclccc@|cwccclcc@|ccccccdd@|llldc@ff@|cccdc@ss@|dddddd@@',
  ],
};
const coats = Object.fromEntries(outfits.map((key) => [key, draw(clothes[key][1])]));
const crown = draw('@..@@|y@@y@|yyyy@|qymq@|@@@@@');
const knot = draw('www@|ww@.|wy@.|ww@.|@...', false);
const feet = draw('bbbbbb@|@bbbbb@|@wwwww@|@@@@@@@');
const headphones = draw(
  '.....@@@|....@bbb@|...@b@@@b@|..@b@...@b@|.@b@.....@b@|.@b@.....@b@|........@cc@|........@lc@|........@lc@|........@lc@|........@dc@|.........@@',
);

function paint(shape, colors, x, y) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      {shape.paths.map(([key, path]) => (
        <path key={key} d={path} fill={colors[key]} />
      ))}
    </g>
  );
}

export function Member({ id, look, mirrored = false }) {
  const { animal, color, outfit } = validLook(look) ? look : defaultLook(id);
  const pet = pets[animal];
  const colors = palette(pet, color);
  return (
    <g shapeRendering="crispEdges" transform={mirrored ? 'scale(-1 1)' : undefined}>
      {pet.tail.height > 1 && paint(pet.tail, colors, -13, 24 - pet.tail.height)}
      {paint(feet, colors, 0, 23)}
      {paint(coats[outfit], colors, 0, 15)}
      {outfit === 'scarf' && paint(knot, colors, 1, 18)}
      {paint(pet.face, colors, 0, 17 - pet.face.height)}
      {animal === 'wolf' && paint(headphones, colors, 0, 3)}
      {id === 'director' && paint(crown, colors, 0, 0)}
    </g>
  );
}
export function Avatar({ id, size = 32, look, transparent = false }) {
  const current = validLook(look) ? look : defaultLook(id);
  return (
    <svg
      className="ais-avatar"
      viewBox="-14 -1 28 28"
      width={size}
      height={size}
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      {!transparent && (
        <rect x="-14" y="-1" width="28" height="28" fill={mix(current.color, '#fffcf3', 0.8)} />
      )}
      <Member id={id} look={current} />
    </svg>
  );
}

export function LookPicker({ look, onChange, roles = [] }) {
  const current = validLook(look) ? look : defaultLook('assistant');
  const { animal, outfit, color } = current;
  const colors = palette(pets[animal], color);
  const swatches = lookColors.includes(color.toLowerCase()) ? lookColors : [...lookColors, color];
  return (
    <div className="ais-look">
      <div className="ais-look-preview">
        <div className="ais-look-stage">
          <Avatar look={current} size={84} transparent />
        </div>
        <strong aria-live="polite">{pets[animal].name}</strong>
        <span>{clothes[outfit][0]}</span>
        <button
          type="button"
          className="ais-look-dice"
          onClick={() => onChange(randomLook([...roles, current]))}
        >
          <Dices aria-hidden="true" />
          무작위
        </button>
      </div>
      <div className="ais-look-choices">
        <div className="ais-look-row ais-look-pets" aria-label="동물" role="group">
          {animals.map((key) => (
            <button
              key={key}
              type="button"
              aria-label={pets[key].name}
              title={pets[key].name}
              aria-pressed={animal === key}
              onClick={() => onChange({ ...current, animal: key })}
            >
              <svg aria-hidden="true" viewBox="-13 -1 26 20" shapeRendering="crispEdges">
                {paint(pets[key].face, palette(pets[key], color), 0, 17 - pets[key].face.height)}
                {key === 'wolf' && paint(headphones, colors, 0, 3)}
              </svg>
            </button>
          ))}
        </div>
        <div className="ais-look-row ais-look-coats" aria-label="옷" role="group">
          {outfits.map((key) => (
            <button
              key={key}
              type="button"
              aria-label={clothes[key][0]}
              title={clothes[key][0]}
              aria-pressed={outfit === key}
              onClick={() => onChange({ ...current, outfit: key })}
            >
              <svg aria-hidden="true" viewBox="-10 -1 20 11" shapeRendering="crispEdges">
                {paint(coats[key], colors, 0, 0)}
                {key === 'scarf' && paint(knot, colors, 1, 3)}
              </svg>
            </button>
          ))}
        </div>
        <div className="ais-look-row ais-look-colors" aria-label="옷 색상" role="group">
          {swatches.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={'옷 색상 ' + hex}
              title={hex}
              aria-pressed={color.toLowerCase() === hex.toLowerCase()}
              onClick={() => onChange({ ...current, color: hex })}
            >
              <span style={{ backgroundColor: hex }} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
