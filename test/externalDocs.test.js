/**
 * Regression tests for info.externalDocs.
 *
 * Run against the published package (npm install), the first test fails: the
 * converter drops the spec's documentation link entirely. With
 * patch/0001-carry-externaldocs.patch applied it passes, and the other two
 * tests prove nothing else about the collection description changed.
 */
const assert = require('assert');
const { convert } = require('openapi-to-postmanv2');

function baseSpec(info) {
  return {
    openapi: '3.0.0',
    info: Object.assign({ title: 'Sample', version: '1.0.0' }, info),
    paths: { '/ping': { get: { summary: 'ping', responses: { 200: { description: 'ok' } } } } }
  };
}

function toCollection(spec) {
  return new Promise((resolve, reject) => {
    convert({ type: 'string', data: JSON.stringify(spec) }, {}, (err, res) => {
      if (err) { return reject(err); }
      if (!res.result) { return reject(new Error('conversion failed')); }
      resolve(res.output[0].data);
    });
  });
}

function descriptionText(collection) {
  const description = collection.info.description;
  if (!description) { return ''; }
  return typeof description === 'string' ? description : description.content;
}

describe('info.externalDocs', function () {
  it('carries the documentation link into the collection description', async function () {
    const collection = await toCollection(baseSpec({
      description: 'A sample API.',
      externalDocs: { description: 'Full documentation', url: 'https://docs.example.com/api' }
    }));
    const text = descriptionText(collection);
    assert.ok(text.includes('https://docs.example.com/api'),
      'the externalDocs url is missing from the collection description: ' + JSON.stringify(text));
    assert.ok(text.includes('Full documentation'),
      'the externalDocs label is missing from the collection description: ' + JSON.stringify(text));
  });

  it('falls back to a generic label when externalDocs has no description', async function () {
    const collection = await toCollection(baseSpec({
      externalDocs: { url: 'https://docs.example.com/api' }
    }));
    const text = descriptionText(collection);
    assert.ok(text.includes('https://docs.example.com/api'), 'the url is missing: ' + JSON.stringify(text));
    assert.ok(/External documentation/i.test(text), 'no label was written: ' + JSON.stringify(text));
  });

  it('leaves a spec without externalDocs untouched', async function () {
    const collection = await toCollection(baseSpec({
      description: 'A sample API.',
      contact: { name: 'API Team', email: 'api@example.com' }
    }));
    const text = descriptionText(collection);
    assert.strictEqual(text, 'A sample API.\n\nContact Support:\n Name: API Team\n Email: api@example.com');
  });
});
