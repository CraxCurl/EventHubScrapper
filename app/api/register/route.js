import { NextResponse } from 'next/server';
import { axiosInstance, EVENT_HUB_ORIGIN } from '../../../lib/crypto';

export async function POST(request) {
  try {
    const body = await request.json();
    const { regName, participantType, regNumber, phoneNumber, regEmailRegister, regCollege } = body;

    if (!regName || !participantType || !regNumber || !phoneNumber || !regEmailRegister || !regCollege) {
      return NextResponse.json({ success: false, error: 'All fields are required.' }, { status: 400 });
    }

    const params = new URLSearchParams({ regName, participantType, regNumber, phoneNumber, regEmailRegister, regCollege });
    const registerUrl = `${EVENT_HUB_ORIGIN}/EventHub/createNewAccountDetails?${params.toString()}`;
    const response = await axiosInstance.get(registerUrl);
    const result = String(response.data).trim();

    if (result === '1') {
      return NextResponse.json({ success: true, message: 'Account created successfully! Your login credentials have been sent to your registered email address.' });
    }

    if (result === '2') {
      return NextResponse.json({ success: false, error: 'Email ID or Username already exists. Please try a different one.' }, { status: 409 });
    }

    return NextResponse.json({ success: false, error: 'Registration failed. Please check your details and try again.' }, { status: 400 });
  } catch (error) {
    console.error('[API /api/register] Error during registration:', error);
    return NextResponse.json({ success: false, error: 'Registration server error: ' + (error?.message || error) }, { status: 500 });
  }
}
