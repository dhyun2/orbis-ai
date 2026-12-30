// The SVG sprites and the 3D models share markings, eye spacing and the same coat colors.
// Each row starts at the center of the face and extends out to the right.
export const ink = '#39293e';
const cream = '#fff6dc';
export const base = {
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
function animal(name: string, fur: string, shadow: string, pattern: string, face: string, tail = '') {
  return { name, colors: { f: fur, s: shadow, a: pattern }, face, tail };
}

export const portraits: Record<string, ReturnType<typeof animal>> = {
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

export function mix(color: string, dest: string, amount: number) {
  const part = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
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
export function palette(pet: Pick<ReturnType<typeof animal>, 'colors'>, color: string) {
  return { ...base, ...pet.colors, c: color, d: mix(color, ink, 0.34), l: mix(color, cream, 0.4) };
}
