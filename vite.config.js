import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  base: './', // works at https://<user>.github.io/ndc-toolkit/ and anywhere else
  plugins: [svelte()],
  test: { include: ['tests/**/*.test.js'] },
});
