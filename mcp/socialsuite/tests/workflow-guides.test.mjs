import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getGuide } from '../dist/guides.js';

test('every offline workflow reference is available in the matching remote release', async () => {
  const overview = await getGuide('overview');
  const social = await getGuide('super-ai');
  const example = JSON.parse(social.markdown.match(/```json\s+([\s\S]*?)```/)[1]);
  assert.match(example.prompt, /instagram.com.*our last 10 Reels/);
  assert.match(social.markdown, /social.benchmark/);
  assert.match(social.markdown, /Opus 5.6 requires manual selection/);
  const dashboard = await getGuide('analytics');
  const reports = await getGuide('reports');
  assert.match(dashboard.markdown, /ga4_key_events/);
  assert.match(reports.markdown, /ga4KeyEvent:/);
  assert.match(reports.markdown, /raw event count can exceed the GA4 key event count/);
  assert.match(reports.markdown, /manual values do not recalculate/);
  assert.match((await getGuide('image-studio')).markdown, /one `generate` job per distinct ratio/);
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
