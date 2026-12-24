<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../lib/store.svelte';
  import { paint, drawDoor, isSeen, picture, wallsShow, type View } from '../lib/draw';
  import {
    band, boxOf, dist, groundOf, inFloor, doorsAlong, doorSpot, hexAt, hexCentre, hexCorners, hexDistance, hexKey, hexesWithin, inRing, itemBox,
    lineDistance, mapBox, seenBox, moveItem, rect, roughen, round, seenFrom, type Box,
  } from '../lib/geo';
  import { stepTo } from '../lib/walk';
  import { doorKind } from '../lib/content';
  import { nextKey, uid, type Item, type Pt, type Shape } from '../lib/model';

  let canvas: HTMLCanvasElement, host: HTMLDivElement, input = $state<HTMLInputElement>();
  let hover = $state.raw<Pt | null>(null), alt = $state(false), space = $state(false), panning = $state(false);
  let draft = $state.raw<{ kind: 'box' | 'brush' | 'path' | 'run' | 'bend' | 'measure' | 'marquee'; pts: Pt[] } | null>(null);
  let ghost = $state.raw<{ id: string; at: Pt; from: Pt } | null>(null);
  let typing = $state.raw<{ at: Pt; text: string; id?: string } | null>(null);
  let pics = $state(0);
  const map = $derived(app.map), hex = $derived(map.kind === 'hex');

  // ---- places ----
  const toWorld = (sx: number, sy: number): Pt => [(sx - app.view.x) / app.view.k, (sy - app.view.y) / app.view.k];
  const at = (e: PointerEvent | WheelEvent | MouseEvent): Pt => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const unit = $derived(app.set.snap === 'cell' ? 1 : app.set.snap === 'half' ? 0.5 : 0);
  /** A corner on the grid. */
  const corner = (p: Pt): Pt => (unit ? [Math.round(p[0] / unit) * unit, Math.round(p[1] / unit) * unit] : p);
  /** The middle of a cell or hex, where things stand. */
  const middle = (p: Pt): Pt => {
    if (hex) { if (!unit) return p; const h = hexAt(p[0], p[1]); return hexCentre(h[0], h[1]); }
    return unit === 1 ? [Math.floor(p[0]) + 0.5, Math.floor(p[1]) + 0.5] : unit ? [Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2] : p;
  };
  const inLane = (p: Pt): Pt => (unit === 1 ? (app.set.width % 2 === 0 ? corner(p) : middle(p)) : corner(p));
  const boxFrom = (a: Pt, b: Pt): [Pt, Pt] => {
    if (!unit) return [a, b];
    const f = (n: number) => Math.floor(n / unit) * unit, lo = (i: 0 | 1) => Math.min(f(a[i]), f(b[i])), hi = (i: 0 | 1) => Math.max(f(a[i]), f(b[i])) + unit;
    return [[lo(0), lo(1)], [hi(0), hi(1)]];
  };
  const bend = (a: Pt, b: Pt, acrossFirst: boolean): Pt[] => (a[0] === b[0] || a[1] === b[1] ? [a, b] : acrossFirst ? [a, [b[0], a[1]], b] : [a, [a[0], b[1]], b]);
  const clean = (pts: Pt[]) => pts.filter((p, i) => !i || dist(p, pts[i - 1]!) > 0.01);

  // ---- finding what is under the pointer ----
  /** Ground the party has not found: nothing on it can be picked, or a stray click would give it away. */
  const walls = $derived(wallsShow(map, ['wall', 'erase'].includes(app.tool)));
  const dark = (p: Pt) => map.fog.on && !app.peek && !isSeen(map, p[0], p[1]);
  function hit(p: Pt, floors = true): Item | undefined {
    if (dark(p)) return undefined;
    const near = Math.max(0.12, (touch ? 16 : 7) / app.view.k), list = map.items.filter((i) => (walls || i.t !== 'wall') && ('pts' in i || !dark([i.x, i.y]))).reverse();
    const rank = ['key', 'text', 'door', 'symbol', 'pen', 'road', 'river', 'wall'];
    for (const t of rank) {
      const found = list.find((i) => i.t === t && ('pts' in i ? lineDistance(i.pts, p[0], p[1]) < near
        : i.t === 'door' ? dist([i.x, i.y], p) < Math.max(0.42, near)
        : (() => { const b = itemBox(i); return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]; })()));
      if (found) return found;
    }
    return floors ? list.find((i) => i.t === 'shape' && inRing(i.pts, p[0], p[1])) : undefined;
  }
  const hitToken = (p: Pt) => [...app.here].reverse().find((a) => (a.side === 'party' || !dark([a.x, a.y])) && dist([a.x, a.y], p) < Math.max(0.45, (touch ? 18 : 0) / app.view.k));
  const single = $derived(app.items.length === 1 ? app.items[0] : undefined);
  /** Handles for the one selected thing: corners and sides of a room, or the points of a line. */
  const handles = $derived.by((): Pt[] => {
    const i = single;
    if (app.tool !== 'select' || !i || !('pts' in i) || i.t === 'pen') return [];
    if (i.t === 'shape' && i.form !== 'corridor') { const [a, b, c, d] = boxOf(i.pts), mx = (a + c) / 2, my = (b + d) / 2; return [[a, b], [mx, b], [c, b], [c, my], [c, d], [mx, d], [a, d], [a, my]]; }
    return i.t === 'shape' ? (i.line ?? []) : i.pts;
  });

  // ---- pointer ----
  const pointers = new Map<number, Pt>();
  let touch = false, down: { s: Pt; w: Pt; moved: boolean } | null = null, act = '', orig: Item[] = [], handle = -1, pinch = 0, lastTap = { t: 0, p: [0, 0] as Pt }, stroke = new Set<string>();
  let bendAcross: boolean | null = null, startView: View = app.view;

  const zoomAt = (s: Pt, by: number) => {
    const v = app.view, k = Math.min(140, Math.max(3, v.k * by)), f = k / v.k;
    app.view = { k, x: s[0] - (s[0] - v.x) * f, y: s[1] - (s[1] - v.y) * f };
  };
  function onwheel(e: WheelEvent) {
    e.preventDefault();
    // A mouse wheel moves in big whole steps on one axis: zoom. A trackpad moves finely on two: pan, or zoom on pinch.
    const wheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 80 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || wheel) zoomAt(at(e), Math.exp(-(e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY) * (wheel ? 0.0016 : 0.01)));
    else app.view = { ...app.view, x: app.view.x - e.deltaX, y: app.view.y - e.deltaY };
  }
  function onpointerdown(e: PointerEvent) {
    if (typing) commitText();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    touch = e.pointerType === 'touch'; alt = e.altKey;
    const s = at(e), w = toWorld(...s);
    pointers.set(e.pointerId, s);
    if (pointers.size === 2) { // two fingers always move the map; forget what the first finger began
      if (stroke.size) { app.undo(); stroke = new Set(); } // the first finger had begun to paint
      cancel(); const [a, b] = [...pointers.values()] as [Pt, Pt]; pinch = dist(a, b); act = 'pinch'; return;
    }
    if (pointers.size > 2) return;
    down = { s, w, moved: false }; startView = app.view; hover = w;
    if (e.button === 1 || e.button === 2 || space) { act = 'pan'; panning = true; return; }
    begin(w, e);
  }
  function begin(w: Pt, e: PointerEvent) {
    const t = app.tool; act = t; bendAcross = null; stroke = new Set();
    if (t === 'select') {
      handle = handles.findIndex((h) => dist(h, w) * app.view.k < (touch ? 22 : 9));
      if (handle >= 0) { act = 'handle'; const r = single!; orig = [r, ...(r.t === 'shape' ? map.items.filter((i) => i.t === 'door' && lineDistance(r.pts, i.x, i.y, true) < 0.15) : [])]; return; }
      const a = hitToken(w);
      if (a) { act = 'token'; app.selected = []; app.actorId = a.id; ghost = { id: a.id, at: [a.x, a.y], from: [a.x, a.y] }; return; }
      const i = hit(w);
      if (e.shiftKey && !i) { act = 'marquee'; draft = { kind: 'marquee', pts: [w, w] }; return; }
      if (i) {
        if (e.shiftKey) { app.selected = app.selected.includes(i.id) ? app.selected.filter((x) => x !== i.id) : [...app.selected, i.id]; act = 'none'; return; }
        // A room is picked on the click but only moves once it is the selection, so a stray drag pans the map instead.
        const floor = i.t === 'shape', was = app.selected.includes(i.id);
        app.actorId = '';
        if (floor && !was) { act = 'pick'; orig = [i]; panning = true; return; }
        if (!was) app.selected = [i.id];
        act = 'move'; orig = carried(app.items); crowd = app.here.filter((a) => orig.some((r) => r.t === 'shape' && !r.cut && r.form !== 'corridor' && inRing(r.pts, a.x, a.y))).map((a) => ({ id: a.id, x: a.x, y: a.y })); return;
      }
      const im = map.image;
      if (im && !im.locked && w[0] > im.x && w[0] < im.x + im.w && w[1] > im.y && w[1] < im.y + im.h) { act = 'image'; imageFrom = [im.x, im.y]; return; }
      act = 'pan'; panning = true; return;
    }
    if (t === 'room' && app.set.sides >= 0) draft = { kind: 'box', pts: [w, w] };
    else if (t === 'erase' && !hex) { if (app.set.eraseBrush) draft = { kind: 'brush', pts: [w] }; else draft = { kind: 'box', pts: [w, w] }; }
    else if (t === 'cave' || t === 'pen') draft = { kind: 'brush', pts: [w] };
    else if (t === 'terrain' || t === 'fog' || (t === 'erase' && hex)) paintAt(w);
    else if (t === 'measure') { if (draft?.kind === 'measure' && draft.pts.length > 1) draft = { kind: 'measure', pts: [...draft.pts, middle(w)] }; else draft = { kind: 'measure', pts: [middle(w), middle(w)] }; }
  }
  let imageFrom: Pt = [0, 0], crowd: { id: string; x: number; y: number }[] = [];
  /** What moves with the selection: a room takes along what stands in it and the doors in its walls. */
  function carried(sel: Item[]): Item[] {
    const rooms = sel.filter((i): i is Shape => i.t === 'shape' && !i.cut && i.form !== 'corridor');
    const more = map.items.filter((i) => !sel.includes(i) && !('pts' in i) && rooms.some((r) => inRing(r.pts, i.x, i.y) || (i.t === 'door' && lineDistance(r.pts, i.x, i.y, true) < 0.15)));
    // Rock dug out of it, walls and drawings that lie wholly inside.
    const lines = map.items.filter((i) => !sel.includes(i) && 'pts' in i && (i.t !== 'shape' || i.cut) && rooms.some((r) => i.pts.every((p) => inRing(r.pts, p[0], p[1]) || lineDistance(r.pts, p[0], p[1], true) < 0.02)));
    return [...sel, ...more, ...lines];
  }
  function onpointermove(e: PointerEvent) {
    const s = at(e), w = toWorld(...s); alt = e.altKey;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, s);
    if (act === 'pinch' && pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [Pt, Pt], mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = dist(a, b);
      if (down) app.view = { ...app.view, x: app.view.x + mid[0] - down.s[0], y: app.view.y + mid[1] - down.s[1] };
      down = { s: mid, w, moved: true }; zoomAt(mid, d / (pinch || d)); pinch = d; return;
    }
    hover = e.pointerType === 'touch' && !down ? null : w;
    if (!down) { if (draft?.kind === 'measure') return; return; }
    if (!down.moved && dist(s, down.s) < (touch ? 8 : 4)) return;
    down.moved = true;
    if (act === 'pan' || act === 'pick') { app.view = { ...startView, x: startView.x + s[0] - down.s[0], y: startView.y + s[1] - down.s[1] }; return; }
    if (act === 'token' && ghost) { ghost = { ...ghost, at: e.altKey ? w : middle(w) }; return; }
    if (act === 'move') { drag(w); return; }
    if (act === 'handle') { pull(w); return; }
    if (act === 'image') { const f = imageFrom, d0 = down.w; app.editMap((m) => { m.image!.x = f[0] + w[0] - d0[0]; m.image!.y = f[1] + w[1] - d0[1]; }, 'image'); return; }
    if (act === 'terrain' || act === 'fog' || (act === 'erase' && hex)) { paintAt(w); return; }
    if (act === 'wall' || act === 'road' || act === 'river') {
      if (draft?.kind === 'run') return;
      if (act === 'wall') { draft = { kind: 'path', pts: [corner(down.w), corner(w)] }; return; }
      const next = middle(w), pts = draft?.kind === 'path' ? draft.pts : [middle(down.w)];
      if (dist(pts[pts.length - 1]!, next) > 0.1) draft = { kind: 'path', pts: pts.length > 1 && dist(pts[pts.length - 2]!, next) < 0.1 ? pts.slice(0, -1) : [...pts, next] };
      return;
    }
    if (act === 'corridor') {
      const a = inLane(down.w), b = inLane(w);
      if (bendAcross === null && dist(a, b) >= 1) bendAcross = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
      if (draft?.kind !== 'run') draft = { kind: 'bend', pts: bend(a, b, bendAcross ?? true) };
      return;
    }
    if (!draft) return;
    if (draft.kind === 'box' || draft.kind === 'marquee') draft = { ...draft, pts: [draft.pts[0]!, w] };
    else if (draft.kind === 'brush') { if (dist(draft.pts[draft.pts.length - 1]!, w) > (app.tool === 'pen' ? 0.12 : 0.35)) draft = { ...draft, pts: [...draft.pts, w] }; }
    else if (draft.kind === 'measure') draft = { ...draft, pts: [...draft.pts.slice(0, -1), middle(w)] };
  }
  function onpointerup(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (act === 'pinch') { if (!pointers.size) { act = ''; down = null; } else down = null; return; }
    if (!down) return;
    const w = toWorld(...at(e)), { moved, w: from } = down, now = performance.now();
    const twice = !moved && now - lastTap.t < 380 && dist(at(e), lastTap.p) < 14;
    lastTap = moved || twice ? { t: 0, p: [0, 0] } : { t: now, p: at(e) };
    const was = act; act = ''; down = null; panning = false;
    if (was === 'pan') { if (!moved && app.tool === 'select') { app.selected = []; app.actorId = ''; } return; }
    if (was === 'pick') { if (!moved) app.selected = [orig[0]!.id]; return; }
    if (was === 'token' && ghost) { const g = ghost; ghost = null; if (moved) app.walk(g.id, g.at); else if (twice) app.show('party'); return; }
    if (was === 'move' || was === 'handle' || was === 'image') { app.endGroup(); if (twice && single) openItem(single); return; }
    if (was === 'marquee' && draft) {
      const b = boxOf(draft.pts); draft = null;
      app.selected = map.items.filter((i) => { if (!walls && i.t === 'wall') return false; const q = itemBox(i); return q[0] >= b[0] && q[1] >= b[1] && q[2] <= b[2] && q[3] <= b[3]; }).map((i) => i.id); return;
    }
    finish(was, w, from, moved, twice, e.altKey);
  }

  function finish(tool: string, w: Pt, from: Pt, moved: boolean, twice: boolean, cut: boolean) {
    const d = draft;
    const shape = (s: Omit<Shape, 'id' | 't'>) => {
      const it: Shape = { id: uid(), t: 'shape', ...s, ...(cut || tool === 'erase' ? { cut: true } : {}) };
      const more: Item[] = [];
      if (!it.cut && app.set.autoKey && it.form !== 'corridor') { const b = boxOf(it.pts), c = middle([(b[0] + b[2]) / 2 - 0.01, (b[1] + b[3]) / 2 - 0.01]); more.push({ id: uid(), t: 'key', n: nextKey(map), name: '', note: '', x: c[0], y: c[1] }); }
      if (!it.cut && it.form === 'corridor' && app.set.autoDoors) more.push(...doorsAlong(it.line!, it.w!, map.items).map((x) => ({ ...x, id: uid() })));
      app.add(it, ...more);
    };
    if (tool === 'room' && app.set.sides >= 0 && d) {
      draft = null; const [a, b] = boxFrom(d.pts[0]!, d.pts[1]!);
      if (b[0] - a[0] > 0.1 && b[1] - a[1] > 0.1) shape(app.set.sides ? { form: app.set.sides === 1 ? 'round' : 'poly', pts: round(a, b, app.set.sides) } : { form: 'rect', pts: rect(a, b) });
    } else if (tool === 'erase' && !hex && d) {
      draft = null;
      if (!moved) { const t = hitToken(w), i = hit(w); if (t) app.edit((x) => { delete x.actors.find((a) => a.id === t.id)!.mapId; }); else if (i) take([i]); }
      else if (d.kind === 'brush') shape({ form: 'cave', pts: roughen(band(d.pts, app.set.brush, true)) });
      else { const [a, b] = boxFrom(d.pts[0]!, d.pts[1]!); shape({ form: 'rect', pts: rect(a, b) }); }
    } else if (tool === 'cave' && d) { draft = null; shape({ form: 'cave', pts: roughen(band(d.pts, app.set.brush, true)) }); }
    else if (tool === 'pen' && d) { draft = null; if (d.pts.length > 1) app.add({ id: uid(), t: 'pen', pts: d.pts }); }
    else if (tool === 'corridor' && d?.kind === 'bend') { draft = null; const line = clean(d.pts); shape({ form: 'corridor', line, w: app.set.width, pts: band(line, app.set.width) }); }
    else if (d?.kind === 'path') { draft = null; const pts = clean(d.pts); if (pts.length > 1) app.add({ id: uid(), t: tool as 'wall', pts }); }
    else if (tool === 'corridor' || tool === 'wall' || tool === 'road' || tool === 'river' || (tool === 'room' && app.set.sides < 0)) {
      const p = tool === 'corridor' ? inLane(w) : tool === 'road' || tool === 'river' ? middle(w) : corner(w);
      if (d?.kind !== 'run') { draft = { kind: 'run', pts: [p] }; return; }
      const closes = tool === 'room' && d.pts.length > 2 && dist(p, d.pts[0]!) < 0.01;
      if (twice || closes) finishRun(cut); else draft = { kind: 'run', pts: [...d.pts, p] };
    } else if (tool === 'door') { const { ok, ...s } = doorSpot(map, w[0], w[1]); if (!ok) { app.say('A door needs a wall or a passage. Point nearer to one.'); return; } const old = map.items.find((i) => i.t === 'door' && dist([i.x, i.y], [s.x, s.y]) < 0.3);
      if (old) app.editMap((m) => { const o = m.items.find((i) => i.id === old.id); if (o?.t === 'door') o.kind = app.set.door; }); else app.add({ id: uid(), t: 'door', ...s, kind: app.set.door, w: 1 });
    } else if (tool === 'symbol') { const p = middle(w); app.add({ id: uid(), t: 'symbol', kind: app.set.symbol, x: p[0], y: p[1], a: app.set.symbolAngle, s: 1 }); }
    else if (tool === 'site') { const k = hexKey(hexAt(w[0], w[1])); app.editMap((m) => { const h = (m.hexes[k] ??= {}); if (h.c === app.set.site) delete h.c; else h.c = app.set.site; if (!h.c && !h.t) delete m.hexes[k]; }); }
    else if (tool === 'key') {
      const old = hit(w, false);
      if (old?.t === 'key') { app.selected = [old.id]; openItem(old); return; }
      const h = hexCentre(...hexAt(w[0], w[1])), p: Pt = hex ? [h[0], h[1] + 0.58] : middle(w), id = uid(), n = nextKey(map);
      app.add({ id, t: 'key', n, name: '', note: '', x: p[0], y: p[1] }); app.selected = [id];
      const write = () => { app.show('keys'); app.focusKey = id; };
      if (innerWidth >= 720) write(); else app.say(`Key ${n} is on the map.`, { label: 'Write notes', run: write });
    } else if (tool === 'text') typing = { at: unit ? middle(w) : w, text: '' };
    else if (tool === 'fog' && !moved) revealRoom(from, cut);
    else if (tool === 'measure' && d && !moved && d.pts.length === 2 && dist(d.pts[0]!, d.pts[1]!) < 0.01) draft = null;
    app.endGroup();
  }
  /** Ends a click-by-click line. The last point is where the double-click landed, already in the list. */
  export function finishRun(cut = false) {
    if (draft?.kind !== 'run') return;
    const pts = clean(draft.pts), t = app.tool; draft = null;
    if (t === 'room' && pts.length > 2) app.add({ id: uid(), t: 'shape', form: 'poly', pts, ...(cut ? { cut: true } : {}) });
    else if (pts.length < 2) return;
    else if (t === 'corridor') { const w = app.set.width; app.add({ id: uid(), t: 'shape', form: 'corridor', line: pts, w, pts: band(pts, w), ...(cut ? { cut: true } : {}) }, ...(app.set.autoDoors && !cut ? doorsAlong(pts, w, map.items).map((x) => ({ ...x, id: uid() })) : [])); }
    else if (t === 'wall') app.add({ id: uid(), t: 'wall', pts });
    else if (t === 'road' || t === 'river') app.add({ id: uid(), t, pts });
  }
  function cancel() { draft = null; ghost = null; act = ''; down = null; panning = false; app.endGroup(); }

  function drag(w: Pt) {
    const from = down!.w, one = orig.length === 1 ? orig[0]! : undefined;
    let dx = w[0] - from[0], dy = w[1] - from[1];
    if (one?.t === 'door') { const { ok, ...s } = doorSpot({ ...map, items: map.items.filter((i) => i.id !== one.id) }, w[0], w[1]); if (ok) app.editMap((m) => { const i = m.items.find((x) => x.id === one.id); if (i?.t === 'door') Object.assign(i, s); }, 'move'); return; }
    if (one && !('pts' in one)) { const p = alt ? w : middle([one.x + dx, one.y + dy]); dx = p[0] - one.x; dy = p[1] - one.y; }
    else if (unit && !alt) { dx = Math.round(dx / unit) * unit; dy = Math.round(dy / unit) * unit; }
    app.edit((d) => {
      const m = d.maps.find((x) => x.id === d.mapId)!;
      for (const o of orig) { const n = m.items.findIndex((x) => x.id === o.id); if (n < 0) continue; const c = structuredClone(o); moveItem(c, dx, dy); m.items[n] = c; }
      for (const p of crowd) { const a = d.actors.find((x) => x.id === p.id); if (a) { a.x = p.x + dx; a.y = p.y + dy; } }
    }, 'move');
  }
  function pull(w: Pt) {
    const o = structuredClone(orig[0]!);
    if (!('pts' in o)) return;
    if (o.t === 'shape' && o.form !== 'corridor') {
      const b = boxOf(o.pts), n: Box = [...b], p = corner(w), h = handle;
      if (h === 0 || h === 6 || h === 7) n[0] = Math.min(p[0], b[2] - 0.5); if (h === 2 || h === 3 || h === 4) n[2] = Math.max(p[0], b[0] + 0.5);
      if (h <= 2) n[1] = Math.min(p[1], b[3] - 0.5); if (h >= 4 && h <= 6) n[3] = Math.max(p[1], b[1] + 0.5);
      const sx = (n[2] - n[0]) / (b[2] - b[0]), sy = (n[3] - n[1]) / (b[3] - b[1]);
      const to = ([x, y]: Pt): Pt => [n[0] + (x - b[0]) * sx, n[1] + (y - b[1]) * sy];
      o.pts = o.pts.map(to);
      // Doors in the wall go with it, to the middle of the square they end up beside.
      const snap = (v: number) => (unit ? Math.floor(v) + 0.5 : v);
      const doors = new Map(orig.slice(1).map((d0) => { const d = d0 as { id: string; x: number; y: number; a: number }, p = to([d.x, d.y]), flat = Math.abs(d.a % 180) < 1, up = Math.abs(Math.abs(d.a % 180) - 90) < 1; return [d.id, [up ? p[0] : snap(p[0]), flat ? p[1] : snap(p[1])] as Pt]; }));
      app.editMap((m) => { for (const i of m.items) { const p = doors.get(i.id); if (p && i.t === 'door') [i.x, i.y] = p; } }, 'pull');
    } else if (o.t === 'shape') { o.line![handle] = inLane(w); o.pts = band(o.line!, o.w!); }
    else o.pts[handle] = o.t === 'wall' ? corner(w) : middle(w);
    app.editMap((m) => { const n = m.items.findIndex((x) => x.id === o.id); if (n >= 0) m.items[n] = o; }, 'pull');
  }
  function paintAt(w: Pt) {
    const t = app.tool, size = t === 'fog' || hex ? app.set.brush : 1, hide = alt;
    if (hex) {
      const h = hexAt(w[0], w[1]), n = Math.max(0, Math.round(size) - 1), list = (t === 'terrain' || t === 'fog' ? hexesWithin(h, n) : [h]).map(hexKey).filter((k) => !stroke.has(k));
      if (!list.length) return; list.forEach((k) => stroke.add(k));
      app.editMap((m) => { for (const k of list) {
        if (t === 'fog') { if (hide) delete m.fog.seen[k]; else m.fog.seen[k] = 1; }
        else if (t === 'terrain') { (m.hexes[k] ??= {}).t = app.set.terrain; if (m.fog.on) m.fog.seen[k] = 1; }
        else { const line = m.items.filter((i) => (i.t === 'road' || i.t === 'river' || i.t === 'pen') && lineDistance(i.pts as Pt[], w[0], w[1]) < 0.25 || (i.t === 'key' || i.t === 'text') && dist([i.x, i.y], w) < 0.5); if (line.length) m.items = m.items.filter((i) => !line.includes(i)); else delete m.hexes[k]; }
      } }, 'paint');
      return;
    }
    if (t !== 'fog' || !down?.moved) return;
    const r = size / 2, cells: string[] = [];
    for (let x = Math.floor(w[0] - r); x <= w[0] + r; x++) for (let y = Math.floor(w[1] - r); y <= w[1] + r; y++) if (Math.hypot(x + .5 - w[0], y + .5 - w[1]) <= r + .3) cells.push(`${x},${y}`);
    app.editMap((m) => { for (const k of cells) if (hide) delete m.fog.seen[k]; else m.fog.seen[k] = 1; }, 'paint');
  }
  function revealRoom(p: Pt, hide: boolean) {
    if (hex) return;
    const s = hit(p) as Item | undefined, room = s?.t === 'shape' ? s : [...map.items].reverse().find((i): i is Shape => i.t === 'shape' && !i.cut && inRing(i.pts, p[0], p[1]));
    if (!room) return;
    const [x0, y0, x1, y1] = boxOf(room.pts);
    app.editMap((m) => { for (let x = Math.floor(x0); x < x1; x++) for (let y = Math.floor(y0); y < y1; y++) if (inRing(room.pts, x + .5, y + .5)) { if (hide) delete m.fog.seen[`${x},${y}`]; else m.fog.seen[`${x},${y}`] = 1; } });
  }
  /** Double-click: a door opens or shuts, a key opens its notes, words can be retyped. */
  export function openItem(i: Item) {
    if (i.t === 'door') toggleDoor(i.id);
    else if (i.t === 'key') { app.show('keys'); app.focusKey = i.id; }
    else if (i.t === 'text') typing = { at: [i.x, i.y], text: i.text, id: i.id };
  }
  export function toggleDoor(id: string) {
    app.editMap((m) => { const d = m.items.find((x) => x.id === id); if (d?.t === 'door') d.open = !d.open; }, 'open');
    if (map.fog.on) app.editMap((m) => { for (const a of app.here) if (a.side === 'party') for (const s of seenFrom(app.map, [a.x, a.y], app.map.fog.radius)) m.fog.seen[s] = 1; }, 'open');
    app.endGroup();
  }
  function commitText() {
    const t = typing; typing = null;
    if (!t) return;
    const text = t.text.trim();
    if (t.id) app.editMap((m) => { const i = m.items.find((x) => x.id === t.id); if (!text) m.items = m.items.filter((x) => x.id !== t.id); else if (i?.t === 'text') i.text = text; });
    else if (text) app.add({ id: uid(), t: 'text', x: t.at[0], y: t.at[1], text, size: 0.6 });
  }
  $effect(() => { if (typing && input) input.focus(); });

  // ---- keys the canvas owns ----
  const STEP: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  /** Returns true when the key was used. */
  export function key(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') {
      if (act === 'move' || act === 'handle') { const did = down?.moved; cancel(); if (did) app.undo(); return true; }
      if (draft || ghost) { cancel(); return true; }
      if (app.selected.length || app.actorId) { app.selected = []; app.actorId = ''; return true; }
      if (app.tool !== 'select') { app.pick('select'); return true; }
      return false;
    }
    if (e.key === 'Enter' && draft?.kind === 'run') { finishRun(e.altKey); return true; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && app.selected.length) { remove(); return true; }
    if (e.key === '[' || e.key === ']') { turn(e.key === ']' ? 1 : -1); return true; }
    const step = STEP[e.key];
    if (step && !e.ctrlKey && !e.metaKey) {
      const a = app.here.find((x) => x.id === app.actorId);
      if (a) {
        const h = hex ? hexAt(a.x, a.y) : null, go: Pt = h ? hexCentre(h[0] + step[0], h[1] + (step[0] ? 0 : step[1])) : [a.x + step[0], a.y + step[1]];
        const met = stepTo(map, [a.x, a.y], go);
        if (met === 'wall') return true;
        if (met !== 'free') { // a shut door: an ordinary one opens, the rest say what they are
          const open = () => toggleDoor(met.id);
          if (met.kind === 'door' || met.kind === 'double') open(); else if (met.kind !== 'secret') app.say(`${doorKind(met.kind).label === 'Window' ? 'A window' : `${doorKind(met.kind).label} door`} in the way.`.replace('Portcullis door', 'A portcullis'), { label: 'Open it', run: open });
          return true;
        }
        app.walk(a.id, go, true); keepInView(go);
      } else if (app.selected.length) { const ids = carried(app.items).map((i) => i.id), u = unit || 0.1; app.editMap((m) => { for (const i of m.items) if (ids.includes(i.id)) moveItem(i as Item, step[0] * u, step[1] * u); }, `nudge-${ids.join()}`); }
      else app.view = { ...app.view, x: app.view.x - step[0] * 60, y: app.view.y - step[1] * 60 };
      return true;
    }
    return false;
  }
  /** Removes things. What stood in a room goes with it, unless there is still floor under it. */
  function take(gone: Item[]) {
    const first = gone.map((i) => i.id), left = map.items.filter((i) => !first.includes(i.id)), rings = groundOf({ ...map, items: left }), ids = new Set(first);
    for (const i of carried(gone)) if (!ids.has(i.id) && 'x' in i && !(i.t === 'door' ? rings.some((r) => lineDistance(r, i.x, i.y, true) < 0.15) || inFloor(rings, i.x, i.y) : inFloor(rings, i.x, i.y))) ids.add(i.id);
    app.selected = app.selected.filter((id) => !ids.has(id));
    app.editMap((m) => { m.items = m.items.filter((i) => !ids.has(i.id)); });
    const room = gone.find((i) => i.t === 'shape');
    if (room) app.say(`${gone.length > 1 ? 'Rooms and all' : room.t === 'shape' && room.form === 'cave' ? 'Cave' : room.t === 'shape' && room.form === 'corridor' ? 'Corridor' : 'Room'} removed.`, { label: 'Undo', run: () => app.undo() });
  }
  export function remove() { take(app.items); }
  export function duplicate() {
    // Beside the original, clear of it.
    const wide = app.items.filter((i) => 'pts' in i).map(itemBox), side = wide.length ? Math.ceil(Math.max(...wide.map((b) => b[2])) - Math.min(...wide.map((b) => b[0]))) + 1 : 1;
    let keys = 0;
    const copies = app.items.map((i) => { const c = structuredClone(i); c.id = uid(); moveItem(c, side, 'pts' in c ? 0 : 1); if (c.t === 'key') c.n = String(+nextKey(map) + keys++); return c; });
    app.add(...copies); app.selected = copies.map((c) => c.id);
  }
  /** A quarter turn on the grid, an eighth off it. */
  export function turn(way: number) {
    const by = Math.sign(way) * (unit === 1 ? 90 : 45);
    if (app.tool === 'symbol') { app.set.symbolAngle = (app.set.symbolAngle + by + 360) % 360; return; }
    const ids = app.selected;
    app.editMap((m) => { for (const i of m.items) if (ids.includes(i.id) && (i.t === 'symbol' || i.t === 'door')) i.a = (i.a + (i.t === 'door' ? Math.sign(by) * 90 : by) + 360) % 360; });
  }
  const keepInView = (p: Pt) => { const v = app.view, x = p[0] * v.k + v.x, y = p[1] * v.k + v.y, m = 90; if (x < m || y < m + 40 || x > app.size.w - m || y > app.size.h - m) app.lookAt(p[0], p[1]); };

  // ---- drawing ----
  const imgs = new Map<string, HTMLImageElement>();
  const image = (src: string) => { let i = imgs.get(src); if (!i) { i = new Image(); i.onload = () => { pics++; }; i.src = src; imgs.set(src, i); } return i.complete && i.naturalWidth ? i : null; };
  const turnIds = $derived.by(() => {
    const f = app.doc.fight; if (!f || app.throwing) return [];
    if (f.mode === 'side') { const s = f.turn === 0 ? f.first : f.first === 'party' ? 'foe' : 'party'; return app.here.filter((a) => a.side === s && !a.down).map((a) => a.id); }
    return f.who ? [f.who] : [];
  });
  let frame = 0;
  $effect(() => {
    const o = { look: app.look, w: app.size.w, h: app.size.h, view: app.view, grid: app.set.grid, walls, selected: app.selected, actorId: app.actorId, turnIds,
      tokens: ghost ? app.here.map((a) => (a.id === ghost!.id ? { ...a, x: ghost!.at[0], y: ghost!.at[1] } : a)) : app.here, fog: app.peek ? 0.55 : 1, images: image, onImage: () => { pics++; } };
    const state = { map, draft, hover, alt, ghost, handles, tool: app.tool, set: { ...app.set }, pics, touching: touch };
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const c = canvas?.getContext('2d'); if (!c || !o.w) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(o.w * dpr) || canvas.height !== Math.round(o.h * dpr)) { canvas.width = Math.round(o.w * dpr); canvas.height = Math.round(o.h * dpr); }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(c, state.map, o);
      c.setTransform(dpr * o.view.k, 0, 0, dpr * o.view.k, dpr * o.view.x, dpr * o.view.y);
      overlay(c, state, o.look.map);
      c.setTransform(1, 0, 0, 1, 0, 0);
    });
  });
  function overlay(c: CanvasRenderingContext2D, s: any, col: { select: string; wall: string; floor: string; rock: string }) {
    const px = 1 / app.view.k, line = (pts: Pt[], close = false) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); if (close) c.closePath(); };
    const cut = s.alt || s.tool === 'erase', tint = (pts: Pt[]) => { line(pts, true); c.globalAlpha = .35; c.fillStyle = cut ? col.wall : col.select; c.fill(); c.globalAlpha = 1; c.setLineDash(cut ? [6 * px, 4 * px] : []); c.stroke(); c.setLineDash([]); };
    c.strokeStyle = col.select; c.lineWidth = 2 * px; c.lineJoin = 'round'; c.lineCap = 'round';
    for (const h of s.handles as Pt[]) { c.beginPath(); c.rect(h[0] - 4 * px, h[1] - 4 * px, 8 * px, 8 * px); c.fillStyle = '#ffffff'; c.fill(); c.stroke(); }
    const d = s.draft as typeof draft, hv = s.hover as Pt | null;
    if (d?.kind === 'box') { const [a, b] = boxFrom(d.pts[0]!, d.pts[1]!); tint(s.tool === 'room' && s.set.sides ? round(a, b, s.set.sides) : rect(a, b)); chip(c, [b[0], b[1]], size(b[0] - a[0], b[1] - a[1]), px); }
    else if (d?.kind === 'marquee') { c.setLineDash([5 * px, 4 * px]); line(rect(d.pts[0]!, d.pts[1]!), true); c.stroke(); c.setLineDash([]); }
    else if (d?.kind === 'brush') { if (s.tool === 'pen') { line(d.pts); c.stroke(); } else tint(band(d.pts, s.set.brush, true)); }
    else if (d?.kind === 'bend') { const p = clean(d.pts); tint(band(p, s.set.width)); chip(c, p[p.length - 1]!, length(p), px); }
    else if (d?.kind === 'path') { line(d.pts); c.lineWidth = 4 * px; c.stroke(); chip(c, d.pts[d.pts.length - 1]!, length(d.pts), px); }
    else if (d?.kind === 'run') {
      const end = hv && (s.tool === 'corridor' ? inLane(hv) : s.tool === 'road' || s.tool === 'river' ? middle(hv) : corner(hv)), pts = end ? clean([...d.pts, end]) : d.pts;
      if (s.tool === 'corridor') tint(band(pts, s.set.width)); else { line(pts); c.stroke(); }
      for (const p of d.pts) { c.beginPath(); c.arc(p[0], p[1], 4 * px, 0, 7); c.fillStyle = col.select; c.fill(); }
      if (end && pts.length > 1) chip(c, end, length(pts), px);
    } else if (d?.kind === 'measure') { line(d.pts); c.lineWidth = 3 * px; c.stroke(); for (const p of d.pts) { c.beginPath(); c.arc(p[0], p[1], 4 * px, 0, 7); c.fillStyle = col.select; c.fill(); } chip(c, d.pts[d.pts.length - 1]!, length(d.pts), px); }
    if (s.ghost && dist(s.ghost.at, s.ghost.from) > .1) { c.setLineDash([6 * px, 5 * px]); line([s.ghost.from, s.ghost.at]); c.stroke(); c.setLineDash([]); chip(c, s.ghost.at, length([s.ghost.from, s.ghost.at]), px); }
    if (!hv || down || d || s.touching) return;
    // What a click would do, shown before it is made.
    if (s.tool === 'door') { const q = doorSpot(s.map, hv[0], hv[1]); if (!q.ok) return; c.save(); c.globalAlpha = .75; c.translate(q.x, q.y); c.rotate((q.a * Math.PI) / 180); drawDoor(c, { kind: s.set.door, w: 1, a: q.a }, col.select, col.floor); c.restore(); }
    else if (s.tool === 'symbol') { const q = middle(hv); c.save(); c.translate(...q); c.rotate((s.set.symbolAngle * Math.PI) / 180); const art = picture(s.set.symbol, col.wall, col.floor, () => pics++); if (art) { c.globalAlpha = .7; c.drawImage(art, -.5, -.5, 1, 1); c.globalAlpha = 1; } c.strokeRect(-.5, -.5, 1, 1); c.restore(); }
    else if (s.tool === 'erase' && s.map.kind === 'square' && !s.set.eraseBrush) { const i = hitToken(hv) ? undefined : hit(hv); if (i) { if (i.t === 'shape') tint(i.pts); else if ('pts' in i) { c.lineWidth = 4 * px; line(i.pts as Pt[]); c.stroke(); } else { const b = itemBox(i); c.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); } } }
    else if (s.tool === 'room' && s.set.sides >= 0) { const [a, b] = boxFrom(hv, hv); if (unit) { line(rect(a, b), true); c.stroke(); } }
    else if (s.tool === 'corridor') { line(band([inLane(hv)], s.set.width), true); c.stroke(); }
    else if (s.tool === 'wall' || s.tool === 'room') { const q = corner(hv); c.beginPath(); c.arc(q[0], q[1], 4 * px, 0, 7); c.fillStyle = col.select; c.fill(); }
    else if ((s.tool === 'cave' || (s.tool === 'erase' && s.set.eraseBrush) || s.tool === 'fog') && s.map.kind === 'square') { c.beginPath(); c.arc(hv[0], hv[1], s.set.brush / 2, 0, 7); c.stroke(); }
    else if (s.map.kind === 'hex' && ['terrain', 'site', 'key', 'fog', 'erase', 'road', 'river'].includes(s.tool)) { const h = hexAt(hv[0], hv[1]); for (const q of s.tool === 'terrain' || s.tool === 'fog' ? hexesWithin(h, Math.max(0, Math.round(s.set.brush) - 1)) : [h]) { line(hexCorners(q[0], q[1]), true); c.stroke(); } }
    else if (s.tool === 'key') { const q = middle(hv); c.strokeRect(q[0] - .32, q[1] - .32, .64, .64); }
  }
  const num = (n: number) => String(Math.round(n * 10) / 10);
  const size = (w: number, h: number) => `${num(w)} × ${num(h)}  (${num(w * map.scale.per)} × ${num(h * map.scale.per)} ${map.scale.unit})`;
  /** Squares count a diagonal as one, as the ruler in the reference does. */
  function length(pts: Pt[]) {
    let n = 0;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]!, b = pts[i]!; n += hex ? hexDistance(hexAt(...a), hexAt(...b)) : Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); }
    return `${num(n)} ${hex ? (n === 1 ? 'hex' : 'hexes') : 'sq'}, ${num(n * map.scale.per)} ${map.scale.unit}`;
  }
  function chip(c: CanvasRenderingContext2D, p: Pt, text: string, px: number) {
    c.save(); c.translate(p[0] + 12 * px, p[1] + 12 * px); c.scale(px, px); c.font = `500 13px ${app.look.font}`; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillStyle = '#16232ee8'; c.beginPath(); c.roundRect(0, 0, c.measureText(text).width + 14, 24, 5); c.fill(); c.fillStyle = '#fff'; c.fillText(text, 7, 13); c.restore();
  }

  onMount(() => {
    const see = new ResizeObserver(() => { const first = !app.size.w || app.size.w === 800, old = app.size; app.size = { w: host.clientWidth, h: host.clientHeight }; if (first) app.fit(); else app.view = { ...app.view, x: app.view.x + (app.size.w - old.w) / 2, y: app.view.y }; });
    see.observe(host);
    app.fit = () => {
      const m = app.map, b = (m.fog.on && !app.peek && seenBox(m)) || mapBox(m, app.here.map((a) => [a.x, a.y] as Pt)), { w, h } = app.size, left = w > 720 ? 76 : 16, top = 68, bottom = w > 720 ? 92 : 24;
      if (!b) { app.view = { k: 36, x: Math.round(w / 2 - (hex ? 0 : 36 * 5)), y: Math.round(h / 2 - (hex ? 0 : 36 * 5)) }; return; }
      const k = Math.min(56, Math.max(m.image?.ground ? 3 : 8, Math.min((w - left - 28) / (b[2] - b[0] + 2), (h - top - bottom) / (b[3] - b[1] + 2))));
      app.view = { k, x: left + (w - left - 28 - (b[2] + b[0]) * k) / 2 + 14, y: top + (h - top - bottom - (b[3] + b[1]) * k) / 2 };
    };
    app.lookAt = (x, y) => {
      // Already in plain sight: leave the map where it is.
      const { w, h } = app.size, px = x * app.view.k + app.view.x, py = y * app.view.k + app.view.y;
      if (px > 110 && px < w - 60 && py > 90 && py < h - 110) return;
      app.view = { ...app.view, x: app.size.w / 2 - x * app.view.k, y: app.size.h / 2 - y * app.view.k }; };
    return () => see.disconnect();
  });
  // The map is drawn again once its type has loaded.
  $effect(() => { void document.fonts.load(`600 16px ${app.look.font}`).then(() => pics++); });
  // Leaving a tool drops what it had half drawn.
  $effect(() => { void app.tool; void app.doc.mapId; draft = null; });
  $effect(() => { void app.doc.mapId; typing = null; });
  const cursor = $derived(panning ? 'grabbing' : space ? 'grab' : app.tool === 'select' ? 'default' : app.tool === 'text' ? 'text' : 'crosshair');
  export const zoom = (by: number) => zoomAt([app.size.w / 2, app.size.h / 2], by);
  export const running = () => draft?.kind === 'run';
  let alive = $derived(draft?.kind === 'run');
</script>

<svelte:window onkeydown={(e) => { if (e.key === ' ' && document.activeElement === canvas) { space = true; e.preventDefault(); } if (e.key === 'Alt') alt = true; }} onkeyup={(e) => { if (e.key === ' ') space = false; if (e.key === 'Alt') alt = false; }} onblur={() => { space = false; alt = false; }} />
<div class="host" bind:this={host}>
  <canvas bind:this={canvas} tabindex="0" style:cursor data-testid="map"
    aria-label="Map: {map.name}. Arrow keys move the picked character, or the map."
    {onpointerdown} {onpointermove} {onpointerup} onpointercancel={() => { pointers.clear(); cancel(); }} onpointerleave={() => { hover = null; }}
    {onwheel} oncontextmenu={(e) => e.preventDefault()}></canvas>
  {#if typing}
    <input class="typing" bind:this={input} bind:value={typing.text} placeholder="Type, then Enter" aria-label="Text on the map"
      style:left="{typing.at[0] * app.view.k + app.view.x}px" style:top="{typing.at[1] * app.view.k + app.view.y}px"
      onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { commitText(); canvas.focus(); } if (e.key === 'Escape') { typing = null; canvas.focus(); } }} />
  {/if}
  {#if alive}<button class="btn main done" onclick={() => finishRun()}>Finish</button>{/if}
</div>

<style>
  .host { position: absolute; inset: 0; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; outline: none; }
  canvas:focus-visible { box-shadow: inset 0 0 0 2px var(--focus); }
  .typing { position: absolute; transform: translate(-50%, -50%); width: 14rem; text-align: center; box-shadow: var(--lift); }
  .done { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); }
</style>
