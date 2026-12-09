import { Fragment, isValidElement, type ReactNode } from 'react';
import { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { SkCanvas, SkColor, SkMatrix, SkPaint, SkPath, SkPicture, SkRect, SkShader } from '@shopify/react-native-skia';

import type { Box } from './mascot-kit';

/**
 * Records a drawing written with react-native-svg elements into a Skia picture: a list of drawing
 * commands the GPU can replay at any size without React, the SVG library, or the JS thread.
 *
 * It covers what the mascot's drawings use (groups, paths, circles, ellipses, rounded rects,
 * linear and radial gradients, clip paths, transforms, opacity, dashes), with the SVG rules for
 * inherited fill and stroke. Function components in the tree are called as plain functions, so
 * they must not use hooks (the mascot's drawing modules opt out of the React Compiler for this).
 * Anything else throws, and the caller falls back to drawing with react-native-svg.
 *
 * Only types come from Skia here: the API is passed in, so the web build never loads it.
 */

type SkiaApi = typeof import('@shopify/react-native-skia').Skia;

type Tag = 'g' | 'path' | 'circle' | 'rect' | 'ellipse' | 'defs' | 'linearGradient' | 'radialGradient' | 'stop' | 'clipPath';
type Props = Record<string, unknown>;

interface El {
  tag: Tag;
  props: Props;
  kids: El[];
}

const TAGS = new Map<unknown, Tag>([
  [G, 'g'],
  [Path, 'path'],
  [Circle, 'circle'],
  [Rect, 'rect'],
  [Ellipse, 'ellipse'],
  [Defs, 'defs'],
  [LinearGradient, 'linearGradient'],
  [RadialGradient, 'radialGradient'],
  [Stop, 'stop'],
  [ClipPath, 'clipPath'],
]);

/** react-native-svg's own shorthands for a transform, which this doesn't read. */
const UNSUPPORTED = ['rotation', 'origin', 'originX', 'originY', 'scale', 'scaleX', 'scaleY', 'translate', 'translateX', 'translateY', 'skewX', 'skewY', 'matrix'];

// Skia's enum values, as numbers so the web build doesn't import Skia.
const FILL = 0;
const STROKE = 1;
const CAP = { butt: 0, round: 1, square: 2 } as const;
const JOIN = { miter: 0, round: 1, bevel: 2 } as const;
const EVEN_ODD = 1;
const INTERSECT = 1;
const CLAMP = 0;

/** Calls function components and flattens fragments and arrays into the drawing's elements. */
function expand(node: ReactNode, out: El[]) {
  if (node === null || node === undefined || typeof node === 'boolean') return;
  if (Array.isArray(node)) {
    for (const child of node) expand(child, out);
    return;
  }
  if (!isValidElement<Props & { children?: ReactNode }>(node)) throw new Error(`svg-picture: can't draw ${typeof node}`);
  const { type, props } = node;
  if (type === Fragment) {
    expand(props.children, out);
    return;
  }
  const tag = TAGS.get(type);
  if (tag) {
    for (const key of UNSUPPORTED) if (props[key] !== undefined) throw new Error(`svg-picture: unsupported prop ${key}`);
    const kids: El[] = [];
    expand(props.children, kids);
    out.push({ tag, props, kids });
    return;
  }
  if (typeof type === 'function' && !(type.prototype && 'isReactComponent' in type.prototype)) {
    expand((type as (p: Props) => ReactNode)(props), out);
    return;
  }
  throw new Error(`svg-picture: can't draw ${typeof type === 'function' ? type.name : String(type)}`);
}

function collectIds(els: El[], ids: Map<string, El>) {
  for (const el of els) {
    if (typeof el.props.id === 'string') ids.set(el.props.id, el);
    collectIds(el.kids, ids);
  }
}

// ---------------------------------------------------------------------------------------------
// Values

const num = (v: unknown, fallback: number): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseFloat(v);
    if (!Number.isNaN(n)) return v.trim().endsWith('%') ? n / 100 : n;
  }
  return fallback;
};

/** An affine transform [a, b, c, d, e, f], as in SVG's matrix(a b c d e f). */
type Affine = [number, number, number, number, number, number];

const multiply = (m: Affine, n: Affine): Affine => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const transforms = new Map<string, Affine | null>();

/** An SVG transform list, e.g. "translate(60 15) rotate(-12 46 20) scale(-1 1)". */
function parseTransform(value: unknown): Affine | null {
  if (typeof value !== 'string') {
    if (value === undefined || value === null) return null;
    throw new Error('svg-picture: transform must be a string');
  }
  const hit = transforms.get(value);
  if (hit !== undefined) return hit;
  let m: Affine = [1, 0, 0, 1, 0, 0];
  let any = false;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  for (let match = re.exec(value); match; match = re.exec(value)) {
    const args = match[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    let n: Affine;
    switch (match[1]) {
      case 'matrix':
        n = [args[0], args[1], args[2], args[3], args[4], args[5]];
        break;
      case 'translate':
        n = [1, 0, 0, 1, args[0] ?? 0, args[1] ?? 0];
        break;
      case 'scale':
        n = [args[0] ?? 1, 0, 0, args[1] ?? args[0] ?? 1, 0, 0];
        break;
      case 'rotate': {
        const r = ((args[0] ?? 0) * Math.PI) / 180;
        const cos = Math.cos(r);
        const sin = Math.sin(r);
        const cx = args[1] ?? 0;
        const cy = args[2] ?? 0;
        n = [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
        break;
      }
      case 'skewX':
        n = [1, 0, Math.tan(((args[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
        break;
      default:
        n = [1, Math.tan(((args[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    }
    if (n.some((x) => !Number.isFinite(x))) throw new Error(`svg-picture: bad transform ${value}`);
    m = multiply(m, n);
    any = true;
  }
  const result = any ? m : null;
  if (transforms.size > 2000) transforms.clear();
  transforms.set(value, result);
  return result;
}

const urlId = (v: unknown) => (typeof v === 'string' ? /^url\(#([^)]+)\)$/.exec(v.trim())?.[1] : undefined);

// ---------------------------------------------------------------------------------------------
// Drawing

/** The presentation properties SVG passes down from a group to what's in it. */
interface Style {
  fill: string;
  fillOpacity: number;
  evenOdd: boolean;
  stroke: string;
  strokeWidth: number;
  strokeOpacity: number;
  cap: number;
  join: number;
  miter: number;
  dash: number[] | null;
}

const ROOT: Style = { fill: '#000000', fillOpacity: 1, evenOdd: false, stroke: 'none', strokeWidth: 1, strokeOpacity: 1, cap: CAP.butt, join: JOIN.miter, miter: 4, dash: null };

function inherit(s: Style, p: Props): Style {
  if (
    p.fill === undefined &&
    p.fillOpacity === undefined &&
    p.fillRule === undefined &&
    p.stroke === undefined &&
    p.strokeWidth === undefined &&
    p.strokeOpacity === undefined &&
    p.strokeLinecap === undefined &&
    p.strokeLinejoin === undefined &&
    p.strokeMiterlimit === undefined &&
    p.strokeDasharray === undefined
  )
    return s;
  const dash = p.strokeDasharray;
  return {
    fill: p.fill === undefined ? s.fill : p.fill === null ? 'none' : String(p.fill),
    fillOpacity: num(p.fillOpacity, s.fillOpacity),
    evenOdd: p.fillRule === undefined ? s.evenOdd : p.fillRule === 'evenodd',
    stroke: p.stroke === undefined ? s.stroke : p.stroke === null ? 'none' : String(p.stroke),
    strokeWidth: num(p.strokeWidth, s.strokeWidth),
    strokeOpacity: num(p.strokeOpacity, s.strokeOpacity),
    cap: p.strokeLinecap === undefined ? s.cap : (CAP[p.strokeLinecap as keyof typeof CAP] ?? CAP.butt),
    join: p.strokeLinejoin === undefined ? s.join : (JOIN[p.strokeLinejoin as keyof typeof JOIN] ?? JOIN.miter),
    miter: num(p.strokeMiterlimit, s.miter),
    dash:
      dash === undefined
        ? s.dash
        : dash === null || dash === 'none'
          ? null
          : (Array.isArray(dash) ? dash.map(Number) : String(dash).split(/[\s,]+/).filter(Boolean).map(Number)).filter((x) => x >= 0),
  };
}

interface Draw {
  Skia: SkiaApi;
  canvas: SkCanvas;
  ids: Map<string, El>;
  /** Parsed path data and colours, shared by the frames of one recording. */
  cache: PictureCache;
}

export interface PictureCache {
  paths: Map<string, SkPath>;
  colors: Map<string, SkColor>;
}

export const newPictureCache = (): PictureCache => ({ paths: new Map(), colors: new Map() });

function colorOf(value: string, d: Draw): SkColor {
  let c = d.cache.colors.get(value);
  if (!c) {
    c = d.Skia.Color(value);
    d.cache.colors.set(value, c);
  }
  return c;
}

const toMatrix = (Skia: SkiaApi, m: Affine): SkMatrix => Skia.Matrix([m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1]);

/** A shape's outline, or null if it draws nothing. */
function geometry(el: El, d: Draw): SkPath | null {
  const { Skia } = d;
  const p = el.props;
  switch (el.tag) {
    case 'path': {
      if (typeof p.d !== 'string' || !p.d) return null;
      let path = d.cache.paths.get(p.d);
      if (!path) {
        const parsed = Skia.Path.MakeFromSVGString(p.d);
        if (!parsed) throw new Error(`svg-picture: bad path ${p.d}`);
        path = parsed;
        d.cache.paths.set(p.d, path);
      }
      return path;
    }
    case 'circle': {
      const r = num(p.r, 0);
      return r > 0 ? Skia.Path.Circle(num(p.cx, 0), num(p.cy, 0), r) : null;
    }
    case 'ellipse': {
      const rx = num(p.rx, 0);
      const ry = num(p.ry, 0);
      return rx > 0 && ry > 0 ? Skia.Path.Oval(Skia.XYWHRect(num(p.cx, 0) - rx, num(p.cy, 0) - ry, rx * 2, ry * 2)) : null;
    }
    case 'rect': {
      const w = num(p.width, 0);
      const h = num(p.height, 0);
      if (w <= 0 || h <= 0) return null;
      const rect = Skia.XYWHRect(num(p.x, 0), num(p.y, 0), w, h);
      // A radius given on one axis applies to both, and neither goes past half the side.
      let rx = num(p.rx, -1);
      let ry = num(p.ry, -1);
      if (rx < 0) rx = ry;
      if (ry < 0) ry = rx;
      rx = Math.min(Math.max(rx, 0), w / 2);
      ry = Math.min(Math.max(ry, 0), h / 2);
      return rx > 0 && ry > 0 ? Skia.Path.RRect(Skia.RRectXY(rect, rx, ry)) : Skia.Path.Rect(rect);
    }
    default:
      return null;
  }
}

function gradient(el: El, bounds: SkRect, d: Draw): SkShader | null {
  const { Skia } = d;
  const stops = el.kids.filter((k) => k.tag === 'stop');
  if (stops.length === 0) return null;
  const colors: SkColor[] = [];
  const positions: number[] = [];
  for (const s of stops) {
    const c = colorOf(String(s.props.stopColor ?? '#000000'), d);
    colors.push(Skia.Color([c[0], c[1], c[2], c[3] * Math.min(1, Math.max(0, num(s.props.stopOpacity, 1)))]));
    positions.push(Math.max(positions[positions.length - 1] ?? 0, Math.min(1, Math.max(0, num(s.props.offset, 0)))));
  }
  if (colors.length === 1) {
    colors.push(colors[0]);
    positions.push(1);
  }
  const p = el.props;
  let local: Affine | null = null;
  if (p.gradientUnits !== 'userSpaceOnUse') {
    // Coordinates are fractions of the shape's box; nothing is drawn for a shape with no area.
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    local = [bounds.width, 0, 0, bounds.height, bounds.x, bounds.y];
  }
  const extra = parseTransform(p.gradientTransform);
  if (extra) local = local ? multiply(local, extra) : extra;
  const matrix = local ? toMatrix(Skia, local) : undefined;
  const unit = local && p.gradientUnits !== 'userSpaceOnUse';
  if (el.tag === 'linearGradient') {
    const start = Skia.Point(num(p.x1, 0), num(p.y1, 0));
    const end = Skia.Point(num(p.x2, unit ? 1 : 0), num(p.y2, 0));
    return Skia.Shader.MakeLinearGradient(start, end, colors, positions, CLAMP, matrix);
  }
  const cx = num(p.cx, 0.5);
  const cy = num(p.cy, 0.5);
  const r = num(p.r, 0.5);
  if (r <= 0) return null;
  const fx = num(p.fx, cx);
  const fy = num(p.fy, cy);
  if (fx === cx && fy === cy) return Skia.Shader.MakeRadialGradient(Skia.Point(cx, cy), r, colors, positions, CLAMP, matrix);
  return Skia.Shader.MakeTwoPointConicalGradient(Skia.Point(fx, fy), 0, Skia.Point(cx, cy), r, colors, positions, CLAMP, matrix);
}

/** A paint for `value` (a colour, "none", or a gradient's url) at `opacity`, or null when nothing should be drawn. */
function paintFor(value: string, opacity: number, path: SkPath, d: Draw): SkPaint | null {
  if (value === 'none' || value === 'transparent' || opacity <= 0) return null;
  const paint = d.Skia.Paint();
  paint.setAntiAlias(true);
  const id = urlId(value);
  if (id !== undefined) {
    const def = d.ids.get(id);
    if (!def || (def.tag !== 'linearGradient' && def.tag !== 'radialGradient')) return null;
    const shader = gradient(def, path.computeTightBounds(), d);
    if (!shader) return null;
    paint.setShader(shader);
    paint.setAlphaf(Math.min(1, opacity));
    return paint;
  }
  const c = colorOf(value, d);
  paint.setColor(c);
  paint.setAlphaf(c[3] * Math.min(1, opacity));
  return paint;
}

/** The outline of a clip path's shapes, in the space of the element that uses it. */
function clipOutline(el: El, d: Draw): SkPath | null {
  const builder = d.Skia.PathBuilder.Make();
  const add = (items: El[], m: Affine | null) => {
    for (const item of items) {
      const own = parseTransform(item.props.transform);
      const at = own ? (m ? multiply(m, own) : own) : m;
      if (item.tag === 'g') add(item.kids, at);
      else {
        const shape = geometry(item, d);
        if (shape) builder.addPath(shape, at ? toMatrix(d.Skia, at) : undefined);
      }
    }
  };
  add(el.kids, null);
  return builder.isEmpty() ? null : builder.build();
}

/** Draws `body` under the element's own transform, clip and opacity. */
function framed(el: El, d: Draw, body: () => void) {
  const p = el.props;
  const opacity = Math.min(1, num(p.opacity, 1));
  if (opacity <= 0) return;
  const m = parseTransform(p.transform);
  const clipId = urlId(p.clipPath);
  if (!m && clipId === undefined && opacity >= 1) {
    body();
    return;
  }
  const { canvas } = d;
  const saved = canvas.save();
  if (m) canvas.concat(toMatrix(d.Skia, m));
  if (clipId !== undefined) {
    const def = d.ids.get(clipId);
    const clip = def?.tag === 'clipPath' ? clipOutline(def, d) : null;
    if (def?.tag === 'clipPath' && !clip) {
      canvas.restoreToCount(saved);
      return;
    }
    if (clip) canvas.clipPath(clip, INTERSECT, true);
  }
  if (opacity < 1) {
    const layer = d.Skia.Paint();
    layer.setAlphaf(opacity);
    canvas.saveLayer(layer);
  }
  body();
  canvas.restoreToCount(saved);
}

function draw(el: El, inherited: Style, d: Draw) {
  if (el.tag === 'defs' || el.tag === 'linearGradient' || el.tag === 'radialGradient' || el.tag === 'stop' || el.tag === 'clipPath') return;
  const style = inherit(inherited, el.props);
  if (el.tag === 'g') {
    framed(el, d, () => {
      for (const kid of el.kids) draw(kid, style, d);
    });
    return;
  }
  const outline = geometry(el, d);
  if (!outline) return;
  framed(el, d, () => {
    const path = style.evenOdd ? d.Skia.PathBuilder.MakeFromPath(outline).setFillType(EVEN_ODD).build() : outline;
    const fill = paintFor(style.fill, style.fillOpacity, path, d);
    if (fill) {
      fill.setStyle(FILL);
      d.canvas.drawPath(path, fill);
    }
    if (style.strokeWidth > 0) {
      const stroke = paintFor(style.stroke, style.strokeOpacity, path, d);
      if (stroke) {
        stroke.setStyle(STROKE);
        stroke.setStrokeWidth(style.strokeWidth);
        stroke.setStrokeCap(style.cap);
        stroke.setStrokeJoin(style.join);
        stroke.setStrokeMiter(style.miter);
        const dash = style.dash && style.dash.length > 0 && style.dash.some((x) => x > 0) ? (style.dash.length % 2 ? [...style.dash, ...style.dash] : style.dash) : null;
        if (dash) stroke.setPathEffect(d.Skia.PathEffect.MakeDash(dash, 0));
        d.canvas.drawPath(path, stroke);
      }
    }
  });
}

/**
 * Records `node` as a picture of `box` of the drawing: the picture's (0, 0) is the box's top-left
 * corner, in the drawing's own units. Pass one `cache` to the recordings of a set of frames.
 */
export function recordPicture(Skia: SkiaApi, node: ReactNode, box: Box, cache: PictureCache = newPictureCache()): SkPicture {
  const els: El[] = [];
  expand(node, els);
  const ids = new Map<string, El>();
  collectIds(els, ids);
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, box.w, box.h));
  canvas.translate(-box.x, -box.y);
  const d: Draw = { Skia, canvas, ids, cache };
  for (const el of els) draw(el, ROOT, d);
  return recorder.finishRecordingAsPicture();
}
