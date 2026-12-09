import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { standardDecoratorPlugin } from './vitest.shared.ts'

const pluginRoot = fileURLToPath(new URL('./', import.meta.url))

// This plugin is an out-of-tree consumer of the published harness packages:
// workspace imports resolve through node_modules to the published declarations
// and runtime, exactly the artifact plane a shipped profile loads. The decorator
// plugin is still required because `@Remote` is a standard decorator that
// Vite's default parser does not accept.
export default defineConfig({
  root: pluginRoot,
  plugins: [standardDecoratorPlugin()],
  server: { fs: { allow: [pluginRoot] } },
  test: {
    include: ['tests/**/*.spec.ts'],
    maxWorkers: 1,
    fileParallelism: false,
  },
})
