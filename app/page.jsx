'use client';

import { useEffect, useMemo, useState } from 'react';

const isExternal = event => /non-vitian|\/non|external/i.test(event.audience || '');
const isFree = event => /free/i.test(event.price || '');
const eventPrice = value => isFree({ price: value }) ? 0 : Number(String(value).replace(/[^\d.]/g, '')) || 0;

export default function Home() {
  const [events, setEvents] = useState([]), [clubs, setClubs] = useState([]), [loading, setLoading] = useState(true);
  const [error, setError] = useState(''), [query, setQuery] = useState(''), [club, setClub] = useState('0');
  const [audience, setAudience] = useState('all'), [fee, setFee] = useState('all'), [sort, setSort] = useState('date-asc');
  const [selected, setSelected] = useState(null), [details, setDetails] = useState(null), [loginOpen, setLoginOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false), [account, setAccount] = useState(null);
  const [user, setUser] = useState(null), [login, setLogin] = useState({ username: '', password: '', validateVitian: '1' });
  const [authLoading, setAuthLoading] = useState('');
  const [registerOpen, setRegisterOpen] = useState(false);

  const token = () => typeof window === 'undefined' ? null : sessionStorage.getItem('session_id');
  const load = async (clubId = club) => { setLoading(true); setError(''); try { const response = await fetch(`/api/events?clubId=${encodeURIComponent(clubId)}`); if (!response.ok) throw new Error(`EventHub returned ${response.status}`); const data = await response.json(); setEvents(data.events || []); if (data.clubs?.length) setClubs(data.clubs); } catch (err) { setError(err.message); } finally { setLoading(false); } };
  useEffect(() => { load('0'); setUser(sessionStorage.getItem('session_username')); }, []);
  const results = useMemo(() => [...events].filter(event => `${event.title} ${event.venue}`.toLowerCase().includes(query.toLowerCase()) && (audience === 'all' || audience === 'external' ? audience === 'all' || isExternal(event) : !isExternal(event)) && (fee === 'all' || fee === 'free' ? fee === 'all' || isFree(event) : !isFree(event))).sort((a, b) => { if (sort === 'name') return a.title.localeCompare(b.title); if (sort.startsWith('price')) return sort === 'price-asc' ? eventPrice(a.price) - eventPrice(b.price) : eventPrice(b.price) - eventPrice(a.price); const aDate = Date.parse(a.date) || Number.MAX_SAFE_INTEGER, bDate = Date.parse(b.date) || Number.MAX_SAFE_INTEGER; return sort === 'date-desc' ? bDate - aDate : aDate - bDate; }), [events, query, audience, fee, sort]);
  const totalFree = events.filter(isFree).length, totalExternal = events.filter(isExternal).length;
  const exportCalendar = event => { const parsed = new Date(event.date), day = Number.isNaN(parsed.valueOf()) ? new Date() : parsed, ymd = day.toISOString().slice(0, 10).replaceAll('-', ''); const escape = value => String(value || '').replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n'); const calendar = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${escape(event.id)}@vitc-event-radar\r\nDTSTART:${ymd}T090000\r\nDTEND:${ymd}T170000\r\nSUMMARY:${escape(event.title)}\r\nLOCATION:${escape(event.venue)}\r\nEND:VEVENT\r\nEND:VCALENDAR`; const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar' })); const link = document.createElement('a'); link.href = url; link.download = `${event.title.replace(/[^a-z0-9]/gi, '_')}.ics`; link.click(); URL.revokeObjectURL(url); };
  const submitLogin = async event => { event.preventDefault(); setError(''); setAuthLoading('VERIFYING YOUR EVENTHUB ACCOUNT'); try { const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(login) }); const result = await response.json(); if (!response.ok) { setError(result.error || 'Could not log in.'); return; } sessionStorage.setItem('session_id', result.sessionId); sessionStorage.setItem('session_username', result.username); setUser(result.username); setLoginOpen(false); } finally { setAuthLoading(''); } };
  const logout = () => { setAuthLoading('SIGNING YOU OUT'); setTimeout(() => { sessionStorage.clear(); setUser(null); setAccount(null); setAccountOpen(false); setAuthLoading(''); }, 450); };
  const openEvent = async event => { setSelected(event); setDetails(null); if (!token()) return; const response = await fetch('/api/event-details', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eid: event.eid, sessionId: token() }) }); if (response.status === 401) return logout(); const result = await response.json(); setDetails(result); };
  const openAccount = async () => { setAccountOpen(true); setAccount(null); const response = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: token() }) }); if (response.status === 401) return logout(); setAccount(await response.json()); };
  const changeClub = value => { setClub(value); load(value); };

  return <main className="site-shell">
    {(loading || authLoading) && <div className="sync-overlay" role="status" aria-live="polite"><div><span className="sync-mark">◈</span><p className="eyebrow">// VITC EVENT RADAR</p><strong>{authLoading || 'SYNCING EVENTHUB'}</strong><span className="sync-line"/></div></div>}
    <header><a className="brand" href="#top"><span>◈</span><div>VITC EVENT RADAR<small>CHENNAI CAMPUS · LIVE DISCOVERY</small></div></a><nav><a href="#events">EVENTS</a>{user && <button className="outline" onClick={openAccount}>MY ACCOUNT</button>}<button className="outline" onClick={() => user ? logout() : setLoginOpen(true)}>{user ? 'LOG OUT' : 'LOG IN'}</button><button className="acid small" onClick={() => load()}>↻ SYNC</button></nav></header>
    <section className="hero" id="top"><div><p className="eyebrow">// FIND YOUR NEXT THING</p><h1>MAKE YOUR<br/><i>CAMPUS</i> COUNT.</h1><p className="lede">Discover workshops, competitions, cultural events, and every chance to get involved at VIT Chennai.</p><a className="arrow-link" href="#events">EXPLORE EVENTS ↓</a></div><div className="hero-block"><b>VITC</b><span>01</span><em>⚡</em></div></section>
    <section className="stats"><Stat label="LIVE EVENTS" value={events.length}/><Stat label="FREE TO JOIN" value={totalFree}/><Stat label="OPEN TO ALL" value={totalExternal}/></section>
    <section className="content" id="events"><aside><p className="eyebrow">// DISCOVER</p><label>SEARCH<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Event name or venue"/></label><label>CLUB / CATEGORY<select value={club} onChange={e => changeClub(e.target.value)}><option value="0">All categories</option>{clubs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><Filter label="AUDIENCE" value={audience} setValue={setAudience} options={[['all', 'All'], ['vitian', 'VITians'], ['external', 'External']]}/><Filter label="ENTRY FEE" value={fee} setValue={setFee} options={[['all', 'All'], ['free', 'Free'], ['paid', 'Paid']]}/><label>SORT BY<select value={sort} onChange={e => setSort(e.target.value)}><option value="date-asc">Date · soonest</option><option value="date-desc">Date · latest</option><option value="price-asc">Fee · low to high</option><option value="price-desc">Fee · high to low</option><option value="name">Name · A to Z</option></select></label></aside>
      <div className="event-area"><div className="event-heading"><div><p className="eyebrow">// LIVE FROM EVENTHUB</p><h2>{loading ? 'LOADING EVENTS' : `${results.length} EVENTS TO EXPLORE`}</h2></div><button className="outline icon" onClick={() => load()}>↻</button></div>{error && <div className="message error">{error}</div>}{loading ? <div className="message">SYNCING LIVE EVENTS…</div> : results.length ? <div className="grid">{results.map(event => <article className="card" key={event.id}><div className="tags"><span>{event.category}</span><small>{isExternal(event) ? 'OPEN TO ALL' : 'VITIANS'}</small></div><h3>{event.title}</h3><dl><div><dt>▣</dt><dd>{event.date}</dd></div><div><dt>⌖</dt><dd>{event.venue}</dd></div><div><dt>♙</dt><dd>TEAM: {event.teamSize}</dd></div></dl><footer><div><small>ENTRY FEE</small><strong className={isFree(event) ? '' : 'paid'}>{event.price}</strong></div><div><button className="outline icon" onClick={() => exportCalendar(event)}>＋</button><button className="acid" onClick={() => openEvent(event)}>DETAILS →</button></div></footer></article>)}</div> : <div className="message">NO EVENTS MATCH THESE FILTERS.</div>}</div>
    </section>
    {selected && <Modal onClose={() => setSelected(null)}><p className="eyebrow">// EVENT INFORMATION</p>{details?.banner && <img className="event-banner" src={details.banner} alt={`${details.title || selected.title} event banner`}/>}<h2>{details?.title || selected.title}</h2><p>{selected.date} · {selected.venue}</p>{new Date(selected.date) < new Date() ? <div className="event-closed"><b>REGISTRATION CLOSED</b><p>This event took place on {selected.date}. Registration is no longer available.</p></div> : !user ? <><p>Sign in here to view full rules and submit the official registration form without leaving Event Radar.</p><button className="acid" onClick={() => { setSelected(null); setLoginOpen(true); }}>LOG IN TO REGISTER</button></> : !details ? <p className="message">LOADING EVENT DETAILS…</p> : <><p>{details.description}</p><p><b>Schedule:</b> {details.schedule}<br/><b>Venue:</b> {details.venue}</p><PortalForms forms={details.forms} sessionId={token()} registrationOnly/></>}</Modal>}
    {loginOpen && <Modal onClose={() => setLoginOpen(false)}><p className="eyebrow">// SECURE ACCESS</p><h2>LOG IN TO EVENTHUB</h2><form onSubmit={submitLogin}><label>ACCOUNT TYPE<select value={login.validateVitian} onChange={e => setLogin({ ...login, validateVitian: e.target.value })}><option value="1">VITian</option><option value="2">External user</option></select></label>{login.validateVitian === '2' && <p style={{margin:'0.5rem 0 0.25rem',fontSize:'0.82rem',color:'var(--accent, #7c9ef8)',cursor:'pointer',textDecoration:'underline'}} onClick={() => { setLoginOpen(false); setRegisterOpen(true); }}>New external user? Register here →</p>}<label>USERNAME<input required value={login.username} onChange={e => setLogin({ ...login, username: e.target.value })}/></label><label>PASSWORD<input required type="password" value={login.password} onChange={e => setLogin({ ...login, password: e.target.value })}/></label><button className="acid full">LOG IN</button></form></Modal>}
    {registerOpen && <RegisterModal onClose={() => setRegisterOpen(false)} onGoToLogin={() => { setRegisterOpen(false); setLogin({ username: '', password: '', validateVitian: '2' }); setLoginOpen(true); }}/>}
    {accountOpen && <Modal onClose={() => setAccountOpen(false)}>{!account ? <p className="message">SYNCING YOUR EVENTHUB ACCOUNT…</p> : <AccountPanel account={account} sessionId={token()} onRefresh={openAccount}/>}</Modal>}

  </main>;
}
function AccountPanel({ account, sessionId, onRefresh }) { const [tab, setTab] = useState('profile'); const tabs = [['profile', 'PROFILE DETAILS'], ['active', 'REGISTERED EVENTS'], ['teams', 'TEAM CREATION']]; const uniqueTeams = Array.from(new Map(account.teams.map(team => [team.join('|'), team])).values()).map(team => ({ eventName: team[0], teamName: team[1], status: team.slice(2).join(', ') })); return <><p className="eyebrow">// MY EVENTHUB</p><h2>{account.profile.name || 'MY ACCOUNT'}</h2><div className="tabs">{tabs.map(([id, label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>{tab === 'profile' && <dl className="profile-grid">{Object.entries(account.profile).map(([key, value]) => <div key={key}><dt>{key.replace(/([A-Z])/g, ' $1')}</dt><dd>{value || '—'}</dd></div>)}</dl>}{tab === 'active' && <RegisteredEventTable items={sortAccountEvents(account.registeredEvents)} sessionId={sessionId} empty="No registered events found."/>}{tab === 'teams' && <><EventTable items={uniqueTeams} empty="No teams found."/><PortalForms forms={account.forms} sessionId={sessionId} onSuccess={onRefresh} preferTeam/></>}</> }
function sortAccountEvents(items = []) { const today = new Date(); today.setHours(0, 0, 0, 0); return [...items].sort((a, b) => { const aDate = new Date(a.date), bDate = new Date(b.date); const aValid = !Number.isNaN(aDate.valueOf()), bValid = !Number.isNaN(bDate.valueOf()); if (!aValid || !bValid) return aValid ? -1 : bValid ? 1 : 0; const aUpcoming = aDate >= today, bUpcoming = bDate >= today; if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1; return aUpcoming ? aDate - bDate : bDate - aDate; }); }
function RegisteredEventTable({ items, sessionId, empty }) { return items?.length ? <div className="table-wrap"><table className="registered-table"><thead><tr><th>EVENT NAME</th><th>ORDER ID</th><th>EVENT DATE</th><th>EVENT VENUE</th><th>TIME</th><th>PAYMENT STATUS</th><th>RECEIPT</th><th>CERTIFICATE</th></tr></thead><tbody>{items.map((item, index) => <tr key={index}><td>{item.eventName || '—'}</td><td>{item.orderId || '—'}</td><td>{item.date || '—'}</td><td>{item.venue || '—'}</td><td>{item.time || '—'}</td><td><PayNow label={item.paymentStatus} href={item.paymentUrl} actionId={item.paymentActionId} sessionId={sessionId} orderId={item.orderId}/></td><td><ReceiptLink label={item.receipt} orderId={item.orderId}/></td><td>{item.certificate || '—'}</td></tr>)}</tbody></table></div> : <p className="message">{empty}</p>; }
function ReceiptLink({ label, orderId }) { return /receipt/i.test(label || '') && orderId ? <a className="receipt-link" href={`https://eventhubcc.vit.ac.in/EventHub/receipt/${encodeURIComponent(orderId)}`} target="_blank" rel="noreferrer">Receipt</a> : <>{label || '—'}</>; }
function PayNow({ label, href, actionId, sessionId, orderId }) { const [busy, setBusy] = useState(false); if (!/pay now/i.test(label || '')) return <>{label || '—'}</>; const open = async () => { setBusy(true); if (actionId) { const response = await fetch(`/api/actions/${actionId}/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId }) }); const result = await response.json(); if (result.url) window.open(result.url, '_blank', 'noopener'); } else window.open(href || `https://eventhubcc.vit.ac.in/EventHub/showPaymentTC/${encodeURIComponent(orderId)}`, '_blank', 'noopener'); setBusy(false); }; return <button type="button" className="table-action" onClick={open} disabled={busy}>{busy ? 'OPENING…' : 'PAY NOW ↗'}</button>; }
function EventTable({ items, empty }) { return items?.length ? <div className="table-wrap"><table><thead><tr><th>EVENT / TEAM</th><th>TEAM</th><th>STATUS / MEMBERS</th></tr></thead><tbody>{items.map((item, index) => <tr key={index}><td>{item.eventName || '—'}</td><td>{item.teamName || 'Individual'}</td><td>{item.status || '—'}</td></tr>)}</tbody></table></div> : <p className="message">{empty}</p>; }
function PortalForms({ forms = [], sessionId, onSuccess, preferTeam = false, registrationOnly = false }) { const relevant = forms.filter(form => (!preferTeam || /team|member|leader/i.test(`${form.action} ${form.fields.map(field => field.name).join(' ')}`)) && (!registrationOnly || /register/i.test(`${form.action} ${form.submitLabel}`))); return relevant.length ? <section className="portal-forms"><p className="eyebrow">// EVENTHUB ACTIONS</p>{relevant.map(form => <PortalForm key={form.id} form={form} sessionId={sessionId} onSuccess={onSuccess}/>)}</section> : <p className="message">No {preferTeam ? 'team-creation' : 'registration'} form is available for this selection.</p>; }
function PortalForm({ form, sessionId, onSuccess }) { const [values, setValues] = useState(() => Object.fromEntries(form.fields.map(field => [field.name, field.value]))); const [message, setMessage] = useState(''); const [confirming, setConfirming] = useState(false); const [success, setSuccess] = useState(false); const isRegistration = /register/i.test(`${form.action} ${form.submitLabel}`); const submit = async () => { setMessage('Submitting…'); const response = await fetch(`/api/forms/${form.id}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, values }) }); const result = await response.json(); if (result.success) { setSuccess(true); setMessage(result.message); onSuccess?.(); } else setMessage(result.error || 'Unable to submit the request.'); }; if (success) return <section className="registration-success"><span>✓</span><p className="eyebrow">// EVENTHUB CONFIRMED</p><h3>SUCCESSFULLY REGISTERED</h3><p>{message || 'Your registration has been submitted successfully.'}</p></section>; return <form className="portal-form" onSubmit={event => { event.preventDefault(); isRegistration ? setConfirming(true) : submit(); }}><h3>{isRegistration ? 'REGISTER FOR THIS EVENT' : form.submitLabel}</h3>{!isRegistration && form.fields.filter(field => !['hidden', 'checkbox', 'radio'].includes(field.type)).map(field => <label key={field.name}>{friendlyFieldLabel(field.name, field.label)}<Field field={field} value={values[field.name]} onChange={value => setValues({ ...values, [field.name]: value })}/></label>)}{confirming ? <div className="registration-confirm"><p>Do you really want to register for this event?</p><div><button type="button" className="outline" onClick={() => setConfirming(false)}>CANCEL</button><button type="button" className="acid" onClick={submit}>YES, REGISTER</button></div></div> : <button className="acid full">{isRegistration ? 'REGISTER FOR EVENT' : form.submitLabel}</button>}{message && <p className="form-message">{message}</p>}</form>; }
function friendlyFieldLabel(name, fallback) { const labels = { 'teamModel.teamname': 'TEAM NAME', 'teamModel.teamsize': 'TEAM SIZE', idParticipants: "PARTICIPANT 1'S USERNAME" }; return labels[name] || fallback.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._]/g, ' ').toUpperCase(); }
function Field({ field, value, onChange }) { if (field.type === 'select') return <select value={value} onChange={e => onChange(e.target.value)}>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>; if (field.type === 'textarea') return <textarea value={value} onChange={e => onChange(e.target.value)}/>; return <input type={field.type === 'password' ? 'password' : 'text'} required={field.type !== 'hidden'} value={value} onChange={e => onChange(e.target.value)}/>; }
function Stat({ label, value }) { return <div><small>{label}</small><b>{value}</b></div>; }
function Filter({ label, value, setValue, options }) { return <fieldset><legend>{label}</legend><div className="pills">{options.map(([id, text]) => <button type="button" className={value === id ? 'active' : ''} onClick={() => setValue(id)} key={id}>{text}</button>)}</div></fieldset>; }
function Modal({ children, onClose }) { return <div className="modal-backdrop" onMouseDown={onClose}><section className="modal" onMouseDown={e => e.stopPropagation()}><button className="close" onClick={onClose}>×</button>{children}</section></div>; }
function RegisterModal({ onClose, onGoToLogin }) {
  const [form, setForm] = useState({ regName: '', participantType: '', regNumber: '', phoneNumber: '', regEmailRegister: '', regCollege: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const set = key => e => setForm(prev => ({ ...prev, [key]: e.target.value }));
  const submit = async e => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const res = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = await res.json();
      if (data.success) { setSuccess(true); } else { setError(data.error || 'Registration failed. Please try again.'); }
    } catch (err) { setError('Connection error: ' + err.message); } finally { setBusy(false); }
  };
  return <Modal onClose={onClose}>
    <p className="eyebrow">// NEW EXTERNAL USER</p>
    <h2>CREATE YOUR ACCOUNT</h2>
    {success ? <>
      <div style={{textAlign:'center',padding:'1rem 0'}}>
        <div style={{fontSize:'2.5rem',marginBottom:'0.75rem'}}>📧</div>
        <h3 style={{marginBottom:'0.5rem'}}>REGISTRATION SUCCESSFUL!</h3>
        <p style={{lineHeight:1.6,marginBottom:'1.5rem'}}>Your account has been created. Your login credentials (password) have been sent to your registered email address — please check your inbox.</p>
        <button className="acid full" onClick={onGoToLogin}>GO TO LOGIN →</button>
      </div>
    </> : <form onSubmit={submit}>
      {error && <p className="message error" style={{marginBottom:'0.75rem'}}>{error}</p>}
      <p style={{fontSize:'0.78rem',opacity:0.65,marginBottom:'0.75rem'}}>* Details used for certificate generation</p>
      <label>PARTICIPANT NAME<input required value={form.regName} onChange={set('regName')} placeholder="Full name as on certificate"/></label>
      <label>PARTICIPANT TYPE<select required value={form.participantType} onChange={set('participantType')}>
        <option value="">-- Select type --</option>
        <option value="19">UG Student - External</option>
        <option value="20">PG Student - External</option>
        <option value="16">Faculty - External</option>
        <option value="17">Research Scholar - External</option>
        <option value="5">Industry - External</option>
        <option value="1">Academician - External</option>
        <option value="21">Participation Only</option>
        <option value="23">VIT Alumni</option>
        <option value="2">Author - External</option>
        <option value="3">Co-author - External</option>
        <option value="7">Non-Author Participation - External</option>
        <option value="8">Additional Author - External</option>
        <option value="18">Non Teaching Staff - External</option>
        <option value="12">Foreign Academician - External</option>
        <option value="13">Foreign Author - External</option>
        <option value="14">Foreign Participant/Student - External</option>
        <option value="15">Foreign Industry Personnel - External</option>
        <option value="22">Foreign Delegates</option>
        <option value="24">EPJ Publications</option>
      </select></label>
      <label>CREATE USERNAME<input required value={form.regNumber} onChange={set('regNumber')} placeholder="No spaces allowed"/></label>
      <label>PHONE NUMBER<input required type="tel" pattern="[0-9]{10}" value={form.phoneNumber} onChange={set('phoneNumber')} placeholder="10-digit mobile number"/></label>
      <label>E-MAIL<input required type="email" value={form.regEmailRegister} onChange={set('regEmailRegister')} placeholder="Your email address"/></label>
      <label>COLLEGE / INSTITUTION<input required value={form.regCollege} onChange={set('regCollege')} placeholder="Your college or institution"/></label>
      <button className="acid full" disabled={busy}>{busy ? 'CREATING ACCOUNT…' : 'CREATE ACCOUNT'}</button>
    </form>}
  </Modal>;
}

