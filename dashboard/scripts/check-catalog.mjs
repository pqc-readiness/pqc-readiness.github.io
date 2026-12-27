// The catalog is generated from YAML by Python. Stop early with a clear message if it is missing.
import { existsSync } from 'node:fs'

if (!existsSync(new URL('../public/catalog.json', import.meta.url))) {
  console.error('public/catalog.json is missing. From the repository root, run: python scripts/build_catalog.py')
  process.exit(1)
}
