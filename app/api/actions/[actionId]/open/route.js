import { NextResponse } from 'next/server';
import { decrypt, getSession, axiosInstance, EVENT_HUB_ORIGIN } from '../../../../../lib/crypto';

export async function POST(request, { params }) {
  try {
    const resolvedParams = await params;
    const { actionId } = resolvedParams;
    const body = await request.json();
    const { sessionId } = body;

    const session = getSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: 'Session expired. Please log in again.' }, { status: 401 });
    }

    const decryptedAction = decrypt(actionId);
    if (!decryptedAction) {
      return NextResponse.json({ error: 'This action has expired. Refresh your account and try again.' }, { status: 401 });
    }

    let action;
    try {
      action = JSON.parse(decryptedAction);
    } catch (e) {
      return NextResponse.json({ error: 'Invalid action payload' }, { status: 400 });
    }

    console.log(`[API action open] Performing action: ${action.action}`);
    const response = await axiosInstance({
      url: new URL(action.action, EVENT_HUB_ORIGIN).toString(),
      method: action.method.toLowerCase(),
      data: new URLSearchParams(action.values).toString(),
      headers: { 
        Cookie: session.cookie, 
        'Content-Type': 'application/x-www-form-urlencoded' 
      },
      maxRedirects: 5,
      validateStatus: status => status >= 200 && status < 400
    });

    const finalUrl = response.request?.res?.responseUrl || response.config.url;
    return NextResponse.json({ url: finalUrl });

  } catch (error) {
    console.error('[API action open] Error:', error.message);
    return NextResponse.json({ error: 'Unable to open the EventHub action: ' + error.message }, { status: 500 });
  }
}
