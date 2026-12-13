import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getGuide } from '../dist/guides.js';

test('every offline workflow reference is available in the matching remote release', async () => {
  const overview = await getGuide('overview');
  const references = [...overview.markdown.matchAll(/\]\(references\/([\w-]+)\.md(?:#[^)]*)?\)/g)];
  const topics = new Set(references.map(match => match[1]));
  assert.ok(topics.has('tool-map'), 'Generic table guidance must be retrievable remotely');
  for (const topic of topics) {
    const guide = await getGuide(topic);
    const source = await readFile(new URL(`../../../skills/hermes/socialsuite/references/${topic}.md`, import.meta.url), 'utf8');
    assert.equal(guide.markdown, source);
    assert.equal(guide.connectorVersion, overview.connectorVersion);
    assert.equal(guide.skillVersion, overview.skillVersion);
    assert.match(guide.revision, /^[a-f0-9]{64}$/);
  }
});
