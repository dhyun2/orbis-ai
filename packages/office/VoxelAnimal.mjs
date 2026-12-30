import { defaultLook, validLook } from '@studio/contracts';

// The SVG sprites and the 3D models share markings, eye spacing and the same coat colors.
// Each row starts at the center of the face and extends out to the right.
const ink = '#39293e';
const cream = '#fff6dc';
const base = {
  '@': ink,
  x: '#241c2e',
  '*': '#fffdf5',
  w: cream,
  p: '#fa9481',
  n: '#653441',
  y: '#ffcb4a',
  q: '#d88234',
  b: '#575378',
  m: '#93e0c7',
};
function animal(name, fur, shadow, pattern, face, tail = '') {
  return { name, colors: { f: fur, s: shadow, a: pattern }, face, tail };
}

export const portraits = {
  fox: animal(
    '여우',
    '#ff9844',
    '#d96337',
    '#894238',
    '.......@@|......@aa@|.....@faa@|....@ffpa@|@@@@fffwp@|ffffffffs@|fffffffss@|fffffffff@|fffsfffffs@|fffx*ffffs@|fffxxfffww@|wwfxxppwww@|wwwffppwww@|xwnwwwwwws@|nnwwwwwws@|wwwwwww@@|@@@@@@',
    '.@@@|@www@|@www@|@wwff@|@ffsf@|.@ffs@@|..@fffs@|...@sss@|....@@@',
  ),
  owl: animal(
    '부엉이',
    '#a16850',
    '#794455',
    '#e8ac6a',
    '.......@@|.....@@fa@|@@@@@ffaa@|aaafffffs@|faafffffa@|fffaaawaaf@|faww@@@@@s@|ww@@wwwww@|w@wwwx*ww@|w@wwwxxww@|y@wwwxxww@|q@wwwwppw@|fwa@@@@@s@|sfawwaws@|sfffffs@|@@@@@@@',
  ),
  tiger: animal(
    '호랑이',
    '#ffb843',
    '#da7231',
    '#754139',
    '.....@@@@|....@aafa@|....@appp@|@@@@faffp@|aaffffffa@|aaffaaaff@|afffffffff@|fffffffaaa@|fffaffffff@|fffx*fffff@|fffxxffaaa@|wwwxxfppff@|wwwwwwwffa@|nwnwwwwws@|nnwwwwws@|wwwwwww@|@@@@@@@',
    '.@@|@ff@|@aa@|@ff@|@fa@|.@af@|..@fa@@@|...@afff@|....@@@@',
  ),
  panda: animal(
    '판다',
    '#fff9e6',
    '#d8c7bf',
    '#504359',
    '.....@@@@|....@aaaa@|...@aabaa@|@@@@@aaaa@|ffffffffa@|fffffffff@|ffffaaaaff@|fffaaaaaaf@|ffax*aaaaf@|ffaxxaaasf@|ffaxxaaasf@|fffaaappff@|nfnfffffs@|nnfffffs@|fffffss@|@@@@@@@',
  ),
  rabbit: animal(
    '토끼',
    '#fffaf0',
    '#e6ccca',
    '#f7b1ba',
    '...@@@|..@fff@|..@faf@|..@faf@|..@faf@|..@faf@|@@ffff@@|fffffffs@|ffffffffs@|fffx*fffs@|fffxxffff@|fffxxfppf@|pfffffppf@|ffnfffffs@|nnfffffs@|ffffffs@|@@@@@@@',
    '..@@@|.@fff@|@fffff@|@ffffs@|.@fss@|..@@@',
  ),
  cat: animal(
    '고양이',
    '#fff3dd',
    '#e6b78a',
    '#df8540',
    '......@@|.....@aa@|....@aafa@|...@aawpa@|@@@aaafpa@|ffaaaaaaa@|fffaafaaaa@|ffffffaaaa@|ffffffaaffa@|fffx*fffff@|fffxxfffff@|fffxxfppfa@|pfffffppff@|ffnffffsf@|nnffffff@|ffffffs@|@@@@@@@',
    '.@@@|@aaa@|@aa@|@ff@|@aa@|.@af@|..@fa@@|...@aaa@|....@@@',
  ),
  frog: animal(
    '개구리',
    '#a4d965',
    '#62ad63',
    '#48a367',
    '...@@@@@|..@fffff@|.@fffx*ff@|@@fffxxff@|fffffxxff@|ffffffffff@|ffaffffapp@|fffffffppf@|wwwwwwwwff@|wwwwwwwwws@|wwwnwwwws@|nnnwwwwws@|wwwwwwws@|@@@@@@@',
  ),
  penguin: animal(
    '펭귄',
    '#454e71',
    '#343452',
    '#8da4c9',
    '..@@|.@af@@|@@fff@|faaaa@@|fffffff@|fffffff@|ffwwwwwf@|fwwwwwwwf@|wwwwwwwwf@|wwwx*wwwf@|wwwxxwwwf@|wwwxxwppf@|yywwwwppf@|qwwwwwwwf@|wwwwwwwf@|wwwwwwf@|@@@@@@@',
  ),
  wolf: animal(
    '늑대',
    '#91a2b9',
    '#637392',
    '#55627e',
    '......@@|.....@ff@|....@fwpf@|...@ffwpf@|@@@fffffa@|fffaaafaf@|ffafffffs@|fffffwwffs@|fffffaafff@|fffx*fffff@|wffxxfffff@|wwfxxffaww@|wwwffwwwws@|xwnwwwwws@|nnwwwwwws@|wwwwwws@|@@@@@@@',
    '.@@@|@www@|@wws@|.@saf@|.@afff@|..@fff@|..@sffa@|...@aas@|....@@@',
  ),
  chick: animal(
    '병아리',
    '#ffdf61',
    '#eead33',
    '#f3b842',
    '..@@|.@af@|@ffa@|ffff@@|ffffff@@|ffffffff@|fffffffff@|ffffffaff@|fffx*ffff@|fffxxffff@|qqfxxfppf@|yyyqffppf@|qqffffffs@|fffffffs@|ffffffs@|@@@@@@@',
  ),
  raccoon: animal(
    '너구리',
    '#c38b67',
    '#956351',
    '#654452',
    '.....@@@|....@fff@|...@fwaa@@|@@@ffwwaa@|fffffffff@|ffffwffff@|fffwwwwfff@|ffwaaaaawf@|fwax*aaaaf@|wwaxxaaanf@|wwaxxaappf@|wwwawwaaaf@|xwwwwwwwws@|wwnwwwwws@|wwwwwws@|@@@@@@@',
    '.@@@|@aff@|@faaa@|@aaff@|@ffffa@|.@faaa@|..@aaff@|...@fff@|....@@@',
  ),
  bear: animal(
    '곰',
    '#b9774f',
    '#925044',
    '#f9be80',
    '....@@@@@|...@fffff@|...@faaaf@|@@@@faaaf@|fffffffff@|fffffffff@|fffffffff@|fffx*ffff@|fffxxffff@|wwwxxfppff@|wwwwwwppff@|nwnwwwwffs@|nnwwwwwfs@|wwwwwwfs@|@@@@@@@',
  ),
  puppy: animal(
    '강아지',
    '#ffedcc',
    '#ebbd88',
    '#9a5b42',
    '@@@@@|fffff@@@|fffffff@@@|ffffffaaaa@|fffffffaaa@|ffffffffaa@|ffffffffaa@|fffx*fffaaa@|fffxxfffaaa@|wwfxxfppfaa@|xwwwwwwwf@@|nwnwwwwwf@|pnwwwwww@|wwwwwws@|@@@@@@@',
    '...@@@|..@ffa@|..@aa@|..@ff@|..@fff@@|...@ffa@|....@@@',
  ),
  otter: animal(
    '수달',
    '#da9c6e',
    '#a66554',
    '#e1b083',
    '....@@@@|@@@@ffff@|fffffffaa@|fffffffaa@|fffffffff@|fffffffff@|fffx*ffff@|fffxxffff@|fffxxfppf@|wwwwwwppff@|nwnwwwwwff@|nnwwwwwwws@|wwwwwwwws@|wwwwwwws@|@@@@@@@',
    '.@@@|@fff@|.@ffs@|..@ffs@@|...@ssfs@|....@@@@',
  ),
  squirrel: animal(
    '다람쥐',
    '#de884b',
    '#aa5540',
    '#ffe1ac',
    '.....@@@|....@fff@|....@fas@|..@@ffaa@|@@afffff@|ffaffsfff@|ffaffsfff@|ffaffffff@|fffffffff@|fffx*ffff@|fffxxffff@|wwfxxfppww@|nwwwwwppww@|wwnwwwwwws@|nnwwwwwws@|wwwwwwws@|@@@@@@@',
    '..@@@|.@fff@|@faaff@|@fasffa@|@fasffa@|@fffaa@|.@ffs@|.@ffaa@|..@ffff@|...@sss@|....@@@',
  ),
  axolotl: animal(
    '우파루파',
    '#ffc9ca',
    '#ec909b',
    '#e46389',
    '........@@|.......@aa@|@@@@@@.@aa@|ffffff@aa@|fffffff@@.@|ffffffff@aa@|fffx*fff@a@|fffxxfff@@|fffxxfppf@a@|ffffffppf@aa@|ffffnffff@@@|nnnnffffs@|fffffffs@|ffffffs@|@@@@@@@',
  ),
};

export function mix(color, dest, amount) {
  const part = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(part(color, i) * (1 - amount) + part(dest, i) * amount)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
export function palette(pet, color) {
  return { ...base, ...pet.colors, c: color, d: mix(color, ink, 0.34), l: mix(color, cream, 0.4) };
}
// Measurements are in hundredths of a scene unit. Bevel all three axes so the
// silhouette stays rounded when an employee turns sideways or walks away.
export function voxelAnimal({ box, id, look }) {
  const { animal: kind, outfit, color } = validLook(look) ? look : defaultLook(id);
  const art = portraits[kind];
  const { f, s, a, w, p, n, x, y, q, b, c, d, l, m } = palette(art, color);
  const both = [-1, 1];
  const is = (...names) => names.includes(kind);
  const block = (u, v, z, width, height, depth, tint, angle = 0) =>
    box(u / 100, v / 100, z / 100, width / 100, height / 100, depth / 100, tint, angle);
  function puff(u, v, z, width, height, depth, r, tint) {
    const cut = r * 2;
    block(u, v, z, width - cut, height, depth - cut, tint);
    block(u, v, z, width, height - cut, depth - cut, tint);
    block(u, v, z, width - cut, height - cut, depth, tint);
    block(u, v, z, width - r, height - r, depth - r, tint);
  }

  // Tail curls away from the spine and peeks out around the jacket.
  if (art.tail) {
    puff(-30, 70, -48, 52, 46, 48, 10, s);
    if (is('rabbit')) {
      puff(-51, 84, -65, 53, 54, 55, 12, f);
    } else if (is('squirrel')) {
      puff(-71, 95, -58, 67, 71, 61, 15, f);
      puff(-89, 131, -56, 75, 85, 71, 17, f);
      puff(-79, 148, -48, 55, 51, 67, 11, a);
      puff(-75, 140, -30, 32, 34, 39, 7, s);
    } else {
      const bushy = is('fox', 'wolf', 'raccoon');
      const size = bushy ? 43 : 25;
      block(-65, 74, -50, 52, size, size, s, 0.15);
      for (let i = 0; i < 4; i++) {
        const tint = is('tiger', 'raccoon')
          ? [f, a, f, a][i]
          : is('cat', 'puppy')
            ? [a, a, f, a][i]
            : i === 3
              ? w
              : f;
        const width = size + (i === 1 ? 6 : i === 3 ? -6 : 0);
        block(-86 - Math.min(i, 2) * 6, 86 + i * 18, -44 + i * 4, width, 19, width, tint);
      }
    }
  }

  // Boots, sleeves and paws. Each coat wraps around to the back.
  const bib = outfit === 'overall';
  const jacket = bib ? w : c;
  const paw = is('panda') ? a : is('penguin', 'chick') ? y : f;
  puff(0, 45, 1, 98, 43, 73, 9, bib ? d : b);
  puff(0, 90, 2, 111, 89, 86, 12, jacket);
  block(0, 53, 2, 102, 12, 82, bib ? c : d);
  for (const side of both) {
    const foot = side * 28;
    block(foot, 29, 0, 38, 35, 44, bib ? c : b);
    puff(foot, 15, 12, 45, 26, 68, 7, is('chick', 'penguin') ? q : d);
    block(foot, 4, 13, 42, 8, 62, w);
    block(foot, 25, 30, 25, 6, 13, w);
    puff(side * 60, 94, 6, 35, 52, 49, 8, jacket);
    block(side * 63, 78, 12, 33, 14, 44, outfit === 'sport' || outfit === 'stripe' ? w : d);
    puff(side * 64, 66, 20, 32, 34, 37, 7, paw);
    if (bib) {
      block(side * 31, 101, 2, 16, 51, 92, c);
      block(side * 31, 88, 50, 11, 11, 7, y);
    } else if (outfit === 'hoodie') {
      block(side * 14, 99, 48, 6, 27, 6, w);
      block(side * 14, 85, 49, 9, 8, 7, d);
    } else if (outfit === 'sport') {
      block(side * 60, 109, 9, 11, 27, 48, w);
    }
  }
  if (bib) {
    block(0, 69, 2, 109, 38, 91, c);
    block(0, 73, 49, 36, 16, 6, d);
    block(0, 80, 50, 38, 5, 7, l);
  } else if (outfit === 'scarf') {
    puff(0, 117, 6, 125, 29, 103, 7, d);
    block(0, 117, 7, 119, 11, 104, w);
    block(24, 91, 54, 23, 51, 13, l);
    block(24, 76, 55, 24, 8, 14, w);
    puff(24, 111, 59, 28, 23, 19, 5, c);
  } else if (outfit === 'hoodie') {
    puff(0, 117, -17, 126, 32, 112, 10, d);
    block(0, 114, 41, 89, 13, 16, l);
    block(0, 68, 46, 53, 19, 6, d);
    block(0, 77, 46, 39, 9, 5, d);
  } else if (outfit === 'stripe') {
    for (const v of [72, 103]) block(0, v, 2, 112, 12, 89, w);
  } else if (outfit === 'sport') {
    block(0, 91, 46, 7, 73, 6, w);
    block(-26, 94, 47, 20, 15, 8, y);
    block(-26, 99, 48, 8, 13, 9, w);
  } else {
    block(0, 112, 46, 58, 23, 7, w);
    block(0, 97, 46, 32, 16, 6, w);
    block(0, 105, 51, 14, 33, 7, b);
    block(0, 73, 46, 8, 36, 5, d);
    for (const v of [65, 81]) block(0, v, 49, 10, 10, 7, y);
  }

  // A high brow and a forward muzzle keep the expression legible from above.
  puff(0, 191, -5, 180, 125, 134, 23, f);
  const eyeRow = art.face.split('|').find((row) => row.includes('*'));
  const eyeX = (eyeRow.indexOf('*') + 1) * 5 + 10;
  const eyeY = is('frog') ? 241 : 210;
  const bill = is('penguin', 'chick', 'owl');
  if (is('frog', 'penguin', 'fox', 'wolf', 'raccoon', 'otter')) {
    puff(0, 163, 47, 138, 49, 40, 10, w);
  }
  if (is('cat', 'tiger')) {
    block(0, 245, -5, 25, 19, 100, a);
    block(0, 236, 47, 23, 24, 17, a);
  }
  if (is('wolf')) {
    block(0, 254, -17, 136, 11, 19, b);
    block(0, 258, -17, 101, 6, 20, c);
  }
  if (is('chick', 'penguin')) {
    block(0, 254, 0, 34, 11, 38, a);
    block(-9, 265, -4, 18, 22, 25, f);
    block(14, 262, -3, 15, 14, 23, f);
  }
  if (is('owl')) block(0, 217, 68, 17, 8, 10, ink);
  for (const side of both) {
    // Ears and markings are built in pairs. Leave an opening for the crown.
    if (is('rabbit')) {
      puff(side * 48, 269, -5, 39, 95, 40, 9, f);
      block(side * 48, 275, 15, 19, 58, 6, a);
    } else if (is('fox', 'wolf', 'cat', 'squirrel', 'owl')) {
      const tip = is('cat', 'fox') ? a : f;
      const ear = is('cat') ? a : f;
      const lift = is('owl') ? -16 : 0;
      block(side * 56, 245 + lift, -3, 47, 32, 53, ear);
      block(side * 63, 264 + lift, -5, 34, 18, 42, ear);
      block(side * 70, 280 + lift, -7, 20, 16, 28, tip);
      block(side * 58, 250 + lift, 25, 22, 20, 6, is('owl', 'squirrel') ? a : p);
      block(side * 63, 265 + lift, 17, 11, 12, 6, is('owl', 'squirrel') ? a : p);
    } else if (is('panda', 'bear', 'tiger', 'raccoon', 'otter')) {
      const small = is('otter');
      const u = side * (small ? 76 : 63);
      const v = small ? 224 : 243;
      puff(u, v, -9, small ? 42 : 57, small ? 44 : 58, 46, 11, is('panda', 'tiger') ? a : f);
      puff(
        u,
        v + 3,
        11,
        small ? 23 : 33,
        small ? 24 : 34,
        18,
        5,
        is('panda') ? b : is('tiger') ? p : a,
      );
    } else if (is('puppy')) {
      puff(side * 76, 226, 0, 43, 49, 73, 9, a);
      puff(side * 91, 192, 6, 36, 80, 63, 11, a);
      block(side * 94, 188, 38, 20, 34, 5, s);
    } else if (is('axolotl')) {
      for (const i of [-1, 0, 1]) {
        block(side * 89, 195 + i * 26, -1, 29, 16, 25, a);
        puff(side * (i ? 101 : 110), 195 + i * 37, 0, 23, 25, 32, 6, a);
        block(side * (i ? 101 : 110), 197 + i * 37, 16, 10, 12, 4, p);
      }
    }

    if (is('frog')) {
      puff(side * eyeX, 239, 27, 67, 64, 74, 13, f);
      block(side * 65, 190, 58, 15, 11, 12, a);
    } else if (is('penguin')) {
      puff(side * 30, 199, 53, 69, 82, 31, 11, w);
    } else if (is('owl')) {
      puff(side * eyeX, 210, 56, 78, 80, 32, 12, ink);
      puff(side * eyeX, 210, 66, 63, 64, 24, 10, w);
      block(side * 69, 211, 25, 22, 10, 86, ink);
    } else if (is('panda', 'raccoon')) {
      if (is('raccoon')) {
        block(side * 42, 233, 54, 56, 12, 17, w);
        block(side * 67, 202, 51, 36, 38, 19, a);
      }
      puff(side * 39, 203, 55, 55, 57, 28, 9, a);
      block(side * 50, 188, 63, 23, 26, 12, a);
    } else if (is('tiger', 'cat', 'squirrel')) {
      const spot = is('squirrel') ? s : a;
      block(side * 38, 246, -5, 17, 16, 92, spot);
      block(side * 38, 236, 49, 17, 17, 17, spot);
      if (is('cat')) {
        block(side * 62, 235, 5, 39, 22, 96, a);
        block(side * 69, 215, 46, 21, 35, 14, a);
      } else if (is('tiger')) {
        for (const v of [189, 213]) block(side * 75, v, 20, 32, 12, 68, a);
      }
    } else if (is('wolf')) {
      block(side * 80, 234, -17, 21, 38, 18, b);
      puff(side * 92, 199, -14, 38, 68, 75, 12, b);
      puff(side * 98, 199, -11, 34, 54, 64, 10, c);
      block(side * 111, 199, -11, 10, 25, 24, l);
      block(side * 36, 232, 56, 25, 8, 14, a);
    }
    if (is('fox', 'wolf', 'squirrel')) {
      block(side * 56, 176, 54, 41, 21, 22, w);
      block(side * 73, 184, 46, 17, 19, 17, w);
    }

    const z = is('owl') ? 79 : is('panda', 'raccoon', 'penguin') ? 70 : 65;
    const u = side * eyeX;
    puff(u, eyeY, z, 21, 29, 13, 4, x);
    block(u - 4, eyeY + 6, z + 7, 8, 9, 5, base['*']);
    block(side * 53, is('frog') ? 206 : 187, z - 2, 21, 11, 10, p);
  }
  if (bill) {
    puff(0, 188, 74, is('owl') ? 26 : 41, 19, 32, 5, is('chick') ? '#ff9737' : y);
    block(0, 177, 75, 22, 10, 19, q);
  } else if (is('frog', 'axolotl')) {
    block(0, 182, 69, 40, 7, 8, n);
    for (const side of both) block(side * 22, 187, 69, 7, 11, 8, n);
  } else {
    for (const side of both) {
      puff(side * 13, 176, 67, 32, 31, 27, 7, w);
      block(side * 7, 171, 81, 14, 5, 5, n);
      if (is('cat', 'otter', 'rabbit')) {
        for (const v of [165, 174]) block(side * 49, v, 65, 24, 4, 7, s);
      }
    }
    if (is('puppy')) block(0, 165, 79, 13, 13, 7, p);
    puff(0, 189, 80, 22, 15, 17, 4, is('cat', 'rabbit') ? '#ee7870' : x);
    block(0, 179, 82, 6, 12, 5, n);
  }

  if (id === 'director') {
    // Gold circlet with a raised center jewel.
    puff(0, 261, 23, 76, 21, 58, 6, q);
    block(0, 269, 23, 78, 13, 60, y);
    for (const u of [-31, 0, 31]) {
      block(u, 279, 44, 15, u ? 22 : 32, 15, y);
      block(u, 279, 1, 15, 20, 15, y);
      block(u, u ? 290 : 295, 44, 12, 8, 12, '#ffed86');
    }
    block(0, 269, 56, 17, 17, 7, m);
    block(-3, 272, 60, 6, 6, 3, w);
  }
}
