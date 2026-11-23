import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, ExternalLink, History, ImagePlus, MonitorPlay, Plus, RefreshCw, Save, Trash2, Upload, X } from 'lucide-react';
import { pictureUrl, portfolioCall, preparePicture } from './portfolioApi';
import { registerUnsaved } from './unsavedChanges';
import './landing-cms.css';
import './portfolio.css';

// Portfolio tab: edits baraka-stephan.dev. Save writes the content to the
// portfolio folder on this computer, Preview runs the site locally, and
// Publish sends it to GitHub, after which Cloudflare updates the live site in
// about a minute. See portfolio/server.js.

const PAGES = [
  ['profile', 'Profile'],
  ['courses', 'Courses on Home'],
  ['sections', 'Sections and menu'],
  ['services', 'Services'],
  ['projects', 'Projects'],
  ['products', 'Products'],
  ['templates', 'Templates'],
  ['links', 'Social links'],
  ['words', 'Buttons and Google'],
  ['history', 'History'],
];
const SECTION_NAMES = { services: 'Services', projects: 'Projects', products: 'Products', templates: 'Templates' };
const SERVICE_ICONS = ['kozi', 'bot', 'code', 'web', 'rocket', 'pen', 'app', 'file', 'book', 'layout', 'gift', 'crown'];
const SOCIAL_ICONS = ['tiktok', 'instagram', 'facebook', 'youtube', 'x', 'linkedin', 'github'];

// Picture sizes: the long side in pixels after upload.
const SIZES = { photo: 800, background: 2200, services: 1200, products: 1200, templates: 1600 };

// ---- Small form parts -------------------------------------------------------

function Text({ label, hint, value, onChange, multiline, rows = 3, placeholder, disabled }) {
  return <label className="pf-field">{label}
    {multiline
      ? <textarea rows={rows} maxLength={5000} value={value ?? ''} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      : <input maxLength={5000} value={value ?? ''} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} />}
    {hint && <small className="pf-hint">{hint}</small>}
  </label>;
}

// A list of short texts, one per line.
function Lines({ label, hint, value, onChange, disabled, rows = 4 }) {
  const [draft, setDraft] = useState((value || []).join('\n'));
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setDraft((value || []).join('\n')); } }, [value]);
  return <label className="pf-field">{label}
    <textarea rows={rows} value={draft} disabled={disabled} onChange={(e) => {
      setDraft(e.target.value);
      const next = e.target.value.split('\n').map((line) => line.trim()).filter(Boolean);
      last.current = next;
      onChange(next);
    }} />
    <small className="pf-hint">{hint || 'One per line.'}</small>
  </label>;
}

function Check({ label, value, onChange, disabled }) {
  return <label className="cms-check"><input type="checkbox" checked={Boolean(value)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}

function Choice({ label, value, options, onChange, disabled }) {
  const all = options.includes(value) || !value ? options : [value, ...options];
  return <label className="pf-field">{label}
    <select value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {all.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>;
}

function Picture({ label, hint, value, onChange, folder, size, name, upload, disabled }) {
  const input = useRef(null);
  return <div className="pf-field">
    <span>{label}</span>
    <div className="pf-picture">
      {value ? <img src={pictureUrl(value)} alt="" /> : <div className="pf-empty-picture"><ImagePlus /></div>}
      <div className="cms-actions">
        <button type="button" className="secondary" disabled={disabled} onClick={() => input.current?.click()}><Upload />{value ? 'Change' : 'Upload'}</button>
        {value && <button type="button" className="secondary" disabled={disabled} onClick={() => onChange('')}><X />Remove</button>}
      </div>
      <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) { const path = await upload(file, folder, size, name); if (path) onChange(path); }
      }} />
    </div>
    {hint && <small className="pf-hint">{hint}</small>}
  </div>;
}

// A list of entries that open and close, with move, hide and remove.
function Entries({ items, onChange, title, blank, render, addLabel, fixed, disabled }) {
  const move = (from, to) => { const next = [...items]; [next[from], next[to]] = [next[to], next[from]]; onChange(next); };
  const set = (index, entry) => onChange(items.map((old, i) => (i === index ? entry : old)));
  return <div className="pf-entries">
    {items.map((item, index) => {
      const hidden = 'hidden' in item ? item.hidden : item.show === false;
      return <details key={index} className={`cms-entry pf-entry ${hidden ? 'is-hidden' : ''}`}>
        <summary>
          <strong>{title(item, index) || 'New entry'}</strong>
          {hidden && <span className="pf-badge">Hidden</span>}
          <span className="cms-actions" onClick={(e) => e.preventDefault()}>
            {'hidden' in item && <button type="button" disabled={disabled} title={item.hidden ? 'Show on the site' : 'Hide from the site'} aria-label={item.hidden ? 'Show on the site' : 'Hide from the site'} onClick={() => set(index, { ...item, hidden: !item.hidden })}>{item.hidden ? <EyeOff /> : <Eye />}</button>}
            <button type="button" disabled={disabled || index === 0} aria-label="Move up" title="Move up" onClick={() => move(index, index - 1)}><ArrowUp /></button>
            <button type="button" disabled={disabled || index === items.length - 1} aria-label="Move down" title="Move down" onClick={() => move(index, index + 1)}><ArrowDown /></button>
            {!fixed && <button type="button" disabled={disabled} aria-label="Remove" title="Remove" onClick={() => { if (window.confirm(`Remove "${title(item, index) || 'this entry'}"?`)) onChange(items.filter((_, i) => i !== index)); }}><Trash2 /></button>}
          </span>
        </summary>
        <div className="cms-fields pf-entry-body">{render(item, (entry) => set(index, entry), index)}</div>
      </details>;
    })}
    {!fixed && <button type="button" className="secondary" disabled={disabled || items.length >= 100} onClick={() => onChange([...items, structuredClone(blank)])}><Plus />{addLabel}</button>}
  </div>;
}

// field('name') gives the value and onChange for one key of an object.
const fields = (object, setObject) => (key) => ({ value: object?.[key], onChange: (value) => setObject({ ...object, [key]: value }) });

// ---- The tab ----------------------------------------------------------------

export default function PortfolioPanel() {
  const [content, setContent] = useState(null);
  const [saved, setSaved] = useState('');
  const [status, setStatus] = useState(null);
  const [page, setPage] = useState('profile');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [problems, setProblems] = useState([]);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [history, setHistory] = useState(null);
  const dirty = content !== null && JSON.stringify(content) !== saved;
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  useEffect(() => registerUnsaved(() => dirtyRef.current), []);

  const run = async (label, work) => {
    setBusy(label); setError(''); setProblems([]); setMessage('');
    try { return await work(); }
    catch (e) { setError(e.message); setProblems(e.errors?.length > 1 ? e.errors : []); return null; }
    finally { setBusy(''); }
  };

  const load = useCallback(() => run('Loading', async () => {
    const data = await portfolioCall('GET', '/state');
    setContent(data.content); setSaved(JSON.stringify(data.content)); setStatus(data.status);
  }), []);
  useEffect(() => { load(); }, [load]);

  // While the local preview starts, check every two seconds until it is up.
  useEffect(() => {
    if (!status?.preview || status.preview.ready) return undefined;
    const timer = setTimeout(async () => {
      try { const data = await portfolioCall('GET', '/state'); setStatus(data.status); } catch { /* the next tick tries again */ }
    }, 2000);
    return () => clearTimeout(timer);
  }, [status]);

  const save = () => run('Saving', async () => {
    const data = await portfolioCall('PUT', '/content', { body: { content } });
    setSaved(JSON.stringify(content)); setStatus(data.status);
    setMessage('Saved on this computer. Publish to put it on baraka-stephan.dev.');
    return true;
  });

  const publish = async () => {
    if (!window.confirm('Publish to baraka-stephan.dev? Visitors will see these changes in about a minute.')) return;
    if (dirty && !(await save())) return;
    await run('Publishing', async () => {
      const data = await portfolioCall('POST', '/publish', { body: { message: note } });
      setStatus(data.status); setNote('');
      setMessage(data.published ? `Published (${data.sha}). baraka-stephan.dev updates in about a minute.` : 'Nothing new to publish: the live site already has these changes.');
      setHistory(null);
    });
  };

  const discard = () => {
    if (!window.confirm('Throw away every change that is not published yet, including saved ones?')) return;
    run('Discarding', async () => {
      const data = await portfolioCall('POST', '/discard');
      setContent(data.content); setSaved(JSON.stringify(data.content)); setStatus(data.status);
      setMessage('Back to the published version.');
    });
  };

  const startPreview = () => run('Starting preview', async () => {
    if (dirty && !(await portfolioCall('PUT', '/content', { body: { content } }).then(() => { setSaved(JSON.stringify(content)); return true; }))) return;
    const data = await portfolioCall('POST', '/preview');
    setStatus(data.status);
    setMessage('The preview shows saved changes. Keep it open: it updates every time you save.');
  });

  const upload = (file, folder, size, name) => run('Uploading picture', async () => {
    const picture = await preparePicture(file, size);
    const data = await portfolioCall('POST', `/image?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(name || file.name)}`, { file: picture });
    setMessage('Picture added. Save or publish to use it.');
    return data.path;
  });

  const openHistory = () => run('Loading history', async () => { setHistory((await portfolioCall('GET', '/history')).history); });
  useEffect(() => { if (page === 'history' && !history && content) openHistory(); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  const restore = (version) => {
    if (dirty && !window.confirm('Replace your unsaved edits with this version?')) return;
    run('Loading version', async () => {
      const data = await portfolioCall('GET', `/version?sha=${version.sha}`);
      setContent(data.content);
      setMessage(`Loaded the version from ${new Date(version.date).toLocaleString()}. Save or publish to use it.`);
    });
  };

  if (!content) {
    return <section className="card cms pf">
      <div className="card-head"><h2>Portfolio</h2><p>Your personal site, baraka-stephan.dev.</p></div>
      {error ? <><div className="alert error" role="alert">{error}</div><button className="secondary" onClick={load}><RefreshCw />Try again</button></> : <p>Loading the portfolio…</p>}
    </section>;
  }

  const set = (key) => (value) => setContent((old) => ({ ...old, [key]: value }));
  const lock = Boolean(busy);
  const p = fields(content.profile, set('profile'));
  const changedFiles = status?.changed?.length || 0;
  const state = dirty ? 'Unsaved edits' : status?.unpublished ? 'Saved on this computer, not published yet' : 'Everything is live';

  return <section className="card cms pf">
    <div className="card-head"><h2>Portfolio</h2><p>Everything on baraka-stephan.dev. Edit, save, check the preview, then publish.</p></div>

    <div className="pf-bar">
      <div className="pf-state">
        <span className={`pf-dot ${dirty ? 'warn' : status?.unpublished ? 'info' : 'ok'}`} />
        <div><strong>{busy ? `${busy}…` : state}</strong>
          <small>Last published change: {status?.last?.subject} · {status?.last?.date ? new Date(status.last.date).toLocaleString() : ''}</small></div>
      </div>
      <div className="cms-actions">
        <button className="secondary" disabled={lock || !dirty} onClick={save}><Save />Save</button>
        {status?.preview
          ? <a className={`secondary pf-link ${status.preview.ready ? '' : 'is-waiting'}`} href={status.preview.ready ? status.preview.url : undefined} target="_blank" rel="noopener noreferrer"><MonitorPlay />{status.preview.ready ? 'Open preview' : 'Preview starting…'}</a>
          : <button className="secondary" disabled={lock} onClick={startPreview}><MonitorPlay />Preview</button>}
        <a className="secondary pf-link" href={status?.live} target="_blank" rel="noopener noreferrer"><ExternalLink />Live site</a>
      </div>
    </div>

    <div className="pf-publish">
      <input value={note} maxLength={100} disabled={lock} placeholder="What changed? (optional, for History)" onChange={(e) => setNote(e.target.value)} />
      <button className="primary" disabled={lock || (!dirty && !status?.unpublished)} onClick={publish}><Upload />Publish</button>
      {(status?.unpublished || dirty) && <button className="secondary" disabled={lock} onClick={discard}>Discard changes</button>}
    </div>
    {changedFiles > 0 && !dirty && <p className="pf-hint">{changedFiles} file{changedFiles > 1 ? 's' : ''} waiting to be published.</p>}

    {error && <div className="alert error" role="alert">{error}{problems.length > 1 && <ul className="pf-problems">{problems.slice(1, 8).map((item) => <li key={item}>{item}</li>)}</ul>}</div>}
    {message && <div className="alert success" role="status">{message}</div>}
    {status?.previewFailed && !status.preview && <div className="alert error" role="alert">{status.previewFailed}</div>}

    <div className="cms-layout">
      <aside aria-label="Portfolio parts">{PAGES.map(([id, label]) => <button key={id} className={page === id ? 'active' : ''} onClick={() => setPage(id)}>{label}</button>)}</aside>
      <div className="cms-editor">
        <h3>{PAGES.find(([id]) => id === page)?.[1]}</h3>

        {page === 'profile' && <div className="cms-fields">
          <Picture label="Photo" hint="Square works best. Empty shows your initials." folder="profile" size={SIZES.photo} name="photo" upload={upload} disabled={lock} {...p('photo')} />
          <Text label="Full name" {...p('name')} />
          <Check label="Show the blue verified tick" {...p('verified')} />
          <Text label="Role" hint="The line under your name." {...p('role')} />
          <Text label="Location" {...p('location')} />
          <Text label="Bio" multiline {...p('bio')} />
          <Text label="WhatsApp number" hint="Digits with the country code, no + or spaces, for example 255712345678. Empty hides every WhatsApp button." {...p('whatsapp')} />
          <Text label="WhatsApp message" hint="Already typed when someone taps Wasiliana nami." multiline rows={2} {...p('whatsappText')} />
          <Text label="Service message" hint="Typed when someone asks about a service. {name} becomes the service name." multiline rows={2} {...p('serviceText')} />
          <Text label="Phone for the call button" hint="Empty hides the call button." {...p('phone')} />
          <Text label="Email" hint="Empty hides the email button." {...p('email')} />
          <Picture label="Background picture" hint="A photo behind the glass. Empty shows the moving sand." folder="profile" size={SIZES.background} name="background" upload={upload} disabled={lock} {...p('background')} />
        </div>}

        {page === 'courses' && <CoursesPage courses={content.courses} onChange={set('courses')} />}

        {page === 'sections' && <div className="cms-fields">
          <p className="hint">The order here is the order on the page and in the menu. A section with nothing shown is left out.</p>
          <Text label="Menu name for Home" value={content.home?.menu} onChange={(menu) => set('home')({ ...content.home, menu })} />
          <Entries fixed items={content.sections} onChange={set('sections')} disabled={lock} title={(sec) => SECTION_NAMES[sec.id]} render={(sec, change) => {
            const f = fields(sec, change);
            return <>
              <Check label="Show this section" {...f('show')} />
              <Text label="Name in the menu" {...f('menu')} />
              <Text label="Title" {...f('title')} />
              <Text label="Line under the title" multiline rows={2} {...f('intro')} />
            </>;
          }} />
        </div>}

        {page === 'services' && <Entries items={content.services} onChange={set('services')} disabled={lock} addLabel="Add a service" title={(item) => item.name}
          blank={{ hidden: false, name: '', icon: 'web', image: '', summary: '', description: '', points: [], cta: { label: '', href: '' } }}
          render={(item, change) => {
            const f = fields(item, change);
            const cta = fields(item.cta || { label: '', href: '' }, (value) => change({ ...item, cta: value }));
            return <>
              <Text label="Name" {...f('name')} />
              <Picture label="Picture" hint="Landscape, about 4:3." folder="services" size={SIZES.services} name={item.name} upload={upload} disabled={lock} {...f('image')} />
              <Choice label="Icon (shown when there is no picture)" options={SERVICE_ICONS} {...f('icon')} />
              <Text label="Short description (on the card)" multiline rows={2} {...f('summary')} />
              <Text label="Full description (in the popup)" hint="Leave an empty line to start a new paragraph." multiline rows={6} {...f('description')} />
              <Lines label="Points with ticks" {...f('points')} />
              <Text label="Button words" hint="Empty shows the WhatsApp button." placeholder="Anza kujifunza" {...cta('label')} />
              <Text label="Button link" placeholder="https://" {...cta('href')} />
            </>;
          }} />}

        {page === 'projects' && <Entries items={content.projects} onChange={set('projects')} disabled={lock} addLabel="Add a project" title={(item) => item.name}
          blank={{ hidden: false, name: '', summary: '', details: [], tags: [], href: '' }}
          render={(item, change) => {
            const f = fields(item, change);
            return <>
              <Text label="Name" {...f('name')} />
              <Text label="One line about it" {...f('summary')} />
              <Lines label="Details with ticks" {...f('details')} />
              <Lines label="Tools used" hint="One per line, for example Flutter." rows={3} {...f('tags')} />
              <Text label="Link" hint="Empty hides the Fungua button." placeholder="https://" {...f('href')} />
            </>;
          }} />}

        {page === 'products' && <div className="cms-fields">
          <Text label="Shop link" hint="Where the buy button goes when a product has no link of its own. Empty hides it." value={content.shopUrl} onChange={set('shopUrl')} />
          <Lines label="Filter buttons" hint="The product types, one per line, in this order." rows={5} value={content.productCategories} onChange={set('productCategories')} />
          <Entries items={content.products} onChange={set('products')} disabled={lock} addLabel="Add a product" title={(item) => item.name}
            blank={{ hidden: false, category: content.productCategories[0] || '', name: '', image: '', summary: '', description: '', points: [], href: '' }}
            render={(item, change) => {
              const f = fields(item, change);
              return <>
                <Choice label="Type" options={content.productCategories} {...f('category')} />
                <Text label="Name" {...f('name')} />
                <Picture label="Picture" hint="Landscape, about 4:3." folder="products" size={SIZES.products} name={item.name} upload={upload} disabled={lock} {...f('image')} />
                <Text label="Short description (on the card)" multiline rows={2} {...f('summary')} />
                <Text label="Full description (in the popup)" hint="Leave an empty line to start a new paragraph." multiline rows={5} {...f('description')} />
                <Lines label="Points with ticks" {...f('points')} />
                <Text label="Own link" hint="Empty uses the shop link." placeholder="https://" {...f('href')} />
              </>;
            }} />
        </div>}

        {page === 'templates' && <Entries items={content.templates} onChange={set('templates')} disabled={lock} addLabel="Add a template" title={(item) => item.name}
          blank={{ hidden: false, name: '', note: '', image: '', preview: '' }}
          render={(item, change) => {
            const f = fields(item, change);
            return <>
              <Text label="Name" {...f('name')} />
              <Text label="One line about it" {...f('note')} />
              <Picture label="Screenshot" hint="A landscape screenshot of the website, about 1200 x 750." folder="templates" size={SIZES.templates} name={item.name} upload={upload} disabled={lock} {...f('image')} />
              <Text label="Preview link" hint="The live website the Preview button opens." placeholder="https://" {...f('preview')} />
            </>;
          }} />}

        {page === 'links' && <Entries items={content.links} onChange={set('links')} disabled={lock} addLabel="Add a social link" title={(item) => item.label}
          blank={{ label: '', href: '', icon: 'youtube', hidden: false }}
          render={(item, change) => {
            const f = fields(item, change);
            return <>
              <Choice label="Network" options={SOCIAL_ICONS} {...f('icon')} />
              <Text label="Name (read out by screen readers)" {...f('label')} />
              <Text label="Profile link" placeholder="https://" {...f('href')} />
            </>;
          }} />}

        {page === 'words' && <div className="cms-fields">
          {(() => { const b = fields(content.buttons, set('buttons')); return <>
            <Text label="Contact button" {...b('contact')} />
            <Text label="Card link (Soma zaidi)" {...b('more')} />
            <Text label="Buy button" {...b('buy')} />
            <Text label="Template preview button" {...b('preview')} />
            <Text label="Project link button" {...b('open')} />
            <Text label="All products filter" {...b('all')} />
          </>; })()}
          {(() => { const site = fields(content.site, set('site')); return <>
            <Text label="Title in Google and browser tabs" hint="Empty uses: name | role." placeholder={`${content.profile.name} | ${content.profile.role}`} {...site('title')} />
            <Text label="Description in Google" hint="Empty uses your bio. About 150 characters." multiline rows={3} {...site('description')} />
            <Text label="Footer" hint="Empty shows © year and your name." {...site('footer')} />
          </>; })()}
        </div>}

        {page === 'history' && <div className="pf-history">
          <p className="hint">Every published version. Loading one puts it in the editor; save or publish to use it.</p>
          {!history ? <p>{busy ? 'Loading…' : ''}</p> : history.length === 0 ? <div className="empty">Nothing published from here yet.</div> :
            history.map((version) => <div className="cms-material" key={version.sha}><History /><div><strong>{version.subject}</strong><small>{new Date(version.date).toLocaleString()} · {version.sha}</small></div>
              <div className="cms-actions"><button className="secondary" disabled={lock} onClick={() => restore(version)}>Load</button></div></div>)}
        </div>}
      </div>
    </div>
  </section>;
}

function CoursesPage({ courses, onChange }) {
  const c = fields(courses, onChange);
  const free = fields(courses.free, c('free').onChange);
  const paid = fields(courses.paid, c('paid').onChange);
  return <div className="cms-fields">
    <Check label="Show the course rows on Home" {...c('show')} />
    <fieldset className="cms-list"><legend>Kozi za bure</legend><div className="cms-fields">
      <Check label="Show this row" {...free('show')} />
      <Text label="Title" {...free('title')} />
      <Text label="Line under the title" {...free('subtitle')} />
      <Text label="Topics heading" {...free('topicsTitle')} />
      <Lines label="Topics" rows={7} {...free('topics')} />
      <Text label="WhatsApp group link" hint="Empty opens a chat with you instead." placeholder="https://chat.whatsapp.com/..." {...free('whatsappGroup')} />
      <Text label="Message when there is no group link" multiline rows={2} {...free('whatsappText')} />
      <Text label="Join button" {...free('joinLabel')} />
    </div></fieldset>
    <fieldset className="cms-list"><legend>Kozi za kulipia</legend><div className="cms-fields">
      <Check label="Show this row" {...paid('show')} />
      <Text label="Title" {...paid('title')} />
      <Text label="Line under the title" hint="Shown when there are no prices." {...paid('subtitle')} />
      <Text label="Words before the lowest price" hint="For example Kuanzia. Empty shows the line above instead." {...paid('fromLabel')} />
      <Text label="Note under each package" {...paid('note')} />
      <Text label="Topics heading" {...paid('topicsTitle')} />
      <Text label="Join button" {...paid('joinLabel')} />
      <Text label="Join link" placeholder="https://" {...paid('signupUrl')} />
      <Check label="Read packages and prices live from Landing CMS > Pricing" {...paid('livePrices')} />
      <p className="pf-hint">{courses.paid.livePrices ? 'The packages below show only until the live prices load, or if they cannot.' : 'The packages below are shown as they are.'}</p>
      <Text label="Currency" {...paid('currency')} />
      <Entries items={courses.paid.packages} onChange={paid('packages').onChange} addLabel="Add a package" title={(item) => `${item.name} · ${item.price}`}
        blank={{ name: '', price: '', includesBusiness: false, courses: [] }}
        render={(item, change) => {
          const f = fields(item, change);
          return <>
            <Text label="Name" {...f('name')} />
            <Text label="Price" hint="As shown, for example 20,000." {...f('price')} />
            <Check label="Also includes the courses of the first package" {...f('includesBusiness')} />
            <Lines label="Courses" rows={6} {...f('courses')} />
          </>;
        }} />
      <Lines label="Added to every package" {...paid('extras')} />
    </div></fieldset>
  </div>;
}
