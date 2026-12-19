import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: './',
  plugins: [vue()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/scenarios/**/*.ts'],
    exclude: ['**/node_modules/**', 'tests/scenarios/screen.ts'],
  },
})
