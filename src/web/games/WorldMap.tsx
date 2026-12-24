import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, zoomTransform, type ZoomTransform } from 'd3-zoom';
import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { CODES } from '../../shared/regions.ts';
import world from './world.json' with { type: 'json' };

type Box = [x0: number, y0: number, x1: number, y1: number];
const COUNTRIES = world.countries as unknown as Record<string, { d: string; box: Box }>;
/** The part of the drawing you can move around in: from the north of Greenland to Cape Horn. */
const EXTENT: [[number, number], [number, number]] = [[0, -4300], [10_000, 1950]];
/** All of Russia would push the rest of Europe into a corner. */
const RUSSIA_IN_EUROPE: Box = [5450, -2050, 6050, -1450];
/** The deepest zoom, in pixels per unit of the map. */
const DEEPEST = 1.6;

const around = (boxes: Box[]): Box => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
const middle = ([x0, y0, x1, y1]: Box) => [(x0 + x1) / 2, (y0 + y1) / 2] as const;
const size = ([x0, y0, x1, y1]: Box) => Math.max(x1 - x0, y1 - y0);
/** Countries that are hard to see or hit also get a dot, until you have zoomed in far enough. */
const SMALL = CODES.filter((code) => size(COUNTRIES[code].box) < 60).map((code) => ({ code, size: size(COUNTRIES[code].box), at: middle(COUNTRIES[code].box) }));
/** Small until you zoom in, or they would cover Belgium and Switzerland. */
const dotRadius = (k: number) => Math.min(6, 2 + k * 6);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function WorldMap({ codes, turn, chosen, answer, theirs, onChoose }: {
  codes: readonly string[];
  /** Changes with every question. */
  turn: string;
  chosen: string | null;
  answer: string | null;
  theirs: string | null;
  /** Null when there is nothing to choose now. */
  onChoose: ((code: string) => void) | null;
}) {
  const svg = useRef<SVGSVGElement>(null), drawing = useRef<SVGGElement>(null);
  const inPlay = useMemo(() => new Set(codes), [codes]);
  const dots = useMemo(() => SMALL.filter((c) => inPlay.has(c.code)), [inPlay]);

  const zoomer = useMemo(() => {
    const draw = ({ transform }: { transform: ZoomTransform }) => {
      const { k } = transform;
      drawing.current!.setAttribute('transform', transform.toString());
      for (const el of drawing.current!.querySelectorAll<SVGCircleElement>('circle')) {
        const wide = Number(el.dataset.size) * k;
        // A dot keeps its size on screen; the ring around the answer always stays outside the country.
        el.setAttribute('r', String((el.dataset.ring ? Math.max(16, wide / 2 + 8) : wide > 16 ? 0 : dotRadius(k)) / k));
      }
    };
    return zoom<SVGSVGElement, unknown>().extent(function () { return [[0, 0], [this.clientWidth, this.clientHeight]]; }).translateExtent(EXTENT).clickDistance(6).on('zoom', draw);
  }, []);

  /** Shows a part of the map, as large as it fits, next to a strip on the left that stays free. */
  const show = (box: Box, closest: number, animate: boolean, left = 0) => {
    const { clientWidth, clientHeight: h } = svg.current!, w = clientWidth - left;
    const k = Math.min(closest, (0.88 * w) / Math.max(1, box[2] - box[0]), (0.88 * h) / Math.max(1, box[3] - box[1]));
    const [x, y] = middle(box), to = zoomIdentity.translate(left + w / 2, h / 2).scale(k).translate(-x, -y);
    select(svg.current!).transition().duration(animate && !calm() ? 700 : 0).call(zoomer.transform, to);
  };
  const region = useMemo(() => around(codes.map((c) => (c === 'ru' && codes.length < CODES.length ? RUSSIA_IN_EUROPE : COUNTRIES[c].box))), [codes]);

  useEffect(() => {
    const el = svg.current!;
    const fit = () => zoomer.scaleExtent([Math.min(el.clientWidth / 10_000, el.clientHeight / 6250), DEEPEST]);
    fit();
    select(el).call(zoomer);
    let width = el.clientWidth;
    const resized = new ResizeObserver(() => {
      fit();
      // Only when the phone is turned: not when its address bar comes or goes, or when the map leaves the page (0 wide).
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      show(region, DEEPEST, false);
    });
    resized.observe(el);
    return () => {
      resized.disconnect();
      select(el).interrupt().on('.zoom', null);
    };
  }, [zoomer, region]);
  const first = useRef(true);
  useEffect(() => {
    show(region, DEEPEST, !first.current);
    first.current = false;
  }, [turn, region]);
  useEffect(() => {
    // The zoom buttons may not cover the answer.
    if (answer) show(around([answer, chosen ?? answer, theirs ?? answer].map((c) => COUNTRIES[c].box)), 0.3, true, 56);
  }, [answer]);

  /** The country at a point on screen. Dots and islands are small, so a tap in the sea close to one counts too. */
  const choose = (x: number, y: number) => {
    const t = zoomTransform(svg.current!), corner = svg.current!.getBoundingClientRect();
    const near = dots.filter((c) => c.size * t.k <= 16)
      .map((c) => ({ code: c.code, far: Math.hypot(t.applyX(c.at[0]) - x, t.applyY(c.at[1]) - y) }))
      .sort((a, b) => a.far - b.far)[0];
    const under = (document.elementFromPoint(corner.left + x, corner.top + y) as SVGElement | null)?.dataset.code;
    const code = near?.far <= dotRadius(t.k) ? near.code : under && inPlay.has(under) ? under : near?.far <= 24 ? near.code : null;
    if (code) onChoose?.(code);
  };
  const by = (factor: number) => select(svg.current!).transition().duration(calm() ? 0 : 200).call(zoomer.scaleBy, factor);
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    const el = svg.current!, { k } = zoomTransform(el);
    if (step) select(el).call(zoomer.translateBy, step[0] / k, step[1] / k);
    else if (e.key === '+' || e.key === '=') by(1.6);
    else if (e.key === '-') by(1 / 1.6);
    else if (e.key === 'Enter' || e.key === ' ') choose(el.clientWidth / 2, el.clientHeight / 2);
    else return;
    e.preventDefault();
  };

  const fill = (code: string) =>
    code === answer ? 'fill-[#0f7a50]' : answer && code === chosen ? 'fill-[#d92f38]' : answer && code === theirs ? 'fill-[#ff9a90]' : code === chosen ? 'fill-(--g)' : inPlay.has(code) ? 'fill-[#fff6dc]' : 'fill-[#d3dbec]';
  return (
    <div className="relative min-h-64 flex-1 short:min-h-40 overflow-hidden rounded-[1.8rem] border-4 border-white bg-[#a9d3f5]">
      <svg
        ref={svg}
        tabIndex={0}
        role="application"
        aria-label="Wereldkaart. Verschuif met de pijltjes, zoom met plus en min, en kies het land in het midden met Enter."
        className="peer absolute inset-0 h-full w-full cursor-pointer touch-none select-none outline-none"
        onKeyDown={keys}
        onClick={(e) => {
          const corner = svg.current!.getBoundingClientRect();
          choose(e.clientX - corner.left, e.clientY - corner.top);
        }}
      >
        <g ref={drawing} className="stroke-[#59648c] [&_*]:[vector-effect:non-scaling-stroke]" strokeWidth="0.7" strokeLinejoin="round">
          <path d={world.rest} className="fill-[#d3dbec]" />
          {CODES.map((code) => <path key={code} data-code={code} data-chosen={code === chosen || undefined} d={COUNTRIES[code].d} className={`${fill(code)} transition-colors`} />)}
          {dots.map(({ code, size, at }) => <circle key={code} data-code={code} data-chosen={code === chosen || undefined} data-size={size} cx={at[0]} cy={at[1]} r="0" className={`${fill(code)} ${code === chosen && !answer ? 'stroke-(--g)' : ''}`} strokeWidth={code === chosen && !answer ? 6 : 1.5} />)}
          {answer && <circle key={`${turn} ring`} data-ring="1" data-size={size(COUNTRIES[answer].box)} cx={middle(COUNTRIES[answer].box)[0]} cy={middle(COUNTRIES[answer].box)[1]} r="0" className="pointer-events-none fill-none stroke-[#0f7a50] motion-safe:animate-pulse" strokeWidth="5" />}
        </g>
      </svg>
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 hidden h-7 w-7 -translate-1/2 rounded-full border-4 border-neutral peer-focus-visible:block" />
      <div className="absolute bottom-2 left-2 flex flex-col gap-2">
        <button type="button" aria-label="Inzoomen" className="btn btn-secondary btn-square h-11 w-11 text-2xl" onClick={() => by(1.8)}>+</button>
        <button type="button" aria-label="Uitzoomen" className="btn btn-secondary btn-square h-11 w-11 text-2xl" onClick={() => by(1 / 1.8)}>−</button>
      </div>
    </div>
  );
}
