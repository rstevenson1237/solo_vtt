<script module lang="ts">
  // One drawing style: 24 by 24, 1.7 stroke, round ends.
  const I: Record<string, string> = {
    select: 'M5 3l14 8-6 2-3 6z', room: 'M4 6h16v12H4z', round: 'M12 4a8 8 0 100 16 8 8 0 000-16z', hexagon: 'M8 4.5h8l4.5 7.5L16 19.5H8L3.5 12z', octagon: 'M8.5 4h7L20 8.5v7L15.5 20h-7L4 15.5v-7z',
    points: 'M5 18L4 8l7-4 9 5-4 10z', corridor: 'M4 5h5v9h11M4 5v14h16v-5M9 5H4', cave: 'M5 14c-2-4 1-8 5-8 2-2 6-1 7 2 3 1 4 5 2 7 0 3-4 4-6 3-3 2-7 0-8-4z',
    wall: 'M4 19V6h9v7h7', erase: 'M9 19l-5-5L14 4l6 6-9 9zM8.5 9.5l6 6M9 19h11', door: 'M3 18h4M17 18h4M7 20V5h10v15M14 12.5v.5', symbol: 'M6 20h12M8 20l1-6M16 20l-1-6M7 14h10M8 14c0-6 8-6 8 0M12 9.5V5M10 5h4',
    key: 'M4 4h16v16H4zM10 9l2.5-1.5V17', text: 'M5 6V4h14v2M12 4v16M9 20h6', pen: 'M4 20l1-5L16 4l4 4L9 19z', measure: 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2',
    fog: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 100 8 4 4 0 000-8z',
    terrain: 'M2 19l6-10 4 6 3-4 7 8zM17 4.5v.01M17 3a2 2 0 100 4 2 2 0 000-4z', road: 'M8 20c0-6 8-5 8-10 0-3-3-3-3-6M4 20c0-8 8-7 8-10', river: 'M3 8c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0', site: 'M4 20V9l2 2V8l2 2V6h8v4l2-2v3l2-2v11zM10 20v-5h4v5',
    undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3', find: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20', export: 'M12 4v11M8 11l4 4 4-4M5 20h14', menu: 'M4 7h16M4 12h16M4 17h16', panel: 'M4 5h16v14H4zM14 5v14',
    x: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', turn: 'M19 12a7 7 0 11-2-5M19 3v5h-5',
    eye: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0zM12 9a3 3 0 100 6 3 3 0 000-6z', flag: 'M6 21V4h12l-3 4 3 4H6', link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', help: 'M9 9a3 3 0 115 2c-1.500 1-2 1.500-2 3M12 17.500v.01',
    dice: 'M12 2.500l8.500 4.800v9.400L12 21.500l-8.500-4.800V7.300zM12 7.500l4.500 7.500h-9zM12 2.500v5M3.500 7.300L7.500 15M20.500 7.300L16.500 15M12 21.500V15', clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2', party: 'M9 5a3 3 0 100 6 3 3 0 000-6zM3 20c0-8 12-8 12 0M16 5.500a3 3 0 010 5.500M17 14c3 .5 4 3 4 6', table: 'M4 5h16v14H4zM4 10h16M9 5v14', journal: 'M6 3h13v18H6a2 2 0 01-2-2V5a2 2 0 012-2zM8 3v18M11 8h5M11 12h5', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9v.01',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3', swords: 'M5 4l11 11M19 4L8 15M13 18l4-4M11 18l-4-4M16 16l4 4M8 16l-4 4', check: 'M5 12l5 5 9-10', file: 'M6 3h8l4 4v14H6zM14 3v4h4', wand: 'M4 20L15 9M14 4v3M18.500 5.500l-2 2M20 10h-3M9 5v.01M19 15v.01', map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', more: 'M5 12h.01M12 12h.01M19 12h.01',
  };
</script>
<script lang="ts">
  let { name, size = 20 }: { name: string; size?: number } = $props();
</script>
<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={I[name] ?? I.more} /></svg>
<style>svg { flex: none; display: block; }</style>
