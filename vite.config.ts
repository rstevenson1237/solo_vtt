import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { parse } from '@bgotink/kdl';

/** Compiles `import x from './x.kdl'` to plain data, so no parser ships to the browser. */
const kdl = () => ({
  name: 'kdl',
  transform(code: string, id: string) {
    if (!id.endsWith('.kdl')) return;
    const read = (n: any): any => ({
      name: n.getName(),
      args: n.getArguments(),
      props: Object.fromEntries(n.getProperties()),
      children: (n.children?.nodes ?? []).map(read),
    });
    return { code: `export default ${JSON.stringify(parse(code).nodes.map(read))}`, map: null };
  },
});

export default defineConfig({
  base: './',
  plugins: [kdl(), svelte()],
  build: { target: 'es2022', rollupOptions: { input: ['index.html', 'tour.html'] }, chunkSizeWarningLimit: 2600 },
  test: { include: ['tests/**/*.test.ts'] },
});
