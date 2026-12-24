# Preinstalled extensions

`overlay/chrome/browser/resources/amigo_extensions/preinstalled/` holds two
extensions that the browser installs once into a new profile.

| File | Source | License | Changes |
| --- | --- | --- | --- |
| `ublock.zip` | https://github.com/gorhill/uBlock, tag `1.78.2`, commit `6e0acf8` | GPL-3.0 | Only `key` and `update_url` in `manifest.json` |
| `vot.zip` | https://github.com/ilyhalight/voice-over-translation, tag `1.12.10`, commit `b2210b7` | MIT | `vot-no-telemetry.patch`, `key` and `update_url` in `manifest.json` |

How they were built:

- uBlock Origin: `tools/pull-assets.sh`, then `tools/make-chromium.sh`.
- Voice Over Translation: apply the patch, `bun install --frozen-lockfile`,
  then `IS_STORE_BUILD=true wxt build`.

`update_url` points to an address that does not exist, so the browser does not
replace these builds. New versions come with new versions of the browser.
