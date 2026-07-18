import { NextResponse } from 'next/server';
import { axiosInstance } from '../../../lib/crypto';
import * as cheerio from 'cheerio';

export async function GET() {
  try {
    // Simply fetch the main EventHub page to parse the club dropdown options
    const url = 'https://eventhubcc.vit.ac.in/EventHub/';
    const response = await axiosInstance.get(url);
    const $ = cheerio.load(response.data);
    const clubs = [];

    $('#id option').each((i, el) => {
      const value = $(el).val();
      const text = $(el).text().trim();
      if (value && value !== '0') {
        clubs.push({ id: value, name: text });
      }
    });

    return NextResponse.json({ clubs });
  } catch (error) {
    console.error('Error fetching clubs:', error.message);
    return NextResponse.json({ error: 'Failed to fetch clubs list: ' + error.message }, { status: 500 });
  }
}
