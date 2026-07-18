import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { axiosInstance, EVENT_HUB_ORIGIN, authenticatedHeaders, isLoginDocument, encrypt } from '../../../lib/crypto';

function extractForms($) {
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
    
    const controls = form.find('button, input[type="submit"], input[formaction]');
    controls.each((_, controlEl) => {
      const control = $(controlEl);
      const action = control.attr('formaction') || form.attr('action');
      if (!action || !action.startsWith('/EventHub/')) return;
      
      const buttonName = control.attr('name');
      const buttonValue = control.attr('value');
      const formFields = [...fields];
      if (buttonName && buttonValue && !formFields.some(field => field.name === buttonName)) {
        formFields.push({ name: buttonName, type: 'hidden', label: buttonName, value: buttonValue, options: [] });
      }
      if (!formFields.length) return;
      
      const submitLabel = control.text().trim() || control.val() || 'Submit';
      const signature = `${action}|${submitLabel}|${formFields.map(field => `${field.name}:${field.value}`).join('|')}`;
      if (seen.has(signature)) return;
      seen.add(signature);
      
      const payload = { action, method: (control.attr('formmethod') || form.attr('method') || 'POST').toUpperCase(), fields: formFields, submitLabel };
      const id = encrypt(JSON.stringify(payload));
      
      forms.push({ id, ...payload });
    });
  });
  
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
    
    const fields = [{ name, type: 'hidden', label: name, value, options: [] }];
    const payload = { action, method: 'POST', fields, submitLabel };
    const id = encrypt(JSON.stringify(payload));
    
    forms.push({ id, ...payload });
  });
  return forms;
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { eid, sessionId } = body;
    console.log(`[API /api/event-details] Fetching details for EID: ${eid}`);
    
    if (!eid) {
      return NextResponse.json({ error: 'Event ID (eid) is required' }, { status: 400 });
    }

    const previewUrl = 'https://eventhubcc.vit.ac.in/EventHub/eventPreview';
    
    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded'
    };
    const authHeaders = authenticatedHeaders(sessionId);
    if (!authHeaders) return NextResponse.json({ error: 'Session expired. Please log in again.' }, { status: 401 });
    Object.assign(headers, authHeaders);

    const response = await axiosInstance.post(previewUrl, new URLSearchParams({
      'id': '0',
      'categoryType': '',
      'eid': eid
    }).toString(), { headers });

    const $ = cheerio.load(response.data);
    
    if (isLoginDocument($)) {
      console.log('[API /api/event-details] Session expired or invalid cookie');
      return NextResponse.json({ error: 'Session expired. Please log in again.' }, { status: 401 });
    }

    const labelledValue = label => {
      const marker = $('*').filter((_, element) => $(element).children().length === 0 && $(element).text().replace(/\s+/g, ' ').trim().toLowerCase() === label.toLowerCase()).first();
      if (!marker.length) return '';
      const container = marker.parent();
      return container.text().replace(marker.text(), '').replace(/\s+/g, ' ').trim();
    };
    
    const title = labelledValue('Event Name') || $('.card-title').text().trim() || $('h3').first().text().trim();
    
    let description = labelledValue('Event Description') || $('#eventDescription, #description, .event-description, .eventDescription, [class*="description"]').first().text().replace(/\s+/g, ' ').trim();
    if (!description) {
      $('p, div').each((i, el) => {
        const node = $(el);
        const text = node.text().replace(/\s+/g, ' ').trim();
        if (text.length < 50 || node.closest('nav, header, footer, #navbar, .navbar').length || /home\s+.*logout|all rights reserved/i.test(text)) return;
        if (!node.find('p, div').length && (!description || text.length > description.length)) description = text;
      });
    }

    const coordinators = [];
    $('table tr, ul li, p').each((i, el) => {
      const text = $(el).text().trim();
      const phoneMatch = text.match(/(\+91[\s-]?)?[6-9]\d{9}/);
      if (phoneMatch) {
        coordinators.push(text.replace(/\s+/g, ' '));
      }
    });

    let schedule = labelledValue('Event Date');
    let venue = labelledValue('Event Venue');
    $('i.fa-calendar-days, i.fa-calendar').each((i, el) => {
      schedule = $(el).parent().text().trim() || $(el).next().text().trim();
    });
    $('i.fa-map-location-dot, i.fa-map-marker').each((i, el) => {
      venue = $(el).parent().text().trim() || $(el).next().text().trim();
    });

    const forms = extractForms($).filter(form => /register/i.test(`${form.action} ${form.submitLabel}`));
    const banner = `${EVENT_HUB_ORIGIN}/EventHub/image/?id=${encodeURIComponent(eid)}`;

    return NextResponse.json({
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
    return NextResponse.json({ error: 'Failed to fetch details: ' + error.message }, { status: 500 });
  }
}
export { extractForms };
