// @ts-nocheck
// Mirrored pure app renderer; check:contract verifies source equality.
export function assetKind(file) {
  if (['logo', 'reference', 'document'].includes(file.kind)) return file.kind;
  return file.type.startsWith('image/') ? 'unassigned' : 'document';
}
export function brandBriefSections(guide) {
  return [
    { label: 'Business', text: guide.summary },
    { label: 'Offering', text: guide.offering || 'To be added' },
    { label: 'Audience', text: guide.audience || 'To be added' },
    { label: 'Voice', text: guide.voice },
    { label: 'Language', text: guide.language },
    { label: 'Writing guidance', text: guide.rules },
    { label: 'Call to action', text: guide.cta },
    { label: 'Colors', text: guide.colors.join(', ') },
    { label: 'Typography', text: `${guide.headingFont} / ${guide.bodyFont}` },
    { label: 'Visual direction', text: guide.photography },
    ...guide.notes.map(text => ({ label: 'Additional guidance', text })),
    ...guide.examples.map(text => ({ label: 'Approved example', text })),
  ];
}
export function brandBriefDocument(guide) {
  const fields = brandBriefSections(guide);
  const group = (title, labels) => ({ title, fields: fields.filter(field => labels.includes(field.label)) });
  const inventory = kind => guide.files.filter(file => assetKind(file) === kind)
    .map(file => kind === 'document' ? file.name : `${file.name} (${file.type || 'Unknown file format'})`).join('\n');
  const missing = [
    !guide.summary.trim() && 'Business overview',
    !guide.offering.trim() && 'Products or services',
    !guide.audience.trim() && 'Primary audience',
    !guide.website.trim() && 'Official website',
    !inventory('logo') && 'Approved logo files',
    !inventory('reference') && 'Visual reference images',
  ].filter(Boolean);
  return {
    title: guide.name || 'Untitled brand',
    revision: guide.revision,
    groups: [
      { title: 'Brand identity', fields: [
        { label: 'Official website', text: guide.website },
        { label: 'Assigned project', text: guide.project === 'Workspace brand' ? '' : guide.project },
      ] },
      group('Business and audience', ['Business', 'Offering', 'Audience']),
      group('Voice and writing', ['Voice', 'Language', 'Writing guidance', 'Call to action']),
      { title: 'Visual identity', fields: [
        { label: 'Color palette', format: 'list', text: guide.colors.map((color, index) => `${guide.roles[index] || 'Additional color'} — ${color.toUpperCase()}`).join('\n') },
        { label: 'Heading font', text: guide.headingFont || 'Not provided' },
        { label: 'Body font', text: guide.bodyFont || 'Not provided' },
        { label: 'Photography and layout', text: guide.photography || 'Not provided' },
      ] },
      { title: 'Logo assets', fields: inventory('logo') ? [{ label: 'Logo files', format: 'list', text: inventory('logo') }] : [] },
      { title: 'Visual references', fields: inventory('reference') ? [{ label: 'Reference images', format: 'list', text: inventory('reference') }] : [] },
      { title: 'Supporting documents', fields: inventory('document') ? [{ label: 'Document files', format: 'list', text: inventory('document') }] : [] },
      { title: 'Additional brand guidance', fields: guide.notes.length
        ? guide.notes.map((text, index) => ({ label: `Guidance ${index + 1}`, text }))
        : [] },
      { title: 'Approved writing examples', fields: guide.examples.length
        ? guide.examples.map((text, index) => ({ label: `Example ${index + 1}`, text }))
        : [] },
      { title: 'Brand guidelines', fields: guide.guidelines },
      { title: 'Context and maintenance', fields: [
        { label: 'Research source', text: guide.researchSource },
        { label: 'Details to complete', format: missing.length ? 'list' : 'text', text: missing.length ? missing.join('\n') : 'The core business, audience, website, logo, and visual reference details are present.' },
      ] },
    ],
  };
}

export function makeBrief(guide) {
  const document = brandBriefDocument(guide);
  return [
    `# ${document.title.replace(/\r?\n/g, ' ')} — Brand guide`,
    'Maintained in Social Suite',
    ...document.groups.map(group => [
      `## ${group.title}`,
      ...group.fields.map(field => {
        const text = field.format === 'list' ? field.text.split('\n').map(item => `- ${item}`).join('\n') : field.text || 'Not provided';
        return `### ${field.label}\n\n${text}`;
      }),
      ...(!group.fields.length ? ['None supplied.'] : []),
    ].join('\n\n')),
  ].join('\n\n');
}
