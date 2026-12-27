(() => {
  const STORAGE_KEY = 'starburst_hub_notifications_v1';
  const ICON_PATH = './assets/icon.png';

  const DEFAULT_MESSAGES = [
    "hey! come be productive today ⭐",
    "starburst says: one tiny task to start ✨",
    "ready to check off a quest or two?",
    "your desk is waiting for you 🌙",
    "small steps still count — let's go!",
    "pick one easy thing and knock it out today!"
  ];

  const defaultData = {
    unread: [],        // { id, app, title, body, timestamp, read }
    scheduled: [],     // { id, app, title, body, dueAt (ms), fired }
    dailyEnabled: true,
    dailyTime: '09:00', // 24h HH:MM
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
    } catch (e) {}
    return { ...defaultData };
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    updateBadges();
    listeners.forEach(fn => fn(data));
  }

  function getUnreadCount() {
    return data.unread.filter(n => !n.read).length;
  }

  function updateBadges() {
    const count = getUnreadCount();
    // 1. OS App Icon / Taskbar / Dock badge (PWA on Windows, macOS, Android)
    if ('setAppBadge' in navigator) {
      if (count > 0) navigator.setAppBadge(count).catch(() => {});
      else navigator.clearAppBadge().catch(() => {});
    }
    // 2. Document tab title ticker fallback
    const cleanTitle = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = count > 0 ? `(${count}) ${cleanTitle}` : cleanTitle;
    // 3. Optional in-hub badge elements with [data-hub-badge]
    document.querySelectorAll('[data-hub-badge]').forEach(el => {
      el.textContent = count > 99 ? '99+' : String(count);
      el.style.display = count > 0 ? 'inline-flex' : 'none';
    });
  }

  async function init() {
    if ('serviceWorker' in navigator) {
      try {
        swReg = await navigator.serviceWorker.register('./sw.js');
      } catch (e) {
        console.warn('SW registration failed:', e);
      }
    }
    updateBadges();
    setInterval(tick, 15000); // check due dates & daily reminder every 15s
    tick();
  }

  async function requestPermission() {
    if (!('Notification' in window)) return 'unsupported';
    const res = await Notification.requestPermission();
    return res;
  }

  async function send({ app = 'Hub', title = 'Starburst Hub', body = '', url = './' }) {
    // Add to in-hub notification log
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

    // Send OS-level banner notification if permitted
    if ('Notification' in window && Notification.permission === 'granted') {
      const options = {
        body,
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

    // offsetsMinutes: array like [1440, 60, 0] (1440 = 1 day before, 60 = 1 hr before, 0 = at time)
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
        if (dueAt <= Date.now()) return; // skip reminders already in the past
        const label = labels[offset] || (offset > 0 ? `In ${offset} mins` : 'Due now');
        const item = schedule({
          app,
          title: name,
          body: `${label} (${date} at ${hour}:${String(minute).padStart(2, '0')} ${ampm})`,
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

    // 1. Check due-date / timed notifications
    data.scheduled.forEach(item => {
      if (!item.fired && nowMs >= item.dueAt) {
        item.fired = true;
        changed = true;
        send({ app: item.app, title: item.title, body: item.body });
      }
    });

    // 2. Check daily productive reminder
    if (data.dailyEnabled && data.dailyTime) {
      const todayKey = now.toISOString().slice(0, 10);
      const [hh, mm] = data.dailyTime.split(':').map(Number);
      const isPastTime = now.getHours() > hh || (now.getHours() === hh && now.getMinutes() >= mm);
      if (isPastTime && data.lastDailyDate !== todayKey) {
        data.lastDailyDate = todayKey;
        changed = true;
        const msg = data.messages[Math.floor(Math.random() * data.messages.length)];
        send({ app: 'Hub', title: 'Daily Check-In', body: msg });
      }
    }

    if (changed) save();
  }

  window.HubNotify = {
    init,
    requestPermission,
    send,
    schedule,
    scheduleEvent, // <-- add this line
    removeScheduled,
    setDaily,
    markAllRead,
    clearAll,
    getUnreadCount,
    getData: () => data,
    subscribe: (fn) => { listeners.push(fn); fn(data); }
  };
})();