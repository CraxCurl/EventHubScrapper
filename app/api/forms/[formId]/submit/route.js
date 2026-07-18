import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { decrypt, getSession, axiosInstance, EVENT_HUB_ORIGIN } from '../../../../../lib/crypto';

export async function POST(request, { params }) {
  try {
    const resolvedParams = await params;
    const { formId } = resolvedParams;
    const body = await request.json();
    const { sessionId, values = {} } = body;

    const session = getSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: 'Session expired. Please log in again.' }, { status: 401 });
    }

    const decryptedForm = decrypt(formId);
    if (!decryptedForm) {
      return NextResponse.json({ error: 'This form has expired or is invalid. Refresh your account or event details first.' }, { status: 400 });
    }

    let form;
    try {
      form = JSON.parse(decryptedForm);
    } catch (e) {
      return NextResponse.json({ error: 'Invalid form payload' }, { status: 400 });
    }

    const postBody = new URLSearchParams();
    for (const field of form.fields) {
      if (Object.prototype.hasOwnProperty.call(values, field.name)) {
        postBody.set(field.name, String(values[field.name]));
      } else if (field.value) {
        postBody.set(field.name, String(field.value));
      }
    }

    console.log(`[API form submit] Submitting form to ${form.action}`);
    const response = await axiosInstance({
      url: new URL(form.action, EVENT_HUB_ORIGIN).toString(),
      method: form.method.toLowerCase(),
      data: postBody.toString(),
      headers: { 
        Cookie: session.cookie, 
        'Content-Type': 'application/x-www-form-urlencoded' 
      },
      maxRedirects: 5,
      validateStatus: status => status >= 200 && status < 400
    });

    const $ = cheerio.load(response.data || '');
    const error = $('#errorMsg, #userErrorMsg, .alert-danger, .error, .text-danger').first().text().trim();
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const pageText = $('body').text().replace(/\s+/g, ' ').trim();
    const success = $('.alert-success, .success, .text-success').first().text().trim() || 
                    pageText.match(/your event registration is successful[^.!]*/i)?.[0] || '';

    return NextResponse.json({ 
      success: true, 
      message: success || 'Request submitted successfully. Refresh your account to see the update.' 
    });

  } catch (error) {
    console.error('[API form submit] Error:', error.message);
    return NextResponse.json({ error: 'The EventHub form could not be submitted: ' + error.message }, { status: 500 });
  }
}
