// Checks for the personal portfolio (baraka-stephan.dev) content that the
// Portfolio tab saves. Pure functions, shared by the local server
// (portfolio/server.js) and its tests (scripts/portfolio-rules.test.mjs).

export const SECTION_IDS = ['services', 'projects', 'products', 'templates'];
export const IMAGE_FOLDERS = ['profile', 'services', 'products', 'templates'];

const MAX_TEXT = 5000;
const MAX_ITEMS = 100;
export const MAX_CONTENT_BYTES = 512 * 1024;
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

// Fields that hold a link a visitor can open. They may be empty (hidden), "#"
// (a placeholder that is left out), or a web address.
const LINK_FIELDS = new Set(['href', 'preview', 'shopUrl', 'signupUrl', 'pricingUrl', 'whatsappGroup']);
// Fields that hold a picture from the portfolio's public/images folder.
const IMAGE_FIELDS = new Set(['image', 'photo', 'background']);
export const IMAGE_PATH = /^\/images\/[a-z0-9][a-z0-9/_.-]*\.(webp|png|jpe?g|svg)$/i;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function isLink(value) {
  if (value === '' || value === '#') return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

// Every problem found, as short sentences with where it is, for example
// "services 2 > href: use a web address starting with https://". Empty when
// the content can be saved.
export function checkContent(content) {
  const errors = [];
  if (!isObject(content)) return ['The content is not a JSON object.'];
  if (JSON.stringify(content).length > MAX_CONTENT_BYTES) errors.push('The content is too large.');

  const walk = (value, where, key) => {
    if (typeof value === 'string') {
      if (value.length > MAX_TEXT) errors.push(`${where}: keep it under ${MAX_TEXT} characters.`);
      // buttons holds button words (buttons.preview is the word "Preview").
      if (LINK_FIELDS.has(key) && !where.startsWith('buttons') && !isLink(value)) errors.push(`${where}: use a web address starting with https://`);
      if (IMAGE_FIELDS.has(key) && value && !(IMAGE_PATH.test(value) && !value.includes('..'))) errors.push(`${where}: upload the picture again.`);
    } else if (Array.isArray(value)) {
      if (value.length > MAX_ITEMS) errors.push(`${where}: at most ${MAX_ITEMS} entries.`);
      value.forEach((item, i) => walk(item, `${where} ${i + 1}`, key));
    } else if (isObject(value)) {
      for (const [k, v] of Object.entries(value)) walk(v, where ? `${where} > ${k}` : k, k);
    } else if (!(typeof value === 'boolean' || typeof value === 'number' || value === null)) {
      errors.push(`${where}: unsupported value.`);
    }
  };
  walk(content, '', '');

  if (!isObject(content.profile) || typeof content.profile.name !== 'string' || !content.profile.name.trim()) {
    errors.push('Profile > name: your name is needed.');
  }
  if (content.profile?.whatsapp && !/^\d{9,15}$/.test(content.profile.whatsapp)) {
    errors.push('Profile > whatsapp: digits only with the country code, for example 255712345678.');
  }
  if (content.profile?.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.profile.email)) {
    errors.push('Profile > email: this does not look like an email address.');
  }
  const ids = Array.isArray(content.sections) ? content.sections.map((s) => s?.id) : [];
  if (ids.length !== SECTION_IDS.length || !SECTION_IDS.every((id) => ids.includes(id))) {
    errors.push('Sections: each of Services, Projects, Products and Templates must be listed once.');
  }
  for (const key of ['links', 'services', 'projects', 'products', 'templates', 'productCategories']) {
    if (!Array.isArray(content[key])) errors.push(`${key}: must be a list.`);
  }
  for (const [i, item] of (Array.isArray(content.services) ? content.services : []).entries()) {
    const cta = item?.cta;
    if (cta && Boolean(cta.label?.trim()) !== Boolean(cta.href?.trim())) {
      errors.push(`services ${i + 1} > button: fill in both the button words and its link, or leave both empty.`);
    }
  }
  return errors;
}

// Every picture path the content uses, so publishing adds exactly those.
export function imagePaths(content) {
  const found = new Set();
  const walk = (value, key) => {
    if (typeof value === 'string') { if (IMAGE_FIELDS.has(key) && IMAGE_PATH.test(value)) found.add(value); }
    else if (Array.isArray(value)) value.forEach((item) => walk(item, key));
    else if (isObject(value)) for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  walk(content, '');
  return [...found];
}

// The picture type from the file's first bytes, not its name.
export function sniffImage(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  const ascii = (from, to) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  return null;
}

// A file name made from the item's name: lower case letters, digits and
// dashes only, at most 40 characters.
export function slug(name) {
  const value = String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return value || 'picture';
}

export const isCommit = (value) => /^[0-9a-f]{7,40}$/.test(String(value || ''));
