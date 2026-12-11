# postman-openapi-converter

Two things about `openapi-to-postmanv2` 6.4.6, both measured against the
published package: the spec's documentation link is dropped during conversion,
and the published tarball is 77% agent worktrees. The repo has the reproduction,
a three-test suite that fails on the published package and passes with the
patch, and the patch.

## Gap 1: `info.externalDocs` never reaches the collection

An OpenAPI document can point at its human documentation:

```yaml
info:
  title: Sample
  version: 1.0.0
  description: A sample API.
  externalDocs:
    description: Full documentation
    url: https://docs.example.com/api
```

Convert that with the published package and the link is gone. Not moved
elsewhere in the collection, not in a folder, not in a variable. Dropped:

```
collection.info: {
  "_postman_id": "36a1bce0-4a99-4c58-b78e-a34199fb0ad6",
  "name": "Sample",
  "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  "description": {
    "content": "A sample API.\n\nContact Support:\n Name: API Team\n Email: api@example.com",
    "type": "text/plain"
  }
}
mentions externalDocs: false
mentions docs.example.com: false
```

`info.contact` is carried into the description. `info.externalDocs`, sitting in
the same object, is not.

The cause is one function, `getCollectionDescription` in `lib/schemaUtils.js`
(line 454 in 6.4.6). It reads `info.description` and `info.contact`, and returns:

```js
getCollectionDescription: function (openapi) {
  let description = _.get(openapi, 'info.description', '');
  if (_.get(openapi, 'info.contact')) { ... }
  return description;   // externalDocs is never read
}
```

A grep of `lib/` for `externalDocs` returns nothing outside the JSON schema
assets, which only validate the field's shape.

## Gap 2: the tarball ships 15.5 MB of agent worktrees

```
$ npm pack openapi-to-postmanv2@6.4.6
openapi-to-postmanv2-6.4.6.tgz   2,597,962 bytes
$ tar -xzf openapi-to-postmanv2-6.4.6.tgz && node scripts/package-size.js package
path                    size        files
.claude                 14.46 MB    450
oas.json                2.35 MB     1
assets                  1.09 MB     6
lib                     0.45 MB     41
libV2                   0.30 MB     10
dist                    0.16 MB     88
...
total                   18.89 MB    605

.claude is 77% of the unpacked package
oas.json is 12% of the unpacked package
```

`.claude/worktrees/` holds three agent working copies (`agent-a09205613f5396720`,
`agent-a860d46e4f1708a79`, `agent-af2c4bf41ccc7111a`), 15,508,456 bytes of the
20,270,248-byte unpacked package. npm's own registry metadata agrees on the
total: `dist.unpackedSize` 19,807,400, `dist.fileCount` 605.

`package.json` has no `files` field and the tarball has no `.npmignore`, so npm
ships the whole working directory. The code that actually runs is `dist/` plus
`lib/` plus `libV2/`, about 1.05 MB. Every `npm install` of this package
downloads and writes the worktrees, and the installed tree with its 18
dependencies comes to 57 MB.

Fix: add a `files` field (`dist`, `lib`, `libV2`, `assets`, `oas.json`, `bin`,
`README.md`, `OPTIONS.md`, `SYNC_OPTIONS.md`, `LICENSE.md`). That is a
`package.json` change, not a code change, so it is not in the patch below; the
patch fixes the converter behaviour, which is the part that changes what users
get out.

## The fix

`patch/0001-carry-externaldocs.patch`, against `lib/schemaUtils.js`:

```diff
+    // info.externalDocs points at the human documentation for the API. It has no
+    // field of its own in a Postman collection, so carry it as a link in the
+    // collection description rather than dropping it.
+    if (_.get(openapi, 'info.externalDocs.url')) {
+      const externalDocs = openapi.info.externalDocs;
+      const label = externalDocs.description || 'External documentation';
+      if (description !== '') {
+        description += '\n\n';
+      }
+      description += label + ': ' + externalDocs.url;
+    }
     return description;
```

A Postman collection has no field for external documentation, so the description
is where it can go: it is the one place a reader of the published collection
sees prose about the API.

## Tests

```
$ npm install
$ npx mocha test/*.test.js
  info.externalDocs
    1) carries the documentation link into the collection description
    2) falls back to a generic label when externalDocs has no description
    ✔ leaves a spec without externalDocs untouched
  2 failing
```

With the patch applied to the installed package:

```
$ cd node_modules/openapi-to-postmanv2 && patch -p1 < ../../patch/0001-carry-externaldocs.patch
$ cd ../.. && npx mocha test/*.test.js
  info.externalDocs
    ✔ carries the documentation link into the collection description
    ✔ falls back to a generic label when externalDocs has no description
    ✔ leaves a spec without externalDocs untouched
  3 passing (17ms)
```

The third test pins the existing description format, so the patch cannot quietly
change how `info.description` and `info.contact` are rendered. Full output in
`evidence/`.

## What is real and what is not

- Measured on `openapi-to-postmanv2@6.4.6`, the current version at the time of
  writing. Earlier versions may differ.
- The size numbers are from `npm pack` + `tar -xzf` on this machine; npm's
  registry `dist.unpackedSize` differs slightly (19,807,400 vs 20,270,248 bytes)
  because it measures the tar stream, not the extracted tree.
- The tests drive the published converter with real specs. They do not run the
  project's own suite, which needs its build toolchain.
- The patch covers `lib/schemaUtils.js` only. If a newer release moves the
  collection builder into `dist/` (compiled from TypeScript), the same change
  has to be made in the TypeScript source.
- Not opened as a pull request. No upstream issue was filed for either point;
  both are documented here with the reproduction.
