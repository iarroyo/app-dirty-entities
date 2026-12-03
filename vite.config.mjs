import { defineConfig } from 'vite';
import { extensions, classicEmberSupport, ember } from '@embroider/vite';
import { babel } from '@rollup/plugin-babel';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import postcss from 'postcss';

/** Runs PostCSS + Tailwind on any CSS bundle that still contains @tailwind
 *  directives after Vite assembles the output. Needed because Embroider's
 *  virtual CSS modules bypass Vite's built-in PostCSS transform. */
function tailwindPlugin() {
  const processor = postcss([
    tailwindcss({ config: './tailwind.config.cjs' }),
    autoprefixer(),
  ]);

  return {
    name: 'embroider-tailwind',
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
