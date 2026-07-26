// State variables
let events = [];
let clubs = [];
let currentLayout = 'grid'; // 'grid' or 'list'

// DOM Elements
const eventsGrid = document.getElementById('events-grid');
const loadingState = document.getElementById('loading-state');
const emptyState = document.getElementById('empty-state');
const resultsCount = document.getElementById('results-count');
const clubFilter = document.getElementById('club-filter');
const searchInput = document.getElementById('search-input');
const sortSelect = document.getElementById('sort-select');
const refreshBtn = document.getElementById('refresh-btn');
const themeToggle = document.getElementById('theme-toggle');
const viewGridBtn = document.getElementById('view-grid');
const viewListBtn = document.getElementById('view-list');

// Stats elements
const statTotal = document.getElementById('stat-total');
const statFree = document.getElementById('stat-free');
const statExternal = document.getElementById('stat-external');

// Modal Elements
const registerModal = document.getElementById('register-modal');
const modalClose = document.getElementById('modal-close');
const modalEventTitle = document.getElementById('modal-event-title');
const modalEventId = document.getElementById('modal-event-id');
const modalActionBtn = document.getElementById('modal-action-btn');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  updateAuthHeader();
  fetchInitialData();
  setupEventListeners();
});

// Determine backend API URL based on protocol (fallback to localhost when opened via file://)
const API_BASE = window.location.protocol === 'file:' ? 'http://localhost:3000' : '';

// --- Theme Management ---
function initTheme() {
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme === 'light') {
    document.body.classList.remove('dark-theme');
    themeToggle.innerHTML = '<i class="fa-solid fa-moon"></i>';
  } else {
    document.body.classList.add('dark-theme');
    themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
  }
}

function toggleTheme() {
  if (document.body.classList.contains('dark-theme')) {
    document.body.classList.remove('dark-theme');
    localStorage.setItem('theme', 'light');
    themeToggle.innerHTML = '<i class="fa-solid fa-moon"></i>';
  } else {
    document.body.classList.add('dark-theme');
    localStorage.setItem('theme', 'dark');
    themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
  }
}

// --- Data Fetching ---
async function fetchInitialData() {
  showLoading(true);
  try {
    const response = await fetch(`${API_BASE}/api/events`);
    if (!response.ok) throw new Error(`EventHub returned ${response.status}`);
    const data = await response.json();
    
    events = data.events || [];
    clubs = data.clubs || [];
    
    populateClubsDropdown();
    renderStats();
    filterAndRenderEvents();
  } catch (error) {
    console.error('Error fetching data:', error);
    eventsGrid.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><h3>Unable to load events</h3><p>${escapeHtml(error.message)}. Make sure the local server is running, then try Sync Events.</p></div>`;
  } finally {
    showLoading(false);
  }
}

async function fetchEventsByClub(clubId) {
  showLoading(true);
  try {
    const response = await fetch(`${API_BASE}/api/events?clubId=${encodeURIComponent(clubId)}`);
    if (!response.ok) throw new Error(`EventHub returned ${response.status}`);
    const data = await response.json();
    events = data.events || [];
    filterAndRenderEvents();
  } catch (error) {
    console.error('Error fetching club events:', error);
  } finally {
    showLoading(false);
  }
}

// --- Dropdown Population ---
function populateClubsDropdown() {
  // Clear extra options first
  clubFilter.innerHTML = '<option value="0">All Categories</option>';
  clubs.forEach(club => {
    const option = document.createElement('option');
    option.value = club.id;
    option.textContent = club.name;
    clubFilter.appendChild(option);
  });
}

// --- Statistics Dashboard ---
function renderStats() {
  statTotal.textContent = events.length;
  
  const freeCount = events.filter(e => e.price.toLowerCase().includes('free')).length;
  statFree.textContent = freeCount;
  
  const externalCount = events.filter(e => e.audience.toLowerCase().includes('non-vitian') || e.audience.toLowerCase().includes('/non')).length;
  statExternal.textContent = externalCount;
}

// --- Filtering & Sorting ---
function filterAndRenderEvents() {
  const searchQuery = searchInput.value.toLowerCase();
  
  // Get active radio filter values
  const audienceFilter = document.querySelector('input[name="audience"]:checked').value;
  const priceFilter = document.querySelector('input[name="price"]:checked').value;
  const sortBy = sortSelect.value;
  
  let filtered = events.filter(event => {
    // 1. Search filter
    const matchesSearch = event.title.toLowerCase().includes(searchQuery) || 
                          event.venue.toLowerCase().includes(searchQuery);
                          
    // 2. Audience filter
    let matchesAudience = true;
    const aud = event.audience.toLowerCase();
    if (audienceFilter === 'vitian') {
      matchesAudience = aud === 'vitian';
    } else if (audienceFilter === 'external') {
      matchesAudience = aud.includes('non-vitian') || aud.includes('/non');
    }
    
    // 3. Price filter
    let matchesPrice = true;
    const isFree = event.price.toLowerCase().includes('free');
    if (priceFilter === 'free') {
      matchesPrice = isFree;
    } else if (priceFilter === 'paid') {
      matchesPrice = !isFree;
    }
    
    return matchesSearch && matchesAudience && matchesPrice;
  });

  // Sort results
  filtered.sort((a, b) => {
    if (sortBy === 'name-asc') {
      return a.title.localeCompare(b.title);
    }
    
    if (sortBy.startsWith('price')) {
      const getNum = (p) => {
        if (p.toLowerCase().includes('free')) return 0;
        return parseFloat(p.replace(/[^\d.]/g, '')) || 0;
      };
      return sortBy === 'price-asc' ? getNum(a.price) - getNum(b.price) : getNum(b.price) - getNum(a.price);
    }
    
    if (sortBy.startsWith('date')) {
      const parseDate = (d) => {
        if (d === 'N/A') return new Date(8640000000000000); // Put N/A dates at the end
        return new Date(d);
      };
      return sortBy === 'date-asc' ? parseDate(a.date) - parseDate(b.date) : parseDate(b.date) - parseDate(a.date);
    }
    
    return 0;
  });

  renderEventsList(filtered);
}

// --- Card Rendering ---
function renderEventsList(items) {
  eventsGrid.innerHTML = '';
  resultsCount.textContent = `Showing ${items.length} ${items.length === 1 ? 'Event' : 'Events'}`;
  
  if (items.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }
  
  emptyState.classList.add('hidden');
  
  items.forEach(event => {
    const isFree = event.price.toLowerCase().includes('free');
    const isExternal = event.audience.toLowerCase().includes('non-vitian') || event.audience.toLowerCase().includes('/non');
    
    const card = document.createElement('div');
    card.className = 'event-card';
    
    card.innerHTML = `
      <div class="card-tags">
        <span class="badge category">${escapeHtml(event.category)}</span>
        <span class="badge audience">${isExternal ? 'Open to All' : 'VITians Only'}</span>
      </div>
      <h3>${escapeHtml(event.title)}</h3>
      <div class="card-details">
        <div class="detail-item">
          <i class="fa-solid fa-calendar-days"></i>
          <span>${escapeHtml(event.date)}</span>
        </div>
        <div class="detail-item">
          <i class="fa-solid fa-map-location-dot"></i>
          <span>${escapeHtml(event.venue)}</span>
        </div>
        <div class="detail-item">
          <i class="fa-solid fa-users"></i>
          <span>Team Size: ${escapeHtml(event.teamSize)}</span>
        </div>
      </div>
      <div class="card-footer">
        <div class="price-tag">
          <span class="price-lbl">Entry Fee</span>
          <span class="price-val ${isFree ? '' : 'paid'}">${escapeHtml(event.price)}</span>
        </div>
        <div class="card-actions">
          <button class="btn-secondary cal-btn" title="Add to Calendar">
            <i class="fa-regular fa-calendar-plus"></i>
          </button>
          <button class="btn-primary view-details-btn">
            View / Register
          </button>
        </div>
      </div>
    `;

    // Event handlers
    card.querySelector('.view-details-btn').addEventListener('click', () => {
      openRegisterModal(event);
    });

    card.querySelector('.cal-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      exportToICS(event);
    });
    
    eventsGrid.appendChild(card);
  });
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[char]));
}

// --- Loading State Utility ---
function showLoading(show) {
  if (show) {
    loadingState.classList.remove('hidden');
    eventsGrid.classList.add('hidden');
    emptyState.classList.add('hidden');
  } else {
    loadingState.classList.add('hidden');
    eventsGrid.classList.remove('hidden');
  }
}

// --- Modal View Handlers ---
async function openRegisterModal(event) {
  modalEventTitle.textContent = event.title;
  modalEventId.textContent = event.eid || 'N/A';
  
  // Set action button URL
  modalActionBtn.href = `https://eventhubcc.vit.ac.in/EventHub/`;
  
  const sessionId = sessionStorage.getItem('session_id');
  const unauthView = document.getElementById('unauth-details-view');
  const authView = document.getElementById('auth-details-view');
  const loader = document.getElementById('details-loader');
  const contentArea = document.getElementById('details-content-area');
  
  if (sessionId) {
    // Show authenticated view with loader
    unauthView.classList.add('hidden');
    authView.classList.remove('hidden');
    loader.classList.remove('hidden');
    contentArea.classList.add('hidden');
    
    registerModal.classList.remove('hidden');
    
    try {
      const response = await fetch(`${API_BASE}/api/event-details`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eid: event.eid, sessionId })
      });
      
      if (response.status === 401) {
        // Session expired
        logout();
        unauthView.classList.remove('hidden');
        authView.classList.add('hidden');
        return;
      }
      
      const details = await response.json();
      
      // Populate fields
      document.getElementById('modal-header-title').textContent = details.title || event.title;
      document.getElementById('event-desc-text').textContent = details.description;
      document.getElementById('event-schedule-text').textContent = details.schedule;
      document.getElementById('event-venue-text').textContent = details.venue;
      
      const coordinatorsList = document.getElementById('event-coordinators-list');
      coordinatorsList.innerHTML = '';
      
      if (details.coordinators && details.coordinators.length > 0) {
        details.coordinators.forEach(coord => {
          const li = document.createElement('li');
          li.textContent = coord;
          coordinatorsList.appendChild(li);
        });
      } else {
        coordinatorsList.innerHTML = '<li>Contact details on official portal.</li>';
      }
      
      loader.classList.add('hidden');
      contentArea.classList.remove('hidden');
      
    } catch (error) {
      console.error('Error fetching details:', error);
      loader.innerHTML = `<p style="color: var(--danger);"><i class="fa-solid fa-triangle-exclamation"></i> Error loading details. Please try logging in again.</p>`;
    }
  } else {
    // Show unauthenticated instructions
    document.getElementById('modal-header-title').textContent = 'Registration Guide';
    unauthView.classList.remove('hidden');
    authView.classList.add('hidden');
    registerModal.classList.remove('hidden');
  }
}

function closeRegisterModal() {
  registerModal.classList.add('hidden');
}

// --- Login Modal Handlers ---
const loginModal = document.getElementById('login-modal');
const loginModalClose = document.getElementById('login-modal-close');
const directLoginForm = document.getElementById('direct-login-form');
const loginErrorAlert = document.getElementById('login-error-alert');
const authStatusContainer = document.getElementById('auth-status-container');
const registerNewUserHint = document.getElementById('register-new-user-hint');

// Show/hide the 'Register here' hint when External User is selected
document.querySelectorAll('input[name="login-type"]').forEach(radio => {
  radio.addEventListener('change', () => {
    if (document.querySelector('input[name="login-type"]:checked').value === '2') {
      registerNewUserHint.classList.remove('hidden');
    } else {
      registerNewUserHint.classList.add('hidden');
    }
  });
});

function openLoginModal() {
  loginErrorAlert.classList.add('hidden');
  directLoginForm.reset();
  loginModal.classList.remove('hidden');
}

function closeLoginModal() {
  loginModal.classList.add('hidden');
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  loginErrorAlert.classList.add('hidden');
  
  const userType = document.querySelector('input[name="login-type"]:checked').value;
  const username = document.getElementById('login-username').value;
  const password = document.getElementById('login-password').value;
  
  try {
    const response = await fetch(`${API_BASE}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, validateVitian: userType })
    });
    
    const result = await response.json();
    
    if (result.success) {
      sessionStorage.setItem('session_id', result.sessionId);
      sessionStorage.setItem('session_username', result.username);
      closeLoginModal();
      updateAuthHeader();
      
      // Reload event detail modal if it's currently showing
      if (!registerModal.classList.contains('hidden')) {
        const currentTitle = modalEventTitle.textContent;
        const currentEvent = events.find(ev => ev.title === currentTitle);
        if (currentEvent) openRegisterModal(currentEvent);
      }
    } else {
      showLoginError(result.error || 'Invalid credentials');
    }
  } catch (error) {
    showLoginError('Connection error: ' + error.message);
  }
}

function showLoginError(msg) {
  loginErrorAlert.textContent = msg;
  loginErrorAlert.classList.remove('hidden');
}

function logout() {
  sessionStorage.removeItem('session_id');
  sessionStorage.removeItem('session_username');
  updateAuthHeader();
  closeRegisterModal();
}

function updateAuthHeader() {
  const username = sessionStorage.getItem('session_username');
  if (username) {
    authStatusContainer.innerHTML = `
      <div class="auth-user-info" style="margin-right: 0.5rem; cursor: pointer;" id="header-profile-trigger">
        <i class="fa-solid fa-circle-user"></i>
        <span class="auth-user-name">${username}</span>
      </div>
      <button id="logout-btn" class="btn-icon" title="Log Out" style="height: 2.75rem; width: 2.75rem; border-radius: 10px;">
        <i class="fa-solid fa-right-from-bracket"></i>
      </button>
    `;
    document.getElementById('logout-btn').addEventListener('click', logout);
    document.getElementById('header-profile-trigger').addEventListener('click', openAccountModal);
  } else {
    authStatusContainer.innerHTML = `
      <button id="login-trigger-btn" class="btn-secondary">
        <i class="fa-solid fa-right-to-bracket"></i>
        <span>Log In</span>
      </button>
    `;
    document.getElementById('login-trigger-btn').addEventListener('click', openLoginModal);
  }
}

// --- Account Modal / Profile Dashboard Handlers ---
const accountModal = document.getElementById('account-modal');
const accountModalClose = document.getElementById('account-modal-close');
const accountLoader = document.getElementById('account-loader');
const tabButtons = document.querySelectorAll('.account-tab-btn');
const tabPanes = document.querySelectorAll('.tab-pane');

let accountData = null;

function openAccountModal() {
  accountModal.classList.remove('hidden');
  switchTab('profile'); // Reset to profile tab
  fetchProfileData();
}

function closeAccountModal() {
  accountModal.classList.add('hidden');
}

async function fetchProfileData() {
  const sessionId = sessionStorage.getItem('session_id');
  if (!sessionId) return;
  
  // Show loader, hide panels
  accountLoader.classList.remove('hidden');
  tabPanes.forEach(pane => pane.classList.add('hidden'));
  
  try {
    const response = await fetch(`${API_BASE}/api/profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId })
    });
    
    if (response.status === 401) {
      logout();
      closeAccountModal();
      return;
    }
    
    accountData = await response.json();
    
    // Render profile details
    document.getElementById('profile-id-val').textContent = accountData.profile.id || 'N/A';
    document.getElementById('profile-name-val').textContent = accountData.profile.name || 'N/A';
    document.getElementById('profile-email-val').textContent = accountData.profile.email || 'N/A';
    document.getElementById('profile-phone-val').textContent = accountData.profile.phone || 'N/A';
    document.getElementById('profile-college-val').textContent = accountData.profile.college || 'N/A';
    
    // Render registered events table
    const eventsTableBody = document.getElementById('registered-events-table-body');
    const emptyEvents = document.getElementById('empty-registered-events');
    eventsTableBody.innerHTML = '';
    
    const selectEventDropdown = document.getElementById('target-team-event');
    selectEventDropdown.innerHTML = '<option value="" disabled selected>Select a registered event</option>';
    
    if (accountData.registeredEvents && accountData.registeredEvents.length > 0) {
      emptyEvents.classList.add('hidden');
      accountData.registeredEvents.forEach(evt => {
        const row = document.createElement('tr');
        row.innerHTML = `
          <td style="font-weight: 600;">${evt.eventName}</td>
          <td>${evt.teamName || 'Individual'}</td>
          <td><span class="badge" style="background: var(--primary-light); color: var(--primary); font-size: 0.75rem;">${evt.status || 'Active'}</span></td>
        `;
        eventsTableBody.appendChild(row);
        
        // Add option to dropdown for team creation
        const option = document.createElement('option');
        option.value = evt.eventName;
        option.textContent = evt.eventName;
        selectEventDropdown.appendChild(option);
      });
    } else {
      emptyEvents.classList.remove('hidden');
    }
    
    // Render existing teams table
    const teamsTableBody = document.getElementById('existing-teams-table-body');
    const emptyTeams = document.getElementById('empty-teams-view');
    teamsTableBody.innerHTML = '';
    
    if (accountData.teams && accountData.teams.length > 0) {
      emptyTeams.classList.add('hidden');
      accountData.teams.forEach(team => {
        const row = document.createElement('tr');
        row.innerHTML = `
          <td style="font-weight: 700; color: var(--primary);">${team[0] || 'N/A'}</td>
          <td>${team[1] || 'N/A'}</td>
          <td>${team.slice(2).join(', ') || 'None'}</td>
        `;
        teamsTableBody.appendChild(row);
      });
    } else {
      emptyTeams.classList.remove('hidden');
    }
    
    accountLoader.classList.add('hidden');
    
    // Show current active tab pane
    const activeTab = document.querySelector('.account-tab-btn.active').dataset.tab;
    document.getElementById(`tab-${activeTab}`).classList.remove('hidden');
    
  } catch (error) {
    console.error('Error fetching profile:', error);
    accountLoader.innerHTML = `<p style="color: var(--danger);"><i class="fa-solid fa-triangle-exclamation"></i> Error loading profile data: ${error.message}</p>`;
  }
}

function switchTab(tabName) {
  // Update button active states
  tabButtons.forEach(btn => {
    if (btn.dataset.tab === tabName) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  
  // Show / Hide panes
  tabPanes.forEach(pane => {
    if (pane.id === `tab-${tabName}`) {
      pane.classList.remove('hidden');
    } else {
      pane.classList.add('hidden');
    }
  });
  
  // If loader is active, keep panes hidden
  if (!accountLoader.classList.contains('hidden')) {
    tabPanes.forEach(pane => pane.classList.add('hidden'));
  }
}

// --- ICS Calendar Export ---
function exportToICS(event) {
  let eventDate = new Date();
  if (event.date && event.date !== 'N/A') {
    eventDate = new Date(event.date);
  }
  
  const year = eventDate.getFullYear();
  const month = String(eventDate.getMonth() + 1).padStart(2, '0');
  const day = String(eventDate.getDate()).padStart(2, '0');
  
  // Formatting standard ICS event
  const startDateStr = `${year}${month}${day}T090000Z`; // Default to 9:00 AM UTC
  const endDateStr = `${year}${month}${day}T170000Z`;   // Default to 5:00 PM UTC
  
  const icsMsg = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PROID:-//VIT Event Hub//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@viteventhub`,
    `DTSTAMP:${startDateStr}`,
    `DTSTART:${startDateStr}`,
    `DTEND:${endDateStr}`,
    `SUMMARY:${event.title}`,
    `DESCRIPTION:Audience: ${event.audience}\\nPrice: ${event.price}\\nTeam: ${event.teamSize}`,
    `LOCATION:${event.venue}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
  
  const blob = new Blob([icsMsg], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// --- Set Up Listeners ---
function setupEventListeners() {
  // Theme Toggle
  themeToggle.addEventListener('click', toggleTheme);
  
  // Re-sync event scraping
  refreshBtn.addEventListener('click', () => {
    const currentClub = clubFilter.value;
    if (currentClub === '0') {
      fetchInitialData();
    } else {
      fetchEventsByClub(currentClub);
    }
  });
  
  // Filters changes
  clubFilter.addEventListener('change', (e) => {
    fetchEventsByClub(e.target.value);
  });
  
  searchInput.addEventListener('input', filterAndRenderEvents);
  sortSelect.addEventListener('change', filterAndRenderEvents);
  
  document.querySelectorAll('input[name="audience"]').forEach(radio => {
    radio.addEventListener('change', filterAndRenderEvents);
  });
  
  document.querySelectorAll('input[name="price"]').forEach(radio => {
    radio.addEventListener('change', filterAndRenderEvents);
  });
  
  // Layout views toggler
  viewGridBtn.addEventListener('click', () => {
    currentLayout = 'grid';
    eventsGrid.classList.remove('list-view');
    viewGridBtn.classList.add('active');
    viewListBtn.classList.remove('active');
  });
  
  viewListBtn.addEventListener('click', () => {
    currentLayout = 'list';
    eventsGrid.classList.add('list-view');
    viewListBtn.classList.add('active');
    viewGridBtn.classList.remove('active');
  });
  
  // Modal handlers
  modalClose.addEventListener('click', closeRegisterModal);
  registerModal.addEventListener('click', (e) => {
    if (e.target === registerModal) closeRegisterModal();
  });
  
  // Login direct button inside modal
  document.getElementById('modal-login-btn').addEventListener('click', () => {
    closeRegisterModal();
    openLoginModal();
  });

  // Login Modal Form Handlers
  loginModalClose.addEventListener('click', closeLoginModal);
  loginModal.addEventListener('click', (e) => {
    if (e.target === loginModal) closeLoginModal();
  });
  directLoginForm.addEventListener('submit', handleLoginSubmit);

  // Account Dashboard Modal Listeners
  accountModalClose.addEventListener('click', closeAccountModal);
  accountModal.addEventListener('click', (e) => {
    if (e.target === accountModal) closeAccountModal();
  });

  // Tab switching listeners
  tabButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      switchTab(e.currentTarget.dataset.tab);
    });
  });

  // Team creation submission
  document.getElementById('create-team-form').addEventListener('submit', (e) => {
    e.preventDefault();
    alert("Team creation request submitted! (Since this requires an active registration callback on the VIT server, it will be completed on the official portal).");
  });

  // Register new external user modal
  setupRegisterModalListeners();
}
// --- External Registration Modal ---
const registerModalExt = document.getElementById('register-modal-ext');
const registerModalClose = document.getElementById('register-modal-close');
const externalRegisterForm = document.getElementById('external-register-form');
const registerErrorAlert = document.getElementById('register-error-alert');
const registerSuccessView = document.getElementById('register-success-view');
const registerFormFields = document.getElementById('register-form-fields');

function openRegisterModalExt() {
  registerErrorAlert.classList.add('hidden');
  registerSuccessView.classList.add('hidden');
  registerFormFields.classList.remove('hidden');
  externalRegisterForm.reset();
  registerModalExt.classList.remove('hidden');
}

function closeRegisterModalExt() {
  registerModalExt.classList.add('hidden');
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  registerErrorAlert.classList.add('hidden');

  const regName = document.getElementById('reg-name').value.trim();
  const participantType = document.getElementById('reg-participant-type').value;
  const regNumber = document.getElementById('reg-username').value.trim();
  const phoneNumber = document.getElementById('reg-phone').value.trim();
  const regEmailRegister = document.getElementById('reg-email').value.trim();
  const regCollege = document.getElementById('reg-college').value.trim();

  const submitBtn = document.getElementById('register-submit-btn');
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creating Account...';

  try {
    const response = await fetch(`${API_BASE}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regName, participantType, regNumber, phoneNumber, regEmailRegister, regCollege })
    });

    const result = await response.json();

    if (result.success) {
      // Show success state with email notification message
      registerFormFields.classList.add('hidden');
      registerSuccessView.classList.remove('hidden');
    } else {
      registerErrorAlert.textContent = result.error || 'Registration failed. Please try again.';
      registerErrorAlert.classList.remove('hidden');
    }
  } catch (error) {
    registerErrorAlert.textContent = 'Connection error: ' + error.message;
    registerErrorAlert.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span>Create Account</span>';
  }
}

// Set up register modal listeners inside setupEventListeners
function setupRegisterModalListeners() {
  registerModalClose.addEventListener('click', closeRegisterModalExt);
  registerModalExt.addEventListener('click', (e) => {
    if (e.target === registerModalExt) closeRegisterModalExt();
  });
  externalRegisterForm.addEventListener('submit', handleRegisterSubmit);

  // 'Register here' link inside login form
  document.getElementById('open-register-modal-btn').addEventListener('click', () => {
    closeLoginModal();
    openRegisterModalExt();
  });

  // 'Go to Login' button after successful registration
  document.getElementById('go-to-login-btn').addEventListener('click', () => {
    closeRegisterModalExt();
    // Pre-select External User tab
    const extRadio = document.getElementById('login-ext');
    extRadio.checked = true;
    registerNewUserHint.classList.remove('hidden');
    openLoginModal();
  });
}
