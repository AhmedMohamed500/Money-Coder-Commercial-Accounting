# Guardian V1.1 dependency audit

The full lockfile audit reported seven moderate package entries. They trace to one advisory in the ESLint toolchain. The audit using `--omit=dev` reported zero entries for the same lockfile.

| Package entry | Origin | Protected demo runtime applicability |
|---|---|---|
| `minimatch@10.2.6` under `typescript-estree` | Direct advisory in the affected package | Development-only lint dependency. No demo workflow passes customer input to this dependency. |
| `@typescript-eslint/typescript-estree` | Inherits the affected dependency | Development-only parser implementation |
| `@typescript-eslint/parser` | Inherits parser implementation | Development-only ESLint parser |
| `@typescript-eslint/type-utils` | Inherits parser and lint utilities | Development-only lint utilities |
| `@typescript-eslint/utils` | Inherits parser implementation | Development-only ESLint utilities |
| `@typescript-eslint/eslint-plugin` | Inherits lint utilities | Development-only plugin |
| `typescript-eslint` | Aggregates the affected lint packages | Development-only config and tooling |

Reproduction commands are `npm audit --package-lock-only`, `npm audit --omit=dev --package-lock-only`, and `npm explain minimatch`. The advisory identifies `11.0.1` as patched. Update the ESLint dependency chain in a separate change and rerun lint under supported Node versions. Avoid a blanket override across all versions of `minimatch`.

Source: [GitHub advisory GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249).
