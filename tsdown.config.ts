import { clientBundle } from './build/harness/packages/client/tsdown.client.ts'

// Host code runs from source. Reuse the vendored browser factory/CSS preset
// with source inputs, building only this plugin rather than emitting DSH types.
export default clientBundle(import.meta.dirname, [])({})
  .filter(config => config.name === '@trisetide/flawless-ego/client')
