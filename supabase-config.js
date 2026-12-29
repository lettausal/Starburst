// supabase-config.js
(() => {
  const SUPABASE_URL = 'https://egmdywltvbkrrgwkxhyg.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Dty7WYVRkfv9sa055GCYCw_yMSeuw24';

  const client = window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

  // Persistent local identity for leaderboards & BurstBoard posts
  function getIdentity() {
    try {
      const store = JSON.parse(localStorage.getItem('sb_hub_v9') || '{}');
      if (store.session?.mode === 'user' && store.accounts?.[store.session.user]) {
        const acc = store.accounts[store.session.user];
        return {
          user_id: `u_${acc.username}`,
          username: acc.displayName || acc.username,
          avatar: acc.avatar || '⭐'
        };
      }
    } catch (_) {}

    let guestId = localStorage.getItem('sb_guest_uid');
    if (!guestId) {
      guestId = 'g_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('sb_guest_uid', guestId);
    }
    return {
      user_id: guestId,
      username: localStorage.getItem('numburst_username') || 'Guest',
      avatar: '⭐'
    };
  }

  window.StarburstSupa = {
    url: SUPABASE_URL,
    key: SUPABASE_KEY,
    client,
    getIdentity
  };
  window.StarburstSupa.submitWithRankCheck = async function ({
  table,          // e.g. 'habitburst_streaks', 'flappyburst_scores', 'numburst_scores', 'writeburst_scores'
  scoreCol,       // e.g. 'current_streak' or 'score'
  tieCol = null,  // optional secondary sort, e.g. 'best_streak'
  gameLabel,      // e.g. 'HabitBurst', 'FlappyBurst', 'NumBurst', 'WriteBurst'
  rowData,        // object to upsert/insert
  onConflict = 'user_id'
}) {
  const sb = window.StarburstSupa.client;
  if (!sb) return;

  const getRankMap = async () => {
    let q = sb.from(table).select(`user_id, username, ${scoreCol}${tieCol ? `, ${tieCol}` : ''}`).order(scoreCol, { ascending: false });
    if (tieCol) q = q.order(tieCol, { ascending: false });
    const { data, error } = await q.limit(50);
    if (error || !data) return {};
    const map = {};
    data.forEach((r, idx) => { map[r.user_id] = idx + 1; });
    return map;
  };

  // 1. Snapshot ranks BEFORE submitting
  const beforeRanks = await getRankMap();

  // 2. Save the new score / streak
  const { error: saveErr } = await sb.from(table).upsert(rowData, { onConflict });
  if (saveErr) { console.error(`[${gameLabel}] save error:`, saveErr); return; }

  // 3. Snapshot ranks AFTER submitting
  const afterRanks = await getRankMap();

  // 4. Notify anyone who dropped in rank (excluding the submitter)
  const notifs = [];
  for (const [uid, oldRank] of Object.entries(beforeRanks)) {
    if (uid === rowData.user_id) continue;
    const newRank = afterRanks[uid];
    if (newRank && newRank > oldRank) {
      notifs.push({
        user_id: uid,
        game: gameLabel,
        old_rank: oldRank,
        new_rank: newRank,
        message: `${rowData.username || 'Someone'} passed you! You went from #${oldRank} to #${newRank} on the ${gameLabel} leaderboard.`
      });
    }
  }

  if (notifs.length) {
      const { error: nErr } = await sb.from('leaderboard_notifications').insert(notifs);
      if (nErr) console.error(`[${gameLabel}] notif insert error:`, nErr);
    }
  };

  window.StarburstSupa.checkMyDethroneNotifs = async function (onNotify) {
    const sb = window.StarburstSupa.client;
    if (!sb) return;
    const id = window.StarburstSupa.getIdentity();
    const { data, error } = await sb
      .from('leaderboard_notifications')
      .select('*')
      .eq('user_id', id.user_id)
      .eq('is_read', false)
      .order('created_at', { ascending: false });

    if (error || !data?.length) return;
    data.forEach(n => onNotify(n));

    // Mark as read so they don't pop up again on refresh
    await sb
      .from('leaderboard_notifications')
      .update({ is_read: true })
      .in('id', data.map(n => n.id));
  };
})();