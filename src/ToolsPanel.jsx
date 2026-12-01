import { useEffect, useState } from 'react';
import {
  ArrowDown, ArrowUp, BookOpen, Calculator, ChartColumn, Eye, EyeOff, FileSpreadsheet, FileText, Globe, Image, LayoutTemplate,
  Megaphone, Package, Palette, PenTool, Plus, Presentation, Save, Sparkles, Trash2, Upload, Video, WandSparkles, X,
  Check, ExternalLink, Undo2, Ban,
} from 'lucide-react';
import { supabase } from './supabase';
import { adminCall } from './adminApi';
import { makeCover } from './coverImage';
import { useConfirm } from './confirmDialog';
import { safeHref } from './security';
import './tools.css';

// Tools in the app's Library (Library > Tools): the owner's web apps, opened
// inside the mobile app with no address bar. The database checks everything
// again (admin_app_tool_*); the app only ever sees names, lines and icons, and
// gets a tool's link when a signed-in learner opens it. A tool can come with
// chosen packages: the database then gives its link only to those members
// (Premium includes Business, as with courses), lifetime accounts and admins.

export const TOOL_ICONS = {
  presentation: Presentation, package: Package, 'file-text': FileText, image: Image, video: Video, 'pen-tool': PenTool,
  calculator: Calculator, sparkles: Sparkles, 'layout-template': LayoutTemplate, megaphone: Megaphone, 'book-open': BookOpen,
  'wand-sparkles': WandSparkles, 'chart-column': ChartColumn, palette: Palette, 'file-spreadsheet': FileSpreadsheet, globe: Globe,
};

async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw new Error(error.message);
  return data;
}

const fileBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

const blank = () => ({ name: '', description: '', url: '', icon: 'sparkles', image_url: '', is_active: true, package_ids: [] });

// Who opens a tool, as the database worked it out (opens_for: the ticked
// packages and those above them): "Premium only", "Business and Premium",
// or everyone when no package is ticked.
export function packagesLabel(tool) {
  const names = (tool.opens_for || []).map((p) => p.name || p.id);
  if (!names.length) return 'Everyone signed in';
  return names.length === 1 ? `${names[0]} only` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function ToolIcon({ tool, size = 22 }) {
  const Icon = TOOL_ICONS[tool.icon] || Sparkles;
  return <span className="tl-icon">{tool.image_url ? <img src={tool.image_url} alt="" /> : <Icon width={size} height={size} />}</span>;
}

function Editor({ initial, packages, onSaved, onClose }) {
  const [tool, setTool] = useState(initial
    ? { ...blank(), ...initial, image_url: initial.image_url || '', package_ids: initial.package_ids || [] } : blank());
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const set = (key, value) => setTool((t) => ({ ...t, [key]: value }));
  const togglePackage = (id) => setTool((t) => ({
    ...t, package_ids: t.package_ids.includes(id) ? t.package_ids.filter((x) => x !== id) : [...t.package_ids, id],
  }));
  // Packages on sale, plus any no longer on sale that this tool still comes with.
  const choices = (packages || []).filter((p) => !p.archived || tool.package_ids.includes(p.id));

  const uploadLogo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const logo = await makeCover(file);
      const { url } = await adminCall('shop-upload', { type: 'cover', filename: file.name, content_type: logo.type, file_b64: await fileBase64(logo) });
      set('image_url', url);
    } catch (err) { setError(err.message); } finally { setUploading(false); }
  };

  const save = async () => {
    setError('');
    if (tool.name.trim().length < 2) return setError('Give the tool a name.');
    if (!/^https:\/\/\S+$/.test(tool.url.trim())) return setError('The link must start with https://');
    setBusy(true);
    try {
      // Without the package list the tool keeps the packages it has.
      const { package_ids: packageIds, ...rest } = tool;
      const saved = await rpc('admin_app_tool_save', { p_tool: { ...rest, url: tool.url.trim(), ...(packages ? { package_ids: packageIds } : {}) } });
      if (packages && packageIds.length && !Array.isArray(saved?.package_ids)) {
        throw new Error('The tool was saved, but not its packages: the database update for packages is not live yet.');
      }
      onSaved(saved);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <section className="card tl">
      <div className="tl-head">
        <div><h2>{tool.id ? 'Edit tool' : 'Add a tool'}</h2><p className="tl-muted">Learners see the name, the short line and the icon. The link is never shown in the app.</p></div>
        <button type="button" className="tl-round" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      <div className="tl-two">
        <label className="tl-field">Name<input value={tool.name} maxLength={60} placeholder="Presentation creator" onChange={(e) => set('name', e.target.value)} /></label>
        <label className="tl-field">Short line<input value={tool.description} maxLength={160} placeholder="Tengeneza slides kwa dakika chache" onChange={(e) => set('description', e.target.value)} /></label>
      </div>
      <label className="tl-field">Link<input value={tool.url} maxLength={500} placeholder="https://..." onChange={(e) => set('url', e.target.value)} /></label>
      <div className="tl-field">Icon
        <div className="tl-icons">
          {Object.entries(TOOL_ICONS).map(([key, Icon]) => (
            <button type="button" key={key} className={tool.icon === key ? 'active' : ''} onClick={() => set('icon', key)} aria-label={key} title={key}><Icon /></button>
          ))}
        </div>
      </div>
      <div className="tl-field">Logo (optional, shown instead of the icon)
        <div className="tl-row-inline">
          <ToolIcon tool={tool} />
          {uploading ? <span className="tl-muted">Uploading…</span> : <label className="tl-btn"><Upload />{tool.image_url ? 'Replace' : 'Upload'}<input type="file" accept="image/*" hidden onChange={uploadLogo} /></label>}
          {tool.image_url && !uploading && <button type="button" className="tl-btn danger" onClick={() => set('image_url', '')}><Trash2 />Remove</button>}
        </div>
      </div>
      <div className="tl-field">Who can open it
        <span className="tl-muted">Tick the packages this tool comes with. Premium members also open Business tools, as with courses. With none ticked, everyone signed in can open it. Lifetime accounts open every tool.</span>
      </div>
      {!packages ? <p className="tl-muted">Loading the packages… If they do not load, close and open the tool again. Saving now keeps its packages as they are.</p>
        : <div className="tl-packages">
          {choices.map((p) => (
            <label className="tl-check" key={p.id}>
              <input type="checkbox" checked={tool.package_ids.includes(p.id)} onChange={() => togglePackage(p.id)} />
              {p.name}{p.archived ? ' (archived)' : !p.active ? ' (not on sale)' : ''}
            </label>
          ))}
        </div>}
      <label className="tl-check"><input type="checkbox" checked={tool.is_active} onChange={(e) => set('is_active', e.target.checked)} />Show in the app</label>
      {error && <p className="tl-error" role="alert">{error}</p>}
      <div className="tl-actions">
        <span className="tl-spacer" />
        <button type="button" className="tl-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="tl-btn primary" disabled={busy || uploading} onClick={save}><Save />{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  );
}

const STATUS = { pending: 'Waiting for you', published: 'In the Library', rejected: 'Rejected' };

// Instructors' tools (sent from the app's Tools tab). Nothing reaches learners
// until it is approved here; a published tool can be taken down at any time.
// Each tool opens outside the app, in the phone's browser, with no file bridge.
function CreatorTools({ reportError }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmBox, ask] = useConfirm();
  const load = async () => {
    try { setRows(await rpc('admin_creator_tools')); } catch (e) { reportError(e.message); setRows([]); }
  };
  useEffect(() => { load(); }, []);
  const review = async (t, publish) => {
    if (!publish && t.status === 'published' && !(await ask(`Take "${t.name}" out of the Library?`,
      { action: 'Take down', danger: true, detail: 'Learners stop seeing it within about a minute. You can put it back later.' }))) return;
    setBusy(true);
    try { await rpc('review_creator_tool', { p_id: t.id, p_publish: publish }); await load(); }
    catch (e) { reportError(e.message); } finally { setBusy(false); }
  };
  const waiting = rows?.filter((t) => t.status === 'pending').length ?? 0;
  return (
    <section className="card tl">
      {confirmBox}
      <div className="tl-head">
        <div>
          <h2>Instructors' tools{waiting ? ` (${waiting} waiting)` : ''}</h2>
          <p className="tl-muted">Open each link and check it before approving. Approved tools show the instructor's name, and learners can message them on WhatsApp.</p>
        </div>
      </div>
      {!rows ? <div className="loading">Loading…</div> : !rows.length ? <div className="empty">No tools from instructors yet.</div> : rows.map((t) => {
        const href = safeHref(t.url);
        return (
          <div className="tl-item" key={t.id}>
            <span className="tl-icon"><img src={safeHref(t.image_url)} alt="" /></span>
            <div className="tl-item-main">
              <strong>{t.name}</strong>
              <small>{t.creator}{t.handle ? ` (@${t.handle})` : ''} · {STATUS[t.status] || t.status} · WhatsApp +{t.whatsapp}</small>
              {t.description && <small>{t.description}</small>}
              {href ? <a href={href} target="_blank" rel="noopener noreferrer"><small><ExternalLink width={12} height={12} /> {href}</small></a> : <small>Link not shown: not a web address</small>}
            </div>
            {t.status === 'pending' && <>
              <button type="button" className="tl-btn primary" disabled={busy} onClick={() => review(t, true)}><Check />Approve</button>
              <button type="button" className="tl-btn" disabled={busy} onClick={() => review(t, false)}><X />Reject</button>
            </>}
            {t.status === 'published' && <button type="button" className="tl-btn" disabled={busy} onClick={() => review(t, false)}><Ban />Take down</button>}
            {t.status === 'rejected' && <button type="button" className="tl-btn" disabled={busy} onClick={() => review(t, true)}><Undo2 />Publish</button>}
          </div>
        );
      })}
    </section>
  );
}

export default function ToolsPanel({ reportError }) {
  const [tools, setTools] = useState(null);
  const [packages, setPackages] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmBox, ask] = useConfirm();

  const load = async () => {
    try { setTools(await rpc('admin_app_tools')); } catch (e) { reportError(e.message); }
  };
  useEffect(() => {
    load();
    rpc('admin_package_catalog').then((c) => setPackages(c?.packages || [])).catch((e) => reportError(e.message));
  }, []);

  const act = async (work) => {
    setBusy(true);
    try { await work(); } catch (e) { reportError(e.message); } finally { setBusy(false); }
  };
  const move = (i, by) => act(async () => {
    const ids = tools.map((t) => t.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    setTools(await rpc('admin_app_tools_order', { p_ids: ids }));
  });
  const toggle = (t) => act(async () => { await rpc('admin_app_tool_save', { p_tool: { ...t, is_active: !t.is_active } }); await load(); });
  const remove = async (t) => {
    if (!(await ask(`Delete "${t.name}"?`, { action: 'Delete', danger: true, detail: 'It disappears from the app for everyone.' }))) return;
    act(async () => { await rpc('admin_app_tool_delete', { p_tool: t.id }); await load(); });
  };

  if (editing) {
    return <Editor initial={editing === 'new' ? null : editing} packages={packages} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />;
  }
  return (
    <>
    <section className="card tl">
      {confirmBox}
      <div className="tl-head">
        <div><h2>Tools</h2><p className="tl-muted">Your web apps in the app's Library &gt; Tools. They open inside the app, and learners must be signed in. Changes show in the app within about a minute.</p></div>
        <button type="button" className="tl-btn primary" onClick={() => setEditing('new')}><Plus />Add a tool</button>
      </div>
      {!tools ? <div className="loading">Loading tools…</div> : !tools.length ? <div className="empty">No tools yet. Press Add a tool.</div> : tools.map((t, i) => (
        <div className="tl-item" key={t.id}>
          <ToolIcon tool={t} />
          <div className="tl-item-main">
            <strong>{t.name}</strong>
            <small>{t.description || 'No short line'} · {t.is_active ? 'Shown' : 'Hidden'} · {packagesLabel(t)} · opened {Number(t.open_count || 0).toLocaleString()} {Number(t.open_count) === 1 ? 'time' : 'times'}</small>
          </div>
          <button type="button" className="tl-round" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp /></button>
          <button type="button" className="tl-round" disabled={busy || i === tools.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown /></button>
          <button type="button" className="tl-btn" disabled={busy} onClick={() => toggle(t)}>{t.is_active ? <EyeOff /> : <Eye />}{t.is_active ? 'Hide' : 'Show'}</button>
          <button type="button" className="tl-btn" onClick={() => setEditing(t)}>Edit</button>
          <button type="button" className="tl-round danger" disabled={busy} onClick={() => remove(t)} aria-label={`Delete ${t.name}`}><Trash2 /></button>
        </div>
      ))}
    </section>
    <CreatorTools reportError={reportError} />
    </>
  );
}
