#!/usr/bin/env node
/**
 * Reports what actually ships in an npm package.
 *
 *   npm pack openapi-to-postmanv2@6.4.6
 *   tar -xzf openapi-to-postmanv2-6.4.6.tgz
 *   node scripts/package-size.js package
 *
 * Prints total unpacked bytes, file count, and the top-level directories by
 * size, so you can see which parts of the tarball are code and which are not.
 */
const fs = require('fs');
const path = require('path');

function walk(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, acc);
    }
    else if (entry.isFile()) {
      const size = fs.statSync(full).size;
      acc.total += size;
      acc.files += 1;
      acc.byTop[acc.top] = (acc.byTop[acc.top] || 0) + size;
    }
  }
  return acc;
}

const root = process.argv[2] || 'package';
if (!fs.existsSync(root)) {
  console.error('No such directory: ' + root + '\nUnpack the tarball first: tar -xzf openapi-to-postmanv2-<version>.tgz');
  process.exit(1);
}

const topEntries = fs.readdirSync(root, { withFileTypes: true });
const rows = [];
let total = 0;
let files = 0;

for (const entry of topEntries) {
  const full = path.join(root, entry.name);
  const acc = entry.isDirectory()
    ? walk(full, { total: 0, files: 0, byTop: {}, top: entry.name })
    : { total: fs.statSync(full).size, files: 1 };
  total += acc.total;
  files += acc.files;
  rows.push({ name: entry.name, bytes: acc.total, files: acc.files });
}

rows.sort((a, b) => b.bytes - a.bytes);
const mb = (n) => (n / 1024 / 1024).toFixed(2) + ' MB';
const pad = (s, n) => String(s).padEnd(n);

console.log(pad('path', 24) + pad('size', 12) + 'files');
for (const row of rows) {
  console.log(pad(row.name, 24) + pad(mb(row.bytes), 12) + row.files);
}
console.log('-'.repeat(44));
console.log(pad('total', 24) + pad(mb(total), 12) + files);
console.log('');
for (const row of rows) {
  if (row.bytes / total > 0.05) {
    console.log(row.name + ' is ' + Math.round((row.bytes / total) * 100) + '% of the unpacked package');
  }
}
