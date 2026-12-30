// Small scenic windows flank the room name, even above an open doorway.
export const trim = {
  forest: ['#53866c', '#91cb8e', '#cef4ae', '#306653'],
  sunset: ['#c36457', '#f8ac72', '#ffde9e', '#873f4f'],
  lilac: ['#9061a7', '#c79be6', '#f1d6fd', '#5e477f'],
  ocean: ['#3e88a2', '#77cddb', '#c0f4e9', '#315c8c'],
  library: ['#9e483b', '#edaf55', '#ffe6aa', '#613237'],
  midnight: ['#464372', '#8f92e2', '#ffdb8a', '#29283f'],
};
const ink = '#393853',
  cream = '#fff8ce';

export function scenery(ctx: CanvasRenderingContext2D, x: number, y: number, theme: keyof typeof trim) {
  const c = trim[theme];
  const put = (dx: number, dy: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + dx, y + dy, w, h);
  };
  function glint(u: number, v: number, color: string) {
    put(u - 1, v, 3, 1, color);
    put(u, v - 1, 1, 3, color);
    put(u, v, 1, 1, cream);
  }
  function glass(u: number, reversed: boolean) {
    const sky = {
      forest: '#84dbdd',
      lilac: '#baa9ee',
      ocean: '#8bd4ff',
      sunset: '#f48a72',
      library: '#ffcd70',
      midnight: '#2a2e65',
    }[theme];
    put(u - 15, 5, 31, 17, ink);
    put(u - 14, 6, 29, 15, theme === 'library' ? '#94533e' : cream);
    put(u - 13, 7, 27, 13, sky);
    const scene = (a: number, v: number, w: number, h: number, color: string) =>
      put(u - 13 + (reversed ? 27 - a - w : a), v, w, h, color);
    if (theme === 'library') {
      // Warm mulberry paper behind the wooden lattice.
      scene(0, 9, 27, 9, '#ffe9ac');
      scene(0, 11, 27, 4, '#fffbce');
      for (let i = 1; i < 27; i += 4) scene(i, 7, 1, 13, '#b37142');
      for (const j of [8, 12, 16, 18]) scene(0, j, 27, 1, '#ad6335');
      for (const i of [0, 13, 26]) scene(i, 7, 1, 13, '#6b3c32');
    } else if (theme === 'midnight') {
      scene(0, 14, 27, 6, '#534d95');
      scene(0, 17, 27, 3, '#7a68bb');
      scene(4, 9, 5, 7, '#ffe18a');
      scene(3, 10, 7, 5, '#fff1a4');
      scene(6, 8, 4, 6, sky);
      for (let i = 0; i < 13; i++)
        scene((i * 3 + 9) % 27, 8 + ((i * 7) % 11), 1, 1, i % 3 ? cream : '#c59ef0');
      glint(u + (reversed ? -6 : 6), 12, cream);
    } else {
      if (theme === 'sunset') {
        scene(0, 11, 27, 9, '#ffae63');
        scene(0, 14, 27, 6, '#ffdc73');
        scene(5, 10, 5, 7, cream);
        scene(4, 11, 7, 5, cream);
        for (let k = 0; k < 5; k++) {
          scene(k * 2, 14 + k, 2, 6 - k, '#b66868');
          scene(25 - k * 2, 15 + k, 2, 5 - k, '#904b5b');
        }
      } else {
        scene(0, 13, 27, 7, theme === 'lilac' ? '#ffd1ed' : '#c6f6f4');
        scene(1, 11, 8, 2, cream);
        scene(3, 10, 4, 1, cream);
      }
      scene(18, 10, 7, 1, cream);
      scene(20, 9, 3, 1, cream);
      if (theme === 'ocean') {
        scene(0, 15, 27, 5, '#3994bb');
        scene(0, 17, 27, 3, '#47c0bc');
        for (let i = 0; i < 5; i++) scene(i * 5 + 1, 16 + (i % 3), 3, 1, cream);
        for (let i = 0; i < 4; i++) scene(17, 11 + i, i + 1, 1, cream);
        scene(16, 15, 6, 1, '#e36856');
      } else if (theme === 'forest' || theme === 'lilac') {
        const colors = theme === 'forest' ? ['#81c670', '#4f9c65'] : ['#ec9fd3', '#c277bc'];
        for (let i = 0; i < 9; i++) {
          const t = (i * 5 + 2) % 4;
          scene(i * 3, 14 + t, 3, 6 - t, colors[0]);
          scene(i * 3, 17 + t, 3, 3 - t, colors[1]);
        }
      }
      scene(13, 7, 1, 13, cream);
      scene(14, 7, 1, 13, '#aa7991');
    }
    put(u - 16, 21, 33, 2, ink);
    put(u - 15, 21, 31, 1, c[1]);
    for (let j = 0; j < 8; j++)
      put(u - 13 - j, 23 + j, 26, 1, theme === 'midnight' ? '#a9a3ff36' : '#ffeda32f');
  }
  glass(45, false);
  glass(147, true);
  for (const u of [19, 173]) {
    if (theme === 'library') {
      put(u - 1, 4, 2, 20, ink);
      put(u - 4, 8, 9, 12, '#5b2e34');
      put(u - 5, 10, 11, 8, '#792e2b');
      put(u - 3, 8, 7, 12, '#fa6135');
      put(u - 4, 10, 9, 8, '#ff9842');
      put(u - 2, 10, 5, 8, '#ffe875');
      put(u - 1, 11, 2, 6, cream);
      for (const v of [7, 19]) put(u - 3, v, 7, 2, '#682931');
      put(u - 1, 23, 3, 3, '#e94236');
      put(u, 22, 1, 3, '#ffb451');
    } else if (theme === 'forest' || theme === 'lilac') {
      for (let k = 0; k < 5; k++) {
        const h = [10, 17, 12, 20, 8][k],
          a = u - 8 + k * 4;
        put(a, 4, 1, h, '#326348');
        for (let j = 0; j < h; j += 4) {
          put(a - 2, 4 + j, 3, 3, '#337250');
          put(a + 1, 6 + j, 3, 3, '#569848');
          put(a, 5 + j, 3, 2, '#91cc5e');
        }
        if (theme === 'forest') glint(a, 5 + h, '#ffcd77');
        else {
          put(a - 1, h + 1, 3, 6, '#9a5fb0');
          put(a - 2, h + 2, 4, 3, '#dfa3ee');
          put(a - 1, h + 1, 2, 2, '#f8d9ee');
        }
      }
    } else if (theme === 'ocean') {
      for (const [w, h, color] of [
        [11, 9, ink],
        [9, 11, ink],
        [9, 9, cream],
        [5, 11, '#eb745b'],
        [11, 5, '#eb745b'],
        [5, 5, ink],
        [3, 3, c[2]],
      ] as const)
        put(u - Math.floor(w / 2), 13 - Math.floor(h / 2), w, h, color);
    } else {
      // A pair of falling stars or strands of apricot bulbs.
      for (const [dx, length] of [
        [-6, 6],
        [0, 12],
        [6, 8],
      ] as const) {
        put(u + dx, 4, 1, length, c[3]);
        const cy = 4 + length;
        if (theme === 'midnight') {
          put(u + dx - 2, cy, 5, 1, '#ffb251');
          put(u + dx, cy - 2, 1, 5, '#ffb251');
          glint(u + dx, cy, '#ffe187');
        } else {
          put(u + dx - 2, cy, 5, 5, '#d2623e');
          put(u + dx - 1, cy, 3, 4, '#ffc435');
          glint(u + dx, cy + 2, cream);
        }
      }
    }
  }
  if (theme === 'library') {
    for (const [start, end] of [
      [8, 72],
      [120, 185],
    ] as const) {
      put(start, 1, end - start, 4, '#373045');
      for (let u = start; u < end - 4; u += 5) {
        put(u, 1, 4, 5, '#4b475a');
        put(u, 2, 1, 3, '#ac9b89');
        put(u, 5, 4, 1, '#282536');
      }
    }
  }
}
