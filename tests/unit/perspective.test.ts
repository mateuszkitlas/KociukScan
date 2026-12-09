// A page straightened (its perspective): the rectangle it makes, the CSS that draws it so (src/native/logic.ts), and
// the export's drawing of it (src/backend/pages.ts renderPage, with the kit's ui/perspective.ts) on real images.
import assert from "node:assert/strict";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, test} from "node:test";
import sharp from "sharp";
import {mapPoint, type Quad} from "../../kit/ui/perspective.ts";
import {renderPage} from "../../src/backend/pages.ts";
import {
  perspectiveCss,
  processPages,
  scaleByPage,
  straightened,
  stretchOf,
  VIEW_SIDE,
  viewFits,
  viewScale,
} from "../../src/native/logic.ts";
import {imageSize, type Book} from "../../src/native/types.ts";
import {idToPng} from "../../src/native/utils.ts";

const dir = mkdtempSync(join(tmpdir(), "kociukscan-perspective-"));
after(() => rmSync(dir, {recursive: true, force: true}));

const quad = (x0: number, y0: number, x1: number, y1: number): Quad => [
  {x: x0, y: y0},
  {x: x1, y: y0},
  {x: x1, y: y1},
  {x: x0, y: y1},
];

test("a quadrilateral made a rectangle as long as its sides; the whole image is nothing to straighten", () => {
  const original = {width: 1600, height: 2000};
  assert.equal(straightened(quad(0, 0, 1, 1), original), undefined);
  assert.deepEqual(straightened(quad(0.25, 0.1, 0.75, 0.6), original), {
    quad: quad(0.25, 0.1, 0.75, 0.6),
    width: 800,
    height: 1000,
  });
  // a page taken at an angle: its sides' average lengths
  const angled: Quad = [
    {x: 0.1, y: 0.1},
    {x: 0.9, y: 0.2},
    {x: 0.8, y: 0.9},
    {x: 0.2, y: 0.8},
  ];
  const {width, height} = straightened(angled, original)!;
  const side = (a: number, b: number) =>
    Math.hypot((angled[b].x - angled[a].x) * 1600, (angled[b].y - angled[a].y) * 2000);
  assert.equal(width, Math.round((side(0, 1) + side(3, 2)) / 2));
  assert.equal(height, Math.round((side(0, 3) + side(1, 2)) / 2));
  // its scale and size are the rectangle's
  const page = {original, perspective: {quad: angled, width, height}};
  assert.deepEqual(imageSize(page), {width, height});
  assert.equal(scaleByPage(page), 850 / width);
});

test("the CSS matrix takes the quadrilateral's corners to the rectangle's", () => {
  const original = {width: 1600, height: 2000};
  const perspective = {
    quad: [
      {x: 0.1625, y: 0.09},
      {x: 0.8625, y: 0.15},
      {x: 0.8125, y: 0.925},
      {x: 0.1125, y: 0.86},
    ] as Quad,
    width: 1127,
    height: 1547,
  };
  const css = perspectiveCss(perspective, original)!;
  const m = css
    .match(/^matrix3d\((.*)\)$/)![1]
    .split(", ")
    .map(Number);
  // column by column back into the 3×3 of x, y and w
  const h = [m[0], m[4], m[12], m[1], m[5], m[13], m[3], m[7], m[15]];
  const corners = [
    [0, 0],
    [1127, 0],
    [1127, 1547],
    [0, 1547],
  ];
  perspective.quad.forEach(({x, y}, i) => {
    const to = mapPoint(h, {x: x * 1600, y: y * 2000});
    assert.ok(Math.abs(to.x - corners[i][0]) < 1e-6 && Math.abs(to.y - corners[i][1]) < 1e-6, `corner ${i}`);
  });
  assert.equal(perspectiveCss({...perspective, quad: quad(0, 0, 0, 0)}, original), undefined);
});

test("the copy for the screen: a camera's photo shown on a phone takes it, shown larger than it the image itself", () => {
  const original = {width: 3472, height: 4096};
  assert.equal(viewScale(original), VIEW_SIDE / 4096);
  assert.equal(viewScale({width: 800, height: 600}), 1);
  // a phone: the page 576 CSS px wide at 1.875 device px each
  assert.equal(viewFits({original}, (576 * 1.875) / original.width), true);
  // a page shown larger than its copy is: its own pixels
  assert.equal(viewFits({original}, 0.6), false);
  // an image no larger than the copy: the copy is the image, always enough
  assert.equal(viewFits({original: {width: 1000, height: 800}}, 1), true);
});

test("a straightened page is stretched where its quadrilateral is narrowest, and its copy is judged so", () => {
  const original = {width: 1000, height: 1000};
  // a rectangle half the image: nothing stretched
  const half = straightened(quad(0, 0, 0.5, 1), original)!;
  assert.ok(Math.abs(stretchOf(half, original) - 1) < 1e-9);
  // its top 600 px long, its bottom 1000: its top stretched more than the rectangle's width / 600
  const tilted: Quad = [
    {x: 0.2, y: 0},
    {x: 0.8, y: 0},
    {x: 1, y: 1},
    {x: 0, y: 1},
  ];
  const perspective = straightened(tilted, original)!;
  const stretch = stretchOf(perspective, original);
  assert.ok(stretch > perspective.width / 600, `${stretch}`);
  assert.ok(stretch < 3, `${stretch}`);
  const big = {width: 4000, height: 4000};
  const shown = viewScale(big) / 1.2;
  assert.equal(viewFits({original: big}, shown), true);
  assert.equal(viewFits({original: big, perspective: straightened(tilted, big)!}, shown), false);
});

test("the export draws the quadrilateral as the page: a half of the image straightened is that half; grey stays grey", async () => {
  // left half black, right half white, 200 × 100
  const id = 1;
  const half = Buffer.alloc(200 * 100 * 3);
  for (let y = 0; y < 100; y++)
    for (let x = 100; x < 200; x++) half.fill(255, (y * 200 + x) * 3, (y * 200 + x) * 3 + 3);
  await sharp(half, {raw: {width: 200, height: 100, channels: 3}})
    .png()
    .toFile(idToPng(dir, id));
  type Straight = {quad: Quad; width: number; height: number};
  const book = (perspective: Straight, page = id): Book => ({
    pages: [{id: page, original: {width: 200, height: 100}, perspective}],
    delay: 0,
    // the crop frame the whole page as shown (850 px wide)
    width: 850,
    height: (perspective.height * 850) / perspective.width,
    dpi: 100,
    color: {contrast: 1},
  });
  const mean = async (perspective: Straight) => {
    const [page] = processPages(book(perspective));
    const {data, info} = await (await renderPage(dir, page)).raw().toBuffer({resolveWithObject: true});
    assert.deepEqual([info.width, info.height], [perspective.width, perspective.height]);
    return {mean: data.reduce((sum, value) => sum + value, 0) / data.length, channels: info.channels};
  };
  const right = await mean(straightened(quad(0.55, 0.05, 0.95, 0.95), {width: 200, height: 100})!);
  assert.ok(right.mean > 250, `the white half: ${right.mean}`);
  const left = await mean(straightened(quad(0.05, 0.05, 0.45, 0.95), {width: 200, height: 100})!);
  assert.ok(left.mean < 5, `the black half: ${left.mean}`);
  assert.equal(left.channels, 3, "a colour image stays in colour");

  // a grey image straightened stays one channel (DjVu's c44 encodes it as grey)
  const grey = 2;
  await sharp({create: {width: 200, height: 100, channels: 3, background: "#808080"}})
    .toColourspace("b-w")
    .png()
    .toFile(idToPng(dir, grey));
  const [page] = processPages(book(straightened(quad(0.1, 0.1, 0.9, 0.9), {width: 200, height: 100})!, grey));
  const image = await renderPage(dir, page);
  assert.equal((await image.metadata()).channels, 1);
});
