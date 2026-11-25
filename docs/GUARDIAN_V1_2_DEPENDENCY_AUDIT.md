# Guardian V1.2 development dependency audit

V1.1's seven moderate entries came from the same minimatch advisory through the ESLint development dependency chain. V1.2 pins `typescript-eslint@8.74.0`, which resolves `@typescript-eslint/typescript-estree@8.74.0` with `minimatch@11.0.9`. The patched chain coexists with ESLint 9 and the existing Next.js lint preset. The older `minimatch@3.1.5` instances are outside this advisory's published affected range.

| Check | Result |
|---|---|
| Full lockfile audit | Zero reported advisories |
| Runtime-only lockfile audit | Zero reported advisories |
| Production lockfile comparison | No version or integrity change in a production package compared with d723674 |
| Development tools | JSON Schema 2020-12 validation and its YAML loader are dev dependencies |

Reproduce with `npm ls minimatch --depth=4`, `npm audit --package-lock-only`, and `npm audit --omit=dev --package-lock-only`. These audit results reflect the registry data at the time of the check. Re-run the audits when the lockfile or the public advisory database changes.

Source: [GitHub advisory GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249).
