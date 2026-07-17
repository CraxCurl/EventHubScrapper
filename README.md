# VIT EventHub Scraper & Modern Portal

A modern, high-fidelity responsive dashboard portal and web scraper for the [VIT Chennai EventHub](https://eventhubcc.vit.ac.in/EventHub/).

This project replaces the default event list with a stunning glassmorphic UI featuring live synchronization, advanced client-side filters, a statistics dashboard, layout toggles (grid vs. list view), and calendar exports.

---

## Features

- **Robust Scraping Backend**: A Node.js Express server that bypasses SSL certificate issues and retrieves live events.
- **Smart Firewall Bypass**: Emulates a real browser user-agent to bypass institutional firewall request-dropping.
- **Advanced Filtering**: Filter events dynamically by title, venue, entry fee (Free vs. Paid), category/club, and target audience (VITians vs. External).
- **Interactive Sorting**: Sort events by date, price (low-to-high, high-to-low), and alphabetical order.
- **Dynamic Caching**: Caches events for 5 minutes to reduce unnecessary load on university servers.
- **Dynamic Portability**: Frontend runs seamlessly whether accessed via standard web server host (`http://localhost:3000`) or opened directly as a local file (`file://` protocol).
- **Export to Calendar**: Generates and downloads `.ics` files on the fly to import events into Google Calendar, Outlook, or Apple Calendar.

---

## Tech Stack

- **Backend**: Node.js, Express, Cheerio (HTML Parsing), Axios
- **Frontend**: Vanilla HTML5, CSS3 Custom Variables (Glassmorphism design system), Vanilla JavaScript (ES6)

---

## Directory Structure

```
├── public/
│   ├── index.html   # Main Dashboard Structure & Modal Window
│   ├── style.css    # Premium Responsive Glassmorphism Styling
│   └── app.js       # Dynamic Filters, Sorting, Render Logic, & ICS Export
├── package.json     # Project Metadata & NPM Dependencies
└── server.js        # Express Web Server & Cheerio Scraper Logic
```

---

## How to Run

### Prerequisites
Make sure you have [Node.js](https://nodejs.org/) installed.

### 1. Install Dependencies
Navigate to the project directory and run:
```bash
npm install
```

### 2. Start the Server
Run the following command to start the backend scraper and host the frontend:
```bash
npm start
```
*The server will start on `http://localhost:3000`.*

### 3. Open the Portal
You can access the portal in two ways:
1. Open your browser and navigate to **`http://localhost:3000`** (Recommended)
2. Double-click the **`public/index.html`** file on your computer to open it locally. The client will automatically proxy queries to the local port `3000`.

