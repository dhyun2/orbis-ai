import type { PlazaPlan } from './PlazaPlan.ts';
import type { SuiteRoom } from './model.ts';
// The same pixel grid anchors furniture, room signs and the walkable corridor.
import { roomDefaults } from '@studio/contracts';
import { desk, plant, shelf, arcade, vending, lamp, cat, board, sofa } from './Decor.ts';
import { trim } from './Windows.ts';

const props = { plant, shelf, arcade, vending, lamp, cat };
const ink = '#253948',
  paper = '#fff7d7',
  brass = '#e2b66b',
  pine = '#175d56';
const floors = {
  wood: ['#c7a880', '#f1d098', '#ffdda7'],
  tile: ['#bcb19d', '#e8e3ce', '#faf4df'],
  walnut: ['#855744', '#b4754e', '#cb8b5b'],
  birch: ['#c6b48f', '#f3e4bc', '#fff1cf'],
};

export function paintPlaza(ctx: CanvasRenderingContext2D, plan: PlazaPlan) {
  let seed = 914;
  function roll(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((n * seed) / 4294967296);
  }
  function b(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function box(x: number, y: number, w: number, h: number, border: string, color: string) {
    b(x + 1, y, w - 2, h, border);
    b(x, y + 1, w, h - 2, border);
    b(x + 1, y + 1, w - 2, h - 2, color);
  }
  function disc(x: number, y: number, rx: number, ry: number, color: string) {
    for (let j = -ry; j <= ry; j++) {
      const r = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.28)) ** 2));
      b(x - r, y + j, 2 * r + 1, 1, color);
    }
  }
  function star(x: number, y: number, color = paper) {
    b(x - 2, y, 5, 1, color);
    b(x, y - 2, 1, 5, color);
    b(x, y, 1, 1, '#fff');
  }
  // Round each edge separately to enlarge pixel sprites without blurry half-pixels.
  function sprite(
    draw: typeof desk,
    x: number,
    y: number,
    size: number,
    index: number,
    ...args: [occupied?: boolean, theme?: string]
  ) {
    const at = (n: number) => Math.round(n * size);
    draw(
      {
        fillStyle: ink,
        fillRect(u, v, w, h) {
          b(x + at(u), y + at(v), at(u + w) - at(u), at(v + h) - at(v), String(this.fillStyle));
        },
      },
      0,
      0,
      index,
      ...args,
    );
  }
  // Tall shared transoms, with indirect light on the oak sill. The middle
  // stays clear for the company name regardless of the number of bays.
  function clerestory(x: number, writer: boolean) {
    const frame = writer ? '#614539' : pine;
    b(x, 0, 256, 68, ink);
    b(x, 3, 256, 60, frame);
    b(x, 5, 256, 2, '#ffffff30');
    b(x, 9, 256, 3, '#172d36a8');
    for (let i = 0; i < 4; i++) {
      const u = x + i * 64 + 5;
      box(u, 12, 58, 39, ink, '#78a59e');
      b(u + 2, 15, 54, 33, '#b5d7cd');
      b(u + 2, 20, 54, 28, '#c9e5d8');
      b(u + 2, 32, 54, 16, '#d5ecdf');
      b(u + 2, 43, 54, 5, '#bddbcd');
      for (let j = 0; j < 33; j++) {
        b(u + 38 - j, 15 + j, 8, 1, '#fffef34d');
        b(u + 49 - j, 15 + j, 2, 1, '#fffef349');
      }
      b(u + 1, 22, 56, 2, frame);
      b(u + 1, 24, 56, 1, '#fffae6bb');
    }
    b(x, 51, 256, 9, ink);
    b(x, 52, 256, 5, '#c68f5d');
    b(x, 52, 256, 2, '#ffe2aa');
    b(x, 61, 256, 1, brass);
    for (const u of [x + 1, x + 251]) {
      b(u, 8, 5, 45, ink);
      b(u + 1, 9, 2, 42, '#517169');
    }
    for (const u of [x + 33, x + 223]) {
      b(u - 1, 7, 2, 16, ink);
      box(u - 4, 21, 8, 5, ink, brass);
      box(u - 9, 25, 18, 6, ink, frame);
      b(u - 7, 29, 14, 2, brass);
      b(u - 5, 31, 10, 2, '#fff7c4');
      for (let i = 0; i < 6; i++) b(u - 6 - i, 33 + i * 3, 12 + i * 2, 3, '#fff3ab54');
    }
  }

  // Long planks with faint seams leave the characters and their labels
  // visually distinct from the flooring, even when fitting the whole floor.
  function floor(x: number, y: number, kind: keyof typeof floors, width = 256) {
    const [shade, tone, edge] = floors[kind];
    const tile = kind === 'tile',
      row = tile ? 34 : 17;
    b(x, y, width, 272, tone);
    for (let j = 0; j < 272; j += row) {
      b(x, y + j, width, 1, shade + '63');
      b(x, y + j + 1, width, 1, edge + '73');
      const offset = tile ? 32 : (j / row) % 2 ? 40 : 88;
      for (let u = offset; u < width; u += tile ? 48 : 96) {
        b(x + u, y + j, 1, row, shade + '55');
        if (!tile && u + 25 < width) b(x + u + 2, y + j + 1, 23, 1, edge + '80');
      }
    }
  }

  // Frosted side panels frame a broad opening. Low sills mark the change
  // of floor finish without putting a door across the through-route.
  function partition(x: number, y: number, frame: string, width = 256) {
    const opening = width === 512 ? 132 : 82;
    const panel = (width - opening) / 2;
    b(x + panel, y + 4, opening, 4, '#9b6b47');
    b(x + panel, y + 4, opening, 2, '#ffe1a3');
    for (const u of [x, x + width - panel]) {
      b(u, y + 9, panel, 4, '#25394820');
      b(u, y + 1, panel, 10, ink);
      b(u + 1, y + 2, panel - 2, 6, frame);
      b(u + 1, y + 2, panel - 2, 2, '#9fc9be');
      b(u + 1, y + 8, panel - 2, 1, brass);
      const end = u === x ? u + panel - 7 : u;
      box(end, y, 7, 12, ink, '#ce955e');
      b(end + 1, y + 1, 5, 3, '#ffe0a1');
    }
  }

  function landscape(x: number, y: number, theme: keyof typeof trim) {
    const dark = theme === 'midnight';
    const tint = trim[theme];
    box(x, y, 42, 21, ink, brass);
    b(x + 2, y + 2, 38, 17, dark ? '#252446' : tint[2]);
    b(x + 2, y + 9, 38, 10, tint[1]);
    disc(x + 29, y + 7, 4, 4, dark ? '#ffdf8d' : theme === 'library' ? '#ec7946' : paper);
    if (dark) {
      disc(x + 31, y + 6, 3, 3, '#252446');
      for (const u of [6, 10, 16, 21, 36]) b(x + u, y + 3 + roll(5), 1, 1, paper);
    }
    for (let i = 0; i < 38; i++) {
      const height = 2 + Math.round(6 * Math.sin(i / 9) ** 2);
      b(x + 2 + i, y + 19 - height, 1, height, tint[0]);
      const near = 1 + Math.round(4 * Math.cos(i / 11) ** 2);
      b(x + 2 + i, y + 19 - near, 1, near, tint[3]);
    }
    for (const u of [7, 16, 31]) b(x + u, y + 15 + roll(2), 4, 1, paper);
  }

  function openBook(x: number, y: number) {
    box(x - 8, y - 4, 17, 10, '#65433f', '#a64e41');
    for (const u of [x - 7, x + 1]) {
      b(u, y - 5, 7, 9, paper);
      for (let i = 0; i < 3; i++) b(u + 1, y - 3 + i * 2, 4 + (i % 2), 1, '#c29978');
    }
    b(x, y - 4, 1, 8, '#d0a782');
    b(x + 1, y + 2, 1, 4, '#c53c4d');
  }
  function cup(x: number, y: number) {
    disc(x, y + 1, 4, 2, '#9f6551');
    disc(x, y, 4, 2, paper);
    b(x + 2, y - 4, 2, 3, '#ad7459');
    b(x - 2, y - 5, 5, 5, '#fff9dd');
    b(x - 1, y - 5, 3, 2, '#7f4635');
    b(x, y - 9, 1, 3, '#fffceeaa');
    b(x + 1, y - 11, 1, 2, '#fffcee99');
  }
  function lounge(x: number, y: number, i: number, theme: keyof typeof trim) {
    const c = trim[theme];
    disc(x + 2, y + 8, 26, 5, '#342d4533');
    if (i % 3 === 0) {
      // Window seat with a shared coffee table.
      sprite(sofa, x, y - 4, 1.4, theme === 'sunset' ? 1 : 2);
      box(x - 17, y - 4, 35, 16, ink, '#8f4e38');
      box(x - 18, y - 6, 37, 14, ink, '#e29c55');
      b(x - 16, y - 5, 33, 10, '#ffce83');
      b(x - 16, y - 5, 33, 1, paper);
      openBook(x - 4, y);
      cup(x + 10, y + 2);
    } else if (i % 3 === 1) {
      // Brass tea service and two tucked-in chairs.
      for (const sign of [-1, 1]) {
        const a = x + sign * 22;
        box(a - 7, y - 18, 15, 23, ink, '#803f37');
        box(a - 6, y - 17, 13, 18, '#c78955', c[0]);
        b(a - 5, y - 15, 10, 1, c[2]);
        box(a + sign * 5 - 2, y - 19, 5, 22, ink, brass);
      }
      disc(x, y + 1, 20, 12, ink);
      disc(x, y, 19, 12, '#a46045');
      disc(x, y - 4, 20, 12, ink);
      disc(x, y - 5, 19, 11, '#e2a05b');
      disc(x, y - 5, 17, 10, '#ffe1a5');
      cup(x - 11, y - 2);
      cup(x + 10, y);
      box(x + 3, y - 12, 5, 6, pine, c[2]);
      b(x - 8, y - 13, 4, 3, pine);
      b(x - 7, y - 11, 3, 3, c[1]);
      disc(x, y - 9, 5, 5, pine);
      disc(x, y - 10, 4, 4, c[1]);
      b(x - 3, y - 15, 7, 2, ink);
      b(x - 1, y - 17, 3, 2, brass);
      b(x - 2, y - 12, 2, 3, paper);
    } else {
      // Slatted reading bench and floor lamp.
      sprite(lamp, x - 19, y + 9, 1.26, 0);
      for (const u of [x - 8, x + 21]) box(u, y + 3, 5, 9, ink, '#b36b3c');
      box(x - 11, y - 19, 40, 24, ink, '#9c5a3f');
      for (let j = 0; j < 3; j++) {
        b(x - 10, y - 18 + j * 4, 38, 3, '#e09a60');
        b(x - 10, y - 18 + j * 4, 38, 1, '#ffd092');
      }
      box(x - 12, y - 6, 42, 13, ink, '#c67e4c');
      box(x - 10, y - 6, 38, 10, c[3], c[1]);
      box(x + 13, y - 13, 12, 12, c[3], c[2]);
      b(x + 16, y - 10, 6, 6, c[0]);
      star(x + 19, y - 7);
      openBook(x + 1, y - 3);
    }
  }

  function room(slot: SuiteRoom, writer: boolean) {
    if (slot.hidden) return;
    const { x, y, index, desks, width = 256 } = slot;
    const style = slot.style || roomDefaults(index);
    if (style.removed) {
      floor(x, y, 'tile', width);
      b(x, y, width, 272, '#c4ded342');
      return;
    }
    const c = trim[style.theme],
      color = style.accent || c[0];
    const border = writer ? '#905336' : pine;
    floor(x, y, style.floor, width);
    b(x, y, width, 272, writer ? '#ffb55022' : '#79c2b126');
    b(x, y, width, 272, color + '0f');
    b(x, y, 3, 272, border + '60');
    b(x + 3, y, 2, 272, '#fff8db95');
    b(x + width - 2, y, 2, 272, '#25394833');
    if (y === 68) b(x, y, width, 5, '#25394830');
    else partition(x, y, border, width);
    partition(x, y + 259, border, width);
    // Inlaid runner and display shelves either side of the room plaque.
    for (const u of [10, width - 83]) {
      box(x + u, y + 5, 73, 22, ink, border);
      b(x + u + 1, y + 6, 71, 3, color);
      b(x + u + 1, y + 9, 71, 1, c[2]);
      b(x + u + 2, y + 23, 69, 2, brass);
      b(x + u + 2, y + 27, 73, 3, '#37344030');
    }
    if (writer) {
      for (const u of [39, 68]) sprite(shelf, x + u, y + 26, 1, index + u);
      landscape(x + width - 70, y + 4, style.theme);
    } else {
      if (index % 2) landscape(x + 31, y + 4, style.theme);
      else sprite(board, x + 50, y + 25, 1.25, index);
      const panel = x + width - 64;
      box(panel, y + 6, 35, 19, ink, '#1e3648');
      if (index % 2) {
        for (let j = 0; j < 6; j++) {
          const h = 4 + roll(10);
          b(panel + 3 + 5 * j, y + 22 - h, 3, h, j % 2 ? c[1] : '#caffe6');
        }
      } else {
        for (let j = 0; j < 5; j++)
          b(panel + 3, y + 9 + 3 * j, 5 + roll(18), 1, j % 2 ? '#ffa684' : '#8de6c1');
        b(panel + 24, y + 14, 7, 2, color);
        b(panel + 27, y + 12, 1, 6, paper);
      }
    }
    if (width === 512) {
      // Two framed studies and swatches flank the shared studio sign.
      // Keep the walkable space on either side of the lead free of props.
      for (const side of [-1, 1]) {
        const middle = x + width / 2;
        const rail = middle + side * 115;
        box(rail - 52, y + 23, 104, 5, ink, '#c68f5d');
        b(rail - 51, y + 24, 102, 1, brass);
        landscape(rail + side * 24 - 21, y + 4, style.theme);
        const palette = rail - side * 25;
        box(palette - 20, y + 10, 40, 15, c[3], paper);
        for (let i = 0; i < 4; i++) {
          b(palette - 17 + i * 9, y + 13, 7, 8, c[side < 0 ? i : 3 - i]);
        }
      }
    }
    for (const u of [18, width - 18]) sprite(plant, x + u, y + 29, 1.2, index + 1);
    for (const [u, key] of [
      [24, style.left],
      [width - 24, style.right],
    ] as const) {
      if (key === 'empty') continue;
      const base = y + (slot.reflected ? 117 : 213);
      disc(x + u + 2, base, 17, 4, '#36243938');
      sprite(props[key], x + u, base, 1.35, index);
    }
    for (const d of desks) {
      const { x: a, y: v } = d;
      if (style.rug) {
        box(a - 39, v - 24, 78, 45, c[3], color);
        for (const dy of [-22, 17]) {
          b(a - 37, v + dy, 74, 1, c[2]);
          for (let i = -34; i <= 34; i += 6) b(a + i, v + dy + 1, 2, 1, c[1]);
        }
        for (const side of [-1, 1]) {
          b(a + side * 36, v - 22, 1, 40, c[2]);
          for (let i = -20; i < 19; i += 4) b(a + (side === 1 ? 39 : -42), v + i, 3, 2, paper);
        }
      }
      if (!d.occupied) {
        lounge(a, v, d.index + index, style.theme);
        continue;
      }
      disc(a + 1, v + 9, 30, 6, '#291c4147');
      box(a - 11, v - 25, 23, 25, ink, border);
      box(a - 9, v - 23, 19, 14, ink, color);
      b(a - 8, v - 22, 17, 2, c[2]);
      for (const side of [-1, 1]) box(a + side * 13 - 2, v - 15, 5, 12, ink, border);
      sprite(desk, a, v, 1.3, d.index, true, writer ? 'library' : style.theme);
    }
  }

  function walkway(y: number, h: number) {
    const width = plan.width;
    b(0, y, width, h, '#dec39c');
    const inset = h > 50 ? 11 : 5;
    b(0, y + inset, width, h - 2 * inset, '#47756e');
    b(0, y + inset + 7, width, h - 2 * inset - 14, '#58867e');
    for (const side of [0, 1]) {
      const rim = side ? y + h - inset - 1 : y + inset;
      const sign = side ? -1 : 1;
      b(0, rim, width, 2, ink);
      b(0, rim + 3 * sign, width, 1, '#efd09b');
      b(0, rim + 5 * sign, width, 1, '#9dc8b7');
      b(0, side ? y + h - 2 : y, width, 2, '#83644260');
      for (let x = 32; x < width; x += 64) b(x, side ? y + h - inset : y, 1, inset, '#9372525c');
    }
    if (h <= 50) return;
    for (let x = 128; x < width; x += 256) {
      // Small brass directional inlays follow the axis of the common corridor.
      for (const direction of [-1, 1]) {
        const u = x + direction * 77;
        for (let j = -5; j <= 5; j++) b(u - Math.abs(j) * direction - 1, y + 48 + j, 3, 1, '#e7d5a1');
        b(u - 13 * direction - 3, y + 48, 7, 1, '#e7d5a1');
      }
    }
  }

  function roundtable(x: number) {
    const cx = x + 128;
    floor(x, 68, 'birch');
    b(x, 68, 256, 272, '#84c8af47');
    partition(x, 327, pine);
    for (const u of [x + 2, x + 251]) {
      b(u, 68, 3, 259, '#175d566b');
      b(u + 3, 68, 1, 259, '#fff8db');
    }
    ctx.save();
    ctx.translate(0, 40);
    // The meeting table and rug stay centered on the chair targets.
    for (const [dx, dy, color] of [
      [104, 78, pine],
      [101, 75, '#daa66a'],
      [99, 73, paper],
      [98, 72, '#578887'],
      [94, 68, '#427371'],
    ] as const) {
      disc(cx, 158, dx, dy, color);
    }
    for (const u of [x + 22, x + 233]) {
      sprite(plant, u, 109, 1.75, u);
      sprite(lamp, u, 248, 1.7, u);
    }
    for (const y of [110, 186])
      for (let i = -2; i <= 2; i++) {
        const u = cx + i * 27;
        box(u - 10, y, 21, 21, ink, '#c37a40');
        box(u - 8, y + 2, 17, 16, '#8a4e37', '#edb956');
        b(u - 7, y + 3, 15, 2, '#fee785');
        b(u - 5, y + 16, 11, 1, '#a85a3e');
      }
    box(cx - 66, 129, 132, 59, ink, '#704336');
    box(cx - 67, 124, 134, 58, ink, '#b66a44');
    box(cx - 65, 125, 130, 54, '#80402e', '#ebb16c');
    b(cx - 63, 127, 126, 50, '#ffd892');
    for (let j = 127; j < 177; j += 7) b(cx - 63, j, 126, 1, '#edbc7d');
    for (let i = -2; i <= 2; i++)
      for (const v of [131, 163]) {
        const a = cx + i * 26;
        b(a - 9, v, 11, 9, '#ac7655');
        b(a - 10, v - 1, 11, 9, paper);
        b(a - 9, v + 1, 8, 1, '#739f96');
        b(a - 9, v + 4, 6, 1, '#bdbba4');
        disc(a + 7, v + 5, 4, 3, '#a7724b');
        disc(a + 6, v + 4, 4, 3, paper);
        disc(a + 6, v + 3, 2, 1, '#895339');
      }
    box(cx - 20, 145, 40, 13, ink, pine);
    box(cx - 16, 147, 32, 8, '#7faaa5', '#29434c');
    for (let j = 0; j < 5; j++) b(cx - 12 + j * 5, 149, 3, 4, j === 2 ? '#ffb068' : '#97e6c4');
    ctx.restore();
  }

  function coffeeBar(cx: number, y: number) {
    // Low, two-sided built-in. Shelves frame an espresso machine, with a
    // continuous oak worktop and brass pulls on the cupboards below.
    box(cx - 80, y, 160, 41, ink, pine);
    b(cx - 78, y + 2, 156, 3, '#4d897a');
    b(cx - 78, y + 5, 156, 1, brass);
    for (const sign of [-1, 1]) {
      const u = cx + sign * 56;
      sprite(shelf, u, y + 33, 1.33, sign === 1 ? 2 : 1);
      box(u - 17, y + 33, 35, 7, ink, '#825338');
      b(u - 15, y + 34, 31, 1, '#e3ab6b');
      b(u - 3, y + 35, 6, 2, brass);
    }
    box(cx - 37, y + 22, 74, 20, ink, '#78472f');
    for (let i = 0; i < 4; i++) {
      const u = cx - 35 + i * 18;
      box(u, y + 26, 17, 14, '#714832', '#b47343');
      b(u + 1, y + 27, 15, 11, '#cd8d54');
      b(u + 6, y + 29, 5, 2, ink);
      b(u + 6, y + 28, 5, 1, '#ffce77');
    }
    box(cx - 40, y + 15, 80, 12, ink, '#daa065');
    b(cx - 38, y + 16, 76, 7, '#ffdc9c');
    b(cx - 38, y + 23, 76, 1, paper);
    box(cx - 15, y + 1, 30, 20, ink, '#597574');
    box(cx - 16, y + 2, 32, 7, ink, '#d58151');
    b(cx - 14, y + 3, 28, 1, '#ffd294');
    b(cx - 12, y + 5, 4, 2, paper);
    for (const u of [6, 10]) b(cx + u, y + 5, 2, 2, '#ffe4a4');
    b(cx - 11, y + 9, 22, 10, ink);
    b(cx - 9, y + 9, 18, 2, brass);
    b(cx - 3, y + 11, 5, 2, '#a5b6a2');
    b(cx - 3, y + 13, 7, 5, paper);
    b(cx + 4, y + 14, 2, 3, brass);
    b(cx - 12, y + 18, 24, 2, '#bdc8b8');
    cup(cx + 25, y + 20);
    sprite(plant, cx - 27, y + 20, 0.9, 0);
  }

  function breakRoom(x: number) {
    const cx = x + 128;
    floor(x, 436, 'birch');
    b(x, 436, 256, 272, '#95c8ae3d');
    partition(x, 436, pine);
    partition(x, 695, pine);
    for (const u of [x + 2, x + 251]) {
      b(u, 449, 3, 246, '#175d566b');
      b(u + 3, 449, 1, 246, '#fff8db');
    }

    // The rug is flush with the floor. Furniture stays inside the blocked
    // rectangle x + 45..211, y 510..642, clear of both elevator approaches.
    box(cx - 92, 501, 184, 151, '#a38f68', '#f5d59c');
    box(cx - 89, 504, 178, 145, pine, '#315d59');
    box(cx - 85, 508, 170, 137, '#dfb779', '#6a9787');
    box(cx - 81, 512, 162, 129, '#9ec3a6', '#588579');
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 17; i++) b(cx - 80 + i * 10, sign === 1 ? 652 : 498, 5, 3, '#d5b780');
      for (const y of [559, 602, 636]) star(cx + sign * 76, y, '#cfdbad');
    }
    b(cx - 77, 543, 157, 13, '#172d3652');
    coffeeBar(cx, 510);
    for (const sign of [-1, 1]) {
      const u = cx + sign * 33;
      disc(u + 2, 587, 31, 6, '#233f474c');
      sprite(sofa, u, 588, 1.55, sign === 1 ? 0 : 1);
      const light = cx + sign * 71;
      disc(light, 585, 12, 4, '#ffe39880');
      sprite(lamp, light, 585, 1.12, 0);
    }

    // A low reading table, two poufs and a resident cat.
    disc(cx + 1, 618, 43, 6, '#25394856');
    for (const sign of [-1, 1]) box(cx + sign * 33 - 3, 611, 6, 10, ink, '#935735');
    box(cx - 40, 599, 80, 18, ink, '#925739');
    box(cx - 41, 594, 82, 19, ink, '#d99054');
    b(cx - 39, 595, 78, 15, '#f3c47f');
    b(cx - 38, 596, 76, 1, '#ffe6ab');
    openBook(cx - 10, 603);
    cup(cx - 27, 605);
    cup(cx + 24, 604);
    box(cx + 5, 598, 12, 10, pine, '#51938d');
    b(cx + 7, 600, 8, 1, paper);
    b(cx + 14, 605, 1, 4, '#ff905a');
    for (const u of [cx - 23, cx + 23]) {
      disc(u + 1, 637, 15, 4, '#233f474c');
      disc(u, 633, 13, 8, ink);
      disc(u, 632, 12, 8, '#a65740');
      disc(u, 628, 13, 8, ink);
      disc(u, 628, 12, 7, '#e49557');
      disc(u, 627, 10, 5, '#ffbf71');
      b(u - 1, 626, 3, 2, '#c47547');
    }
    sprite(plant, cx - 61, 631, 1.5, 1);
    sprite(cat, cx + 60, 631, 1.32, 0);
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  b(0, 0, plan.width, plan.height, '#d7dcc0');
  for (const suite of plan.suites) {
    seed = suite.writer ? 552 : 352;
    for (let u = suite.x; u < suite.x + suite.width; u += 256) clerestory(u, suite.writer);
    for (const slot of suite.rooms) {
      seed = 312 + slot.index * 359;
      room(slot, suite.writer);
    }
  }
  for (const { x } of plan.hubs) {
    seed = 520;
    clerestory(x, false);
    roundtable(x);
    breakRoom(x);
  }
  walkway(340, 96);
  walkway(708, 44);
  ctx.restore();
}
