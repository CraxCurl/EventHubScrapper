import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { axiosInstance, EVENT_HUB_ORIGIN, authenticatedHeaders, isLoginDocument, getSession, encrypt } from '../../../lib/crypto';
import { extractForms } from '../event-details/route';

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
  
  ['/EventHub/teamCreation', '/EventHub/registeredEvents'].forEach(path => paths.add(path));
  const documents = [initialHtml];
  for (const path of [...paths].slice(0, 8)) {
    try {
      const response = await axiosInstance.get(new URL(path, EVENT_HUB_ORIGIN).toString(), { headers: { Cookie: session.cookie } });
      const title = cheerio.load(response.data)('title').text();
      if (!/login/i.test(title)) documents.push(response.data);
    } catch (error) {
      console.warn(`[profile crawl] Could not load ${path}: ${error.message}`);
    }
  }
  return documents;
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { sessionId } = body;
    console.log('[API /api/profile] Fetching profile details...');

    if (!sessionId) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
    }

    const profileUrl = 'https://eventhubcc.vit.ac.in/EventHub/profile';
    const headers = authenticatedHeaders(sessionId);
    if (!headers) return NextResponse.json({ error: 'Session expired. Please log in again.' }, { status: 401 });

    const response = await axiosInstance.get(profileUrl, { headers });
    const documents = await loadAccountDocuments(sessionId, response.data);
    
    const $ = cheerio.load(documents.map((html, index) => `<section data-account-document="${index}">${html}</section>`).join('\n'));

    if (isLoginDocument($)) {
      console.log('[API /api/profile] Session expired or invalid');
      return NextResponse.json({ error: 'Session expired. Please log in again.' }, { status: 401 });
    }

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
          if (target.length && safePath.startsWith('/EventHub/') && parentForm.length) {
            const values = {};
            parentForm.find('input, select, textarea').each((____, field) => { const key = $(field).attr('name'); if (key) values[key] = $(field).val() || ''; });
            const actionPayload = { action: safePath, method: (target.attr('formmethod') || parentForm.attr('method') || 'POST').toUpperCase(), values };
            actionId = encrypt(JSON.stringify(actionPayload));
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

    const forms = extractForms($);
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

    return NextResponse.json({
      profile: {
        id: profile.id || '',
        name: profile.name || '',
        email: profile.email || '',
        phone: profile.phone || '',
        college: profile.college || ''
      },
      registeredEvents,
      pastEvents,
      teams,
      forms
    });

  } catch (error) {
    console.error('[API /api/profile] Error fetching profile:', error.message);
    return NextResponse.json({ error: 'Failed to retrieve profile: ' + error.message }, { status: 500 });
  }
}
