import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { axiosInstance } from '../../../lib/crypto';

// Basic in-memory cache for the serverless container
let cacheEvents = null;
let cacheClubs = null;
let cacheTime = null;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

async function scrapeEventHub(clubId = null) {
  const url = clubId && clubId !== '0' 
    ? 'https://eventhubcc.vit.ac.in/EventHub/getByClubId'
    : 'https://eventhubcc.vit.ac.in/EventHub/';
  
  console.log(`[scrapeEventHub] Requesting URL: ${url} (clubId: ${clubId})`);
  let html;
  if (clubId && clubId !== '0') {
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
    console.log('[scrapeEventHub] Sending GET request...');
    const response = await axiosInstance.get(url);
    html = response.data;
  }
  console.log('[scrapeEventHub] Received response. HTML length:', html ? html.length : 0);

  const $ = cheerio.load(html);
  const events = [];
  const clubs = [];

  // Scrape club dropdown options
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
    
    const audienceText = card.find('.card-body > div').first().text().trim();
    const audience = audienceText || 'VITian / Non-VITian';

    let category = 'General';
    card.find('.card-body > div').each((idx, divEl) => {
      const txt = $(divEl).text().trim();
      if (txt.startsWith('(') && txt.endsWith(')')) {
        category = txt.replace(/[()]/g, '').trim();
      }
    });

    let date = '';
    let venue = '';
    let price = 'Free';
    let teamSize = '1';

    card.find('#details').each((idx, detailEl) => {
      const detail = $(detailEl);
      
      const dateText = detail.find('span:has(i.fa-calendar-days), i.fa-calendar-days + span').text().trim();
      const venueText = detail.find('span:has(i.fa-map-location-dot), i.fa-map-location-dot + span').text().trim();
      
      if (dateText) date = dateText;
      if (venueText) venue = venueText;

      const priceText = detail.find('span:has(i.fa-indian-rupee-sign), i.fa-indian-rupee-sign + span').text().trim();
      const teamText = detail.find('span:has(i.fa-users), i.fa-users + span').text().trim();
      
      if (priceText) price = priceText;
      
      if (teamText) {
        teamSize = teamText;
      } else {
        const streetViewText = detail.find('i.fa-street-view + span').text().trim();
        if (streetViewText) {
          teamSize = streetViewText;
        }
      }
    });

    const viewButton = card.find('button[name="eid"]');
    const eid = viewButton.val() || '';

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

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const clubId = searchParams.get('clubId') || '0';
  
  console.log(`[API /api/events] Received request with clubId: ${clubId}`);
  try {
    if (clubId === '0' && cacheEvents && cacheTime && (Date.now() - cacheTime < CACHE_DURATION)) {
      console.log('[API /api/events] Serving global events from cache');
      return NextResponse.json({ events: cacheEvents, clubs: cacheClubs });
    }

    console.log('[API /api/events] Calling scrapeEventHub...');
    const data = await scrapeEventHub(clubId);

    if (clubId === '0') {
      cacheEvents = data.events;
      if (data.clubs.length > 0) cacheClubs = data.clubs;
      cacheTime = Date.now();
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error scraping EventHub:', error.message);
    return NextResponse.json({ error: 'Failed to scrape events page: ' + error.message }, { status: 500 });
  }
}
