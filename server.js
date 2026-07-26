const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');
const https = require('https');
const path = require('path');
const next = require('next');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const nextApp = next({ dev: process.env.NODE_ENV !== 'production', dir: __dirname });
const handle = nextApp.getRequestHandler();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Configure axios instance to bypass SSL validation and simulate browser requests
const axiosInstance = axios.create({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9'
  },
  httpsAgent: new https.Agent({  
    rejectUnauthorized: false
  })
});

// Cache variables
let cacheEvents = null;
let cacheClubs = null;
let cacheTime = null;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes cache
const sessions = new Map();
const EVENT_HUB_ORIGIN = 'https://eventhubcc.vit.ac.in';

function createSession(cookie, username) {
  const token = crypto.randomUUID();
  sessions.set(token, { cookie, username, expiresAt: Date.now() + 2 * 60 * 60 * 1000, forms: new Map(), actions: new Map() });
  return token;
}

function getSession(token) {
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function authenticatedHeaders(token) {
  const session = getSession(token);
  return session ? { Cookie: session.cookie } : null;
}

function isLoginDocument($) {
  return $('form[action*="mainDashboard"] input[name="password"]').length > 0 ||
    ($('#errorMsg, #userErrorMsg').length > 0 && $('input[name="username"]').length > 0);
}

function extractForms($, session) {
  const forms = [];
  const seen = new Set();
  $('form').each((index, formEl) => {
    const form = $(formEl);
    const fields = [];
    form.find('input, select, textarea').each((_, fieldEl) => {
      const field = $(fieldEl);
      const name = field.attr('name');
      const type = (field.attr('type') || field.prop('tagName') || 'text').toLowerCase();
      if (!name || ['submit', 'button', 'reset'].includes(type)) return;
      const options = field.find('option').map((__, option) => ({ value: $(option).val() || '', label: $(option).text().trim() })).get();
      fields.push({ name, type: field.is('textarea') ? 'textarea' : (field.is('select') ? 'select' : type), label: field.closest('.form-group, .mb-3, div').find('label').first().text().trim() || name, value: field.val() || '', options });
    });
    // EventHub frequently puts the real route on a submit button's
    // `formaction` attribute (rather than the form), including registration.
    const controls = form.find('button, input[type="submit"], input[formaction]');
    controls.each((_, controlEl) => {
      const control = $(controlEl);
      const action = control.attr('formaction') || form.attr('action');
      if (!action || !action.startsWith('/EventHub/')) return;
      // Register buttons carry the event ID on the button itself, rather than
      // in an input. Preserve it as a hidden field for proxy submission.
      const buttonName = control.attr('name');
      const buttonValue = control.attr('value');
      const formFields = [...fields];
      if (buttonName && buttonValue && !formFields.some(field => field.name === buttonName)) {
        formFields.push({ name: buttonName, type: 'hidden', label: buttonName, value: buttonValue, options: [] });
      }
      if (!formFields.length) return;
      const id = crypto.randomUUID();
      const submitLabel = control.text().trim() || control.val() || 'Submit';
      const signature = `${action}|${submitLabel}|${formFields.map(field => `${field.name}:${field.value}`).join('|')}`;
      if (seen.has(signature)) return;
      seen.add(signature);
      const definition = { id, action, method: (control.attr('formmethod') || form.attr('method') || 'POST').toUpperCase(), fields: formFields, submitLabel };
      session.forms.set(id, definition);
      forms.push(definition);
    });
  });
  // Some EventHub preview pages place their action buttons outside a form.
  $('[formaction]').each((_, controlEl) => {
    const control = $(controlEl);
    if (control.closest('form').length) return;
    const action = control.attr('formaction');
    if (!action || !action.startsWith('/EventHub/')) return;
    const name = control.attr('name');
    const value = control.attr('value');
    if (!name || !value) return;
    const submitLabel = control.text().trim() || control.val() || 'Submit';
    const signature = `${action}|${submitLabel}|${name}:${value}`;
    if (seen.has(signature)) return;
    seen.add(signature);
    const id = crypto.randomUUID();
    const fields = [{ name, type: 'hidden', label: name, value, options: [] }];
    session.forms.set(id, { id, action, method: 'POST', fields, submitLabel });
    forms.push({ id, action, method: 'POST', fields, submitLabel });
  });
  return forms;
}

async function loadAccountDocuments(sessionId, initialHtml) {
  const session = getSession(sessionId);
  if (!session) return [initialHtml];
  const source = cheerio.load(initialHtml);
  const paths = new Set();
  const capture = value => {
    if (!value) return;
    const matches = String(value).match(/\/EventHub\/[A-Za-z0-9_?=&%./-]+/g) || [];
    matches.forEach(path => {
      if (/profile|register|event|team|dashboard/i.test(path) && !/logout|mainDashboard/i.test(path)) paths.add(path);
    });
  };
  source('a[href], [onclick]').each((_, element) => { capture(source(element).attr('href')); capture(source(element).attr('onclick')); });
  // These are the named EventHub tabs shown in the authenticated account UI.
  // Add them even if the server renders the tab bar with client-side links.
  ['/EventHub/teamCreation', '/EventHub/registeredEvents'].forEach(path => paths.add(path));
  const documents = [initialHtml];
  for (const path of [...paths].slice(0, 8)) {
    try {
      const response = await axiosInstance.get(new URL(path, EVENT_HUB_ORIGIN).toString(), { headers: { Cookie: session.cookie } });
      // Do not accidentally add a login page when a route is not available.
      const title = cheerio.load(response.data)('title').text();
      if (!/login/i.test(title)) documents.push(response.data);
    } catch (error) {
      console.warn(`[profile crawl] Could not load ${path}: ${error.message}`);
    }
  }
  return documents;
}

// Helper function to scrape and parse the events page
async function scrapeEventHub(clubId = null) {
  const url = clubId && clubId !== '0' 
    ? 'https://eventhubcc.vit.ac.in/EventHub/getByClubId'
    : 'https://eventhubcc.vit.ac.in/EventHub/';
  
  console.log(`[scrapeEventHub] Requesting URL: ${url} (clubId: ${clubId})`);
  let html;
  if (clubId && clubId !== '0') {
    // If clubId is specified, fetch using POST
    console.log('[scrapeEventHub] Sending POST request...');
    const response = await axiosInstance.post(url, new URLSearchParams({
      'id': clubId,
      'categoryType': ''
    }).toString(), {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });
    html = response.data;
  } else {
    // Fetch using GET
    console.log('[scrapeEventHub] Sending GET request...');
    const response = await axiosInstance.get(url);
    html = response.data;
  }
  console.log('[scrapeEventHub] Received response. HTML length:', html ? html.length : 0);

  const $ = cheerio.load(html);
  const events = [];
  const clubs = [];

  // Scrape club dropdown options from the select tag (only if we're on the main page or if clubs list is empty)
  $('#id option').each((i, el) => {
    const value = $(el).val();
    const text = $(el).text().trim();
    if (value && value !== '0') {
      clubs.push({ id: value, name: text });
    }
  });

  // Scrape event cards
  $('#events .card').each((i, el) => {
    const card = $(el);
    const title = card.find('.card-title').text().trim();
    
    // Audience info
    const audienceText = card.find('.card-body > div').first().text().trim();
    const audience = audienceText || 'VITian / Non-VITian';

    // Category is inside parentheses, e.g., (General)
    let category = 'General';
    card.find('.card-body > div').each((idx, divEl) => {
      const txt = $(divEl).text().trim();
      if (txt.startsWith('(') && txt.endsWith(')')) {
        category = txt.replace(/[()]/g, '').trim();
      }
    });

    // Details parsing
    let date = '';
    let venue = '';
    let price = 'Free';
    let teamSize = '1';

    card.find('#details').each((idx, detailEl) => {
      const detail = $(detailEl);
      
      // Date and Venue row
      const dateText = detail.find('span:has(i.fa-calendar-days), i.fa-calendar-days + span').text().trim();
      const venueText = detail.find('span:has(i.fa-map-location-dot), i.fa-map-location-dot + span').text().trim();
      
      if (dateText) date = dateText;
      if (venueText) venue = venueText;

      // Price and Group size row
      const priceText = detail.find('span:has(i.fa-indian-rupee-sign), i.fa-indian-rupee-sign + span').text().trim();
      const teamText = detail.find('span:has(i.fa-users), i.fa-users + span').text().trim();
      
      if (priceText) price = priceText;
      
      // If teamText exists, format it, otherwise count fa-street-view spans/icons
      if (teamText) {
        teamSize = teamText;
      } else {
        const streetViewText = detail.find('i.fa-street-view + span').text().trim();
        if (streetViewText) {
          teamSize = streetViewText;
        }
      }
    });

    // Extract event ID for preview / registration
    const viewButton = card.find('button[name="eid"]');
    const eid = viewButton.val() || '';

    // Push parsed event
    events.push({
      id: eid || `event-${i}`,
      title,
      audience,
      category,
      date: date || 'N/A',
      venue: venue || 'N/A',
      price: price === 'Free' ? 'Free' : (price.startsWith('₹') ? price : `₹${price}`),
      teamSize,
      eid
    });
  });

  return { events, clubs };
}

app.get('/api/events', async (req, res) => {
  const clubId = req.query.clubId || '0';
  console.log(`[API /api/events] Received request with clubId: ${clubId}`);
  try {
    // Serve from cache if available, valid, and not club-specific
    if (clubId === '0' && cacheEvents && cacheTime && (Date.now() - cacheTime < CACHE_DURATION)) {
      console.log('[API /api/events] Serving global events from cache');
      return res.json({ events: cacheEvents, clubs: cacheClubs });
    }

    console.log('[API /api/events] Calling scrapeEventHub...');
    const data = await scrapeEventHub(clubId);

    // Save to cache only if it's the global list
    if (clubId === '0') {
      cacheEvents = data.events;
      if (data.clubs.length > 0) cacheClubs = data.clubs;
      cacheTime = Date.now();
    }

    res.json(data);
  } catch (error) {
    console.error('Error scraping EventHub:', error.message);
    res.status(500).json({ error: 'Failed to scrape events page: ' + error.message });
  }
});

// API to get clubs list
app.get('/api/clubs', async (req, res) => {
  try {
    if (cacheClubs && cacheClubs.length > 0) {
      return res.json({ clubs: cacheClubs });
    }
    const data = await scrapeEventHub('0');
    res.json({ clubs: data.clubs });
  } catch (error) {
    console.error('Error fetching clubs:', error.message);
    res.status(500).json({ error: 'Failed to fetch clubs list' });
  }
});

// API for External User Registration (proxies EventHub createNewAccountDetails)
app.post('/api/register', async (req, res) => {
  const { regName, participantType, regNumber, phoneNumber, regEmailRegister, regCollege } = req.body;
  console.log(`[API /api/register] Registration attempt for username: ${regNumber}`);

  if (!regName || !participantType || !regNumber || !phoneNumber || !regEmailRegister || !regCollege) {
    return res.status(400).json({ success: false, error: 'All fields are required.' });
  }

  try {
    const params = new URLSearchParams({ regName, participantType, regNumber, phoneNumber, regEmailRegister, regCollege });
    const registerUrl = `https://eventhubcc.vit.ac.in/EventHub/createNewAccountDetails?${params.toString()}`;
    console.log(`[API /api/register] Calling: ${registerUrl}`);

    const response = await axiosInstance.get(registerUrl);
    const result = String(response.data).trim();
    console.log(`[API /api/register] EventHub response: ${result}`);

    if (result === '1') {
      return res.json({ success: true, message: 'Account created successfully! Your login credentials have been sent to your registered email address.' });
    } else if (result === '2') {
      return res.status(409).json({ success: false, error: 'Email ID or Username already exists. Please try a different one.' });
    } else {
      return res.status(400).json({ success: false, error: 'Registration failed. Please check your details and try again.' });
    }
  } catch (error) {
    console.error('[API /api/register] Error during registration:', error.message);
    res.status(500).json({ success: false, error: 'Registration server error: ' + error.message });
  }
});

// API for Direct Login
app.post('/api/login', async (req, res) => {
  const { username, password, validateVitian } = req.body;
  console.log(`[API /api/login] Login attempt for user: ${username} (Type: ${validateVitian})`);
  
  try {
    // Send POST to VIT EventHub login page
    const loginUrl = 'https://eventhubcc.vit.ac.in/EventHub/mainDashboard';
    
    // We need to capture the cookies, so we create a new agent or inspect the response headers
    const response = await axiosInstance.post(loginUrl, new URLSearchParams({
      username,
      password,
      validateVitian
    }).toString(), {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      maxRedirects: 0,
      validateStatus: (status) => status >= 200 && status < 400 // Allow redirects
    });

    // Check for login errors in HTML body
    const $ = cheerio.load(response.data);
    const vitianError = $('#errorMsg').val();
    const externalError = $('#userErrorMsg').val();
    const errorMsg = vitianError || externalError || '';

    if (errorMsg.trim()) {
      console.log(`[API /api/login] Login failed for ${username}: ${errorMsg}`);
      return res.status(401).json({ success: false, error: errorMsg });
    }

    // Capture the cookie before Axios follows a redirect; the old implementation
    // often lost it, which made profile and registration requests fail.
    const rawCookies = response.headers['set-cookie'] || [];
    const cookie = rawCookies.map(item => item.split(';')[0]).join('; ');

    // fallback check: if the response html contains a logout link, it's successful!
    const htmlContent = response.data || '';
    let isLoggedIn = false;
    if (cookie.includes('JSESSIONID=')) {
      // A redirect is not proof of authentication: EventHub uses redirects for
      // failed logins too. Verify the cookie against a protected route.
      const verification = await axiosInstance.get(`${EVENT_HUB_ORIGIN}/EventHub/profile`, {
        headers: { Cookie: cookie },
        maxRedirects: 5,
        validateStatus: status => status >= 200 && status < 400
      });
      isLoggedIn = !isLoginDocument(cheerio.load(verification.data));
    }

    if (isLoggedIn) {
      console.log(`[API /api/login] Login successful for ${username}`);
      return res.json({ 
        success: true, 
        username,
        // The browser only receives an opaque token. The EventHub cookie remains on this server.
        sessionId: createSession(cookie, username)
      });
    } else {
      console.log(`[API /api/login] Login failed: Unknown state or redirection error`);
      return res.status(401).json({ success: false, error: 'Invalid username or password' });
    }

  } catch (error) {
    console.error('[API /api/login] Error during login:', error.message);
    res.status(500).json({ success: false, error: 'Login server error: ' + error.message });
  }
});

// API for Authenticated Event Details
app.post('/api/event-details', async (req, res) => {
  const { eid, sessionId } = req.body;
  console.log(`[API /api/event-details] Fetching details for EID: ${eid}`);
  
  if (!eid) {
    return res.status(400).json({ error: 'Event ID (eid) is required' });
  }

  try {
    const previewUrl = 'https://eventhubcc.vit.ac.in/EventHub/eventPreview';
    
    // Make request using the user's sessionId cookie
    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded'
    };
    const authHeaders = authenticatedHeaders(sessionId);
    if (!authHeaders) return res.status(401).json({ error: 'Session expired. Please log in again.' });
    Object.assign(headers, authHeaders);

    const response = await axiosInstance.post(previewUrl, new URLSearchParams({
      'id': '0',
      'categoryType': '',
      'eid': eid
    }).toString(), { headers });

    const $ = cheerio.load(response.data);
    
    // Check if we were redirected to login page (i.e. session expired)
    if (isLoginDocument($)) {
      console.log('[API /api/event-details] Session expired or invalid cookie');
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    // EventHub's preview uses labelled panels (Event Name, Event Description,
    // Event Date, etc.). Read those first instead of the surrounding layout.
    const labelledValue = label => {
      const marker = $('*').filter((_, element) => $(element).children().length === 0 && $(element).text().replace(/\s+/g, ' ').trim().toLowerCase() === label.toLowerCase()).first();
      if (!marker.length) return '';
      const container = marker.parent();
      return container.text().replace(marker.text(), '').replace(/\s+/g, ' ').trim();
    };
    const title = labelledValue('Event Name') || $('.card-title').text().trim() || $('h3').first().text().trim();
    
    // Prefer the semantic description containers and never use navigation
    // text (for example "Home ... Logout") as an event description.
    let description = labelledValue('Event Description') || $('#eventDescription, #description, .event-description, .eventDescription, [class*="description"]').first().text().replace(/\s+/g, ' ').trim();
    if (!description) {
      $('p, div').each((i, el) => {
        const node = $(el);
        const text = node.text().replace(/\s+/g, ' ').trim();
        if (text.length < 50 || node.closest('nav, header, footer, #navbar, .navbar').length || /home\s+.*logout|all rights reserved/i.test(text)) return;
        if (!node.find('p, div').length && (!description || text.length > description.length)) description = text;
      });
    }

    // Coordinators Details & Contact Info
    const coordinators = [];
    $('table tr, ul li, p').each((i, el) => {
      const text = $(el).text().trim();
      // Look for pattern containing phone numbers (10 digits or format like +91)
      const phoneMatch = text.match(/(\+91[\s-]?)?[6-9]\d{9}/);
      if (phoneMatch) {
        coordinators.push(text.replace(/\s+/g, ' '));
      }
    });

    // Extract timing / date and venue specifically if displayed
    let schedule = labelledValue('Event Date');
    let venue = labelledValue('Event Venue');
    $('i.fa-calendar-days, i.fa-calendar').each((i, el) => {
      schedule = $(el).parent().text().trim() || $(el).next().text().trim();
    });
    $('i.fa-map-location-dot, i.fa-map-marker').each((i, el) => {
      venue = $(el).parent().text().trim() || $(el).next().text().trim();
    });

    const session = getSession(sessionId);
    const forms = extractForms($, session).filter(form => /register/i.test(`${form.action} ${form.submitLabel}`));
    // EventHub exposes every poster through this stable ID-based route.
    // Prefer it over page markup, which sometimes omits the image source.
    const banner = `${EVENT_HUB_ORIGIN}/EventHub/image/?id=${encodeURIComponent(eid)}`;
    res.json({
      title,
      description: description || 'No description provided by coordinators.',
      coordinators: coordinators.length > 0 ? [...new Set(coordinators)] : ['Contact details on official portal.'],
      schedule: schedule || 'Check registration details.',
      venue: venue || 'Auditorium/Lab',
      banner,
      forms
    });

  } catch (error) {
    console.error('[API /api/event-details] Error fetching event details:', error.message);
    res.status(500).json({ error: 'Failed to fetch details: ' + error.message });
  }
});

// API for Authenticated User Profile Dashboard
app.post('/api/profile', async (req, res) => {
  const { sessionId } = req.body;
  console.log('[API /api/profile] Fetching profile details...');

  if (!sessionId) {
    return res.status(400).json({ error: 'Session ID is required' });
  }

  try {
    const profileUrl = 'https://eventhubcc.vit.ac.in/EventHub/profile';
    const headers = authenticatedHeaders(sessionId);
    if (!headers) return res.status(401).json({ error: 'Session expired. Please log in again.' });

    const response = await axiosInstance.get(profileUrl, { headers });
    const documents = await loadAccountDocuments(sessionId, response.data);
    // Keep every authenticated tab in one DOM so registered events and teams
    // are available even when EventHub serves them from separate URLs.
    const $ = cheerio.load(documents.map((html, index) => `<section data-account-document="${index}">${html}</section>`).join('\n'));
    const session = getSession(sessionId);

    // Check if redirected to login
    if (isLoginDocument($)) {
      console.log('[API /api/profile] Session expired or invalid');
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    // Profile fields in EventHub are rendered as label/value rows. Only accept
    // exact profile labels so event table values cannot overwrite them.
    const profile = { id: '', name: '', email: '', phone: '', college: '' };
    const assignProfile = (label, value) => {
      const key = label.replace(/\s+/g, ' ').trim().toLowerCase().replace(/:$/, '');
      const clean = value.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      if (/^(id|registration id|vtop id|student id)$/.test(key)) profile.id = clean;
      else if (/^(name|full name)$/.test(key)) profile.name = clean;
      else if (/^(email|email id|mail id)$/.test(key)) profile.email = clean;
      else if (/^(phone|phone no\.?|mobile|mobile no\.?)$/.test(key)) profile.phone = clean;
      else if (/^(college|institution)$/.test(key)) profile.college = clean;
    };
    $('tr').each((_, row) => { const cells = $(row).children('td, th'); if (cells.length === 2) assignProfile($(cells[0]).text(), $(cells[1]).text()); });
    $('label').each((_, label) => { const forId = $(label).attr('for'); if (forId) assignProfile($(label).text(), $(`#${forId}`).val() || $(`#${forId}`).text()); });

    const registeredEvents = [];
    const teams = [];
    const eventKeys = new Set();
    const teamKeys = new Set();
    $('table').each((_, table) => {
      const tableNode = $(table);
      let headerRow = tableNode.find('thead tr').first();
      if (!headerRow.length) headerRow = tableNode.find('tr').filter((__, row) => $(row).children('th').length > 0).first();
      const headers = headerRow.children('th, td').map((__, cell) => $(cell).text().replace(/\s+/g, ' ').trim().toLowerCase()).get();
      if (!headers.length) return;
      const eventIndex = headers.findIndex(header => /(^|\s)event( name)?($|\s)/.test(header));
      const isTeamTable = headers.some(header => /team id|leader|member/.test(header));
      let rows = tableNode.find('tbody tr');
      // EventHub renders ordinary table rows in its server HTML; DataTables
      // later creates tbody in the browser. Support both representations.
      if (!rows.length) rows = tableNode.find('tr').filter((__, row) => row !== headerRow.get(0));
      if (isTeamTable && eventIndex < 0) {
        rows.each((__, row) => {
          const cells = $(row).children('td').map((___, cell) => $(cell).text().replace(/\s+/g, ' ').trim()).get();
          const key = cells.join('|');
          if (cells.length && !teamKeys.has(key)) { teamKeys.add(key); teams.push(cells); }
        });
        return;
      }
      if (eventIndex < 0) return;
      rows.each((__, row) => {
        const cells = $(row).children('td').map((___, cell) => {
          const node = $(cell);
          const target = node.find('a, button, input[type="submit"], input[formaction]').first();
          const parentForm = target.closest('form');
          const href = target.attr('href') || target.attr('formaction') || parentForm.attr('action') || '';
          const onclick = target.attr('onclick') || '';
          const clickTarget = onclick.match(/['"]([^'"]*(?:payment|pay|receipt|certificate)[^'"]*)['"]/i)?.[1] || '';
          const path = href || (onclick.match(/['"](\/EventHub\/[^'"]+)/)?.[1] || clickTarget);
          const safePath = /^(\/|https?:\/\/|[A-Za-z][A-Za-z0-9_-]*(?:[/?]|$))/i.test(path) && !/^javascript:/i.test(path) ? path : '';
          const resolvedUrl = safePath ? new URL(safePath, `${EVENT_HUB_ORIGIN}/EventHub/`).toString() : '';
          let actionId = '';
          if (target.length && safePath.startsWith('/EventHub/') && parentForm.length && session) {
            const values = {};
            parentForm.find('input, select, textarea').each((____, field) => { const key = $(field).attr('name'); if (key) values[key] = $(field).val() || ''; });
            actionId = crypto.randomUUID();
            session.actions.set(actionId, { action: safePath, method: (target.attr('formmethod') || parentForm.attr('method') || 'POST').toUpperCase(), values });
          }
          return { text: node.text().replace(/\s+/g, ' ').trim(), url: resolvedUrl, actionId };
        }).get();
        if (cells.length !== headers.length || !cells[eventIndex]?.text) return;
        const find = expression => { const index = headers.findIndex(header => expression.test(header)); return index >= 0 ? cells[index] : { text: '', url: '' }; };
        const order = find(/order\s*(id|no)?/), date = find(/event date|date|schedule/), venue = find(/venue|location/), time = find(/event time|time/), payment = find(/payment.*status|status|state/), receipt = find(/receipt/), certificate = find(/certificate/), team = find(/team/);
        const entry = {
          eventName: cells[eventIndex].text,
          orderId: order.text, date: date.text, venue: venue.text, time: time.text,
          paymentStatus: payment.text, paymentUrl: payment.url, paymentActionId: payment.actionId,
          receipt: receipt.text, receiptUrl: receipt.url, receiptActionId: receipt.actionId,
          certificate: certificate.text, certificateUrl: certificate.url, certificateActionId: certificate.actionId,
          teamName: team.text, status: payment.text
        };
        const key = `${entry.eventName}|${entry.teamName}|${entry.date}`;
        if (!eventKeys.has(key)) { eventKeys.add(key); registeredEvents.push(entry); }
      });
    });

    const forms = extractForms($, session);
    const parseEventDate = value => {
      if (!value) return null;
      const direct = Date.parse(value);
      if (!Number.isNaN(direct)) return new Date(direct);
      const match = value.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
      if (!match) return null;
      const year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
      return new Date(year, Number(match[2]) - 1, Number(match[1]));
    };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const pastEvents = registeredEvents.filter(event => {
      const date = parseEventDate(event.date);
      return /completed|attended|past|closed|finished/i.test(event.status || '') || (date && date < today);
    });
    res.json({
      profile: {
        id: profile.id || '',
        name: profile.name || '',
        email: profile.email || '',
        phone: profile.phone || '',
        college: profile.college || ''
      },
      // Keep the official Registered Events view complete. Previous events are
      // also exposed separately for the convenience tab in this app.
      registeredEvents,
      pastEvents,
      teams,
      forms
    });

  } catch (error) {
    console.error('[API /api/profile] Error fetching profile:', error.message);
    res.status(500).json({ error: 'Failed to retrieve profile: ' + error.message });
  }
});

// Submit only forms that were discovered from an authenticated EventHub page.
// This avoids turning the local app into an open proxy while supporting the
// portal's registration and team-creation forms as they evolve.
app.post('/api/forms/:formId/submit', async (req, res) => {
  const { sessionId, values = {} } = req.body;
  const session = getSession(sessionId);
  const form = session?.forms.get(req.params.formId);
  if (!form) return res.status(401).json({ error: 'This form has expired. Refresh your account or event details first.' });

  const body = new URLSearchParams();
  for (const field of form.fields) {
    if (Object.prototype.hasOwnProperty.call(values, field.name)) body.set(field.name, String(values[field.name]));
    else if (field.value) body.set(field.name, String(field.value));
  }

  try {
    const response = await axiosInstance({
      url: new URL(form.action, EVENT_HUB_ORIGIN).toString(),
      method: form.method.toLowerCase(),
      data: body.toString(),
      headers: { ...authenticatedHeaders(sessionId), 'Content-Type': 'application/x-www-form-urlencoded' },
      maxRedirects: 5,
      validateStatus: status => status >= 200 && status < 400
    });
    const $ = cheerio.load(response.data || '');
    const error = $('#errorMsg, #userErrorMsg, .alert-danger, .error, .text-danger').first().text().trim();
    if (error) return res.status(400).json({ error });
    const pageText = $('body').text().replace(/\s+/g, ' ').trim();
    const success = $('.alert-success, .success, .text-success').first().text().trim() || pageText.match(/your event registration is successful[^.!]*/i)?.[0] || '';
    res.json({ success: true, message: success || 'Request submitted successfully. Refresh your account to see the update.' });
  } catch (error) {
    console.error('[API form submit] Error:', error.message);
    res.status(500).json({ error: 'The EventHub form could not be submitted. Please try again.' });
  }
});

app.post('/api/actions/:actionId/open', async (req, res) => {
  const session = getSession(req.body.sessionId);
  const action = session?.actions.get(req.params.actionId);
  if (!action) return res.status(401).json({ error: 'This action has expired. Refresh your account and try again.' });
  try {
    const response = await axiosInstance({
      url: new URL(action.action, EVENT_HUB_ORIGIN).toString(),
      method: action.method.toLowerCase(),
      data: new URLSearchParams(action.values).toString(),
      headers: { Cookie: session.cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      maxRedirects: 5,
      validateStatus: status => status >= 200 && status < 400
    });
    const finalUrl = response.request?.res?.responseUrl || response.config.url;
    res.json({ url: finalUrl });
  } catch (error) {
    console.error('[API action open] Error:', error.message);
    res.status(500).json({ error: 'Unable to open the EventHub action.' });
  }
});

nextApp.prepare().then(() => {
  // API routes above remain Express routes; all other requests are rendered by Next.js.
  app.all(/.*/, (req, res) => handle(req, res));
  app.listen(PORT, () => {
    console.log(`VITC Event Radar is running at http://localhost:${PORT}`);
  });
}).catch(error => {
  console.error('Unable to start Next.js:', error);
  process.exit(1);
});
