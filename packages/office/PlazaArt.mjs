// One native pixel grid for the studios, their shared winter garden and skylight.
import { roomDefaults } from '@studio/contracts';
import { desk, plant, shelf, arcade, vending, lamp, cat, board, sofa } from './Decor.mjs';
import { trim } from './Windows.mjs';

const props = { plant, shelf, arcade, vending, lamp, cat };
const ink = '#37394c',
  paper = '#fff7d7',
  brass = '#eeb660',
  pine = '#285b58';
const green = ['#284e4d', '#30775d', '#4e9963', '#83b75b', '#b0da76', '#dded89'];
const pink = ['#734352', '#ae5968', '#dd7881', '#f49999', '#ffc0b2', '#ffe3c3'];
const floors = {
  wood: ['#c7a880', '#f1d098', '#ffdda7'],
  tile: ['#bcb19d', '#e8e3ce', '#faf4df'],
  walnut: ['#855744', '#b4754e', '#cb8b5b'],
  birch: ['#c6b48f', '#f3e4bc', '#fff1cf'],
};

export function paintPlaza(ctx, plan) {
  let seed = 914;
  function roll(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((n * seed) / 4294967296);
  }
  function b(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function box(x, y, w, h, border, color) {
    b(x + 1, y, w - 2, h, border);
    b(x, y + 1, w, h - 2, border);
    b(x + 1, y + 1, w - 2, h - 2, color);
  }
  function disc(x, y, rx, ry, color) {
    for (let j = -ry; j <= ry; j++) {
      const r = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.28)) ** 2));
      b(x - r, y + j, 2 * r + 1, 1, color);
    }
  }
  function star(x, y, color = paper) {
    b(x - 2, y, 5, 1, color);
    b(x, y - 2, 1, 5, color);
    b(x, y, 1, 1, '#fff');
  }
  // Round each edge separately to enlarge pixel sprites without blurry half-pixels.
  function sprite(draw, x, y, size, index, ...args) {
    const at = (n) => Math.round(n * size);
    draw(
      {
        fillStyle: ink,
        fillRect(u, v, w, h) {
          b(x + at(u), y + at(v), at(u + w) - at(u), at(v + h) - at(v), this.fillStyle);
        },
      },
      0,
      0,
      index,
      ...args,
    );
  }
  function foliage(x, y, r, palette) {
    disc(x, y, r + 1, r, palette[0]);
    for (let i = 1; i < 5; i++) disc(x - Math.floor(i / 2), y - i + 1, r - i + 1, r - i, palette[i]);
    for (let i = 0; i < r * 4; i++) {
      const dx = roll(2 * r) - r,
        dy = roll(2 * r) - r;
      if (dx * dx + dy * dy >= (r - 1) ** 2) continue;
      const shade = dy < 0 ? 3 : 1;
      b(x + dx, y + dy, 2, 1, palette[shade + roll(3)]);
      if (roll(2)) b(x + dx, y + dy - 1, 1, 1, palette[shade + 1]);
    }
    b(x - 3, y - r + 1, 4, 1, palette[5]);
  }
  function tree(x, y, palette) {
    disc(x + 4, y + 1, 29, 9, '#41354138');
    disc(x, y, 19, 6, ink);
    disc(x, y - 2, 18, 5, '#af7150');
    disc(x, y - 5, 20, 6, ink);
    disc(x, y - 6, 19, 5, '#f4c687');
    disc(x, y - 6, 16, 4, '#67443c');
    b(x - 4, y - 41, 9, 35, ink);
    b(x - 3, y - 41, 6, 35, '#805044');
    b(x - 2, y - 36, 2, 30, '#bc7f49');
    for (const sign of [-1, 1])
      for (let i = 1; i < 12; i++) {
        b(x + sign * (i + 2) - 1, y - 20 - i, 4, 6, ink);
        b(x + sign * (i + 2), y - 19 - i, 2, 4, '#bb804b');
      }
    for (const [u, v, r] of [
      [-14, -36, 13],
      [15, -38, 14],
      [1, -31, 13],
      [-18, -48, 12],
      [18, -51, 12],
      [-7, -56, 15],
      [7, -57, 14],
      [0, -67, 12],
      [0, -46, 15],
      [-13, -41, 10],
      [12, -40, 9],
    ])
      foliage(x + u, y + v, r, palette);
    for (let i = 0; i < 24; i++) {
      const u = x + roll(42) - 21,
        v = y - 63 + roll(32);
      b(u - 1, v, 3, 1, palette[5]);
      b(u, v - 1, 1, 3, palette[5]);
      b(u, v, 1, 1, brass);
    }
  }
  function vine(x, y) {
    for (let n = 0; n < 4; n++) {
      const u = x - 9 + n * 5,
        h = 12 + roll(24);
      b(u, y, 1, h, pine);
      for (let j = 0; j < h; j += 5) {
        b(u - 3, y + j, 4, 4, green[1]);
        b(u - 3, y + j, 3, 2, green[4]);
        b(u + 1, y + j + 2, 3, 3, green[2]);
        b(u + 1, y + j + 2, 2, 1, green[5]);
      }
    }
  }

  function skyline(x, writer) {
    const frame = writer ? '#704339' : pine;
    b(x, 0, 256, 68, frame);
    b(x, 6, 256, 52, '#8bd5eb');
    b(x, 14, 256, 44, '#a7e5ef');
    b(x, 26, 256, 32, '#cfefef');
    for (let i = 0; i < 5; i++) {
      const a = x + 12 + i * 50,
        y = 14 + roll(18);
      b(a, y, 35, 4, paper);
      b(a + 4, y - 4, 9, 5, paper);
      b(a + 12, y - 7, 11, 9, paper);
      b(a + 23, y - 3, 7, 4, paper);
      b(a + 3, y + 4, 34, 2, '#d8f6f9');
    }
    for (let i = 0; i < 16; i++) {
      const a = x + i * 16,
        h = 8 + roll(19);
      b(a, 57 - h, 16, h, '#83b6c0');
      b(a, 57 - h, 11, h, '#a1cbd2');
      b(a + 3, 55 - h, 6, 2, '#97c0c7');
      for (let j = 3; j + 2 < h; j += 5)
        for (let k = 2; k <= 8; k += 3) b(a + k, 57 - h + j, 2, 3, roll(3) ? '#73a8b6' : paper);
    }
    for (let i = 0; i < 12; i++) {
      const u = x + 11 + i * 21;
      disc(u, 54, 11, 4 + roll(6), '#61ab87');
      disc(u - 3, 53, 7, 3 + roll(6), '#99ca81');
    }
    for (let i = 0; i < 4; i++) {
      const a = x + 64 * i;
      for (let j = 0; j < 48; j++) {
        b(a + 47 - j, 7 + j, 7, 1, '#ffffff36');
        b(a + 57 - j, 7 + j, 2, 1, '#ffffff40');
      }
      b(a, 4, 5, 54, frame);
      b(a + 1, 5, 1, 51, '#8aaf9d');
      b(a + 5, 6, 1, 51, '#f9ffef');
      b(a + 6, 24, 58, 2, '#528986');
      b(a + 6, 26, 58, 1, '#ebf8db');
    }
    b(x, 56, 256, 11, ink);
    b(x, 57, 256, 7, frame);
    b(x, 57, 256, 2, '#d7f3e5');
    b(x, 64, 256, 2, brass);
    b(x, 1, 256, 2, brass);
    vine(x + 14, 0);
    vine(x + 239, 0);
    for (const u of [36, 220]) {
      b(x + u, 0, 1, 15, ink);
      box(x + u - 3, 14, 7, 5, ink, brass);
      box(x + u - 8, 17, 17, 6, ink, writer ? '#e88e47' : '#57aaa4');
      b(x + u - 6, 22, 13, 2, '#ffea86');
      b(x + u - 3, 24, 6, 2, paper);
    }
  }

  function landscape(x, y, theme) {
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

  function openBook(x, y) {
    box(x - 8, y - 4, 17, 10, '#65433f', '#a64e41');
    for (const u of [x - 7, x + 1]) {
      b(u, y - 5, 7, 9, paper);
      for (let i = 0; i < 3; i++) b(u + 1, y - 3 + i * 2, 4 + (i % 2), 1, '#c29978');
    }
    b(x, y - 4, 1, 8, '#d0a782');
    b(x + 1, y + 2, 1, 4, '#c53c4d');
  }
  function cup(x, y) {
    disc(x, y + 1, 4, 2, '#9f6551');
    disc(x, y, 4, 2, paper);
    b(x + 2, y - 4, 2, 3, '#ad7459');
    b(x - 2, y - 5, 5, 5, '#fff9dd');
    b(x - 1, y - 5, 3, 2, '#7f4635');
    b(x, y - 9, 1, 3, '#fffceeaa');
    b(x + 1, y - 11, 1, 2, '#fffcee99');
  }
  function lounge(x, y, i, theme) {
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

  function room(slot, writer) {
    const { x, y, index, desks } = slot;
    const style = slot.style || roomDefaults(index);
    if (style.removed) {
      // Continue the promenade through the entire former room.
      b(x, y, 256, 272, '#c1b595');
      for (let u = 0; u < 256; u += 16)
        for (let v = 0; v < 272; v += 16) {
          b(x + u, y + v, 15, 15, ((u + v) / 16) % 2 ? '#ede2c5' : '#f5e9cb');
          b(x + u, y + v, 15, 1, '#fff6e2');
        }
      for (const u of [64, 192]) for (const v of [72, 200]) star(x + u, y + v, '#b58454');
      if (y === 68) for (let j = 0; j < 85; j++) b(x + 100 - j, y + j, 102, 1, '#fffdd735');
      return;
    }
    const [shade, tone, edge] = floors[style.floor];
    const c = trim[style.theme],
      color = style.accent || c[0];
    const border = writer ? '#995435' : pine;
    b(x, y, 256, 272, shade);
    const tile = style.floor === 'tile',
      w = tile ? 16 : 32,
      h = tile ? 16 : 8;
    for (let j = 0; j < 272; j += h)
      for (let i = 0; i < 256; i += w) {
        const k = tile ? ((i + j) / 16) % 2 : roll(4);
        b(x + i, y + j, w - 1, h - 1, k === 1 ? edge : tone);
        b(x + i, y + j, w - 1, 1, edge);
        if (!tile) b(x + i + roll(18) + 2, y + j + 4, 8 + roll(4), 1, '#67472216');
      }
    b(x, y, 256, 272, writer ? '#ffad5433' : '#78b8ad42');
    b(x, y, 256, 272, color + '14');
    b(x + 1, y, 2, 272, border + '44');
    b(x + 3, y, 1, 272, '#fff9cbab');
    b(x, y, 256, 4, border);
    b(x, y + 4, 256, 2, brass);
    b(x, y + 6, 256, 5, '#523b5421');
    // Inlaid runner and display shelves either side of the room plaque.
    for (const u of [10, 173]) {
      box(x + u, y + 5, 73, 22, ink, border);
      b(x + u + 1, y + 6, 71, 3, color);
      b(x + u + 1, y + 9, 71, 1, c[2]);
      b(x + u + 2, y + 23, 69, 2, brass);
      b(x + u + 2, y + 27, 73, 3, '#37344030');
    }
    if (writer) {
      for (const u of [39, 68]) sprite(shelf, x + u, y + 26, 1, index + u);
      landscape(x + 186, y + 4, style.theme);
    } else {
      if (index % 2) landscape(x + 31, y + 4, style.theme);
      else sprite(board, x + 50, y + 25, 1.25, index);
      box(x + 192, y + 6, 35, 19, ink, '#1e3648');
      if (index % 2) {
        for (let j = 0; j < 6; j++) {
          const h = 4 + roll(10);
          b(x + 195 + 5 * j, y + 22 - h, 3, h, j % 2 ? c[1] : '#caffe6');
        }
      } else {
        for (let j = 0; j < 5; j++)
          b(x + 195, y + 9 + 3 * j, 5 + roll(18), 1, j % 2 ? '#ffa684' : '#8de6c1');
        b(x + 216, y + 14, 7, 2, color);
        b(x + 219, y + 12, 1, 6, paper);
      }
    }
    for (const u of [18, 238]) sprite(plant, x + u, y + 29, 1.2, index + 1);
    if (y === 68) {
      for (const u of [66, 177])
        for (let j = 0; j < 56; j++) {
          b(x + u - j, y + 6 + j, 47, 1, '#fffccc2e');
          b(x + u - j + 51, y + 6 + j, 5, 1, '#fffccc30');
        }
    }
    for (const [u, key] of [
      [24, style.left],
      [232, style.right],
    ]) {
      if (key === 'empty') continue;
      disc(x + u + 2, y + 213, 17, 4, '#36243938');
      sprite(props[key], x + u, y + 213, 1.35, index);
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
      sprite(desk, a, v, 1.3, d.index, d.occupied, writer ? 'library' : style.theme);
    }
  }

  function walkway(y, h) {
    const width = plan.width;
    b(0, y, width, h, '#c1b595');
    for (let i = 0; i < width; i += 16)
      for (let j = 0; j < h; j += 16) {
        b(i, y + j, 15, Math.min(15, h - j), ((i + j) / 16) % 2 ? '#ede2c5' : '#f5e9cb');
        b(i, y + j, 15, 1, '#fff6e2');
        if (!roll(6)) b(i + 6, y + j + 7, 3, 1, '#e3d7b9');
      }
    for (const a of [y, y + h - 6]) {
      b(0, a, width, 6, pine);
      b(0, a + 1, width, 1, '#7caaa1');
      b(0, a + 4, width, 1, brass);
      for (let i = 0; i < width; i += 16) b(i, a, 2, 6, '#a1ae94');
    }
    for (let i = 64; i < width; i += 128) {
      const v = y + Math.floor(h / 2);
      for (let j = -7; j <= 7; j++) {
        const w = 7 - Math.abs(j);
        b(i - w, v + j, w * 2 + 1, 1, w > 3 ? '#8cb3a0' : '#a4bba4');
        if (w > 0) b(i - w + 1, v + j, w * 2 - 1, 1, '#f2dfb6');
      }
      star(i, v, '#b58454');
    }
  }

  function roundtable(x) {
    const cx = x + 128;
    b(x, 68, 256, 272, '#a9b49f');
    for (let j = 69; j < 340; j += 8)
      for (let i = x; i < x + 256; i += 32) {
        b(i, j, 31, 7, '#d2dac1');
        b(i, j, 31, 1, '#f7e6bf');
      }
    ctx.save();
    ctx.translate(0, 40);
    // Soft edged rug over the pale boards.
    for (const [dx, dy, color] of [
      [104, 78, pine],
      [101, 75, '#daa66a'],
      [99, 73, paper],
      [98, 72, '#578887'],
      [94, 68, '#427371'],
    ]) {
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

  function fountain(x, y) {
    disc(x + 2, y + 14, 68, 33, '#45495749');
    disc(x, y + 7, 65, 35, ink);
    disc(x, y + 6, 64, 34, '#788b91');
    disc(x, y + 2, 65, 34, '#a8b7b0');
    disc(x, y, 66, 34, ink);
    disc(x, y, 65, 33, '#ffdd98');
    disc(x, y - 1, 63, 32, '#fff1ce');
    disc(x, y, 57, 28, '#815968');
    disc(x, y + 1, 56, 26, '#2b7996');
    disc(x, y + 3, 54, 23, '#4bb2bc');
    disc(x, y + 5, 48, 19, '#67d3c4');
    for (let i = 0; i < 66; i++) {
      const u = roll(92) - 46,
        v = roll(42) - 21;
      if ((u / 48) ** 2 + (v / 21) ** 2 < 1)
        b(x + u, y + v + 2, 2 + roll(5), 1, roll(2) ? '#b3f3db' : '#439db1');
    }
    for (const [u, v] of [
      [-36, -7],
      [39, 2],
      [27, 17],
      [-25, 18],
      [-47, 6],
    ]) {
      disc(x + u, y + v, 6, 3, pine);
      disc(x + u, y + v - 1, 6, 3, '#9acf65');
      b(x + u, y + v - 2, 5, 1, '#d5eb8d');
      star(x + u - 3, y + v - 5, '#ffc4b8');
    }
    // Three shallow porcelain bowls, with a pixel stream on each edge.
    for (const [dy, r] of [
      [1, 25],
      [-25, 17],
      [-46, 8],
    ]) {
      const v = y + dy;
      box(x - 5, v, 11, 12, ink, '#eec991');
      b(x - 3, v + 1, 4, 11, paper);
      disc(x, v, r, 10, ink);
      disc(x, v - 2, r - 1, 9, '#dca25e');
      disc(x, v - 5, r + 1, 8, ink);
      disc(x, v - 6, r, 7, paper);
      disc(x, v - 6, r - 2, 5, '#309aad');
      disc(x, v - 5, r - 3, 3, '#88e9d4');
      for (const sign of [-1, 1]) {
        const u = x + sign * (r - 4),
          fall = dy === 1 ? 19 : 23;
        b(u - 2, v - 5, 5, fall, '#6bdfdd');
        b(u, v - 5, 1, fall - 3, '#e1fff5');
        disc(u, v + fall - 5, 5, 2, '#c5f6f0');
        star(u + 3, v + fall - 9);
      }
    }
    for (const sign of [-1, 1])
      for (let i = 0; i < 26; i++) {
        const v = y - 52 + Math.round((i * (i - 10)) / 8);
        b(x + sign * i, v, 2, 4, '#96ebef');
        if (i % 4 === 0) star(x + sign * i, v);
      }
    star(x, y - 62, '#ffc968');
  }

  function garden(x) {
    b(x, 436, 256, 272, '#b7c8ad');
    for (let i = 0; i < 256; i += 16)
      for (let j = 0; j < 272; j += 16) b(x + i, 436 + j, 15, 15, '#d9dec0');
    ctx.save();
    ctx.translate(0, 136);
    const cx = x + 128;
    for (const [rx, ry, color] of [
      [121, 87, pine],
      [119, 85, '#f2c485'],
      [116, 82, '#619970'],
      [111, 80, '#93b976'],
      [82, 64, '#c7dc8d'],
    ])
      disc(cx, 440, rx, ry, color);
    for (let i = 0; i < 136; i++) {
      const u = roll(228) - 114,
        v = roll(154) - 77;
      if ((u / 111) ** 2 + (v / 79) ** 2 < 1) b(cx + u, 440 + v, 3, 1, roll(2) ? '#77a667' : '#deec9a');
    }
    for (const sign of [-1, 1]) {
      tree(cx + sign * 83, 438, sign === 1 ? pink : green);
      for (let i = 0; i < 16; i++) {
        const u = cx + sign * (60 + roll(38)),
          v = 443 + roll(20);
        b(u, v, 2, 1, sign === 1 ? '#ffacaf' : '#6a994e');
        if (i % 2) b(u + 1, v - 1, 2, 1, sign === 1 ? '#ffd8c9' : '#dbef83');
      }
      for (let j = 0; j < 4; j++) {
        const u = cx + sign * (40 + 17 * j),
          v = 506 - j * 9;
        foliage(u, v, 10, green);
        star(u + 2, v - 5, j % 2 ? '#ffbaa4' : '#ffec7a');
        star(u - 3, v - 1, '#fbebae');
      }
      sprite(lamp, cx + sign * 107, 491, 1.45, 0);
    }
    fountain(cx, 457);
    ctx.restore();
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  b(0, 0, plan.width, plan.height, '#d7dcc0');
  for (const suite of plan.suites) {
    seed = suite.writer ? 552 : 352;
    for (let u = suite.x; u < suite.x + suite.width; u += 256) skyline(u, suite.writer);
    for (const slot of suite.rooms) {
      seed = 312 + slot.index * 359;
      room(slot, suite.writer);
    }
  }
  for (const { x } of plan.hubs) {
    seed = 520;
    skyline(x, false);
    roundtable(x);
    garden(x);
  }
  walkway(340, 96);
  walkway(708, 44);
  ctx.restore();
}
