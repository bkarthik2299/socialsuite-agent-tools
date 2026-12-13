// @ts-nocheck
// Mirrored pure app renderer; check:contract verifies source equality.
const rows = value => Array.isArray(value) ? value : [];
const strings = value => rows(value).filter(item => typeof item === 'string');
// Older examples were stored as { text } or { copy } records.
export const sampleTexts = value => rows(value)
  .map(item => typeof item === 'string' ? item : item?.text || item?.copy)
  .filter(item => typeof item === 'string' && item.trim());
const lines = value => value.split('\n').map(item => item.trim()).filter(Boolean);
const preferences = 'social_suite_brand_preferences';
const extra = guide => rows(guide.custom_sections).find(section => section?.type === preferences) || {};
export const fields = {
  name: 'brand_name', website: 'website_url', summary: 'elevator_pitch', audience: 'target_audience',
  voice: 'voice_attributes', rules: 'writing_dos', photography: 'photography_style', projectId: 'project_id',
};
const custom = ['offering', 'language', 'cta', 'notes'];
export const reviewFields = {
  elevator_pitch: 'About the brand', target_audience: 'Audience', industry: 'Industry', tagline: 'Tagline',
  mission: 'Mission', vision: 'Vision', writing_dos: 'Writing guidance', writing_donts: 'Writing restrictions',
  voice_attributes: 'Voice', photography_style: 'Photography', layout_composition: 'Layout',
  illustration_style: 'Illustrations', iconography_rules: 'Iconography', social_rules: 'Social rules',
  ad_rules: 'Ad rules', preferred_terms: 'Preferred terms', avoided_terms: 'Avoided terms', content_pillars: 'Content pillars',
};
export const humanValue = value => Array.isArray(value)
  ? value.map(v => typeof v === 'string' ? v : v?.trait).filter(Boolean).join('\n')
  : typeof value === 'string' ? value : '';

export function safeWebsite(input) {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return '';
  try {
    const url = new URL(/^[a-z][\w+.-]*:/i.test(raw) ? raw : 'https://' + raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return '';
    return url.href;
  } catch { return ''; }
}

export function guidePatch(row, patch) {
  const updates = {};
  const prefs = { ...extra(row), type: preferences };
  for (const [key, value] of Object.entries(patch)) {
    if (custom.includes(key)) prefs[key] = value;
    if (!Object.hasOwn(fields, key)) continue;
    if (key === 'name' && !value.trim()) throw new Error('Enter a brand name.');
    if (key === 'website' && value.trim() && !safeWebsite(value)) throw new Error('Enter a valid website address.');
    if (key === 'voice') {
      const original = rows(row.voice_attributes);
      updates.voice_attributes = lines(value).map(trait => original.find(item => item === trait || item?.trait === trait) || { trait, evidence: '' });
    } else if (key === 'rules') updates.writing_dos = lines(value);
    else updates[fields[key]] = (key === 'website' ? safeWebsite(value) : value.trim()) || null;
  }
  if (Object.keys(patch).some(key => custom.includes(key))) {
    if (row.custom_sections != null && !Array.isArray(row.custom_sections)) throw new Error('Review legacy brand sections before editing additional guidance.');
    updates.custom_sections = [...rows(row.custom_sections).filter(s => s?.type !== preferences), prefs];
  }
  return updates;
}

export function mapGuide({ row, projects, colors, fonts, logos, logoRules = [], moodImages, documents, editable }) {
  const prefs = extra(row);
  const research = rows(row.custom_sections).find(s => s?.type === 'website_research');
  const list = colors.filter(c => /^#[\da-f]{6}$/i.test(c.hex));
  const role = index => list[index]?.role || ['primary', 'background', 'accent'][index] || 'additional';
  const heading = fonts.find(f => f.category === 'heading');
  const body = fonts.find(f => f.category === 'body');
  const tone = ['formality', 'humor', 'enthusiasm'].flatMap(key => {
    const value = row.tone_spectrum?.[key];
    return Number.isFinite(value) ? [key[0].toUpperCase() + key.slice(1) + ' ' + value + '/100'] : [];
  });
  const otherFonts = fonts.filter(f => f !== heading && f !== body)
    .map(f => [f.category, f.font_family, f.weight].filter(Boolean).join(' · '));
  const guide = {
    editable, stage: 'ready', name: row.brand_name || '', website: row.website_url || '',
    projectId: row.project_id || '', project: projects.find(p => p.id === row.project_id)?.name || '',
    summary: row.elevator_pitch || '', audience: row.target_audience || '',
    offering: prefs.offering ?? strings(row.content_pillars).join(', '),
    voice: humanValue(row.voice_attributes), rules: humanValue(row.writing_dos),
    language: prefs.language || '', cta: prefs.cta ?? strings(research?.voice_evidence?.observedCtas)[0] ?? '',
    photography: row.photography_style || '', headingFont: heading?.font_family || '', bodyFont: body?.font_family || '',
    colors: list.map(c => c.hex), colorRows: list,
    notes: strings(prefs.notes), examples: sampleTexts(row.sample_copy),
    researchSource: research?.website_url || 'Brand details',
    files: [
      ...logos.map(l => ({ id: l.id, kind: 'logo', name: l.label || 'Logo', data: l.file_url, type: 'image/' + (l.format || '*') })),
      ...moodImages.map(m => ({ id: m.id, kind: 'reference', name: m.caption || 'Reference image', data: m.image_url, type: 'image/*' })),
      ...documents.map(d => ({ id: d.id, kind: 'document', name: d.label, type: d.label?.split('.').pop()?.toUpperCase() || 'document',
        status: d.status, error: d.error, updatedAt: d.updated_at })),
    ],
    guidelines: [
      ...Object.entries(reviewFields).filter(([key]) => !Object.values(fields).includes(key))
        .map(([key, label]) => ({ label, text: humanValue(row[key]) })),
      { label: 'Brand values', text: strings(row.brand_values).join(', ') },
      { label: 'Personality', text: strings(row.personality).join(', ') },
      { label: 'Tone spectrum', text: tone.join(' · ') },
      { label: 'Additional fonts', format: 'list', text: otherFonts.join('\n') },
      { label: 'Logo clear space', text: row.logo_clearspace },
      { label: 'Minimum digital size', text: row.logo_min_digital },
      { label: 'Minimum print size', text: row.logo_min_print },
      ...['do', 'dont'].map(type => ({
        label: type === 'do' ? 'Logo usage' : 'Logo restrictions', format: 'list',
        text: logoRules.filter(rule => rule.rule_type === type).map(rule => rule.caption).filter(Boolean).join('\n'),
      })),
    ].filter(f => f.text),
  };
  guide.colorInputs = Array.from({ length: Math.max(3, list.length) }, (_, i) => list[i]?.hex || '#ffffff');
  guide.roles = guide.colorInputs.map((_, i) => role(i)[0].toUpperCase() + role(i).slice(1));
  return guide;
}

export function suggestions(row, updates) {
  return Object.keys(reviewFields).filter(key => humanValue(updates[key]) && humanValue(updates[key]) !== humanValue(row[key]))
    .map(key => ({ key, label: reviewFields[key], current: humanValue(row[key]), value: updates[key], selected: !humanValue(row[key]) }));
}
