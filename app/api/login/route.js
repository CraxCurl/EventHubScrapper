import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { axiosInstance, EVENT_HUB_ORIGIN, createSession, isLoginDocument } from '../../../lib/crypto';

export async function POST(request) {
  try {
    const body = await request.json();
    const { username, password, validateVitian } = body;
    console.log(`[API /api/login] Login attempt for user: ${username} (Type: ${validateVitian})`);

    const loginUrl = 'https://eventhubcc.vit.ac.in/EventHub/mainDashboard';
    
    const response = await axiosInstance.post(loginUrl, new URLSearchParams({
      username,
      password,
      validateVitian
    }).toString(), {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      maxRedirects: 0,
      validateStatus: (status) => status >= 200 && status < 400
    });

    const $ = cheerio.load(response.data);
    const vitianError = $('#errorMsg').val();
    const externalError = $('#userErrorMsg').val();
    const errorMsg = vitianError || externalError || '';

    if (errorMsg.trim()) {
      console.log(`[API /api/login] Login failed for ${username}: ${errorMsg}`);
      return NextResponse.json({ success: false, error: errorMsg }, { status: 401 });
    }

    const rawCookies = response.headers['set-cookie'] || [];
    const cookie = rawCookies.map(item => item.split(';')[0]).join('; ');

    let isLoggedIn = false;
    if (cookie.includes('JSESSIONID=')) {
      const verification = await axiosInstance.get(`${EVENT_HUB_ORIGIN}/EventHub/profile`, {
        headers: { Cookie: cookie },
        maxRedirects: 5,
        validateStatus: status => status >= 200 && status < 400
      });
      isLoggedIn = !isLoginDocument(cheerio.load(verification.data));
    }

    if (isLoggedIn) {
      console.log(`[API /api/login] Login successful for ${username}`);
      const sessionId = createSession(cookie, username);
      return NextResponse.json({ 
        success: true, 
        username,
        sessionId
      });
    } else {
      console.log(`[API /api/login] Login failed: Unknown state or redirection error`);
      return NextResponse.json({ success: false, error: 'Invalid username or password' }, { status: 401 });
    }

  } catch (error) {
    console.error('[API /api/login] Error during login:', error.message);
    return NextResponse.json({ success: false, error: 'Login server error: ' + error.message }, { status: 500 });
  }
}
