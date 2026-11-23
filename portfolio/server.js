// Local helper behind the Admin Panel's Portfolio tab. It runs inside the
// Vite dev server on this computer only (`npm run dev`) and edits the
// portfolio checkout (PORTFOLIO_DIR, default ../../Portfolio):
//   - src/content.json   everything the site says
//   - public/images/...  uploaded pictures
// Publish commits those files and pushes to GitHub with this computer's git
// sign-in; Cloudflare then rebuilds baraka-stephan.dev. No token or password
// is stored in the panel.
//
// Every call must come from the panel's own page (same origin) with the
// signed-in admin's Supabase session, checked with is_admin() and two-step
// sign-in (aal2), so other websites or programs cannot use it.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, promises as fs, realpathSync } from 'node:fs';
import path from 'node:path';
import { IMAGE_FOLDERS, MAX_CONTENT_BYTES, MAX_IMAGE_BYTES, checkContent, imagePaths, isCommit, slug, sniffImage } from './rules.js';

const CONTENT = 'src/content.json';
const LIVE_URL = 'https://baraka-stephan.dev';
const PREVIEW_PORT = 3201;
const BRANCH = 'main';

class Refused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function git(dir, args, { allowFail = false } = {}) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: dir, windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 120000 }, (error, stdout, stderr) => {
      if (error && !allowFail) reject(new Refused(500, `git ${args[0]} failed: ${(stderr || error.message).trim().split('\n').slice(-3).join(' ')}`));
      else resolve({ ok: !error, out: stdout.trim(), err: stderr.trim() });
    });
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Refused(413, 'This file is too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  try { return JSON.parse((await readBody(req, MAX_CONTENT_BYTES + 4096)).toString('utf8')); }
  catch (e) { throw e instanceof Refused ? e : new Refused(400, 'The request was not valid JSON.'); }
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function jwtClaims(token) {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')); }
  catch { return null; }
}

// Accepted sessions, remembered for a minute so a burst of calls (a save and
// several uploads) does not ask Supabase each time.
const accepted = new Map();

async function checkAdmin(req, env) {
  const origin = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  if (origin && origin !== `http://${req.headers.host}`) throw new Refused(403, 'Open the Admin Panel itself to do this.');
  if (site && site !== 'same-origin') throw new Refused(403, 'Open the Admin Panel itself to do this.');
  if (req.headers['x-portfolio-admin'] !== '1') throw new Refused(403, 'Open the Admin Panel itself to do this.');

  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
  if (!token) throw new Refused(401, 'Your session expired. Please sign in again.');
  const key = createHash('sha256').update(token).digest('hex');
  const known = accepted.get(key);
  if (known && known > Date.now()) return;

  const claims = jwtClaims(token);
  if (!claims || (claims.exp && claims.exp * 1000 < Date.now())) throw new Refused(401, 'Your session expired. Please sign in again.');
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) throw new Refused(500, 'The Admin Panel has no Supabase settings in .env.local.');
  let allowed = false;
  try {
    const reply = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/rpc/is_admin`, {
      method: 'POST',
      headers: { apikey: env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(10000),
    });
    allowed = reply.ok && (await reply.json()) === true;
  } catch {
    throw new Refused(503, 'Could not check your admin session. Check the internet connection and try again.');
  }
  if (!allowed) throw new Refused(403, 'Only admins can change the portfolio.');
  // Supabase has just accepted this token, so its claims can be trusted.
  if (claims.aal !== 'aal2') throw new Refused(403, 'Finish two-step sign-in first.');
  accepted.set(key, Date.now() + 60000);
}

export function portfolioServer(env, adminRoot) {
  // The full folder name: Windows short names (DJENET~1) crash the preview's
  // file watcher.
  const given = path.resolve(adminRoot, env.PORTFOLIO_DIR || '../../Portfolio');
  const dir = existsSync(given) ? realpathSync.native(given) : given;
  const contentFile = path.join(dir, CONTENT);
  const imagesDir = path.join(dir, 'public', 'images');
  let preview = null;
  let previewFailed = '';

  const ready = () => existsSync(contentFile);

  async function readContent() {
    return JSON.parse(await fs.readFile(contentFile, 'utf8'));
  }

  async function writeContent(content) {
    const errors = checkContent(content);
    for (const image of imagePaths(content)) {
      if (!image.endsWith('.svg') && !existsSync(path.join(dir, 'public', image))) errors.push(`The picture ${image} is missing. Upload it again.`);
    }
    if (errors.length) throw Object.assign(new Refused(422, errors[0]), { errors });
    const text = `${JSON.stringify(content, null, 2)}\n`;
    const temp = `${contentFile}.${randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(temp, text, 'utf8');
    await fs.rename(temp, contentFile);
  }

  async function status() {
    const branch = (await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])).out;
    const changed = (await git(dir, ['status', '--porcelain', '--', CONTENT, 'public/images'])).out
      .split('\n').filter(Boolean).map((line) => line.slice(3));
    const last = (await git(dir, ['log', '-1', '--format=%h%x1f%cI%x1f%s'])).out.split('\x1f');
    const ahead = Number((await git(dir, ['rev-list', '--count', `origin/${BRANCH}..HEAD`], { allowFail: true })).out || 0);
    return {
      branch,
      changed,
      unpublished: changed.length > 0 || ahead > 0,
      ahead,
      last: { sha: last[0], date: last[1], subject: last[2] },
      live: LIVE_URL,
      preview: preview ? { url: `http://localhost:${PREVIEW_PORT}`, ready: preview.ready } : null,
      previewFailed,
    };
  }

  async function saveImage(req, url) {
    const folder = url.searchParams.get('folder');
    if (!IMAGE_FOLDERS.includes(folder)) throw new Refused(400, 'Unknown picture folder.');
    const bytes = await readBody(req, MAX_IMAGE_BYTES);
    const type = sniffImage(bytes);
    if (!type) throw new Refused(415, 'Use a JPG, PNG or WebP picture.');
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
    const name = `${slug(url.searchParams.get('name'))}-${hash}.${type}`;
    await fs.mkdir(path.join(imagesDir, folder), { recursive: true });
    await fs.writeFile(path.join(imagesDir, folder, name), bytes);
    return { path: `/images/${folder}/${name}` };
  }

  // Pictures for the panel's own previews. Only files inside public/images.
  async function servePicture(res, url) {
    const relative = decodeURIComponent(url.pathname.slice('/file'.length));
    const file = path.resolve(dir, 'public', `.${relative}`);
    if (!file.startsWith(imagesDir + path.sep) || !/\.(webp|png|jpe?g|svg)$/i.test(file)) throw new Refused(404, 'Not found.');
    const bytes = await fs.readFile(file).catch(() => { throw new Refused(404, 'Not found.'); });
    const ext = path.extname(file).slice(1).toLowerCase();
    res.setHeader('Content-Type', { svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[ext]);
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.end(bytes);
  }

  async function history() {
    const out = (await git(dir, ['log', '-25', '--format=%h%x1f%cI%x1f%s', '--', CONTENT])).out;
    return out ? out.split('\n').map((line) => { const [sha, date, subject] = line.split('\x1f'); return { sha, date, subject }; }) : [];
  }

  async function version(sha) {
    if (!isCommit(sha)) throw new Refused(400, 'Unknown version.');
    const shown = await git(dir, ['show', `${sha}:${CONTENT}`], { allowFail: true });
    if (!shown.ok) throw new Refused(404, 'That version has no saved content.');
    return JSON.parse(shown.out);
  }

  async function publish(message) {
    const { branch } = await status();
    if (branch !== BRANCH) throw new Refused(409, `The portfolio folder is on the branch "${branch}". Switch it to ${BRANCH} first.`);
    const content = await readContent();
    const errors = checkContent(content);
    if (errors.length) throw new Refused(422, errors[0]);
    const files = [CONTENT, ...imagePaths(content).map((p) => `public${p}`).filter((p) => existsSync(path.join(dir, p)))];
    await git(dir, ['add', '--', ...files]);
    const staged = (await git(dir, ['diff', '--cached', '--name-only', '--', ...files])).out;
    if (staged) {
      const subject = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Update the portfolio content';
      await git(dir, ['commit', '-m', `Portfolio: ${subject}`, '-m', 'Published from the Admin Panel.', '--', ...files]);
    }
    // Bring in anything pushed from elsewhere first, keeping this commit on top.
    await git(dir, ['fetch', 'origin', BRANCH]);
    const behind = Number((await git(dir, ['rev-list', '--count', `HEAD..origin/${BRANCH}`])).out || 0);
    if (behind > 0) {
      const rebased = await git(dir, ['rebase', '--autostash', `origin/${BRANCH}`], { allowFail: true });
      if (!rebased.ok) {
        await git(dir, ['rebase', '--abort'], { allowFail: true });
        throw new Refused(409, 'GitHub has changes to the same content. Ask for help merging them, then publish again.');
      }
    }
    const ahead = Number((await git(dir, ['rev-list', '--count', `origin/${BRANCH}..HEAD`])).out || 0);
    if (!ahead) return { published: false };
    await git(dir, ['push', 'origin', `HEAD:${BRANCH}`]);
    return { published: true, sha: (await git(dir, ['rev-parse', '--short', 'HEAD'])).out };
  }

  // The site running from this computer, to check changes before publishing.
  function startPreview() {
    if (preview) return;
    const next = path.join(dir, 'node_modules', 'next', 'dist', 'bin', 'next');
    if (!existsSync(next)) throw new Refused(500, 'Run "npm install" in the portfolio folder first.');
    const child = spawn(process.execPath, [next, 'dev', '-p', String(PREVIEW_PORT)], { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const current = { child, ready: false, output: '' };
    preview = current;
    previewFailed = '';
    const keep = (chunk) => { current.output = (current.output + String(chunk)).slice(-4000); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    // Ready once the page itself answers, not when the server says so.
    const probe = async () => {
      for (let i = 0; i < 90 && preview === current; i += 1) {
        try {
          const reply = await fetch(`http://localhost:${PREVIEW_PORT}/`, { signal: AbortSignal.timeout(20000) });
          if (reply.ok) { current.ready = true; return; }
        } catch { /* still starting */ }
        await new Promise((done) => setTimeout(done, 1000));
      }
    };
    probe();
    child.on('exit', () => {
      if (preview !== current) return;
      preview = null;
      const lines = current.output.split('\n').map((line) => line.trim()).filter(Boolean);
      const errors = lines.filter((line) => /error/i.test(line));
      const said = (errors.length ? errors : lines).slice(-2).join(' ').slice(0, 300);
      previewFailed = `The preview stopped.${said ? ` It said: ${said}` : ''} Try again, or run "npm run dev" in the portfolio folder to see why.`;
    });
  }

  const stopPreview = () => { const running = preview; preview = null; running?.child.kill(); };

  return {
    name: 'portfolio-admin',
    apply: 'serve',
    configureServer(server) {
      server.httpServer?.once('close', stopPreview);
      process.once('exit', stopPreview);
      server.middlewares.use('/__portfolio', async (req, res) => {
        const url = new URL(req.url, 'http://local');
        try {
          if (req.method === 'GET' && url.pathname.startsWith('/file/')) { await servePicture(res, url); return; }
          await checkAdmin(req, env);
          if (!ready()) throw new Refused(404, `No portfolio found at ${dir}. Set PORTFOLIO_DIR in .env.local.`);
          const route = `${req.method} ${url.pathname}`;
          if (route === 'GET /state') return send(res, 200, { content: await readContent(), status: await status() });
          if (route === 'PUT /content') { const body = await readJson(req); await writeContent(body.content); return send(res, 200, { status: await status() }); }
          if (route === 'POST /image') return send(res, 200, await saveImage(req, url));
          if (route === 'POST /publish') { const body = await readJson(req); const result = await publish(body.message); return send(res, 200, { ...result, status: await status() }); }
          if (route === 'POST /discard') { await git(dir, ['checkout', '--', CONTENT]); return send(res, 200, { content: await readContent(), status: await status() }); }
          if (route === 'GET /history') return send(res, 200, { history: await history() });
          if (route === 'GET /version') return send(res, 200, { content: await version(url.searchParams.get('sha')) });
          if (route === 'POST /preview') { startPreview(); return send(res, 200, { status: await status() }); }
          if (route === 'POST /preview/stop') { stopPreview(); return send(res, 200, { status: await status() }); }
          throw new Refused(404, 'Not found.');
        } catch (error) {
          const status = error instanceof Refused ? error.status : 500;
          send(res, status, { error: error instanceof Refused ? error.message : 'Something went wrong on this computer. Try again.', errors: error.errors });
          if (!(error instanceof Refused)) console.error('[portfolio]', error);
        }
      });
    },
  };
}
