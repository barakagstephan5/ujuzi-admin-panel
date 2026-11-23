import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkContent, imagePaths, isCommit, isLink, slug, sniffImage } from '../portfolio/rules.js';

const sample = () => ({
  profile: { name: 'Baraka Stephan', whatsapp: '255672062020', email: 'a@b.co', photo: '' },
  sections: ['services', 'projects', 'products', 'templates'].map((id) => ({ id, show: true })),
  links: [{ label: 'YouTube', href: '#', icon: 'youtube' }],
  services: [{ name: 'Web', image: '/images/services/web-1a2b3c4d.webp', cta: { label: '', href: '' } }],
  projects: [],
  products: [],
  templates: [{ name: 'Site', image: '/images/templates/site.webp', preview: 'https://example.com' }],
  productCategories: ['Courses'],
});

assert.deepEqual(checkContent(sample()), []);

// The real portfolio content passes when the folder is next to this repo.
try {
  const real = JSON.parse(readFileSync(new URL('../../../Portfolio/src/content.json', import.meta.url), 'utf8'));
  assert.deepEqual(checkContent(real), []);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const bad = (change) => { const c = sample(); change(c); return checkContent(c); };
assert.ok(bad((c) => { c.templates[0].preview = 'javascript:alert(1)'; }).some((e) => e.includes('templates 1 > preview')));
assert.ok(bad((c) => { c.services[0].image = '/images/../../.env'; }).length > 0);
assert.ok(bad((c) => { c.services[0].image = 'https://elsewhere.com/x.png'; }).length > 0);
assert.ok(bad((c) => { c.profile.name = ' '; }).length > 0);
assert.ok(bad((c) => { c.profile.whatsapp = '+255 672'; }).length > 0);
assert.ok(bad((c) => { c.sections.pop(); }).length > 0);
assert.ok(bad((c) => { c.services[0].cta = { label: 'Go', href: '' }; }).length > 0);
assert.ok(bad((c) => { c.projects = 'x'; }).length > 0);
assert.deepEqual(checkContent([]), ['The content is not a JSON object.']);

assert.ok(isLink('') && isLink('#') && isLink('https://a.co') && isLink('http://localhost:3000'));
assert.ok(!isLink('mailto:a@b.co') && !isLink('data:text/html,x') && !isLink('www.a.co'));

assert.deepEqual(imagePaths(sample()).sort(), ['/images/services/web-1a2b3c4d.webp', '/images/templates/site.webp']);

assert.equal(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'png');
assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'jpg');
assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')), null);

assert.equal(slug('Duka la Nguo & Viatu!'), 'duka-la-nguo-viatu');
assert.equal(slug('../..'), 'picture');
assert.ok(isCommit('3081798') && !isCommit('HEAD') && !isCommit('main;rm'));

console.log('portfolio rules: ok');
