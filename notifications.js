// notifications.js
(() => {
  const STORAGE_KEY = 'starburst_hub_notifications_v1';
  const ICON_PATH = './assets/icon.png';

  const DEFAULT_MESSAGES = [
    "Don't forget to be productive today! One task at a time ✨",
    "Little nudge: peek at your TaskBurst list today ⭐",
    "Your desk is waiting for you 🌙",
    "Small steps still count — let's go!",
    "Pick one easy thing and knock it out today!"
  ];

  const defaultData = {
    unread: [],        // { id, app, title, body, timestamp, read }
    scheduled: [],     // { id, app, title, body, dueAt (ms), fired }
    dailyEnabled: true,
    dailyTime: '09:00',
    lastDailyDate: '',
    messages: DEFAULT_MESSAGES
  };

  let data = load();
  let swReg = null;
  let listeners = [];

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...defaultData, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...defaultData };
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (_) {}
    updateBadges();
    listeners.forEach(fn => {
      try { fn(data); } catch (_) {}
    });
  }

  function getUnreadCount() {
    return data.unread.filter(n => !n.read).length;
  }

  function getUnreadByApp() {
    const counts = {};
    data.unread.filter(n => !n.read).forEach(n => {
      counts[n.app] = (counts[n.app] || 0) + 1;
    });
    return counts;
  }

  function updateBadges() {
    const count = getUnreadCount();
    if ('setAppBadge' in navigator) {
      if (count > 0) navigator.setAppBadge(count).catch(() => {});
      else navigator.clearAppBadge().catch(() => {});
    }
    const cleanTitle = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = count > 0 ? `(${count}) ${cleanTitle}` : cleanTitle;

    const byApp = getUnreadByApp();
    document.querySelectorAll('[data-app-badge]').forEach(el => {
      const c = byApp[el.dataset.appBadge] || 0;
      el.textContent = '★';
      el.classList.toggle('show', c > 0);
    });
    document.querySelectorAll('[data-hub-badge]').forEach(el => {
      el.textContent = count > 99 ? '99+' : String(count);
      el.style.display = count > 0 ? 'inline-flex' : 'none';
    });
  }

  function isMutedInHub(app) {
    try {
      const store = JSON.parse(localStorage.getItem('sb_hub_v9') || '{}');
      const prefs = (store.session?.mode === 'user' && store.accounts?.[store.session.user]?.prefs)
        || JSON.parse(localStorage.getItem('sb_guest_prefs') || 'null');
      if (!prefs) return false;
      if (prefs.appNotifs && prefs.appNotifs[app] === false) return true;
      if (prefs.dnd) return true;
      if (prefs.dndStart && prefs.dndEnd) {
        const now = new Date();
        const mins = now.getHours() * 60 + now.getMinutes();
        const [sh, sm] = prefs.dndStart.split(':').map(Number);
        const [eh, em] = prefs.dndEnd.split(':').map(Number);
        const start = sh * 60 + sm, end = eh * 60 + em;
        if (start <= end ? (mins >= start && mins < end) : (mins >= start || mins < end)) {
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  async function init() {
    if ('serviceWorker' in navigator) {
      try {
        swReg = await navigator.serviceWorker.register('./sw.js');
      } catch (_) {}
    }
    updateBadges();
    setInterval(tick, 15000);
    tick();
  }

  async function requestPermission() {
    if (!('Notification' in window)) return 'unsupported';
    return await Notification.requestPermission();
  }

  async function send({ app = 'Hub', title = 'Starburst Hub', body = '', url = './' }) {
    // If running inside an iframe, forward to the parent Hub so one Notification Center owns everything
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({
          source: 'starburst-app',
          type: 'notify',
          payload: { app, title, body, url }
        }, '*');
      } catch (_) {}
      return null;
    }

    if (isMutedInHub(app)) return null;

    const entry = {
      id: Math.random().toString(36).slice(2, 9),
      app,
      title,
      body,
      timestamp: Date.now(),
      read: false
    };
    data.unread.unshift(entry);
    if (data.unread.length > 50) data.unread = data.unread.slice(0, 50);
    save();

    if ('Notification' in window && Notification.permission === 'granted') {
      const options = {
        body: body || title,
        icon: ICON_PATH,
        badge: ICON_PATH,
        tag: `${app}-${entry.id}`,
        renotify: true,
        data: { url }
      };
      if (swReg && swReg.showNotification) {
        swReg.showNotification(`${app}: ${title}`, options).catch(() => {});
      } else {
        new Notification(`${app}: ${title}`, options);
      }
    }
    return entry;
  }

  function toTimestamp(dateStr, hour12, minute, ampm) {
    let h = parseInt(hour12, 10) % 12;
    if (ampm === 'PM') h += 12;
    const m = String(minute).padStart(2, '0');
    const hh = String(h).padStart(2, '0');
    return new Date(`${dateStr}T${hh}:${m}:00`).getTime();
  }

  function scheduleEvent({ app = 'Hub', name, date, hour, minute, ampm, offsetsMinutes = [0] }) {
    const baseMs = toTimestamp(date, hour, minute, ampm);
    if (!baseMs || Number.isNaN(baseMs)) return [];
    const labels = {
      1440: 'Tomorrow',
      180: 'In 3 hours',
      60: 'In 1 hour',
      15: 'In 15 mins',
      0: 'Due now'
    };
    const created = [];
    offsetsMinutes.forEach((offset) => {
      const dueAt = baseMs - offset * 60 * 1000;
      if (dueAt <= Date.now()) return;
      const label = labels[offset] || (offset > 0 ? `In ${offset} mins` : 'Due now');
      const item = schedule({
        app,
        title: name,
        body: `${name} is due ${label.toLowerCase()} (${date} at ${hour}:${String(minute).padStart(2, '0')} ${ampm})`,
        dueAt
      });
      if (item) created.push(item);
    });
    return created;
  }

  function schedule({ app = 'Hub', title = 'Reminder', body = '', dueAt }) {
    const ms = typeof dueAt === 'number' ? dueAt : new Date(dueAt).getTime();
    if (!ms || Number.isNaN(ms)) return null;
    const item = {
      id: Math.random().toString(36).slice(2, 9),
      app,
      title,
      body,
      dueAt: ms,
      fired: false
    };
    data.scheduled.push(item);
    save();
    return item;
  }

  function removeScheduled(id) {
    data.scheduled = data.scheduled.filter(s => s.id !== id);
    save();
  }

  function setDaily({ enabled, time }) {
    if (typeof enabled === 'boolean') data.dailyEnabled = enabled;
    if (time) data.dailyTime = time;
    save();
  }

  function markAppRead(app) {
    let changed = false;
    data.unread.forEach(n => {
      if (n.app === app && !n.read) { n.read = true; changed = true; }
    });
    if (changed) save();
  }

  function markAllRead() {
    data.unread.forEach(n => { n.read = true; });
    save();
  }

  function clearAll() {
    data.unread = [];
    save();
  }

  function tick() {
    const now = new Date();
    const nowMs = now.getTime();
    let changed = false;

    data.scheduled.forEach(item => {
      if (!item.fired && nowMs >= item.dueAt) {
        item.fired = true;
        changed = true;
        send({ app: item.app, title: item.title, body: item.body });
      }
    });

    if (data.dailyEnabled && data.dailyTime) {
      const todayKey = now.toISOString().slice(0, 10);
      const [hh, mm] = data.dailyTime.split(':').map(Number);
      const isPastTime = now.getHours() > hh || (now.getHours() === hh && now.getMinutes() >= mm);
      if (isPastTime && data.lastDailyDate !== todayKey) {
        data.lastDailyDate = todayKey;
        changed = true;
        const msg = data.messages[Math.floor(Math.random() * data.messages.length)];
        send({ app: 'TaskBurst', title: 'Daily Check-In', body: msg });
      }
    }

    if (changed) save();
  }

  window.HubNotify = {
    init,
    requestPermission,
    send,
    schedule,
    scheduleEvent,
    removeScheduled,
    setDaily,
    markAppRead,
    markAllRead,
    clearAll,
    getUnreadCount,
    getUnreadByApp,
    getData: () => data,
    subscribe: (fn) => { listeners.push(fn); fn(data); }
  };
})();