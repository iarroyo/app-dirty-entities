import { defineConfig } from 'vite';
import { extensions, classicEmberSupport, ember } from '@embroider/vite';
import { babel } from '@rollup/plugin-babel';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import postcss from 'postcss';

/** Runs PostCSS + Tailwind on any CSS that contains @tailwind directives.
 *  Embroider's virtual CSS modules bypass Vite's built-in PostCSS transform,
 *  so we hook in at two points:
 *  - `transform` (enforce: post) — covers the dev server
 *  - `generateBundle`            — covers the production build */
function tailwindPlugin() {
  const processor = postcss([
    tailwindcss({ config: './tailwind.config.cjs' }),
    autoprefixer(),
  ]);

  return {
    name: 'embroider-tailwind',
    enforce: 'post',
    async transform(code, id) {
      if (!/\.css(\?.*)?$/.test(id)) return null;
      if (!code.includes('@tailwind')) return null;
      const result = await processor.process(code, { from: id.split('?')[0] });
      return { code: result.css, map: null };
    },
    async generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'asset' || !chunk.fileName.endsWith('.css')) continue;
        const source = chunk.source.toString();
        if (!source.includes('@tailwind')) continue;
        const result = await processor.process(source, { from: chunk.fileName });
        chunk.source = result.css;
      }
    },
  };
}

export default defineConfig({
  plugins: [
    classicEmberSupport(),
    ember(),
    tailwindPlugin(),
    babel({
      babelHelpers: 'runtime',
      extensions,
    }),
  ],
});
