/**
 * KickAlert - Popup Script
 * Handles popup UI: tabs, channel cards, toggles, history.
 * Bell button (3-state): main sound / sub sound / silent
 * © 2025 Segelferd. All rights reserved.
 */

// v2.3.1 Plan E: Production log temizliği. Aç/kapat:
//   chrome.storage.local.set({ _debugMode: true })
let DEBUG_MODE = false;
chrome.storage.local.get(['_debugMode']).then(r => { DEBUG_MODE = !!r._debugMode; }).catch(() => {});
function dbg(...args) { if (DEBUG_MODE) console.debug(...args); }

let allChannels = [];
let autoRefreshTimer = null;

// Bell icon states
const BELL_STATES = ['main', 'sub', 'silent', 'muted'];
// v2.5.46: Speaker icons now describe the SOUND (main / secondary / silent) and a
// crossed-out bell means "no notification at all" (previously a red block icon,
// which looked like an error). Colours come from the theme tokens in popup.css.
const BELL_ICONS = { main: 'volume_up', sub: 'volume_down', silent: 'volume_off', muted: 'notifications_off' };
const BELL_COLORS = { main: 'var(--accent-text)', sub: 'var(--warn)', silent: 'var(--text-muted)', muted: 'var(--danger)' };
const BELL_TITLES = { main: 'bellMain', sub: 'bellSub', silent: 'bellSilent', muted: 'bellMuted' };

// ─── Init ───

document.addEventListener('DOMContentLoaded', async () => {
  await applyTheme();
  await applyCardDensity(); // v2.5.95
  await Utils.initI18n();
  // v2.5.86: <html lang> seçili dile göre; büyük harfe çevrilen başlıklar
  // Türkçede doğru yazılsın (EKLENTİ İZİNLERİ, IZINLERI değil)
  try { const lg = Utils.getCurrentLang ? Utils.getCurrentLang() : ''; if (lg) document.documentElement.lang = String(lg).replace('_', '-'); } catch (e) {}
  setupI18n();
  setupConfirmButtonFit(); // v2.5.76: erken bağla (sonraki adımlar hata verse de onay pencereleri ölçülsün)
  applyOptionsI18n();   // Translate #options-panel + #chat-panel + tab buttons on first load (v2.0.1)
  setupTabs();
  setupMenu();
  setupSearch();
  setupOptGroups();       // v2.5.9: Ayarlar kategori gruplarının açma/kapama mantığı
  setupOptSearch();        // v2.5.9: Ayarlar içi arama
  setupBotScoreFormulaToggle(); // v2.5.9: Bot skoru formül detayı
  setupFollowSortBar();
  setupHistoryClear();
  setupRateLink();
  await updateChatTabVisibility();
  await loadChatSettings();
  setupChatHandlers();
  await loadChannels();
  await loadHistory();
  await updateMenuState();
  setupPauseMenu(); // v2.5.98
  await startAutoRefresh();
  await updateEmailLoginNoticeDot();
  setupWhatsNewBannerButtons(); // v2.5.11: Banner butonlarını bir kez bağla
  setupMutedBanner(); // v2.5.74
  setupWhatsNewRelink();        // v2.5.11: Kalıcı "What's New" linki
  setupReleaseHistoryModal();   // v2.5.16: Sürüm Geçmişi modalı
  setupChannelAlertModal();     // v2.5.49: Kanal bazlı ek bildirim ayarları
  setupRateBanner();            // v2.5.52: Değerlendirme isteği
  await checkWhatsNewBanner();   // v2.5.9: "Yenilikler" banner'ı
  setupPermWizard();             // v2.5.81: güncelleme sonrası izin sihirbazı
  setupWelcome();                // v2.5.86: ilk kurulum karşılaması
  decorateSpecialDayLogos();     // v2.6.0
  setupPermLive();               // v2.5.86: Ayarlar > Eklenti izinleri + canlı bant
  try { await maybeShowPermWizard(); } catch (e) {}
  if (!KA_PERM_TAB) { try { await trackPopupOpenForRating(); await maybeShowRateBanner(); } catch (e) {} } // v2.5.52 (izin sekmesi sayılmaz)
  // v2.5.46: fonts are bundled now; once they are ready, re-measure the open
  // Settings groups so a late font swap can never clip their content.
  try { document.fonts?.ready?.then(() => refreshAllOptGroupHeights()); } catch (e) {}
});

// v2.3.23: Popup açıkken arka planda "session reddedildi" durumu değişirse
// (örn. periyodik kontrol sırasında hata başlarsa/biterse), Options ikonunu
// canlı güncelle - popup'ı kapatıp açmaya gerek kalmadan.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[StorageKeys.AUTH_SESSION_REJECTED]) {
    updateEmailLoginNoticeDot();
    // Ayarlar paneli o an açıksa mesaj kutusunu da güncelle
    if (document.getElementById('options-panel')?.style.display === 'block') {
      setupEmailLoginNotice();
    }
  }
});

// v2.3.15: Ayarlar sekmesinde bir kez gösterilen "email ile giriş yap" bildirimi.
// v2.3.23: Artık iki ek durum var -
//   1. Kalıcı, alarm vermeyen bir bilgi satırı (setupEmailLoginNotice içinde,
//      HER ZAMAN görünür, kapatma düğmesi yok) - kullanıcı ilk bildirimi
//      kapattıktan sonra bile bunu Ayarlar'da referans olarak bulabilsin.
//   2. "Session var ama Kick reddetti" hatası (fetchErrorSessionRejected) aktif
//      olduğunda, kullanıcı daha önce kapatmış olsa bile uyarı YENİDEN
//      vurgulanır - çünkü artık gerçekten ilgili/aksiyona geçirilebilir hale
//      geldi. Hata çözülünce (bir sonraki başarılı çekimde) otomatik söner.
async function updateEmailLoginNoticeDot() {
  const dismissed = await Storage.get(StorageKeys.EMAIL_LOGIN_NOTICE_DISMISSED);
  const sessionRejected = await Storage.get(StorageKeys.AUTH_SESSION_REJECTED);
  const chip = document.getElementById('option-chip');
  if (chip) chip.classList.toggle('options-notice-border', !dismissed || !!sessionRejected);
}

async function setupEmailLoginNotice() {
  const dismissed = await Storage.get(StorageKeys.EMAIL_LOGIN_NOTICE_DISMISSED);
  const sessionRejected = await Storage.get(StorageKeys.AUTH_SESSION_REJECTED);
  const notice = document.getElementById('opt-email-login-notice');
  const noticeUrgentTag = document.getElementById('opt-email-login-notice-urgent');
  const infoLine = document.getElementById('opt-email-login-info');

  // v2.3.24: İkisi birbirini dışlar - uyarı (kapatılabilir, kırmızı çerçeveli)
  // görünürken sabit bilgi satırı GİZLİ olmalı, ve tam tersi. İkisi aynı anda
  // asla görünmemeli.
  const showAlert = !dismissed || !!sessionRejected;
  if (notice) {
    notice.style.display = showAlert ? 'flex' : 'none';
    if (noticeUrgentTag) noticeUrgentTag.style.display = sessionRejected ? 'inline' : 'none';
  }
  if (infoLine) infoLine.style.display = showAlert ? 'none' : 'flex';

  const closeBtn = document.getElementById('opt-email-login-notice-close');
  if (closeBtn && !closeBtn._wired) {
    closeBtn._wired = true;
    closeBtn.addEventListener('click', async () => {
      await Storage.set(StorageKeys.EMAIL_LOGIN_NOTICE_DISMISSED, true);
      if (notice) notice.style.display = 'none';
      // Uyarı kapatıldı - session-rejected aktif değilse sabit satır devreye girsin
      if (infoLine && !sessionRejected) infoLine.style.display = 'flex';
      await updateEmailLoginNoticeDot();
    });
  }
}

async function updateChatTabVisibility() {
  const chatEnabled = await Storage.getChatIntegrationEnabled();
  const chatBtn = document.getElementById('chat-btn');
  if (chatBtn) {
    chatBtn.style.display = chatEnabled ? '' : 'none';
    if (chatEnabled) chatBtn.textContent = Utils.i18n('chatTab') || 'Chat';
  }
}

// v2.5.46: 'system' follows the OS light/dark setting. The data-theme attribute
// on <html> is always resolved to 'dark' or 'light', so every existing
// [data-theme="light"] CSS rule keeps working unchanged.
function resolveTheme(theme) {
  if (theme === 'system') {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
  }
  return theme === 'light' ? 'light' : 'dark';
}
let _themeMediaListenerAttached = false;
// v2.5.95: kart yoğunluğu (Rahat / Sıkı). Sıkı görünümün CSS'i popup.css
// sonunda [data-density="compact"] altında.
async function applyCardDensity() {
  try { document.documentElement.setAttribute('data-density', await Storage.getCardDensity()); } catch (e) {}
}

async function applyTheme() {
  const theme = await Storage.getTheme();
  document.documentElement.setAttribute('data-theme', resolveTheme(theme));
  if (!_themeMediaListenerAttached && window.matchMedia) {
    _themeMediaListenerAttached = true;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = async () => {
      if ((await Storage.getTheme()) === 'system') {
        document.documentElement.setAttribute('data-theme', resolveTheme('system'));
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
}

function setupI18n() {
  // Arapça metinlerin yönü popup.css'teki html.ka-rtl kurallarıyla düzelir (yerleşim aynalanmaz)
  document.documentElement.classList.toggle('ka-rtl', permWizIsRtl());
  setText('following-btn', Utils.i18n('following'));
  setText('autolaunch-btn', Utils.i18n('autoLaunchTab'));
  setText('history-btn', Utils.i18n('history'));
  setTitle('suspend-chip', Utils.i18n('autoLaunchButtonTooltip'));
  setTitle('dup-guard-chip', Utils.i18n('duplicateTabGuardButtonTooltip'));
  setTitle('refresh-chip', Utils.i18n('refreshButtonTooltip'));
  setTitle('option-chip', Utils.i18n('optionsButtonTooltip'));
  const searchInput = document.getElementById('autolaunch-search');
  if (searchInput) searchInput.placeholder = Utils.i18n('searchChannels');
  // v2.5.48: Ayarlar ve Chat panelleri dışındaki data-i18n etiketleri
  // (örn. "Sort:", üst bardaki Auto/Guard) hiç çevrilmiyordu; çünkü
  // applyOptionsI18n sadece o panelleri tarıyor. Sadece çocuk elemanı
  // olmayan ve çevirisi düz metin olan etiketlere dokunuyoruz; ikonlu
  // butonların içi bozulmasın.
  document.querySelectorAll('[data-i18n]').forEach(el => {
    if (el.closest('#options-panel, #chat-panel') || el.children.length) return;
    const t = Utils.i18n(el.getAttribute('data-i18n'));
    if (t && t.indexOf('<') === -1) el.textContent = t;
  });
  // v2.5.111: Panel dışındaki data-i18n-title / data-i18n-aria etiketleri de
  // çevrilsin (sıralama çipleri, üst bar, kapatma düğmeleri İngilizce kalıyordu).
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    if (el.closest('#options-panel, #chat-panel')) return;
    const t = Utils.i18n(el.getAttribute('data-i18n-title'));
    if (t) el.title = t;
  });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    const t = Utils.i18n(el.getAttribute('data-i18n-aria'));
    if (t) el.setAttribute('aria-label', t);
  });
}

function setText(id, text) { const el = document.getElementById(id); if (el) el.textContent = text; }
function setTitle(id, text) { const el = document.getElementById(id); if (el) el.title = text; }

// ─── Tabs ───

// v2.5.46: Counters on the tab buttons. They are drawn from a data-count
// attribute by CSS (::after) because the tab labels are rewritten with
// textContent in several places (setupI18n, updateChatTabVisibility); an
// attribute survives that, a child element would not.
function setTabCount(btnId, n) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  if (n > 0) btn.setAttribute('data-count', String(n));
  else btn.removeAttribute('data-count');
}

// v2.5.46: "Unread" notifications = history entries newer than the last time
// the History tab was opened. Internal key ('_' prefix): never synced, never
// exported. First run initialises it to "now" so nobody gets a sudden badge.
const HISTORY_SEEN_KEY = '_historySeenAt';
async function getHistorySeenAt() {
  try {
    const r = await chrome.storage.local.get(HISTORY_SEEN_KEY);
    if (r && typeof r[HISTORY_SEEN_KEY] === 'number') return r[HISTORY_SEEN_KEY];
    const now = Date.now();
    await chrome.storage.local.set({ [HISTORY_SEEN_KEY]: now });
    return now;
  } catch (e) { return Date.now(); }
}
async function markHistorySeen() {
  try { await chrome.storage.local.set({ [HISTORY_SEEN_KEY]: Date.now() }); } catch (e) {}
  setTabCount('history-btn', 0);
}

function setupTabs() {
  // v2.6.0: etkin sekmenin vurgusu sekmeler arasında kayar
  KAMotion.initTabIndicator(document.querySelector('.tabs-container'), '.tab-button');
  // v2.6.0: liste kaydırılınca sıralama/arama çubuğu üstte kalır, sekmelerin
  // altında ince bir gölge belirir (içeriğin altına kaydığı anlaşılsın).
  const cc = document.querySelector('.content-container');
  if (cc && !cc._kaScroll) {
    cc._kaScroll = true;
    const upd = () => document.body.classList.toggle('ka-scrolled', cc.scrollTop > 2);
    cc.addEventListener('scroll', upd, { passive: true });
    upd();
  }
  document.querySelectorAll('.tab-button').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-button').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab)?.classList.add('active');

      // v2.5.46: opening History clears its unread counter
      if (btn.dataset.tab === 'history-panel') markHistorySeen();

      // Chat tab: detect active channel from browser tabs
      if (btn.dataset.tab === 'chat-panel') {
        detectActiveChannel();
        loadChatSettings();
      }
    });
  });
}

async function detectActiveChannel() {
  const statusEl = document.getElementById('chat-status');
  if (!statusEl) return;
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (!activeTab || !activeTab.url) {
      statusEl.innerHTML = `<span class="material-icons-outlined" style="font-size:14px;vertical-align:middle;">info</span> <span>${Utils.i18n('chatNoChannel') || 'No active Kick channel'}</span>`;
      return;
    }
    // Parse Kick URL
    const match = activeTab.url.match(/^https:\/\/kick\.com\/([a-zA-Z0-9_-]+)(?:\/|$|\?)/);
    const excluded = ['browse', 'categories', 'following', 'dashboard', 'signup',
                      'login', 'help', 'community-guidelines', 'terms', 'privacy',
                      'subscriptions', 'wallet', 'settings', 'search', 'vods',
                      'clips', 'channels', 'home', 'api', 'events', 'watch'];
    if (!match || excluded.includes(match[1].toLowerCase())) {
      statusEl.innerHTML = `<span class="material-icons-outlined" style="font-size:14px;vertical-align:middle;color:var(--warn);">warning</span> <span>${Utils.i18n('chatNoChannel') || 'No active Kick channel'}</span>`;
      return;
    }
    const slug = match[1];
    statusEl.innerHTML = `<span class="material-icons-outlined" style="font-size:14px;vertical-align:middle;color:var(--accent-text);">check_circle</span> <span>${Utils.i18n('chatActiveChannel') || 'Active channel'}: <b style="color:var(--accent-text)">${esc(slug)}</b></span>`;
  } catch (e) {
    console.warn('[KickAlert] detectActiveChannel error:', e);
  }
}

// ─── Menu ───

function setupMenu() {
  document.getElementById('refresh-chip')?.addEventListener('click', async (ev) => {
    // v2.6.0: yenileme sürerken ikon döner, bitince turunu tamamlayıp durur
    const ico = ev.currentTarget.querySelector('.material-icons');
    ico?.classList.add('ka-spin');
    try {
      // v2.2.1: Manuel refresh → backoff'u sıfırla, anında fresh fetch
      // VPN açıp düzelttikten sonra kullanıcı yeniden çalıştırabilir
      try { await chrome.runtime.sendMessage({ type: 'RESET_BACKOFF' }); } catch {}
      await loadChannels();
      await loadHistory();
    } finally {
      if (ico) {
        const stop = () => ico.classList.remove('ka-spin');
        ico.addEventListener('animationiteration', stop, { once: true });
        setTimeout(stop, 1200);
      }
    }
  });
  document.getElementById('multi-chip')?.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('html/multistream.html') });
  });
  document.getElementById('option-chip')?.addEventListener('click', () => showOptionsPanel());
  document.getElementById('options-back')?.addEventListener('click', () => hideOptionsPanel());
  document.getElementById('suspend-chip')?.addEventListener('click', async () => {
    const cur = await Storage.getSuspendFromDate();
    if (cur) {
      await Storage.remove(StorageKeys.SUSPEND_FROM_DATE);
    } else {
      await Storage.setSuspendFromDate(new Date().toISOString());
    }
    await updateMenuState();
  });
  document.getElementById('dup-guard-chip')?.addEventListener('click', async () => {
    const cur = await Storage.isDuplicateTabGuard();
    await Storage.setDuplicateTabGuard(!cur);
    await updateMenuState();
  });
}

// ─── v2.5.98: Bildirimleri duraklat ───
// _notifPause = { until, favs } (bu cihaza özel). Arka plan süre dolunca
// kendiliğinden kaldırır; ikon rozeti duraklatma boyunca kırmızı.
function kaClock(ts) {
  try { return new Date(ts).toLocaleTimeString(Utils.getCurrentLang ? String(Utils.getCurrentLang()).replace('_', '-') : undefined, { hour: '2-digit', minute: '2-digit' }); }
  catch (e) { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
}
function kaNextMorning(h = 8) {
  const d = new Date(); const t = new Date(d); t.setHours(h, 0, 0, 0);
  if (t.getTime() <= d.getTime() + 60000) t.setDate(t.getDate() + 1);
  return t.getTime();
}
async function getPauseState() {
  try { const p = (await chrome.storage.local.get('_notifPause'))._notifPause; return p && p.until > Date.now() ? p : null; } catch (e) { return null; }
}
async function updatePauseChip() {
  const p = await getPauseState();
  const chip = document.getElementById('pause-chip');
  const lbl = document.getElementById('pause-label');
  if (!chip || !lbl) return;
  chip.classList.toggle('paused', !!p);
  // v2.6.0: kalan süre ikonun etrafında azalan bir halka olarak görünür
  KAMotion.setRing(document.getElementById('pause-icon'), p ? p.until : 0, p ? Math.max(60000, p.until - (p.at || Date.now())) : 1);
  lbl.textContent = p ? (Utils.i18n('chipPausedUntil', [kaClock(p.until)]) || ('⏸ ' + kaClock(p.until))) : (Utils.i18n('chipPauseLabel') || 'Pause');
  chip.title = p ? (Utils.i18n('pauseChipTooltipOn', [kaClock(p.until)]) || '') : (Utils.i18n('pauseChipTooltip') || '');
  const resume = document.getElementById('pause-resume');
  if (resume) resume.hidden = !p;
  const favs = document.getElementById('pause-favs');
  if (favs && p) favs.checked = !!p.favs;
  const ml = document.getElementById('pause-morning-label');
  if (ml) ml.textContent = Utils.i18n('pauseMorning', [kaClock(kaNextMorning())]) || ('Until ' + kaClock(kaNextMorning()));
}
// v2.6.0: Popup son açıldığından (ya da açıkken son yenilemeden) bu yana
// yayına giren kanalların avatarında bir kez yeşil halka dalgası.
let _kaPrevLive = null;
async function markNewLive() {
  const live = (allChannels || []).filter(c => c.isLive).map(c => c.channelSlug);
  let prev = _kaPrevLive;
  if (!prev) {
    try { const s = (await chrome.storage.local.get('_popupSeenLive'))._popupSeenLive; prev = Array.isArray(s) ? new Set(s) : null; } catch (e) { prev = null; }
  }
  _kaPrevLive = new Set(live);
  try { await chrome.storage.local.set({ _popupSeenLive: live }); } catch (e) {}
  if (!prev) return; // ilk açılışta karşılaştıracak bir şey yok
  for (const slug of live) {
    if (prev.has(slug)) continue;
    document.querySelectorAll(`[data-flip="${CSS.escape(slug)}"] .channel-avatar`).forEach(a => KAMotion.liveWave(a));
  }
}

// v2.6.0: "1 saat sustur" ile susturulan kanalın zil düğmesinde kalan süre halkası.
async function applySnoozeRings() {
  let sn = {};
  try { sn = (await chrome.storage.local.get('_chSnooze'))._chSnooze || {}; } catch (e) {}
  const now = Date.now();
  document.querySelectorAll('.bell-btn[data-slug]').forEach(btn => {
    const until = sn[btn.dataset.slug] || 0;
    KAMotion.setRing(btn, until, 60 * 60 * 1000);
    if (until > now) {
      btn.dataset.snoozed = '1';
      btn.title = Utils.i18n('bellSnoozedUntil', [kaClock(until)]) || ('Muted until ' + kaClock(until));
    } else if (btn.dataset.snoozed) {
      delete btn.dataset.snoozed;
      btn.title = Utils.i18n(BELL_TITLES[btn.dataset.mode]);
    }
  });
}

// v2.6.0: özel gün logosu (karşılama ekranındaki logo)
async function decorateSpecialDayLogos() {
  try {
    if (typeof KASpecialDay === 'undefined') return;
    const ev = await KASpecialDay.resolve();
    if (!ev) return;
    document.querySelectorAll('img.welcome-logo').forEach(img => KASpecialDay.decorateImg(img, ev, p => chrome.runtime.getURL(p)));
  } catch (e) {}
}

function setupPauseMenu() {
  const chip = document.getElementById('pause-chip');
  const menu = document.getElementById('pause-menu');
  if (!chip || !menu || chip._ka) return;
  chip._ka = true;
  const close = () => { menu.hidden = true; chip.setAttribute('aria-expanded', 'false'); };
  const open = async () => { await updatePauseChip(); menu.hidden = false; chip.setAttribute('aria-expanded', 'true'); menu.querySelector('.pause-menu-item')?.focus(); };
  chip.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden ? open() : close(); });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== chip) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { close(); chip.focus(); } });
  const setPause = async (until) => {
    const favs = !!document.getElementById('pause-favs')?.checked;
    await chrome.storage.local.set({ _notifPause: { until, favs, at: Date.now() } });
    close(); await updatePauseChip(); await updateMenuState();
  };
  document.getElementById('pause-1h')?.addEventListener('click', () => setPause(Date.now() + 60 * 60 * 1000));
  document.getElementById('pause-morning')?.addEventListener('click', () => setPause(kaNextMorning()));
  document.getElementById('pause-favs')?.addEventListener('change', async (e) => {
    const p = await getPauseState();
    if (p) await chrome.storage.local.set({ _notifPause: { ...p, favs: !!e.target.checked } });
  });
  document.getElementById('pause-resume')?.addEventListener('click', async () => {
    await chrome.storage.local.remove('_notifPause');
    close(); await updatePauseChip(); await updateMenuState();
  });
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch._notifPause) updatePauseChip(); }); } catch (e) {}
  updatePauseChip();
  // Süre dolunca popup açıkken de etiket geri dönsün
  setInterval(() => { if (document.getElementById('pause-chip')?.classList.contains('paused')) updatePauseChip(); applySnoozeRings(); }, 30000);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch._chSnooze) applySnoozeRings(); }); } catch (e) {}
}

async function updateMenuState() {
  const suspended = !!(await Storage.getSuspendFromDate());
  const dupGuard = await Storage.isDuplicateTabGuard();

  const sChip = document.getElementById('suspend-chip');
  const sIcon = document.getElementById('suspend-icon');
  const sStatus = document.getElementById('suspend-status');
  if (sIcon) sIcon.textContent = suspended ? 'pause' : 'play_arrow';
  if (sChip) { sChip.classList.remove('on', 'off'); sChip.classList.add(suspended ? 'off' : 'on'); }
  if (sStatus) sStatus.textContent = suspended ? 'OFF' : 'ON';

  const dChip = document.getElementById('dup-guard-chip');
  const dIcon = document.getElementById('dup-guard-icon');
  const dStatus = document.getElementById('dup-guard-status');
  if (dIcon) dIcon.textContent = dupGuard ? 'tab' : 'tab_unselected';
  if (dChip) { dChip.classList.remove('on', 'off'); dChip.classList.add(dupGuard ? 'on' : 'off'); }
  if (dStatus) dStatus.textContent = dupGuard ? 'ON' : 'OFF';

  await chrome.action.setBadgeBackgroundColor({
    color: (await Storage.isDndActive() || await getPauseState()) ? '#eb0400' : suspended ? '#606060' : '#53FC18'
  });
}

// ─── Load Channels ───

// v2.3.8: Tüm bilinen hata türlerini doğru mesaja eşleştir. Önceden sadece
// 401/403 özel işleniyordu, geri kalan HER ŞEY (offline, rate-limit, backoff,
// 5xx sunucu hatası, JSON parse hatası) yanlışlıkla "Kick'e giriş yap" mesajına
// düşüyordu - bu da kullanıcıyı yanıltıyordu (bkz. Chrome Web Store yorumu, 13 Ağu 2026).
function _pickFetchErrorKey(errorMsg) {
  if (typeof errorMsg !== 'string') return 'fetchErrorUnknown';

  // 403 - Cloudflare/IP engeli (VPN önerisi mantıklı)
  if (/AUTH_REQUIRED:\s*API\s*403/i.test(errorMsg)) {
    return 'fetchErrorBlocked';
  }
  // 401 - iki farklı gerçek durum var, ayırt etmemiz lazım:
  if (/AUTH_REQUIRED:\s*API\s*401/i.test(errorMsg)) {
    // token:yes → oturum çerezi GERÇEKTEN vardı ama Kick yine de reddetti.
    // Aylarca süren araştırmayla kanıtlandı: bu, Kick'in kendi sunucu
    // tarafında geçici bir tutarsızlık (aynı token bazen 200 bazen 401
    // dönüyor) - kullanıcının GERÇEKTEN giriş yapmış olmasına rağmen
    // "giriş yap" demek yanlış ve yanıltıcı olurdu.
    if (/token:yes/i.test(errorMsg)) {
      return 'fetchErrorSessionRejected';
    }
    // token:no → gerçekten hiç oturum çerezi yoktu, klasik "giriş yap" durumu
    return 'fetchError';
  }
  // v2.6.7: girişsiz 401'in ardından gelen bekleme; istek sınırı değil, giriş gerekiyor
  if (/\(no login\)$/.test(errorMsg)) {
    return 'fetchError';
  }
  // Cihaz tamamen offline - "giriş yap" değil, "internetini kontrol et"
  if (/^OFFLINE:/i.test(errorMsg)) {
    return 'fetchErrorOffline';
  }
  // Rate limit / adaptif backoff / recovery cooldown - hepsi aynı aile:
  // "çok istek oldu, otomatik bekleniyor", kullanıcının yapması gereken bir şey yok
  if (/rate limited|api backoff|recovery cooldown/i.test(errorMsg)) {
    return 'fetchErrorRateLimited';
  }
  // Kick sunucu hatası (5xx) - "giriş yap" değil, "Kick'in sunucusu şu an sorunlu"
  const serverErrMatch = errorMsg.match(/API error:\s*(\d{3})/i);
  if (serverErrMatch && parseInt(serverErrMatch[1], 10) >= 500) {
    return 'fetchErrorServerError';
  }
  // Geri kalan her şey (beklenmeyen 4xx, JSON parse hatası vb.) - genel/nötr mesaj
  return 'fetchErrorUnknown';
}

async function loadChannels() {
  showLoading(true);
  dbg('[KickAlert] loadChannels start');
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_CHANNELS' });
    dbg('[KickAlert] GET_CHANNELS response:', {
      success: res?.success,
      channelCount: res?.channels?.length,
      fromCache: res?.fromCache,
      error: res?.error,
    });
    if (res?.success) {
      allChannels = res.channels;
      dbg(`[KickAlert] allChannels set: ${allChannels.length} total, ${allChannels.filter(c => c.isLive).length} live`);
      await renderFollowing();
      await renderAutoLaunch();
      showLoading(false);
      markNewLive(); applySnoozeRings(); // v2.6.0

      // If we got stale cache, fetch fresh data in background
      if (res.fromCache) {
        try {
          const freshRes = await chrome.runtime.sendMessage({ type: 'GET_CHANNELS_FRESH' });
          if (freshRes?.success && freshRes.channels) {
            allChannels = freshRes.channels;
            await renderFollowing();
            await renderAutoLaunch();
            markNewLive(); applySnoozeRings(); // v2.6.0
          }
        } catch {}
      }
    } else {
      console.warn(`[KickAlert] GET_CHANNELS failed: ${res?.error || 'unknown'}`);
      showMsg('following-list', Utils.i18n(_pickFetchErrorKey(res?.error)));
      showLoading(false);
    }
  } catch (e) {
    console.warn(`[KickAlert] loadChannels exception: ${e?.message}`);
    showMsg('following-list', Utils.i18n(_pickFetchErrorKey(e?.message)));
    showLoading(false);
  }
}

function showLoading(v) {
  const el = document.getElementById('loading-overlay');
  if (el) el.style.display = v ? 'flex' : 'none';
}

// v2.6.0: boş liste ekranları (simge, başlık, tek cümle, tek düğme)
function emptyStateEl(kind) {
  const wrap = document.createElement('div');
  wrap.className = 'ka-empty';
  const live = kind === 'live';
  wrap.innerHTML = `<div class="ka-empty-ico" aria-hidden="true"><span class="material-icons-outlined">${live ? 'live_tv' : 'person_add'}</span></div>
    <h3>${esc(Utils.i18n(live ? 'emptyLiveTitle' : 'emptyFollowTitle'))}</h3>
    <p>${esc(Utils.i18n(live ? 'emptyLiveDesc' : 'emptyFollowDesc'))}</p>`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.innerHTML = `<span class="material-icons-outlined" aria-hidden="true">${live ? 'visibility' : 'open_in_new'}</span><span>${esc(Utils.i18n(live ? 'emptyShowOffline' : 'openKickSite'))}</span>`;
  btn.addEventListener('click', async () => {
    if (live) {
      await Storage.setShowOfflineChannels(true);
      const cb = document.getElementById('opt-show-offline'); if (cb) cb.checked = true;
      await renderFollowing();
    } else {
      chrome.tabs.create({ url: 'https://kick.com/' });
    }
  });
  wrap.appendChild(btn);
  return wrap;
}

// v2.6.0: alttan çıkan kısa mesaj; geri alınabilen işlemlerde "Geri al" düğmesi
let _kaToastTimer = null;
function kaToast(text, onUndo) {
  let bar = document.getElementById('ka-toast');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'ka-toast';
    bar.className = 'ka-toast';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');
    document.body.appendChild(bar);
  }
  clearTimeout(_kaToastTimer);
  bar.replaceChildren();
  const msg = document.createElement('span');
  msg.className = 'ka-toast-text';
  msg.textContent = text;
  bar.appendChild(msg);
  const hide = () => { bar.classList.remove('show'); };
  if (onUndo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ka-toast-undo';
    b.textContent = Utils.i18n('undo') || 'Undo';
    b.addEventListener('click', async () => { hide(); try { await onUndo(); } catch (e) {} }, { once: true });
    bar.appendChild(b);
  }
  void bar.offsetWidth;
  bar.classList.add('show');
  _kaToastTimer = setTimeout(hide, 5000);
}

function showMsg(id, msg) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = `<div class="empty-state">${esc(msg)}</div>`;
}

// ─── Following Tab ───

async function renderFollowing(categoryFilter) {
  const el = document.getElementById('following-list');
  if (!el) return;
  setTabCount('following-btn', (allChannels || []).filter(c => c.isLive).length); // v2.5.46

  // v2.5.9: Test panelinden tetiklenen tek-seferlik "ilk kullanım önizlemesi" -
  // gerçek takip verisine hiç dokunmadan, boş durum ekranını simüle eder.
  // Okunduğu anda tüketilir (bir sonraki açılışta normale döner).
  if (await Storage.get(StorageKeys.PREVIEW_FIRST_USE_STATE)) {
    await Storage.set(StorageKeys.PREVIEW_FIRST_USE_STATE, false);
    el.replaceChildren(emptyStateEl('follow'));
    return;
  }

  const showOffline = await Storage.getShowOfflineChannels();
  const favs = await Storage.getFavoriteChannels();
  const groupMap = await Storage.getChannelGroupMap();
  let list = showOffline ? allChannels : allChannels.filter(c => c.isLive);
  dbg(`[KickAlert] renderFollowing: allChannels=${allChannels?.length}, showOffline=${showOffline}, after filter=${list.length}`);

  // Kategori filtresi
  if (categoryFilter) {
    list = list.filter(c => c.categoryName === categoryFilter);
    dbg(`[KickAlert] After category filter '${categoryFilter}': ${list.length}`);
  } else {
    // Grup filtresi
    const activeGroup = document.querySelector('.group-chip.active')?.dataset.group || '__all__';
    if (activeGroup !== '__all__' && !activeGroup.startsWith('__cat__')) {
      list = list.filter(c => groupMap[c.channelSlug] === activeGroup);
      dbg(`[KickAlert] After group filter '${activeGroup}': ${list.length}`);
    }
  }

  // Build group filter bar
  await buildGroupFilterBar();

  if (list.length === 0) {
    // v2.5.9: Hiç takip edilen kanal yoksa (yeni kullanıcı), "canlı yayın yok"
    // mesajı yanıltıcı/çıkmaz sokak oluyordu - ne yapması gerektiğini
    // söylemiyordu. Bu iki durumu ayırıyoruz.
    const msgKey = allChannels.length === 0 ? 'noChannelsFollowedYet' : 'noLiveStreams';
    dbg(`[KickAlert] List EMPTY - showing ${msgKey} message`);
    // v2.6.0: "çevrimdışıları göster" düğmesi sadece işe yarayacaksa (ayar kapalıyken) görünür
    if (msgKey === 'noLiveStreams' && showOffline) el.innerHTML = `<div class="empty-state">${Utils.i18n(msgKey)}</div>`;
    else el.replaceChildren(emptyStateEl(msgKey === 'noLiveStreams' ? 'live' : 'follow'));
    return;
  }

  // v2.3.5: Kullanıcı sıralama tercihi (canlı + favori önceliği KORUNUR)
  const sortPref = await Storage.getFollowSort();
  const dirMul = sortPref.dir === 'desc' ? -1 : 1;
  // Kick API sırası için orijinal indeksi sakla (sort'tan önce)
  const origIdx = new Map(list.map((c, i) => [c.channelSlug, i]));

  list.sort((a, b) => {
    // 1. seviye: canlı kanallar her zaman önce
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    // 2. seviye: favori kanallar her zaman önce
    const aFav = favs[a.channelSlug] ? 1 : 0;
    const bFav = favs[b.channelSlug] ? 1 : 0;
    if (aFav !== bFav) return bFav - aFav;
    // 3. seviye: kullanıcının seçtiği kriter
    switch (sortPref.by) {
      case 'alphabetic':
        return dirMul * a.userUsername.localeCompare(b.userUsername);
      case 'liveTime': {
        // En yeni canlı yayını üste (desc) veya en eskiyi (asc).
        // Offline kanallarda startedAt yok → 0 farzedilir; zaten 1. seviyede ayrı bloktalar.
        const aT = a.startedAt ? new Date(a.startedAt).getTime() : 0;
        const bT = b.startedAt ? new Date(b.startedAt).getTime() : 0;
        return dirMul * (bT - aT); // desc=yeni üstte; asc için dirMul ters çevirir
      }
      case 'viewers': {
        const aV = a.viewerCount || 0;
        const bV = b.viewerCount || 0;
        return dirMul * (bV - aV); // desc=çok izleyici üstte
      }
      case 'kick':
      default:
        // Kick API'den geldiği orijinal sıra
        return dirMul * (origIdx.get(a.channelSlug) - origIdx.get(b.channelSlug));
    }
  });

  const cardMode = 'detail'; // Compact mod kaldırıldı

  // Batch yükle - her kart için ayrı storage.get yerine tek seferde
  const [favMap, groupMap2, bellMap, groupList, botScoresRes, botScoreAlways, alertPrefs, defaultMode] = await Promise.all([
    Storage.getFavoriteChannels(),
    Storage.getChannelGroupMap(),
    Storage.getAllChannelSoundModes(),
    Storage.getChannelGroups(),
    // v2.3.0 Aşama 3: Bot skorlarını background'tan al (Chrome only).
    // Hata olursa ({}) - popup düzeni etkilenmez.
    chrome.runtime.sendMessage({ type: 'GET_BOT_SCORES' }).catch(() => null),
    // v2.3.0: "Her zaman göster" toggle'ı (default false)
    Storage.getBotScoreAlwaysVisible(),
    Storage.getChannelAlertPrefs(), // v2.5.49
    Storage.getDefaultChannelMode(), // v2.5.74
  ]);
  const botScores = (botScoresRes?.success && botScoresRes.scores) ? botScoresRes.scores : {};
  const batchData = { favMap, groupMap: groupMap2, bellMap, groupList, botScores, botScoreAlways, alertPrefs, defaultMode };

  // v2.3.26: Kanal Önizlemeleri (Thumbnail).
  // v2.4.5 DÜZELTME: Önceden burada TÜM canlı kanalların thumbnail'i bitene
  // kadar (await Promise.all) liste HİÇ render edilmiyordu - yavaşlık
  // şikayetinin asıl sebebi buydu. Artık thumbnailsEnabled sadece batchData'ya
  // konup kartlar İSKELET halinde (rozetler hazır, resim "loading") ANINDA
  // render ediliyor; asıl resim istekleri render'dan SONRA, arka planda
  // paralel atılıyor ve her biri geldiğinde ilgili karta enjekte ediliyor.
  const thumbnailsEnabled = await Storage.get(StorageKeys.CHANNEL_THUMBNAILS_ENABLED);
  batchData.thumbnailsEnabled = thumbnailsEnabled;

  // v2.6.0: kartlar önce bellekte kurulur, liste tek seferde değişir (boş liste
  // anı ve kaydırma zıplaması olmaz); var olan kartlar yeni yerlerine kayar.
  const frag = document.createDocumentFragment();
  for (const ch of list) frag.appendChild(await channelCard(ch, cardMode, batchData));
  const flipBefore = KAMotion.snapshot(el);
  const viewersBefore = KAMotion.snapshotText(el, '.viewer-count, .channel-thumbnail-viewers');
  el.innerHTML = '';
  el.appendChild(frag);
  KAMotion.flip(el, flipBefore);
  KAMotion.rollChanged(el, '.viewer-count, .channel-thumbnail-viewers', viewersBefore);
  requestAnimationFrame(() => kaMeasureMarquees(el)); // v2.6.2

  if (thumbnailsEnabled) {
    const liveChannels = list.filter(ch => ch.isLive);
    liveChannels.forEach(async (ch) => {
      try {
        const res = await chrome.runtime.sendMessage({ type: 'GET_CHANNEL_LIVE_DETAILS', slug: ch.channelSlug });
        if (res?.success && res.details?.thumbnailUrl) {
          injectThumbnailImage(ch.channelSlug, res.details.thumbnailUrl);
        } else {
          removeThumbnailSkeleton(ch.channelSlug); // veri gelmedi - iskeleti kaldır
        }
      } catch (e) {
        removeThumbnailSkeleton(ch.channelSlug); // sessiz - bu kanal thumbnailsiz kalır
      }
    });
  }
}

// v2.4.5: Async olarak gelen thumbnail URL'sini, zaten render edilmiş karta enjekte eder.
function injectThumbnailImage(slug, url) {
  const card = document.querySelector(`.channel-card[data-slug="${CSS.escape(slug)}"]`);
  if (!card) return; // kullanıcı bu arada filtre değiştirmiş/kart kaldırılmış olabilir
  const wrap = card.querySelector('.channel-thumbnail-wrap');
  if (!wrap || wrap.querySelector('.channel-thumbnail')) return; // zaten yok ya da zaten dolu
  const img = document.createElement('img');
  img.className = 'channel-thumbnail';
  img.alt = '';
  img.loading = 'lazy';
  img.addEventListener('error', () => {
    if (typeof card._handleThumbnailLoadFailure === 'function') card._handleThumbnailLoadFailure();
  }, { once: true });
  img.addEventListener('load', () => wrap.classList.remove('is-loading'), { once: true });
  img.src = url;
  wrap.prepend(img); // rozetlerin ALTINDA kalsın diye en başa ekleniyor (z-index yerine DOM sırası)
}

// v2.4.5: Thumbnail verisi hiç gelmezse (kanal offline olmuş, hata vb.) iskeleti kaldır.
function removeThumbnailSkeleton(slug) {
  const card = document.querySelector(`.channel-card[data-slug="${CSS.escape(slug)}"]`);
  if (card && typeof card._handleThumbnailLoadFailure === 'function') card._handleThumbnailLoadFailure();
}

async function buildGroupFilterBar() {
  const bar = document.getElementById('group-filter-bar');
  const toggleBtn = document.getElementById('group-filter-toggle');
  const sep = document.querySelector('.follow-sort-sep');
  if (!bar) return;
  const groups = await Storage.getChannelGroups();

  // Canlı kanallardan benzersiz kategorileri topla
  const liveCategories = [...new Set(
    allChannels
      .filter(c => c.isLive && c.categoryName)
      .map(c => c.categoryName)
  )].slice(0, 5); // Max 5 kategori chip

  if (groups.length === 0 && liveCategories.length === 0) {
    // v2.4.4: Filtrelenecek hiçbir şey yoksa, hem çubuğu hem de açma
    // butonunu tamamen gizle - boş bir panel için toggle göstermenin anlamı yok.
    bar.style.display = 'none';
    if (toggleBtn) toggleBtn.style.display = 'none';
    if (sep) sep.style.display = 'none';
    return;
  }
  bar.style.display = 'flex';
  if (toggleBtn) toggleBtn.style.display = '';
  if (sep) sep.style.display = '';
  const activeGroup = bar.querySelector('.group-chip.active')?.dataset.group || '__all__';

  bar.innerHTML = '';
  // "All" chip
  const allChip = document.createElement('button');
  allChip.className = `group-chip ${activeGroup === '__all__' ? 'active' : ''}`;
  allChip.dataset.group = '__all__';
  allChip.textContent = Utils.i18n('groupAll');
  allChip.addEventListener('click', () => { setActiveGroup('__all__'); });
  bar.appendChild(allChip);

  for (const g of groups) {
    const chip = document.createElement('button');
    chip.className = `group-chip ${activeGroup === g ? 'active' : ''}`;
    chip.dataset.group = g;
    chip.textContent = g;
    chip.addEventListener('click', () => { setActiveGroup(g); });
    bar.appendChild(chip);
  }

  // Kategori chip'leri - ayırıcı + canlı kategoriler
  if (liveCategories.length > 0) {
    if (groups.length > 0) {
      const sepChip = document.createElement('span');
      sepChip.className = 'group-chip-sep';
      bar.appendChild(sepChip);
    }
    for (const cat of liveCategories) {
      const chip = document.createElement('button');
      chip.className = `group-chip category-chip ${activeGroup === '__cat__' + cat ? 'active' : ''}`;
      chip.dataset.group = '__cat__' + cat;
      chip.dataset.category = cat;
      chip.textContent = cat;
      chip.addEventListener('click', () => { setActiveGroup('__cat__' + cat); });
      bar.appendChild(chip);
    }
  }

  // v2.4.4: Açık/kapalı durumunu kaydedilmiş tercihe göre uygula + badge'i güncelle
  await applyGroupFilterBarState(activeGroup);
}

// v2.4.4: Kaydedilmiş açık/kapalı tercihini bar'a uygular, aktif filtre
// "Tümü" değilse (yani gerçekten bir filtre uygulanıyorsa) küçük bir nokta
// rozeti gösterir - çubuk kapalıyken bile kullanıcı filtre uygulandığını fark etsin.
async function applyGroupFilterBarState(activeGroup) {
  const bar = document.getElementById('group-filter-bar');
  const toggleBtn = document.getElementById('group-filter-toggle');
  const badge = document.getElementById('group-filter-badge');
  if (!bar || !toggleBtn) return;

  const expanded = await Storage.get(StorageKeys.GROUP_FILTER_EXPANDED);
  bar.classList.toggle('collapsed', expanded !== true);
  toggleBtn.classList.toggle('active', expanded === true);

  const hasActiveFilter = activeGroup && activeGroup !== '__all__';
  if (badge) badge.style.display = hasActiveFilter ? '' : 'none';
}

// v2.4.4: Toggle butonuna tıklanınca çağrılır - açık/kapalı durumu değiştirip kaydeder.
async function toggleGroupFilterBar() {
  const current = await Storage.get(StorageKeys.GROUP_FILTER_EXPANDED);
  const next = current !== true;
  await Storage.set(StorageKeys.GROUP_FILTER_EXPANDED, next);
  const bar = document.getElementById('group-filter-bar');
  const toggleBtn = document.getElementById('group-filter-toggle');
  if (bar) bar.classList.toggle('collapsed', !next);
  if (toggleBtn) toggleBtn.classList.toggle('active', next);
}

function setActiveGroup(group) {
  document.querySelectorAll('.group-chip').forEach(c => c.classList.remove('active'));
  document.querySelector(`.group-chip[data-group="${group}"]`)?.classList.add('active');
  // v2.4.4: Filtre değişince badge'i de güncelle (çubuk kapalıyken bile doğru göstersin)
  const badge = document.getElementById('group-filter-badge');
  if (badge) badge.style.display = (group && group !== '__all__') ? '' : 'none';
  renderFollowing(group.startsWith('__cat__') ? group.replace('__cat__', '') : null);
}

// ─── Auto Launch Tab ───

async function renderAutoLaunch() {
  const el = document.getElementById('autolaunch-list');
  if (!el) return;

  if (allChannels.length === 0) {
    el.replaceChildren(emptyStateEl('follow')); // v2.6.0
    return;
  }

  const sorted = [...allChannels].sort((a, b) => {
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    return 0;
  });

  const alCardMode = 'detail';
  const [alFavMap, alGroupMap, alBellMap, alGroupList, alDefaultMode] = await Promise.all([
    Storage.getFavoriteChannels(),
    Storage.getChannelGroupMap(),
    Storage.getAllChannelSoundModes(),
    Storage.getChannelGroups(),
    Storage.getDefaultChannelMode(), // v2.5.74
  ]);
  const alBatch = { favMap: alFavMap, groupMap: alGroupMap, bellMap: alBellMap, groupList: alGroupList, defaultMode: alDefaultMode };
  // v2.5.46: "Live · N" / "Offline · N" section labels between the two blocks.
  // setupSearch() hides a label when none of its cards match the search.
  const liveCount = sorted.filter(c => c.isLive).length;
  const frag = document.createDocumentFragment(); // v2.6.0
  let lastLive = null;
  for (const ch of sorted) {
    if (ch.isLive !== lastLive) {
      lastLive = ch.isLive;
      const lbl = document.createElement('div');
      lbl.className = 'al-section-label';
      lbl.dataset.section = ch.isLive ? 'live' : 'offline';
      lbl.dataset.flip = ch.isLive ? '§live' : '§offline';
      const text = Utils.i18n(ch.isLive ? 'alSectionLive' : 'alSectionOffline') || (ch.isLive ? 'Live' : 'Offline');
      lbl.textContent = text;
      const cnt = document.createElement('span');
      cnt.className = 'al-count';
      cnt.textContent = String(ch.isLive ? liveCount : sorted.length - liveCount);
      lbl.appendChild(cnt);
      frag.appendChild(lbl);
    }
    frag.appendChild(await autoLaunchCard(ch, alCardMode, alBatch));
  }
  const flipBefore = KAMotion.snapshot(el);
  el.innerHTML = '';
  el.appendChild(frag);
  KAMotion.flip(el, flipBefore);
}

// ─── Bell Button Helper ───

function createBellButton(slug, currentMode) {
  const btn = document.createElement('button');
  btn.className = 'card-action-btn bell-btn';
  btn.dataset.slug = slug;
  btn.dataset.mode = currentMode;
  btn.title = Utils.i18n(BELL_TITLES[currentMode]);
  btn.innerHTML = `<span class="material-icons">${BELL_ICONS[currentMode]}</span>`;
  btn.querySelector('.material-icons').style.color = BELL_COLORS[currentMode];

  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const curIdx = BELL_STATES.indexOf(btn.dataset.mode);
    const nextMode = BELL_STATES[(curIdx + 1) % BELL_STATES.length];
    btn.dataset.mode = nextMode;
    btn.title = Utils.i18n(BELL_TITLES[nextMode]);
    const icon = btn.querySelector('.material-icons');
    icon.textContent = BELL_ICONS[nextMode];
    icon.style.color = BELL_COLORS[nextMode];
    // v2.6.0: sesli modlarda zil sallanır, sessiz/kapalı modlarda kısa bir küçülme
    KAMotion.pulseClass(icon, (nextMode === 'main' || nextMode === 'sub') ? 'ka-bell-ring' : 'ka-bell-dip');
    await Storage.setChannelSoundMode(slug, nextMode);
    // Sync bell buttons in both tabs
    syncBellButtons(slug, nextMode);
    applySnoozeRings();
  });

  return btn;
}

function syncBellButtons(slug, mode) {
  document.querySelectorAll(`.bell-btn[data-slug="${slug}"]`).forEach(btn => {
    btn.dataset.mode = mode;
    btn.title = Utils.i18n(BELL_TITLES[mode]);
    const icon = btn.querySelector('.material-icons');
    icon.textContent = BELL_ICONS[mode];
    icon.style.color = BELL_COLORS[mode];
  });
}

// ─── Channel Card (Following Tab) ───

async function channelCard(ch, cardMode, batch) {
  cardMode = cardMode || 'detail';
  const card = document.createElement('div');
  card.className = `channel-card ${ch.isLive ? 'live' : 'offline'} ${cardMode}-card`;
  card.dataset.slug = ch.channelSlug; // v2.4.5: async thumbnail enjeksiyonu için
  card.dataset.flip = ch.channelSlug; // v2.6.0: kayma animasyonu anahtarı
  const isFav = batch ? !!(batch.favMap?.[ch.channelSlug]) : await Storage.isFavoriteChannel(ch.channelSlug);
  const chGroup = batch ? (batch.groupMap?.[ch.channelSlug] || null) : await Storage.getChannelGroup(ch.channelSlug);
  const groupBadge = chGroup ? `<span class="channel-group-badge">${esc(chGroup)}</span>` : '';

  const pic = ch.profilePic || '../images/default-profile-pictures/default.jpeg';
  let meta = '';

  // Offline kart için son yayın bilgisi
  let lastSeenLabel = '';
  if (!ch.isLive) {
    try {
      const hist = await Storage.getNotificationHistory();
      const last = hist?.find(e => e.channelSlug === ch.channelSlug);
      if (last) lastSeenLabel = Utils.formatTimestamp(last.timestamp);
    } catch {}
  }

  // Sparkline - isLive bloğu dışında tanımla, offline kartlarda da scope'da olsun
  const sparkline = ch.isLive ? await buildSparkline(ch.channelSlug) : '';
  // v2.3.0: Bot skor (sparkline yanına) - isLive bloğunda set edilir, action row'da kullanılır
  let botScoreInSparkRow = '';
  // v2.3.0: Sparkline çerçeve durumu - spike (yeşil), drop (kırmızı), yoksa nötr
  let sparklineFrame = ''; // '', 'spike', 'spike-alert', 'drop', 'drop-alert'
  // v2.3.30: thumbnail overlay'inde de kullanılıyor, if(ch.isLive) dışında da lazım
  let viewers = '';
  // v2.3.31: thumbnail overlay'inde kullanılıyor, card.innerHTML if(ch.isLive)
  // bloğunun DIŞINDA olduğu için burada (dış kapsamda) tanımlanmalı - içeride
  // tanımlanınca hem offline hem live kanallarda "is not defined" hatası veriyordu.
  let botScoreOnThumbnail = '';
  // v2.3.33: actions bloğu (if(ch.isLive) dışında) bunu kullanacak, dış kapsamda olmalı
  // v2.4.5: Önceden "URL zaten çekilmiş mi" diye bakıyorduk - bu, tüm resimler
  // gelene kadar render'ı bekletiyordu (yavaşlık şikayetinin asıl sebebi).
  // Artık sadece "özellik açık mı" diye bakıyoruz - İSKELET (LIVE/izleyici/bot
  // rozetleri + dikey buton sütunu) ANINDA çiziliyor, resmin kendisi (img src)
  // hazır olduğunda ayrıca enjekte ediliyor (bkz. loadChannels).
  const hasThumbnail = ch.isLive && !!batch?.thumbnailsEnabled;

  if (ch.isLive) {
    const dur = Utils.formatDuration(ch.startedAt);
    viewers = Utils.formatViewers(ch.viewerCount);
    const anomalySettings = await Storage.getAnomalySettings();
    const anomaly = anomalySettings.enabled
      ? await getViewerAnomaly(ch.channelSlug, ch.viewerCount, ch.startedAt)
      : null;
    const drop = (anomalySettings.enabled && anomalySettings.dropEnabled)
      ? await getViewerDrop(ch.channelSlug, ch.viewerCount, ch.startedAt)
      : null;

    const anomalyBadge = (anomaly && cardMode !== 'compact')
      ? `<span class="viewer-anomaly viewer-anomaly-${anomaly.level}">↑+${anomaly.pct}%</span>`
      : (drop && cardMode !== 'compact')
      ? `<span class="viewer-anomaly viewer-anomaly-drop-${drop.level}">↓-${drop.pct}%</span>`
      : '';

    // v2.3.0: Sparkline çerçevesini spike/drop rengine göre set et
    // Spike → yeşil çerçeve, Drop → kırmızı çerçeve, Normal → nötr (silik gri)
    if (anomaly) sparklineFrame = `spike-${anomaly.level}`;
    else if (drop) sparklineFrame = `drop-${drop.level}`;

    // v2.3.0 Aşama 3: Bot skoru rozeti
    // Yetersiz veri (insufficient/null) → görünmez (Karar A - yetersiz veri).
    // 3 renk: 0-30 kırmızı, 30-70 sarı, 70-100 yeşil.
    // Format: "smart_toy 28%" (Karar B - yüzde işaretli).
    //
    // v2.3.0 Yerleşim mantığı (Patron'un seçtiği):
    //   alwaysVisible AÇIK   → Sparkline'ın yanında, butonların solunda (her zaman aynı yer)
    //   alwaysVisible KAPALI → Sadece anomaly varsa, anomaly satırının sonunda
    // v2.3.30: Thumbnail modu AÇIKSA (ayar açık + kanal live) → rozet thumbnail'in
    // üzerine taşınıyor (mockup'a tam uyum), yukarıdaki iki konumun ikisi de
    // devre dışı - çünkü artık görsel üzerinde zaten gösteriliyor.
    let botScoreBadge = '';        // anomaly satırı için
    // botScoreOnThumbnail zaten dış scope'ta tanımlı - burada sadece atama
    // botScoreInSparkRow zaten dış scope'ta tanımlı - burada sadece atama
    const botData = batch?.botScores?.[ch.channelSlug];
    const alwaysVisible = !!batch?.botScoreAlways;

    if (botData && typeof botData.score === 'number' && cardMode !== 'compact') {
      const score = botData.score;
      // v2.3.0: 5 tier renk (streamscharts skalası)
      const tier = score < 20 ? 'very-low'
        : score < 40 ? 'low'
        : score < 60 ? 'medium'
        : score < 80 ? 'high'
        : 'very-high';
      const tooltip = (Utils.i18n('botScoreTooltip', [String(score)]) || `Bot suspicion score: ${score}%`)
        + (botData.source === 'kick' && typeof botData.kickChatters === 'number'
            ? ` (Kick: ${botData.kickChatters} active chatters)`
            : typeof botData.msgPerMin === 'number'
            ? ` (${botData.msgPerMin}/min, ${botData.activeChatters} chatters)`
            : '');
      const badgeHTML = `<span class="bot-score bot-score-${tier}" title="${esc(tooltip)}">`
        + `<span class="material-icons bot-score-icon">smart_toy</span>`
        + `<span class="bot-score-value">${score}%</span>`
        + `</span>`;

      if (hasThumbnail) {
        // Thumbnail varken rozet her zaman görsel üzerinde - konum tercihinden bağımsız
        botScoreOnThumbnail = badgeHTML;
      } else if (alwaysVisible) {
        // Switch açık → sparkline satırı, butonların solunda (her kanalda)
        botScoreInSparkRow = badgeHTML;
      } else if (anomaly) {
        // Switch kapalı + spike var → anomaly satırı sonu
        // NOT: Drop sırasında bot skoru gösterilmez. Drop = izleyici düşüşü
        // demek, bot trafiği zaten azalıyor. Bot skoru drop sırasında
        // anlamsız çünkü chatter sayısı da düşmüş, "iyileşmiş" görünür.
        botScoreBadge = badgeHTML;
      }
      // Switch kapalı + drop var → bot skoru gizli
      // Switch kapalı + anomaly yok → hiç gösterme
    }

    const anomalyNote = (anomaly && cardMode !== 'compact')
      ? `<div class="anomaly-row ${anomaly.level}">↑ ${anomaly.label} ${anomalyBadge}${botScoreBadge}</div>`
      : (drop && cardMode !== 'compact')
      ? `<div class="anomaly-row drop-${drop.level}">↓ ${drop.label} ${anomalyBadge}${botScoreBadge}</div>`
      : '';

    // v2.3.30: Thumbnail varken izleyici sayısı görsel üzerinde zaten
    // gösteriliyor - üst satırda tekrar etmesin. Süre ve kategori kalır
    // (thumbnail üzerinde onlar için yer yok, tekrar da etmiyorlar).
    meta = `<div class="channel-meta">
      <span class="rec-indicator"><span class="rec-dot"></span></span>
      <span class="stream-duration" data-slug="${esc(ch.channelSlug)}">${esc(dur)}</span>
      ${hasThumbnail ? '' : `<span class="meta-separator">·</span><span class="viewer-count">${esc(viewers)}</span>`}
      ${ch.categoryName ? `<span class="meta-separator">·</span><span class="category-name marquee-text"><span class="marquee-inner">${esc(ch.categoryName)}</span></span>` : ''}
    </div>${anomalyNote}`;
  }

  card.innerHTML = `
    <div class="card-top">
      <img class="channel-avatar" src="${esc(pic)}" alt="" />
      <div class="channel-info">
        <div class="channel-name" title="${esc(ch.userUsername)}">${esc(ch.userUsername)}${groupBadge}</div>
        ${ch.isLive ? `<div class="channel-title marquee-text"><span class="marquee-inner">${esc(ch.sessionTitle || '-')}</span></div>` : (lastSeenLabel ? `<div class="offline-last-seen">${Utils.i18n('lastStream') || 'Last stream'}: ${esc(lastSeenLabel)}</div>` : '')}
        ${meta}
      </div>
    </div>
    ${hasThumbnail ? `<div class="channel-thumbnail-row">
      <div class="card-actions-col"></div>
      <div class="channel-thumbnail-wrap${ch.thumbnailUrl ? '' : ' is-loading'}">
        ${ch.thumbnailUrl ? `<img class="channel-thumbnail" src="${esc(ch.thumbnailUrl)}" alt="" loading="lazy" />` : ''}
        <span class="channel-thumbnail-live">LIVE</span>
        ${botScoreOnThumbnail ? `<span class="channel-thumbnail-botscore">${botScoreOnThumbnail}</span>` : ''}
        <span class="channel-thumbnail-viewers">${esc(viewers)} ${esc(Utils.i18n('thumbnailViewersSuffix') || 'viewers')}</span>
      </div>
    </div>` : ''}`;

  // v2.1.0: CSP-safe error handlers (Firefox inline onerror'ı yasaklar)
  const avatarImg = card.querySelector('.channel-avatar');
  if (avatarImg) {
    avatarImg.addEventListener('error', () => {
      avatarImg.src = '../images/default-profile-pictures/default.jpeg';
    }, { once: true });
  }
  // v2.4.5: reusable - hem ilk render'da (nadiren, URL zaten hazırsa) hem de
  // loadChannels()'ta sonradan enjekte edilen <img>'de kullanılıyor.
  function handleThumbnailLoadFailure() {
    const row = card.querySelector('.channel-thumbnail-row');
    const wrap = card.querySelector('.channel-thumbnail-wrap');
    // v2.3.33: Thumbnail modunda tüm satırı (buton sütunu + thumbnail) gizle,
    // yoksa boş bir kutuda asılı kalan LIVE/izleyici rozetleri + tek başına
    // kalan dikey buton sütunu garip görünür. Butonlar normal yatay satıra
    // geri taşınır.
    if (row) {
      const actionsCol = row.querySelector('.card-actions-col');
      if (actionsCol && actionsCol.children.length > 0) {
        actionsCol.className = 'card-actions-row';
        card.appendChild(actionsCol);
      }
      row.remove();
    } else if (wrap) {
      wrap.style.display = 'none';
    }
  }
  const thumbImg = card.querySelector('.channel-thumbnail');
  card._handleThumbnailLoadFailure = handleThumbnailLoadFailure; // v2.4.5: loadChannels() dışarıdan çağırıyor
  if (thumbImg) {
    thumbImg.addEventListener('error', handleThumbnailLoadFailure, { once: true });
  }


  // Thumbnail overlay lazy fetch sonrası kurulacak - aşağıda
  // Actions row - always show (live and offline both get star)
  // v2.3.33: Thumbnail modunda class farklı ('card-actions-col', dikey) ve
  // card'a değil, thumbnail satırındaki .card-actions-col placeholder'ına ekleniyor.
  const actions = document.createElement('div');
  actions.className = hasThumbnail ? 'card-actions-col' : 'card-actions-row';

  // Sparkline - butonların yanında, sadece live + detail
  if (ch.isLive && cardMode !== 'compact' && sparkline) {
    const sparkWrap = document.createElement('span');
    // v2.3.0: Çerçeve rengi spike/drop durumuna göre
    sparkWrap.className = sparklineFrame
      ? `card-sparkline-wrap card-sparkline-wrap-${sparklineFrame}`
      : 'card-sparkline-wrap';
    sparkWrap.innerHTML = sparkline;
    // v2.4.4: Sparkline .card-actions-row/.card-actions-col içinde olduğu için
    // genel kart tıklaması onu dışlıyordu (viewer trend hiç açılmıyordu).
    // Doğrudan buraya bağlıyoruz.
    sparkWrap.style.cursor = 'pointer';
    sparkWrap.addEventListener('click', (e) => {
      e.stopPropagation();
      showViewerHistoryModal(ch);
    });
    actions.appendChild(sparkWrap);
  }

  // v2.3.0: Bot skor badge - sparkline'dan sonra, butonlardan önce.
  // Switch açık olduğunda her live kanalda, switch kapalıyken sadece anomaly satırında.
  // Renkler iki veriyi (sparkline çizgisi + badge zemini) zaten ayırıyor - seperatör yok.
  if (ch.isLive && cardMode !== 'compact' && botScoreInSparkRow) {
    const botWrap = document.createElement('span');
    botWrap.className = 'bot-score-action-wrap';
    botWrap.innerHTML = botScoreInSparkRow;
    actions.appendChild(botWrap);
  }

  // v2.5.57: Butonlar tek bir grupta. Kart dar kalırsa grup bütün halinde
  // alt satıra iner (hiçbir buton kesilmez); sparkline ve bot skoru solda kalır.
  const btnGroup = document.createElement('div');
  btnGroup.className = 'card-action-btns';

  // Open button - her zaman (live ve offline)
  const openBtn = document.createElement('button');
  openBtn.className = 'card-action-btn open-btn';
  openBtn.title = Utils.i18n('cardOpenChannel') || 'Open channel';
  openBtn.innerHTML = '<span class="material-icons">open_in_new</span>';
  openBtn.addEventListener('click', () => chrome.tabs.create({ url: `https://kick.com/${ch.channelSlug}` }));
  btnGroup.appendChild(openBtn);

  if (ch.isLive) {
    // Multi button - sadece live
    const multiBtn = document.createElement('button');
    multiBtn.className = 'card-action-btn multi-btn';
    multiBtn.title = Utils.i18n('cardAddToMulti') || 'Add to Multi-Stream';
    multiBtn.innerHTML = '<span class="material-icons">grid_view</span>';
    multiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      addToMultiStream(ch.channelSlug);
      multiBtn.querySelector('.material-icons').style.color = '#f0883e';
    });

    btnGroup.appendChild(multiBtn);
  }

  // Bell button - her zaman (live ve offline)
  const bellMode = batch ? (batch.bellMap?.[ch.channelSlug] || batch.defaultMode || 'silent') : await Storage.getChannelSoundMode(ch.channelSlug);
  const bellBtn = createBellButton(ch.channelSlug, bellMode);
  btnGroup.appendChild(bellBtn);

  // v2.5.49: Kanal bazlı ek bildirimler butonu (değişim / yayın bitti / raid / filtre)
  const alertPref = batch ? (batch.alertPrefs?.[ch.channelSlug] || {}) : await Storage.getChannelAlertPref(ch.channelSlug);
  btnGroup.appendChild(createChannelAlertsButton(ch, alertPref));

  // Group assign button - always visible (only if groups exist)
  const groups = batch ? (batch.groupList || []) : await Storage.getChannelGroups();
  if (groups.length > 0) {
    const groupBtn = document.createElement('button');
    groupBtn.className = 'card-action-btn group-btn';
    groupBtn.title = chGroup || Utils.i18n('groupAssign');
    groupBtn.innerHTML = `<span class="material-icons" style="font-size:16px;${chGroup ? 'color:var(--accent)' : ''}">label</span>`;
    groupBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const currentGroup = await Storage.getChannelGroup(ch.channelSlug);
      // Cycle: no group → group1 → group2 → ... → no group
      const idx = currentGroup ? groups.indexOf(currentGroup) : -1;
      const nextIdx = idx + 1;
      const nextGroup = nextIdx < groups.length ? groups[nextIdx] : null;
      await Storage.setChannelGroup(ch.channelSlug, nextGroup);
      // Update badge in card
      const nameEl = card.querySelector('.channel-name');
      const oldBadge = nameEl.querySelector('.channel-group-badge');
      if (oldBadge) oldBadge.remove();
      if (nextGroup) {
        const badge = document.createElement('span');
        badge.className = 'channel-group-badge';
        badge.textContent = nextGroup;
        nameEl.appendChild(badge);
      }
      groupBtn.title = nextGroup || Utils.i18n('groupAssign');
      groupBtn.querySelector('.material-icons').style.color = nextGroup ? 'var(--accent)' : '';
    });
    btnGroup.appendChild(groupBtn);
  }

  // Star/favorite button - always visible
  const starBtn = document.createElement('button');
  starBtn.className = 'card-action-btn star-btn';
  starBtn.title = isFav ? (Utils.i18n('favRemove') || 'Remove from favorites') : (Utils.i18n('favAdd') || 'Add to favorites');
  starBtn.innerHTML = `<span class="material-icons">${isFav ? 'star' : 'star_border'}</span>`;
  starBtn.querySelector('.material-icons').style.color = isFav ? '#f0c040' : '';
  starBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const nowFav = await Storage.toggleFavoriteChannel(ch.channelSlug);
    if (!nowFav) kaToast(Utils.i18n('toastFavRemoved', [ch.userUsername]) || (ch.userUsername + ' removed from favorites'), async () => { // v2.6.0
      const b = document.querySelector(`.star-btn[data-slug="${CSS.escape(ch.channelSlug)}"]`);
      if (b) b.click(); else { await Storage.toggleFavoriteChannel(ch.channelSlug); await renderFollowing(); }
    });
    const icon = starBtn.querySelector('.material-icons');
    icon.textContent = nowFav ? 'star' : 'star_border';
    icon.style.color = nowFav ? '#f0c040' : '';
    starBtn.title = nowFav ? (Utils.i18n('favRemove') || 'Remove from favorites') : (Utils.i18n('favAdd') || 'Add to favorites');
    // Sync star buttons across tabs
    document.querySelectorAll(`.star-btn[data-slug="${ch.channelSlug}"]`).forEach(b => {
      const ic = b.querySelector('.material-icons');
      ic.textContent = nowFav ? 'star' : 'star_border';
      ic.style.color = nowFav ? '#f0c040' : '';
    });
  });
  starBtn.dataset.slug = ch.channelSlug;
  btnGroup.appendChild(starBtn);

  actions.appendChild(btnGroup);

  // v2.3.33: Thumbnail modunda actions, önceden HTML'de oluşturulan
  // .card-actions-col placeholder'ının İÇİNE gidiyor (thumbnail'in solunda,
  // dikey sütun). Değilse eskisi gibi doğrudan card'a (yatay satır).
  if (hasThumbnail) {
    const placeholder = card.querySelector('.channel-thumbnail-row .card-actions-col');
    if (placeholder) placeholder.replaceWith(actions);
    else card.appendChild(actions); // güvenlik ağı - beklenmeyen durum
  } else {
    card.appendChild(actions);
  }

  // Karta tıklayınca viewer history modal aç (butonlara/thumbnail'e tıklama hariç)
  if (ch.isLive) {
    card.style.cursor = 'pointer';
    card.addEventListener('click', (e) => {
      // v2.4.4: .card-actions-row (yatay) + .card-actions-col (dikey, thumbnail
      // modu) + .channel-thumbnail-wrap (kendi tıklama davranışı var, aşağıda)
      // hariç tutuluyor. Sparkline karta dahil olduğu için normal şekilde
      // viewer trend'i tetikliyor (ek olarak ayrıca da bağlıyoruz, aşağıda).
      if (e.target.closest('.card-actions-row') || e.target.closest('.card-actions-col') || e.target.closest('.channel-thumbnail-wrap')) return;
      showViewerHistoryModal(ch);
    });

    // v2.4.4: Thumbnail'e tıklayınca kanalı yeni sekmede aç (Open butonuyla
    // aynı davranış) - viewer trend AÇILMASIN, sadece kanal.
    const thumbWrapForClick = card.querySelector('.channel-thumbnail-wrap');
    if (thumbWrapForClick) attachThumbPreview(thumbWrapForClick, ch); // v2.5.56
    if (thumbWrapForClick) {
      thumbWrapForClick.style.cursor = 'pointer';
      thumbWrapForClick.addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.tabs.create({ url: `https://kick.com/${ch.channelSlug}` });
      });
    }
  }

  // Lazy fetch - startTime
  if (ch.isLive && !ch.startedAt) {
    chrome.runtime.sendMessage({ type: 'GET_CHANNEL_START_TIME', slug: ch.channelSlug }, (res) => {
      if (chrome.runtime.lastError) return;
      if (res?.success && res.startTime) {
        const durEl = card.querySelector('.stream-duration');
        if (durEl) durEl.textContent = Utils.formatDuration(res.startTime);
      }
    });
  }

  // v2.3.5: Taşan metinleri ölç, sadece gerçekten taşanları kayan yap.
  // v2.6.2: Kart artık önce bellekte (DocumentFragment) kuruluyor; rAF anında
  // kart henüz sayfada olmayabilir. Ölçüm kart sayfadaysa burada, değilse liste
  // yerleşince (kaMeasureMarquees(el)) ve fare satıra gelince yapılıyor.
  requestAnimationFrame(() => { if (card.isConnected) kaMeasureMarquees(card); });

  return card;
}

// v2.6.2: Taşan başlık / kategori satırlarını ölçer; taşanlara kayan yazı
// sınıfı ve kayma mesafesini verir. Görünmeyen (genişliği 0) kutuya dokunmaz.
function kaMeasureMarquees(root) {
  if (!root) return;
  root.querySelectorAll('.marquee-text').forEach(box => {
    const inner = box.querySelector('.marquee-inner');
    if (!inner || box.clientWidth === 0) return;
    const overflow = inner.scrollWidth - box.clientWidth;
    if (overflow > 2) {
      box.classList.add('is-overflowing');
      box.style.setProperty('--marquee-shift', `-${overflow + 6}px`);
    } else {
      box.classList.remove('is-overflowing');
      box.style.removeProperty('--marquee-shift');
    }
  });
}
// Fare kartın üst satırına gelince yeniden ölç (sekme gizliyken kurulan
// kartlar ve sonradan değişen genişlik için).
document.addEventListener('mouseover', e => {
  const top = e.target && e.target.closest ? e.target.closest('.card-top') : null;
  if (top && !top.contains(e.relatedTarget)) kaMeasureMarquees(top);
});

// ─── Auto Launch Card ───

async function autoLaunchCard(ch, cardMode, batch) {
  const card = document.createElement('div');
  card.className = `channel-card autolaunch-card ${ch.isLive ? 'live' : 'offline'} ${cardMode || 'detail'}-card`;
  card.dataset.flip = ch.channelSlug; // v2.6.0
  const pic = ch.profilePic || '../images/default-profile-pictures/default.jpeg';
  const isAuto = await Storage.isAutoOpenChannel(ch.channelSlug);

  card.innerHTML = `
    <img class="channel-avatar" src="${esc(pic)}" alt="" />
    <div class="channel-info">
      <div class="channel-name">${esc(ch.userUsername)}</div>
      ${ch.isLive
        ? `<div class="channel-meta-inline">
            <span class="rec-indicator"><span class="rec-dot"></span></span>
            <span class="stream-duration">${esc(Utils.formatDuration(ch.startedAt))}</span>
            <span class="meta-separator">·</span>
            <span class="viewer-count">${esc(Utils.formatViewers(ch.viewerCount))}</span>
           </div>`
        : '<div class="offline-label">Offline</div>'}
    </div>`;

  // v2.1.0: CSP-safe avatar fallback
  const avatarImg = card.querySelector('.channel-avatar');
  if (avatarImg) {
    avatarImg.addEventListener('error', () => {
      avatarImg.src = '../images/default-profile-pictures/default.jpeg';
    }, { once: true });
  }


  // v2.3.4: Yıldız (favori) butonu - "Takip Edilenler" sekmesiyle tutarlılık.
  // Aynı .star-btn class + data-slug → iki sekme otomatik senkronize olur.
  const isFav = batch ? !!batch.favMap?.[ch.channelSlug] : await Storage.isFavoriteChannel(ch.channelSlug);
  const starBtn = document.createElement('button');
  starBtn.className = 'card-action-btn star-btn';
  starBtn.title = isFav ? (Utils.i18n('favRemove') || 'Remove from favorites') : (Utils.i18n('favAdd') || 'Add to favorites');
  starBtn.innerHTML = `<span class="material-icons">${isFav ? 'star' : 'star_border'}</span>`;
  starBtn.querySelector('.material-icons').style.color = isFav ? '#f0c040' : '';
  starBtn.dataset.slug = ch.channelSlug;
  starBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const nowFav = await Storage.toggleFavoriteChannel(ch.channelSlug);
    if (!nowFav) kaToast(Utils.i18n('toastFavRemoved', [ch.userUsername]) || (ch.userUsername + ' removed from favorites'), async () => { // v2.6.0
      const b = document.querySelector(`.star-btn[data-slug="${CSS.escape(ch.channelSlug)}"]`);
      if (b) b.click(); else { await Storage.toggleFavoriteChannel(ch.channelSlug); await renderFollowing(); }
    });
    // Tüm sekmelerdeki aynı slug'lı yıldızları senkronla
    document.querySelectorAll(`.star-btn[data-slug="${ch.channelSlug}"]`).forEach(b => {
      const ic = b.querySelector('.material-icons');
      ic.textContent = nowFav ? 'star' : 'star_border';
      ic.style.color = nowFav ? '#f0c040' : '';
      b.title = nowFav ? (Utils.i18n('favRemove') || 'Remove from favorites') : (Utils.i18n('favAdd') || 'Add to favorites');
    });
  });
  card.appendChild(starBtn);

  // Bell button
  const bellMode = batch ? (batch.bellMap?.[ch.channelSlug] || batch.defaultMode || 'silent') : await Storage.getChannelSoundMode(ch.channelSlug);
  const bellBtn = createBellButton(ch.channelSlug, bellMode);
  card.appendChild(bellBtn);

  // Auto-open toggle
  const toggleLabel = document.createElement('label');
  toggleLabel.className = 'toggle-switch';
  toggleLabel.innerHTML = `<input type="checkbox" ${isAuto ? 'checked' : ''} /><span class="toggle-slider"></span>`;
  card.appendChild(toggleLabel);

  const cb = card.querySelector('input[type="checkbox"]');
  cb.addEventListener('change', e => Storage.setAutoOpenChannel(ch.channelSlug, e.target.checked));

  // Click anywhere on card toggles the switch (except on switch, bell, and star)
  card.addEventListener('click', (e) => {
    if (e.target.closest('.toggle-switch') || e.target.closest('.bell-btn') || e.target.closest('.star-btn')) return;
    cb.checked = !cb.checked;
    cb.dispatchEvent(new Event('change'));
  });

  // Fetch start time if missing
  if (ch.isLive && !ch.startedAt) {
    chrome.runtime.sendMessage({ type: 'GET_CHANNEL_START_TIME', slug: ch.channelSlug }, (res) => {
      if (chrome.runtime.lastError) return; // v2.6.3: arka plan cevap veremezse "Unchecked runtime.lastError" düşmesin
      if (res?.success && res.startTime) {
        const durEl = card.querySelector('.stream-duration');
        if (durEl) durEl.textContent = Utils.formatDuration(res.startTime);
      }
    });
  }

  return card;
}

// ─── History Tab ───

let _kaHistKeys = null; // v2.6.0: son çizilen geçmiş kayıtları (yeni olanı ayırt etmek için)
async function loadHistory() {
  const el = document.getElementById('history-list');
  if (!el) return;
  renderWatchSummary(); // v2.5.55

  try {
    const history = await Storage.getNotificationHistory();
    // v2.5.46: unread counter on the History tab
    const seenAt = await getHistorySeenAt();
    const historyTabActive = !!document.getElementById('history-btn')?.classList.contains('active');
    const tsOf = (e) => { const t = new Date(e?.timestamp).getTime(); return isNaN(t) ? 0 : t; };
    const unread = (history || []).filter(e => tsOf(e) > seenAt).length;
    if (historyTabActive) await markHistorySeen();
    else setTabCount('history-btn', unread);
    if (!history?.length) {
      el.innerHTML = `<div class="empty-state">${Utils.i18n('noHistoryYet')}</div>`;
      _kaHistKeys = new Set();
      return;
    }
    el.innerHTML = '';
    // v2.6.0: popup açıkken gelen yeni kayıt listeye kayarak girer
    const prevHistKeys = _kaHistKeys;
    _kaHistKeys = new Set();

    // Tarih gruplaması
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const yesterday = today - 86400000;
    const thisWeek = today - 6 * 86400000;

    function getGroup(ts) {
      const t = new Date(ts).getTime();
      if (t >= today) return Utils.i18n('historyGroupToday') || 'Today';
      if (t >= yesterday) return Utils.i18n('historyGroupYesterday') || 'Yesterday';
      if (t >= thisWeek) return Utils.i18n('historyGroupThisWeek') || 'Bu Hafta';
      return Utils.i18n('historyGroupOlder') || 'Earlier';
    }

    let lastGroup = null;
    // v2.5.46: the same channel/title notified twice within a few minutes is
    // shown once with a "×2" marker instead of two identical rows.
    let prevEntry = null, prevItem = null;
    const DUP_WINDOW_MS = 15 * 60 * 1000;
    history.forEach(entry => {
      const group = getGroup(entry.timestamp);
      if (prevEntry && prevItem && group === lastGroup
          && prevEntry.channelSlug === entry.channelSlug
          && (prevEntry.kind || '') === (entry.kind || '')
          && (prevEntry.title || '') === (entry.title || '')
          && Math.abs(tsOf(prevEntry) - tsOf(entry)) <= DUP_WINDOW_MS) {
        prevItem._repeat = (prevItem._repeat || 1) + 1;
        const rep = prevItem.querySelector('.history-repeat');
        if (rep) { rep.textContent = `×${prevItem._repeat}`; rep.hidden = false; }
        if (!prevItem.querySelector('.history-category') && entry.category && entry.category !== '-') {
          const body = prevItem.querySelector('.history-body');
          if (body) {
            const cat = document.createElement('div');
            cat.className = 'history-category';
            cat.textContent = entry.category;
            body.appendChild(cat);
          }
        }
        return;
      }
      if (group !== lastGroup) {
        const header = document.createElement('div');
        header.className = 'history-group-header';
        header.textContent = group;
        el.appendChild(header);
        lastGroup = group;
      }
      const item = document.createElement('div');
      item.className = 'history-item' + (tsOf(entry) > seenAt ? ' is-new' : '') + (entry.kind ? ` history-kind-${entry.kind}` : '');
      const eventLine = historyEventLine(entry); // v2.5.53+: yayın bitti / raid
      const pic = entry.profilePic || '../images/default-profile-pictures/default.jpeg';
      item.innerHTML = `
        <img class="history-avatar" src="${esc(pic)}" alt="" />
        <div class="history-body">
          <div class="history-header">
            <span class="history-username">${esc(entry.username)}</span>
            <span class="history-repeat" hidden></span>
            ${entry.filtered ? `<span class="history-filtered" title="${esc(Utils.i18n('historyFilteredTooltip') || '')}">${esc(Utils.i18n('historyFiltered') || 'Filtered')}</span>` : ''}
            <span class="history-time">${esc(Utils.formatTimestamp(entry.timestamp))}</span>
          </div>
          ${eventLine ? `<div class="history-event">${esc(eventLine)}</div>` : ''}
          <div class="history-title">${esc(entry.title)}</div>
          ${(entry.category && entry.category !== '-') ? `<div class="history-category">${esc(entry.category)}</div>` : ''}
        </div>`;
      // v2.1.0: CSP-safe avatar fallback
      const histAvatarImg = item.querySelector('.history-avatar');
      if (histAvatarImg) {
        histAvatarImg.addEventListener('error', () => {
          histAvatarImg.src = '../images/default-profile-pictures/default.jpeg';
        }, { once: true });
      }
      item.addEventListener('click', () => chrome.tabs.create({ url: `https://kick.com/${entry.channelSlug}` }));
      const hk = `${entry.channelSlug}|${entry.timestamp}|${entry.kind || ''}`;
      _kaHistKeys.add(hk);
      if (prevHistKeys && !prevHistKeys.has(hk) && !KAMotion.reduced()) item.classList.add('ka-hist-in');
      el.appendChild(item);
      prevEntry = entry; prevItem = item;
    });
  } catch { el.innerHTML = `<div class="empty-state">${Utils.i18n('errorLoadingHistory')}</div>`; }
}

// ─── Auto Refresh ───

async function startAutoRefresh() {
  if (autoRefreshTimer) { clearInterval(autoRefreshTimer); autoRefreshTimer = null; }
  if (!(await Storage.getAutoRefreshPopup())) return;
  const secs = await Storage.getCheckInterval();
  // Guard: refuse to set interval faster than 10s or invalid values
  const safeSecs = Math.max(10, parseInt(secs, 10) || 60);
  autoRefreshTimer = setInterval(() => loadChannels(), safeSecs * 1000);
}

// ─── Multi-Stream Helper ───

async function addToMultiStream(slug) {
  const result = await chrome.storage.local.get(['multistream']);
  const data = result.multistream || { channels: [], layout: 'side' };
  if (!data.channels.includes(slug)) {
    data.channels.push(slug);
    await chrome.storage.local.set({ multistream: data });
  }
  try {
    const tabs = await chrome.tabs.query({});
    const msTab = tabs.find(t => t.url?.includes('multistream.html'));
    if (msTab) {
      chrome.tabs.update(msTab.id, { active: true });
      chrome.windows.update(msTab.windowId, { focused: true });
      chrome.runtime.sendMessage({ type: 'ADD_TO_MULTISTREAM', slug });
    } else {
      chrome.tabs.create({ url: chrome.runtime.getURL('html/multistream.html') });
    }
  } catch {
    chrome.tabs.create({ url: chrome.runtime.getURL('html/multistream.html') });
  }
}

// ─── Search ───

function setupSearch() {
  const input = document.getElementById('search-input') || document.getElementById('autolaunch-search');
  if (!input) return;
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase().trim();
    ['following-list', 'autolaunch-list'].forEach(listId => {
      document.querySelectorAll(`#${listId} .channel-card`).forEach(card => {
        const name = card.querySelector('.channel-name')?.textContent?.toLowerCase() || '';
        const cat = card.querySelector('.category-name')?.textContent?.toLowerCase() || '';
        card.style.display = (!q || name.includes(q) || cat.includes(q)) ? '' : 'none';
      });
    });
    // v2.5.46: hide a section label when no card under it is visible
    document.querySelectorAll('#autolaunch-list .al-section-label').forEach(lbl => {
      let n = lbl.nextElementSibling, any = false;
      while (n && !n.classList.contains('al-section-label')) {
        if (n.classList.contains('channel-card') && n.style.display !== 'none') { any = true; break; }
        n = n.nextElementSibling;
      }
      lbl.style.display = any ? '' : 'none';
    });
  });
}

// v2.5.9: "Yenilikler" banner'ı - ilk kurulum ya da güncelleme sonrası bir kez
// gösterilir. Aynı sürüm için tekrar gösterilmez (kapatınca sürüm numarası
// kaydediliyor). #options-panel dışında olduğu için genel i18n tarayıcısı
// buraya bakmıyor - viewer-history-modal/onay modalındaki gibi doğrudan
// Utils.i18n() ile dolduruyoruz.
function showWhatsNewBanner() {
  const banner = document.getElementById('whatsnew-banner');
  const textEl = document.getElementById('whatsnew-banner-text');
  if (!banner || !textEl) return;
  textEl.innerHTML = Utils.i18n('whatsNewBannerText') || '';
  banner.style.display = 'flex';
}

// v2.5.11: Banner'ın buton dinleyicileri artık SADECE BİR KEZ (init sırasında)
// bağlanıyor - showWhatsNewBanner() tekrar tekrar çağrılabildiği için (kalıcı
// "What's New" linkinden), dinleyicileri her seferinde yeniden eklemek
// birikip çift tetiklenmeye yol açardı.
function setupWhatsNewBannerButtons() {
  const banner = document.getElementById('whatsnew-banner');
  if (!banner) return;
  // v2.5.16: KRİTİK DÜZELTME. "Ayarlar" linki (#whatsnew-settings-link),
  // banner metninin İÇİNDE (i18n metninden innerHTML ile) DİNAMİK olarak
  // oluşturuluyor - showWhatsNewBanner() çağrılana kadar DOM'da HİÇ YOK.
  // Buraya doğrudan addEventListener bağlamak, setup anında elementi
  // bulamayıp SESSİZCE hiçbir şey yapmıyordu (linke tıklayınca hiçbir tepki
  // vermiyordu). Artık olay temsili (event delegation) kullanıyoruz - banner
  // kapsayıcısı (her zaman DOM'da var) dinliyor, tıklanan elementin linke
  // ait olup olmadığını o an kontrol ediyor. İçerik ne zaman oluşursa
  // oluşsun çalışır.
  banner.addEventListener('click', async (e) => {
    if (!e.target.closest('#whatsnew-settings-link')) return;
    e.preventDefault();
    banner.style.display = 'none';
    await Storage.set(StorageKeys.WHATSNEW_DISMISSED_VERSION, chrome.runtime.getManifest().version);
    showOptionsPanel();
  });
  document.getElementById('whatsnew-banner-close')?.addEventListener('click', async () => {
    banner.style.display = 'none';
    await Storage.set(StorageKeys.WHATSNEW_DISMISSED_VERSION, chrome.runtime.getManifest().version);
  });
}

async function checkWhatsNewBanner() {
  try {
    // v2.5.74: yeni kurulumda önce "kanal bildirimleri kapalı" bilgisi (Yenilikler yeni kullanıcı için anlamsız)
    if (await maybeShowMutedBanner()) return;
    const currentVersion = chrome.runtime.getManifest().version;
    const dismissedVersion = await Storage.get(StorageKeys.WHATSNEW_DISMISSED_VERSION);
    if (dismissedVersion === currentVersion) return;
    showWhatsNewBanner();
  } catch (e) {}
}

// v2.5.11: Support & Info'daki kalıcı "What's New" linki - banner'ı daha
// önce kapatmış olsa bile, merak eden kullanıcı istediği zaman tekrar
// görebilsin. Ayarlar'dan ana ekrana dönüp orada gösteriyoruz (banner'ın
// doğal yeri orası).
// v2.5.16: Sürüm Geçmişi modalı - merak eden kullanıcılar için, sadece son
// sürümün değil, birkaç önceki kilometre taşının kısa özeti. #options-panel
// dışında olduğu için genel i18n tarayıcısı buraya bakmıyor - açılış anında
// doğrudan Utils.i18n() ile dolduruyoruz (viewer-history-modal deseniyle aynı).
function openReleaseHistoryModal() {
  const modal = document.getElementById('release-history-modal');
  const list = document.getElementById('release-history-list');
  if (!modal || !list) return;
  list.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const label = Utils.i18n(`releaseHistoryV${i}Label`);
    const body = Utils.i18n(`releaseHistoryV${i}Body`);
    if (!label) continue;
    const entry = document.createElement('div');
    entry.className = 'release-history-entry';
    entry.innerHTML = `<div class="release-history-version"></div><div class="release-history-body"></div>`;
    entry.querySelector('.release-history-version').textContent = label;
    entry.querySelector('.release-history-body').textContent = body || '';
    list.appendChild(entry);
  }
  const titleEl = modal.querySelector('.confirm-modal-title');
  const closeBtn = document.getElementById('release-history-close');
  if (titleEl) titleEl.textContent = Utils.i18n('releaseHistoryTitle') || 'Release History';
  if (closeBtn) closeBtn.textContent = Utils.i18n('close') || 'Close';
  modal.style.display = 'flex';
}

function setupReleaseHistoryModal() {
  const modal = document.getElementById('release-history-modal');
  if (!modal) return;
  document.getElementById('release-history-close')?.addEventListener('click', () => {
    modal.style.display = 'none';
  });
  modal.querySelector('.confirm-modal-backdrop')?.addEventListener('click', () => {
    modal.style.display = 'none';
  });
}

function setupWhatsNewRelink() {
  document.getElementById('whatsnew-relink')?.addEventListener('click', (e) => {
    e.preventDefault();
    openReleaseHistoryModal();
  });
}

// v2.5.9: Ayarlar kategori gruplarının açma/kapama mantığı. Varsayılan hepsi
// AÇIK (hiçbir ayar "kayıp" hissi vermesin) - kullanıcı kapattığını
// chrome.storage'da hatırlıyoruz, bir sonraki açılışta korunuyor.
// v2.5.10: Tüm grupların (collapsed olmayanların) max-height'ını GERÇEK,
// o anki scrollHeight'a göre yeniden hesaplar. Options paneli display:none'dan
// display:block'a geçtiği her an çağrılmalı - aksi halde panel gizliyken
// yapılan ilk ölçüm (scrollHeight=0) kalıcı olarak yanlış kalır.
// v2.5.48: KÖK ÇÖZÜM. Açık bir grubun yüksekliği artık piksel olarak
// sabitlenmiyor. Piksel değer SADECE açma/kapama animasyonu sırasında
// kullanılıyor; animasyon bitince max-height 'none' oluyor ve grup içeriği
// ne kadar uzarsa (dil değişimi, sonradan dolan metin, font, pencere
// genişliği) o kadar büyüyor. Önceki yaklaşımda her yeni durum için
// yeniden ölçüm eklemek gerekiyordu (v2.5.10, v2.5.13, v2.5.46) ve dil
// değişiminde ölçüm yapılmadığı için alt kısım kırpılıyordu.
function releaseOptGroupHeight(body) {
  if (!body) return;
  const group = body.closest('.opt-group');
  if (group && group.classList.contains('collapsed')) return;
  body.style.maxHeight = 'none';
}

function refreshAllOptGroupHeights() {
  document.querySelectorAll('#options-panel .opt-group').forEach(group => {
    if (group.classList.contains('collapsed')) return;
    releaseOptGroupHeight(group.querySelector('.opt-group-body'));
  });
}

function setupOptGroups() {
  const groups = document.querySelectorAll('.opt-group');
  if (!groups.length) return;

  // v2.5.11: Her grubun içindeki .opt-section sayısını, kapalıyken
  // gösterilen küçük sayaca yaz - kullanıcı kapalı bir grupta ne kadar
  // ayar olduğunu tahmin etmek zorunda kalmasın.
  groups.forEach(group => {
    const countEl = group.querySelector('.opt-group-count');
    if (countEl) countEl.textContent = group.querySelectorAll('.opt-section').length;
  });

  // v2.5.10: Grubun gerçek içerik yüksekliğini (scrollHeight) ölçüp
  // max-height'a atar - CSS grid tekniğinin aksine, içinde kaç .opt-section
  // olursa olsun doğru çalışır.
  // v2.5.48: animate=false ilk yüklemede kullanılır (panel gizliyken
  // ölçüm yapılamaz, animasyona da gerek yok).
  function setExpanded(group, expanded, animate = true) {
    const body = group.querySelector('.opt-group-body');
    if (!body) return;
    if (expanded) {
      const wasCollapsed = group.classList.contains('collapsed');
      group.classList.remove('collapsed');
      if (!animate || !wasCollapsed) { releaseOptGroupHeight(body); return; }
      // 0'dan gerçek yüksekliğe animasyon, bitince sınırı kaldır.
      body.style.maxHeight = body.scrollHeight + 'px';
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        body.removeEventListener('transitionend', onEnd);
        releaseOptGroupHeight(body);
      };
      const onEnd = (e) => { if (e.target === body && e.propertyName === 'max-height') finish(); };
      body.addEventListener('transitionend', onEnd);
      setTimeout(finish, 350); // transitionend gelmezse (reduce motion vb.)
    } else {
      // Kapanma animasyonu 'none' değerinden başlayamaz: önce o anki gerçek
      // yüksekliği piksel olarak sabitle, reflow yaptır, sonra collapsed
      // class'ını ekle (CSS !important 0'a indiriyor, animasyon buradan başlar).
      body.style.maxHeight = body.scrollHeight + 'px';
      void body.offsetHeight;
      requestAnimationFrame(() => group.classList.add('collapsed'));
    }
  }

  // v2.5.10: Bir grup AÇIKKEN, içindeki bir alt-toggle (örn. Reklam
  // Engelleme açıklaması) yükseklik değiştirirse, üst grubun sabitlenmiş
  // max-height'ı bayat kalıp yeni içeriği kırpabilirdi - bu yüzden grup
  // içindeki her tıklama/değişiklikten sonra yüksekliği tazeliyoruz.
  function refreshIfExpanded(group) {
    if (!group || group.classList.contains('collapsed')) return;
    const body = group.querySelector('.opt-group-body');
    if (!body) return;
    setTimeout(() => releaseOptGroupHeight(body), 220);
  }

  Storage.get(StorageKeys.OPT_GROUP_COLLAPSED_STATE).then(state => {
    const collapsedMap = state && typeof state === 'object' ? state : {};
    groups.forEach(group => {
      const key = group.dataset.groupKey || group.id;
      setExpanded(group, !collapsedMap[key], false);
    });
  });

  groups.forEach(group => {
    const header = group.querySelector('.opt-group-header');
    const body = group.querySelector('.opt-group-body');
    if (header) {
      header.addEventListener('click', async () => {
        const willCollapse = !group.classList.contains('collapsed');
        setExpanded(group, !willCollapse);
        const key = group.dataset.groupKey || group.id;
        const state = await Storage.get(StorageKeys.OPT_GROUP_COLLAPSED_STATE);
        const collapsedMap = state && typeof state === 'object' ? { ...state } : {};
        collapsedMap[key] = willCollapse;
        await Storage.set(StorageKeys.OPT_GROUP_COLLAPSED_STATE, collapsedMap);
      });
    }
    if (body) {
      body.addEventListener('click', () => refreshIfExpanded(group));
      body.addEventListener('change', () => refreshIfExpanded(group));
    }
  });
}

// v2.5.9: Ayarlar içi arama - 11+ bölüm arasında hızlı bulma için. Eşleşmeyen
// opt-section'ları (ve içinde hiç eşleşme kalmayan grupları) gizler.
// v2.5.11: Önceki aramadan kalan vurgulamaları temizler (metni orijinal
// haline döndürür) - TreeWalker ile sadece <mark> etiketlerini "unwrap"
// ediyoruz, input/checkbox gibi form elementlerine HİÇ dokunmuyoruz.
function clearOptSearchHighlights(root) {
  root.querySelectorAll('mark.opt-search-highlight').forEach(mark => {
    const parent = mark.parentNode;
    parent.replaceChild(document.createTextNode(mark.textContent), mark);
    parent.normalize();
  });
}

// v2.5.11: Bir bölüm içindeki SADECE metin düğümlerini (TreeWalker ile)
// tarayıp eşleşen kelimeyi <mark> ile sarar. input/button/select gibi form
// elementlerinin İÇİNDEKİ metne (örn. buton etiketleri) dokunmuyoruz ki
// tıklama/etkileşim mantığı hiç bozulmasın - sadece düz metin (label,
// açıklama) düğümlerini işliyoruz.
function highlightOptSearchMatches(section, query) {
  if (!query) return;
  const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.toLowerCase().includes(query)) return NodeFilter.FILTER_REJECT;
      const tag = node.parentElement && node.parentElement.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'MARK') return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const targets = [];
  let n;
  while ((n = walker.nextNode())) targets.push(n);

  targets.forEach(node => {
    const text = node.nodeValue;
    const lower = text.toLowerCase();
    const idx = lower.indexOf(query);
    if (idx === -1) return;
    const before = text.slice(0, idx);
    const matchText = text.slice(idx, idx + query.length);
    const after = text.slice(idx + query.length);
    const mark = document.createElement('mark');
    mark.className = 'opt-search-highlight';
    mark.textContent = matchText;
    const frag = document.createDocumentFragment();
    if (before) frag.appendChild(document.createTextNode(before));
    frag.appendChild(mark);
    if (after) frag.appendChild(document.createTextNode(after));
    node.parentNode.replaceChild(frag, node);
  });
}

function setupOptSearch() {
  const input = document.getElementById('opt-search-input');
  if (!input) return;
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase().trim();
    document.querySelectorAll('#options-panel .opt-group').forEach(group => {
      let anyVisible = false;
      group.querySelectorAll('.opt-section').forEach(section => {
        clearOptSearchHighlights(section); // önce her zaman temizle - eski vurgular birikmesin
        const text = section.textContent.toLowerCase();
        const match = !q || text.includes(q);
        section.classList.toggle('opt-search-hidden', !match);
        if (match) anyVisible = true;
        if (match && q) highlightOptSearchMatches(section, q);
      });
      group.classList.toggle('opt-search-hidden', !anyVisible);
      // Arama sırasında eşleşen gruplar otomatik açılsın, sonuç gizli kalmasın
      if (q && anyVisible) group.classList.remove('collapsed');
      // v2.5.10: Filtreleme, görünür bölüm sayısını değiştirdiği için grup
      // yüksekliğini (max-height) YENİDEN hesaplamamız lazım - yoksa
      // gizlenen/gösterilen bölümler eski (bayat) yükseklikte kırpılır/boşluk
      // bırakır. Sadece açık (collapsed olmayan) gruplar için gerekli.
      if (!group.classList.contains('collapsed')) {
        releaseOptGroupHeight(group.querySelector('.opt-group-body'));
      }
    });
  });
}

// v2.5.9: Bot skoru formül detayının açılıp kapanması
function setupBotScoreFormulaToggle() {
  const btn = document.getElementById('bot-score-formula-toggle');
  const detail = document.getElementById('bot-score-formula-detail');
  if (!btn || !detail) return;
  btn.addEventListener('click', () => {
    detail.classList.toggle('collapsed');
  });
}

// ─── v2.3.5: Follow tab sort bar ───
async function setupFollowSortBar() {
  const bar = document.getElementById('follow-sort-bar');
  if (!bar) return;
  const dirIcon = document.getElementById('sort-dir-icon');

  // Mevcut tercihi UI'a yansıt
  async function refresh() {
    const pref = await Storage.getFollowSort();
    bar.querySelectorAll('.sort-chip[data-sort-by]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.sortBy === pref.by);
    });
    if (dirIcon) {
      dirIcon.textContent = pref.dir === 'desc' ? 'arrow_downward' : 'arrow_upward';
    }
  }
  await refresh();

  // Kriter butonları
  bar.querySelectorAll('.sort-chip[data-sort-by]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await Storage.setFollowSort(btn.dataset.sortBy, null);
      await refresh();
      await renderFollowing();
    });
  });

  // Yön toggle butonu
  const dirBtn = document.getElementById('sort-dir-toggle');
  if (dirBtn) {
    dirBtn.addEventListener('click', async () => {
      const cur = await Storage.getFollowSort();
      await Storage.setFollowSort(null, cur.dir === 'desc' ? 'asc' : 'desc');
      await refresh();
      await renderFollowing();
    });
  }

  // v2.4.4: Kategori/grup filtre açma-kapama butonu
  const groupFilterToggleBtn = document.getElementById('group-filter-toggle');
  if (groupFilterToggleBtn) {
    groupFilterToggleBtn.addEventListener('click', toggleGroupFilterBar);
  }
}

// ─── History Clear ───

function setupHistoryClear() {
  const btn = document.getElementById('history-clear-btn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const before = await Storage.getNotificationHistory(); // v2.6.0: geri alınabilsin
    await Storage.set(StorageKeys.NOTIFICATION_HISTORY, []);
    await loadHistory();
    if (Array.isArray(before) && before.length) kaToast(Utils.i18n('toastHistoryCleared') || 'Notification history cleared', async () => {
      await Storage.set(StorageKeys.NOTIFICATION_HISTORY, before);
      await loadHistory();
    });
  });
}

// ─── v2.5.56: Kartta büyük önizleme ───
// Önizleme görselinin üzerinde 350 ms durunca aynı görseli (zaten 720p
// çekiliyor, ek istek yok) büyük gösterir. Fare ayrılınca veya kaydırınca kapanır.
let _thumbPrevTimer = null;
function getThumbPreviewEl() {
  let el = document.getElementById('thumb-preview');
  if (!el) {
    el = document.createElement('div');
    el.id = 'thumb-preview';
    el.className = 'thumb-preview';
    el.hidden = true;
    el.innerHTML = '<img alt="" /><div class="thumb-preview-meta"><span class="thumb-preview-name"></span><span class="thumb-preview-title"></span></div>';
    document.body.appendChild(el);
    window.addEventListener('scroll', hideThumbPreview, true);
  }
  return el;
}
function hideThumbPreview() {
  clearTimeout(_thumbPrevTimer);
  const el = document.getElementById('thumb-preview');
  if (el) el.hidden = true;
}
function attachThumbPreview(wrap, ch) {
  wrap.addEventListener('mouseenter', () => {
    clearTimeout(_thumbPrevTimer);
    _thumbPrevTimer = setTimeout(() => {
      const img = wrap.querySelector('.channel-thumbnail');
      if (!img || !img.src || !img.complete || !img.naturalWidth) return;
      const el = getThumbPreviewEl();
      el.querySelector('img').src = img.src;
      el.querySelector('.thumb-preview-name').textContent = ch.userUsername || ch.channelSlug;
      el.querySelector('.thumb-preview-title').textContent = [ch.sessionTitle, ch.categoryName].filter(Boolean).join(' · ');
      el.hidden = false;
      const r = wrap.getBoundingClientRect();
      const h = el.offsetHeight, vh = window.innerHeight;
      let top = r.bottom + 8;
      if (top + h > vh - 8) top = Math.max(8, r.top - h - 8);
      el.style.top = `${Math.round(top)}px`;
    }, 350);
  });
  wrap.addEventListener('mouseleave', hideThumbPreview);
  wrap.addEventListener('click', hideThumbPreview);
}

// ─── v2.5.55: Haftalık izleme özeti (Geçmiş sekmesinin üstünde) ───
function formatWatch(sec) {
  const m = Math.round((sec || 0) / 60);
  const h = Math.floor(m / 60), mm = m % 60;
  return h ? `${h}h ${mm}m` : `${mm}m`;
}

async function renderWatchSummary() {
  const box = document.getElementById('watch-summary');
  if (!box) return;
  try {
    if (!(await Storage.getWatchTimeEnabled())) { box.hidden = true; return; }
    const data = (await chrome.storage.local.get('_watchTime'))._watchTime;
    const days = (data && data.days) || {};
    const dayKey = (off) => { const d = new Date(); d.setDate(d.getDate() - off); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
    const sumRange = (from, to) => { const per = {}; let total = 0; for (let i = from; i <= to; i++) { const day = days[dayKey(i)] || {}; for (const [slug, sec] of Object.entries(day)) { per[slug] = (per[slug] || 0) + sec; total += sec; } } return { per, total }; };
    const cur = sumRange(0, 6), prev = sumRange(7, 13);
    if (cur.total < 60) { box.hidden = true; return; }
    const top = Object.entries(cur.per).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const max = top[0] ? top[0][1] : 1;
    const nameOf = (slug) => (allChannels.find(c => c.channelSlug === slug)?.userUsername) || slug;
    const diff = cur.total - prev.total;
    const diffText = prev.total >= 60 ? `${diff >= 0 ? '+' : '−'}${formatWatch(Math.abs(diff))}` : '';
    box.innerHTML = '<div class="watch-head"><span class="material-icons-outlined">schedule</span>'
      + '<span class="watch-title"></span><span class="watch-total"></span><span class="watch-diff" hidden></span></div>'
      + '<div class="watch-rows"></div>';
    box.querySelector('.watch-title').textContent = Utils.i18n('watchSummaryTitle') || 'Watched in the last 7 days';
    box.querySelector('.watch-total').textContent = formatWatch(cur.total);
    const dEl = box.querySelector('.watch-diff');
    if (dEl && diffText) {
      dEl.textContent = diffText;
      dEl.classList.add(diff >= 0 ? 'up' : 'down');
      dEl.title = Utils.i18n('watchSummaryVsPrev') || 'vs. the 7 days before';
      dEl.hidden = false;
    }
    const rows = box.querySelector('.watch-rows');
    top.forEach(([slug, sec]) => {
      const row = document.createElement('div');
      row.className = 'watch-row';
      row.innerHTML = '<span class="watch-name"></span><span class="watch-bar"><i></i></span><span class="watch-val"></span>';
      row.querySelector('.watch-name').textContent = nameOf(slug);
      row.querySelector('.watch-bar i').style.width = `${Math.max(6, Math.round(sec / max * 100))}%`;
      row.querySelector('.watch-val').textContent = formatWatch(sec);
      rows.appendChild(row);
    });
    box.hidden = false;
  } catch (e) { box.hidden = true; }
}

// v2.5.53+: Geçmişte yayın bitti / raid kayıtları için üst satır
function historyEventLine(entry) {
  if (entry.kind === 'end') {
    const base = Utils.i18n('historyStreamEnded') || 'Stream ended';
    return entry.length ? `${base} · ${entry.length}` : base;
  }
  if (entry.kind === 'raid') {
    return Utils.i18n('historyRaid', [entry.raider || '?', String(entry.viewers ?? '?')]) || `Raid from ${entry.raider} · ${entry.viewers} viewers`;
  }
  if (entry.kind === 'host') {
    return Utils.i18n('historyHost', [entry.targetName || entry.target || '?']) || `Sent viewers to ${entry.targetName || entry.target}`;
  }
  return '';
}

// ─── v2.5.52: Değerlendirme isteği ───
// Sadece eklentiyi gerçekten kullanan birine sorulur. Hepsi sağlanmalı:
//  - en az RATE_MIN_DAYS gündür kullanıyor (mevcut kullanıcıda en eski
//    bildirim geçmişi kaydından hesaplanır),
//  - en az bir kanal tercihi yapmış (favori, ses modu, otomatik açma, grup
//    veya kanal bildirimi),
//  - (v2.5.111'den beri "Ayarlar'da bir ayar değiştirmiş" şartı yok)
//  - popup'ı en az RATE_MIN_OPENS kez açmış,
//  - en az RATE_MIN_ALERTS yayın bildirimi almış.
// "Daha sonra" RATE_SNOOZE_DAYS gün erteler; toplam en fazla RATE_MAX_SHOWS
// kez gösterilir. "Değerlendir" veya kapatma (×) bir daha göstermez.
// Durum sadece bu cihazda tutulur (_ ile başlayan anahtar senkronlanmaz).
const RATE_KEY = '_ratePrompt';
// v2.5.111: Eşikler gevşetildi (7 gün / 10 açılış / ayar değişikliği şartı 243
// kullanıcıda 3 değerlendirme getirdi). Band artık "olumlu an"da gösterilir:
// kullanıcı son RATE_GOOD_WINDOW_H saat içinde bir bildirimden yayın açtıysa.
// Hiç bildirimden açmayan kullanıcıya RATE_FALLBACK_DAYS günden sonra gösterilir.
const RATE_MIN_DAYS = 3, RATE_MIN_OPENS = 5, RATE_MIN_ALERTS = 3, RATE_SNOOZE_DAYS = 14, RATE_MAX_SHOWS = 2;
const RATE_GOOD_WINDOW_H = 48, RATE_FALLBACK_DAYS = 14;
const DAY_MS = 86400000;
const RATE_INFER_SETTINGS_KEYS = ['theme', 'userLanguage', 'soundMode', 'dndEnabled', 'anomalySettings', 'chatSettings',
  'checkInterval', 'showOfflineChannels', 'channelThumbnailsEnabled', 'adBlockEnabled', 'cloudSyncEnabled', 'botScoreAlwaysVisible'];

function rateReviewUrl() {
  // v2.5.79: Firefox manifest'inde de service_worker anahtarı var (Chrome uyumu için);
  // tek başına güvenilir değil, getBrowserInfo kontrolü de eklendi
  const isFirefox = (typeof browser !== 'undefined' && !!browser.runtime && typeof browser.runtime.getBrowserInfo === 'function') || !chrome.runtime.getManifest().background?.service_worker;
  return isFirefox
    ? 'https://addons.mozilla.org/firefox/addon/kickalert/reviews/'
    : 'https://chromewebstore.google.com/detail/dlchkgjgcmbgpbdiiipibnpjfhipkbac/reviews';
}

async function getRateState() {
  const v = (await chrome.storage.local.get(RATE_KEY))[RATE_KEY];
  return v && typeof v === 'object' ? v : null;
}
async function saveRateState(st) {
  try { await chrome.storage.local.set({ [RATE_KEY]: st }); } catch (e) {}
}

// Popup her açıldığında bir kez çağrılır.
async function trackPopupOpenForRating() {
  let st = await getRateState();
  if (!st) {
    const now = Date.now();
    const data = await chrome.storage.local.get(['notificationHistory', ...RATE_INFER_SETTINGS_KEYS]);
    const hist = Array.isArray(data.notificationHistory) ? data.notificationHistory : [];
    const oldest = hist.reduce((m, e) => { const t = new Date(e.timestamp).getTime(); return isFinite(t) && t < m ? t : m; }, now);
    st = {
      firstSeen: oldest,
      opens: 0,
      // Mevcut kullanıcı: daha önce ayar değiştirdiyse bu anahtarlardan biri kayıtlıdır
      settingsChanged: RATE_INFER_SETTINGS_KEYS.some(k => data[k] !== undefined),
      state: 'pending',
      shows: 0,
    };
  }
  st.opens = (st.opens || 0) + 1;
  await saveRateState(st);
  return st;
}

async function markSettingsChangedForRating() {
  const st = await getRateState();
  if (!st || st.settingsChanged) return;
  st.settingsChanged = true;
  await saveRateState(st);
}

async function hasChannelPreferences() {
  const d = await chrome.storage.local.get(['favoriteChannels', 'channelSoundMode', 'autoOpenChannels', 'channelAlertPrefs', 'channelGroupMap']);
  return Object.values(d).some(v => v && typeof v === 'object' && Object.keys(v).length > 0);
}

async function isRatePromptDue(st) {
  if (!st) return false;
  const now = Date.now();
  if (st.state === 'rated' || st.state === 'dismissed') return false;
  if (st.state === 'snoozed' && now < (st.snoozeUntil || 0)) return false;
  if ((st.shows || 0) >= RATE_MAX_SHOWS) return false;
  if (now - (st.firstSeen || now) < RATE_MIN_DAYS * DAY_MS) return false;
  if ((st.opens || 0) < RATE_MIN_OPENS) return false;
  if (!(await hasChannelPreferences())) return false;
  const d = await chrome.storage.local.get(['notificationHistory', '_rateGoodMoment']);
  const hist = d.notificationHistory;
  if (!Array.isArray(hist) || hist.filter(e => !e.filtered && !e.kind).length < RATE_MIN_ALERTS) return false;
  const good = typeof d._rateGoodMoment === 'number' && now - d._rateGoodMoment < RATE_GOOD_WINDOW_H * 3600000;
  if (!good && now - (st.firstSeen || now) < RATE_FALLBACK_DAYS * DAY_MS) return false;
  return true;
}

async function maybeShowRateBanner() {
  const banner = document.getElementById('rate-banner');
  if (!banner) return;
  const wn = document.getElementById('whatsnew-banner');
  if (wn && wn.style.display !== 'none') return; // aynı anda iki bant gösterme
  const mb = document.getElementById('muted-banner'); // v2.5.74
  if (mb && mb.style.display !== 'none') return;
  if (document.getElementById('options-panel')?.style.display === 'block') return;
  const st = await getRateState();
  if (!(await isRatePromptDue(st))) return;
  if (!banner._counted) {
    banner._counted = true;
    st.shows = (st.shows || 0) + 1;
    st.lastShown = Date.now();
    await saveRateState(st);
  }
  banner.style.display = 'flex';
}

function setupRateBanner() {
  const banner = document.getElementById('rate-banner');
  if (!banner) return;
  const hide = () => { banner.style.display = 'none'; };
  const setState = async (patch) => {
    const st = (await getRateState()) || {};
    await saveRateState({ ...st, ...patch });
  };
  document.getElementById('rate-banner-rate')?.addEventListener('click', async () => {
    await setState({ state: 'rated', ratedAt: Date.now() });
    hide();
    chrome.tabs.create({ url: rateReviewUrl() });
  });
  document.getElementById('rate-banner-later')?.addEventListener('click', async () => {
    const st = (await getRateState()) || {};
    const last = (st.shows || 0) >= RATE_MAX_SHOWS;
    await setState(last ? { state: 'dismissed' } : { state: 'snoozed', snoozeUntil: Date.now() + RATE_SNOOZE_DAYS * DAY_MS });
    hide();
  });
  const close = document.getElementById('rate-banner-close');
  if (close) {
    close.title = Utils.i18n('rateBannerNever') || "Don't ask again";
    close.addEventListener('click', async () => { await setState({ state: 'dismissed' }); hide(); });
  }
  // Ayarlar'da gerçek bir değişiklik = "ayar yaptı" sinyali
  const opt = document.getElementById('options-panel');
  if (opt) {
    opt.addEventListener('change', () => { markSettingsChangedForRating(); });
    opt.addEventListener('click', (e) => {
      if (e.target.closest('.opt-seg-btn, .anomaly-seg-btn, .lang-item, [id^="opt-theme-"], .opt-radio-row')) markSettingsChangedForRating();
    });
  }
}

// ─── Rate Link (Chrome vs Firefox) ───

function setupRateLink() {
  const link = document.getElementById('rate-link');
  if (!link) return;
  const manifest = chrome.runtime.getManifest();
  const isFirefox = (typeof browser !== 'undefined' && !!browser.runtime && typeof browser.runtime.getBrowserInfo === 'function') || !manifest.background?.service_worker; // v2.5.79
  if (isFirefox) {
    link.href = 'https://addons.mozilla.org/firefox/addon/kickalert/';
  }
}

// ─── Helpers ───

function esc(s) {
  if (!s) return '';
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

// ─── Inline Options Panel ───

const SUPPORTED_LANGUAGES_REF = typeof SUPPORTED_LANGUAGES !== 'undefined' ? SUPPORTED_LANGUAGES : [];

function showOptionsPanel() {
  document.getElementById('options-panel').style.display = 'block';
  document.querySelector('.menu-container').style.display = 'none';
  document.querySelector('.tabs-container').style.display = 'none';
  document.querySelector('.content-container').style.display = 'none';
  // v2.5.9: Yenilikler banner'ı da diğer ana ekran elementleriyle birlikte gizlensin
  const wnBanner = document.getElementById('whatsnew-banner');
  if (wnBanner) wnBanner.style.display = 'none';
  const rtBanner = document.getElementById('rate-banner'); // v2.5.52
  if (rtBanner) rtBanner.style.display = 'none';
  const mtBanner = document.getElementById('muted-banner'); // v2.5.74
  if (mtBanner) mtBanner.style.display = 'none';
  renderLangSelector();
  applyOptionsI18n();
  loadOptionsSettings();
  // v2.5.10: KRİTİK - setupOptGroups() sayfa yüklenirken (DOMContentLoaded'da)
  // çalışıyor, ama o an #options-panel hâlâ display:none. Gizli bir
  // elementin scrollHeight'ı HER ZAMAN 0 döner, bu yüzden tüm gruplar
  // yanlışlıkla max-height:0 ile başlıyordu. Panel görünür olduktan SONRA
  // (bir sonraki frame'de, layout tamamlansın diye) yükseklikleri
  // yeniden hesaplıyoruz.
  requestAnimationFrame(() => refreshAllOptGroupHeights());
  setupOptionsListeners();
  setupEmailLoginNotice();
}

async function renderLangSelector() {
  const container = document.getElementById('lang-selector');
  const note = document.getElementById('lang-browser-note');
  const sw = document.getElementById('opt-use-browser-lang');
  if (!container) return;

  const useBrowser = await Storage.getUseBrowserLanguage();

  // Switch durumu
  if (sw) sw.checked = useBrowser;

  // Grid görünürlüğü
  container.style.display = useBrowser ? 'none' : 'grid';

  // Not: sadece switch açıkken göster
  if (note) {
    if (useBrowser) {
      const browserLangName = Utils.getBrowserLangName();
      const noteKey = browserLangName ? 'langBrowserNoteSupported' : 'langBrowserNoteUnsupported';
      const tpl = Utils.i18n(noteKey) || '';
      note.textContent = tpl.replace('$1', browserLangName || '');
      note.style.display = '';
    } else {
      note.style.display = 'none';
    }
  }

  if (useBrowser) return; // grid'e gerek yok

  container.innerHTML = '';
  const currentLang = Utils.getCurrentLang();

  SUPPORTED_LANGUAGES.forEach(lang => {
    const btn = document.createElement('div');
    btn.className = 'lang-item' + (lang.code === currentLang ? ' active' : '');
    btn.title = lang.name;
    btn.innerHTML = `<span class="lang-code">${lang.label}</span><span class="lang-name">${lang.name}</span>`;
    btn.addEventListener('click', async () => {
      await Storage.setUserLanguage(lang.code);
      await Utils.loadLocale(lang.code);
      renderLangSelector();
      applyOptionsI18n();
      setupI18n();
      refreshLanguageDependentUI();
    });
    container.appendChild(btn);
  });
}

// ─── v2.5.49: Kanal bazlı ek bildirim ayarları ───
function hasChannelAlertPref(pref) {
  return !!(pref && Object.keys(pref).length);
}

function createChannelAlertsButton(ch, pref) {
  const btn = document.createElement('button');
  btn.className = 'card-action-btn alerts-btn' + (hasChannelAlertPref(pref) ? ' is-set' : '');
  btn.dataset.slug = ch.channelSlug;
  btn.title = Utils.i18n('chAlertButtonTooltip') || 'Channel alerts';
  btn.innerHTML = '<span class="material-icons">tune</span>';
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openChannelAlertModal(ch);
  });
  return btn;
}

let _chAlertSlug = null;

// ─── v2.5.97: "Bildirim neden gelmedi?" ───
// Kanal ayarları penceresinin üstünde: bu kanaldan bildirim gelip gelmeyeceği
// ve engel varsa sebebi. Kontroller arka planda (DIAG_CHANNEL_NOTIF).
const DIAG_ICONS = { block: 'block', warn: 'error_outline', info: 'info', ok: 'check_circle' };
let _diagSeq = 0;
async function renderChannelDiag(slug) {
  const box = document.getElementById('ch-alert-diag');
  if (!box || !slug) return;
  const seq = ++_diagSeq;
  let res = null;
  try { res = await chrome.runtime.sendMessage({ type: 'DIAG_CHANNEL_NOTIF', slug }); } catch (e) {}
  if (seq !== _diagSeq || slug !== _chAlertSlug) return;
  if (!res || !res.success) { box.replaceChildren(); box.hidden = true; return; }
  const t = (k, p) => Utils.i18n(k, p) || k;
  const param = (it) => {
    if (it.key === 'diagLastSeen') return [Utils.formatTimestamp(new Date(+it.p[0]).toISOString())];
    if (it.key === 'diagPaused' || it.key === 'diagSnoozed' || it.key === 'diagPausedFavExempt') return [kaClock(+it.p[0])];
    if (it.key === 'diagLastFiltered') return [Utils.formatTimestamp(new Date(+it.p[0]).toISOString()), t(it.p[1] === 'category' ? 'diagReasonCategory' : it.p[1] === 'viewers' ? 'diagReasonViewers' : 'diagReasonKeyword')];
    return it.p;
  };
  const order = { block: 0, warn: 1, info: 2, ok: 3 };
  const items = res.items.slice().sort((a, b) => order[a.level] - order[b.level]);
  const head = document.createElement('div');
  head.className = 'ch-diag-head ' + (res.blocked ? 'blocked' : 'ok');
  const hi = document.createElement('span'); hi.className = 'material-icons-outlined'; hi.textContent = res.blocked ? 'notifications_off' : 'notifications_active';
  const ht = document.createElement('span'); ht.textContent = t(res.blocked ? 'diagBlocked' : 'diagAllOk');
  head.append(hi, ht);
  const list = document.createElement('ul');
  list.className = 'ch-diag-list';
  for (const it of items) {
    const li = document.createElement('li'); li.className = 'ch-diag-item ' + it.level;
    const ic = document.createElement('span'); ic.className = 'material-icons-outlined'; ic.textContent = DIAG_ICONS[it.level] || 'info';
    const tx = document.createElement('span'); tx.textContent = t(it.key, param(it));
    li.append(ic, tx); list.append(li);
  }
  const title = document.createElement('div'); title.className = 'ch-diag-title'; title.textContent = t('diagTitle');
  box.replaceChildren(title, head, list);
  box.hidden = false;
}
async function openChannelAlertModal(ch) {
  const modal = document.getElementById('ch-alert-modal');
  if (!modal) return;
  _chAlertSlug = ch.channelSlug;
  const pref = await Storage.getChannelAlertPref(ch.channelSlug);
  document.getElementById('ch-alert-name').textContent = ch.userUsername || ch.channelSlug;
  const av = document.getElementById('ch-alert-avatar');
  av.src = ch.profilePic || '../images/default-profile-pictures/default.jpeg';
  av.onerror = () => { av.onerror = null; av.src = '../images/default-profile-pictures/default.jpeg'; };
  modal.querySelectorAll('.ch-alert-switch').forEach(sw => { sw.checked = !!pref[sw.dataset.pref]; });
  if (typeof renderChannelFilterUI === 'function') renderChannelFilterUI(pref);
  renderChangeTrackingState(ch.channelSlug); // v2.5.58
  renderChannelDiag(ch.channelSlug); // v2.5.97
  modal.style.display = 'flex';
  document.getElementById('ch-alert-close')?.focus();
}

// v2.5.50: Kanal filtresi (kategori / başlıkta kelime) alanları
const CH_FILTER_MAX = 10;
function renderChannelFilterUI(pref) {
  const draw = (containerId, key, items) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = '';
    (items || []).forEach(item => {
      const chip = document.createElement('span');
      chip.className = 'chat-chip';
      chip.textContent = item;
      chip.title = Utils.i18n('chatChipRemoveTooltip') || 'Click to remove';
      chip.addEventListener('click', async () => {
        if (!_chAlertSlug) return;
        const slug = _chAlertSlug;
        const cur = await Storage.getChannelAlertPref(slug);
        const next = await Storage.updateChannelAlertPref(slug, { [key]: (cur[key] || []).filter(x => x !== item) });
        renderChannelFilterUI(next);
        refreshChannelAlertButtons(slug, next);
      });
      el.appendChild(chip);
    });
  };
  draw('ch-filter-cat-chips', 'cats', pref.cats);
  draw('ch-filter-word-chips', 'words', pref.words);
  // v2.6.2
  const mv = document.getElementById('ch-filter-min-viewers');
  if (mv && document.activeElement !== mv) mv.value = Number(pref.minViewers) > 0 ? String(pref.minViewers) : '';
  const late = document.getElementById('ch-filter-late');
  if (late) late.checked = !pref.lateOff;
  renderChannelFilterPreview(pref);
  const ci = document.getElementById('ch-filter-cat-input');
  const wi = document.getElementById('ch-filter-word-input');
  if (ci) ci.placeholder = Utils.i18n('chFilterCatPlaceholder') || 'e.g. Just Chatting';
  if (wi) wi.placeholder = Utils.i18n('chFilterWordPlaceholder') || 'e.g. tournament';
  // Öneri listesi: takip edilen kanallarda görülen kategoriler
  const dl = document.getElementById('ch-filter-cat-list');
  if (dl) {
    const cats = [...new Set((typeof allChannels !== "undefined" && Array.isArray(allChannels) ? allChannels : []).map(c => c.categoryName).filter(Boolean))].sort();
    dl.innerHTML = '';
    cats.forEach(c => { const o = document.createElement('option'); o.value = c; dl.appendChild(o); });
  }
}

function setupChannelFilterInputs() {
  const bind = (inputId, btnId, key) => {
    const input = document.getElementById(inputId);
    const btn = document.getElementById(btnId);
    if (!input || !btn) return;
    const add = async () => {
      const val = input.value.trim().slice(0, 40);
      if (!val || !_chAlertSlug) return;
      const slug = _chAlertSlug;
      const cur = await Storage.getChannelAlertPref(slug);
      const list = cur[key] || [];
      if (list.some(x => x.toLocaleLowerCase() === val.toLocaleLowerCase()) || list.length >= CH_FILTER_MAX) { input.value = ''; return; }
      const next = await Storage.updateChannelAlertPref(slug, { [key]: [...list, val] });
      input.value = '';
      renderChannelFilterUI(next);
      refreshChannelAlertButtons(slug, next);
    };
    btn.addEventListener('click', add);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  };
  bind('ch-filter-cat-input', 'ch-filter-cat-add', 'cats');
  bind('ch-filter-word-input', 'ch-filter-word-add', 'words');

  // v2.6.2: izleyici eşiği
  const mv = document.getElementById('ch-filter-min-viewers');
  if (mv) {
    const saveMv = async () => {
      if (!_chAlertSlug) return;
      const slug = _chAlertSlug;
      const n = Math.max(0, Math.min(1000000, Math.floor(Number(mv.value) || 0)));
      mv.value = n ? String(n) : '';
      const next = await Storage.updateChannelAlertPref(slug, { minViewers: n || null });
      renderChannelFilterUI(next);
      refreshChannelAlertButtons(slug, next);
    };
    mv.addEventListener('change', saveMv);
    mv.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); mv.blur(); } });
  }
  // v2.6.2: geç eşleşme (varsayılan açık; kapatılınca lateOff saklanır)
  const late = document.getElementById('ch-filter-late');
  late?.addEventListener('change', async () => {
    if (!_chAlertSlug) return;
    const slug = _chAlertSlug;
    const next = await Storage.updateChannelAlertPref(slug, { lateOff: late.checked ? null : true });
    renderChannelFilterUI(next);
    refreshChannelAlertButtons(slug, next);
  });
  // v2.6.2: şu anki kategoriyi ekle
  document.getElementById('ch-filter-addcat')?.addEventListener('click', async () => {
    if (!_chAlertSlug) return;
    const slug = _chAlertSlug;
    const ch = kaFindChannel(slug);
    const cat = (ch && ch.isLive && ch.categoryName || '').trim().slice(0, 40);
    if (!cat) return;
    const cur = await Storage.getChannelAlertPref(slug);
    const list = cur.cats || [];
    if (list.some(x => x.toLocaleLowerCase() === cat.toLocaleLowerCase()) || list.length >= CH_FILTER_MAX) return;
    const next = await Storage.updateChannelAlertPref(slug, { cats: [...list, cat] });
    renderChannelFilterUI(next);
    refreshChannelAlertButtons(slug, next);
  });
}

// v2.6.2: Kanal ayarları penceresi için takip listesindeki güncel kanal kaydı
function kaFindChannel(slug) {
  try { return (typeof allChannels !== 'undefined' && Array.isArray(allChannels) ? allChannels : []).find(c => c.channelSlug === slug) || null; } catch (e) { return null; }
}

// v2.6.2: Canlı önizleme. Kanal şu an yayındaysa filtrenin bu yayını geçirip
// geçirmediğini gerçek filtre fonksiyonuyla (arka plan) gösterir.
let _chPreviewSeq = 0;
async function renderChannelFilterPreview(pref) {
  const box = document.getElementById('ch-filter-preview');
  const addRow = document.getElementById('ch-filter-addcat-row');
  if (!box) return;
  const slug = _chAlertSlug;
  const ch = slug ? kaFindChannel(slug) : null;
  const live = !!(ch && ch.isLive);
  const cat = live ? (ch.categoryName || '') : '';
  const cats = (pref && pref.cats) || [];
  if (addRow) {
    const has = cat && cats.some(x => x.toLocaleLowerCase() === cat.toLocaleLowerCase());
    addRow.hidden = !(live && cat && !has && cats.length < CH_FILTER_MAX);
    const tx = document.getElementById('ch-filter-addcat-text');
    if (tx) tx.textContent = Utils.i18n('chFilterAddCurrentCat', [cat]) || `Add current category: ${cat}`;
  }
  const hasFilter = cats.length || ((pref && pref.words) || []).length || Number(pref && pref.minViewers) > 0;
  if (!live || !hasFilter) { box.hidden = true; return; }
  const seq = ++_chPreviewSeq;
  let res = null;
  try { res = await chrome.runtime.sendMessage({ type: 'TEST_CHANNEL_FILTER', slug, category: ch.categoryName || '', title: ch.sessionTitle || '', viewers: Number(ch.viewerCount) || 0 }); } catch (e) {}
  if (seq !== _chPreviewSeq || slug !== _chAlertSlug) return;
  if (!res || !res.success || !res.result) { box.hidden = true; return; }
  const pass = !!res.result.pass;
  const reasonKey = { category: 'diagReasonCategory', keyword: 'diagReasonKeyword', viewers: 'diagReasonViewers' }[res.result.reason] || 'diagReasonKeyword';
  box.classList.toggle('pass', pass);
  box.classList.toggle('block', !pass);
  document.getElementById('ch-filter-preview-ico').textContent = pass ? 'check_circle' : 'block';
  document.getElementById('ch-filter-preview-text').textContent = pass
    ? (Utils.i18n('chFilterPreviewPass') || 'The stream that is live now passes this filter.')
    : (Utils.i18n('chFilterPreviewBlock', [Utils.i18n(reasonKey) || res.result.reason]) || `The stream that is live now is held back: ${res.result.reason}.`);
  box.hidden = false;
}

// v2.5.58: Değişim takibinin gerçekten çalıştığını kullanıcı görebilsin diye
// eklentinin o kanal için en son gördüğü kategori ve kontrol zamanı.
async function renderChangeTrackingState(slug) {
  const el = document.getElementById('ch-alert-change-state');
  if (!el) return;
  el.textContent = ''; el.classList.remove('is-live'); el.title = '';
  try {
    const meta = ((await chrome.storage.local.get('_channelMeta'))._channelMeta || {})[slug];
    if (!meta || meta.off) { el.textContent = Utils.i18n('chAlertStateIdle') || 'Tracking starts when the channel goes live'; return; }
    const mins = Math.max(0, Math.round((Date.now() - (meta.at || 0)) / 60000));
    const ago = mins < 1 ? '<1m' : (mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`);
    el.textContent = Utils.i18n('chAlertStateLive', [meta.c || '-', ago]) || `Now: ${meta.c || '-'} · checked ${ago} ago`;
    el.title = meta.t || '';
    el.classList.add('is-live');
  } catch (e) {}
}

function closeChannelAlertModal() {
  const modal = document.getElementById('ch-alert-modal');
  if (modal) modal.style.display = 'none';
  _chAlertSlug = null;
}

function refreshChannelAlertButtons(slug, pref) {
  document.querySelectorAll(`.alerts-btn[data-slug="${CSS.escape(slug)}"]`).forEach(b => {
    b.classList.toggle('is-set', hasChannelAlertPref(pref));
  });
}

function setupChannelAlertModal() {
  const modal = document.getElementById('ch-alert-modal');
  if (!modal) return;
  modal.querySelector('.confirm-modal-backdrop')?.addEventListener('click', closeChannelAlertModal);
  document.getElementById('ch-alert-close')?.addEventListener('click', closeChannelAlertModal);
  document.getElementById('ch-alert-close')?.setAttribute('aria-label', Utils.i18n('close') || 'Close');
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.style.display !== 'none') closeChannelAlertModal();
  });
  setupChannelFilterInputs();
  modal.querySelectorAll('.ch-alert-switch').forEach(sw => {
    sw.addEventListener('change', async () => {
      if (!_chAlertSlug) return;
      const slug = _chAlertSlug;
      const next = await Storage.updateChannelAlertPref(slug, { [sw.dataset.pref]: sw.checked });
      refreshChannelAlertButtons(slug, next);
      renderChannelDiag(slug);
    });
  });
}

// v2.5.48: data-i18n ile değil, JS ile bir kez yazılan metinler dil
// değişiminde eski dilde kalıyordu (örn. "Son yedek: 4 gün önce").
// Dil değiştiren her yoldan sonra bu fonksiyon çağrılır.
function refreshLanguageDependentUI() {
  try { Promise.resolve(updateBackupRestoreUI()).catch(() => {}); } catch (e) {}
  try { ['main', 'sub'].forEach(t => Promise.resolve(optUpdateSoundStatus(t)).catch(() => {})); } catch (e) {}
  // Geçmiş sekmesindeki "Bugün / Dün" gibi JS ile üretilen başlıklar
  try { Promise.resolve(loadHistory()).catch(() => {}); } catch (e) {}
  try {
    updateSensitivityFill(optEl('opt-spike-sensitivity-slider'), SPIKE_LABELS);
    updateSensitivityFill(optEl('opt-drop-sensitivity-slider'), DROP_LABELS);
  } catch (e) {}
}

function hideOptionsPanel() {
  document.getElementById('options-panel').style.display = 'none';
  document.querySelector('.menu-container').style.display = 'flex';
  document.querySelector('.tabs-container').style.display = 'flex';
  document.querySelector('.content-container').style.display = 'block';
  loadChannels();
  try { maybeShowRateBanner(); } catch (e) {} // v2.5.52: ayar yapıp döndüyse koşullar şimdi sağlanmış olabilir
}

function applyOptionsI18n() {
  // Versiyon bilgisini manifest'ten dinamik oku
  const verEl = document.getElementById('opt-app-version');
  if (verEl) {
    const v = chrome.runtime.getManifest().version;
    verEl.textContent = 'KickAlert v' + v;
  }

  document.querySelectorAll('#options-panel [data-i18n], #chat-panel [data-i18n], .tab-buttons [data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const sub = el.getAttribute('data-i18n-sub');
    el.textContent = Utils.i18n(key, sub ? [sub] : undefined);
  });
  document.querySelectorAll('#options-panel [data-i18n-html], #chat-panel [data-i18n-html]').forEach(el => {
    const key = el.getAttribute('data-i18n-html');
    el.innerHTML = Utils.i18n(key);
  });
  document.querySelectorAll('#options-panel [data-i18n-title], #chat-panel [data-i18n-title]').forEach(el => {
    const key = el.getAttribute('data-i18n-title');
    el.title = Utils.i18n(key);
  });
  document.querySelectorAll('#options-panel [data-i18n-placeholder], #chat-panel [data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    el.placeholder = Utils.i18n(key);
  });  // v2.5.107: ses listelerindeki grup başlıkları
  document.querySelectorAll('#options-panel optgroup[data-i18n-label]').forEach(el => {
    el.label = Utils.i18n(el.getAttribute('data-i18n-label'));
  });
}

async function loadOptionsSettings() {
  optEl('opt-auto-unmute').checked = await Storage.getAutoUnmute();
  optEl('opt-reset-suspend').checked = await Storage.getResetSuspendOnRestart();
  if (optEl('opt-raid-guard')) optEl('opt-raid-guard').checked = await Storage.getRaidGuardClose();
  optEl('opt-show-offline').checked = await Storage.getShowOfflineChannels();
  optEl('opt-special-day-icons').checked = (await Storage.get(StorageKeys.SPECIAL_DAY_ICONS)) !== false; // v2.6.0
  if (optEl('opt-watch-time')) optEl('opt-watch-time').checked = await Storage.getWatchTimeEnabled(); // v2.5.55
  optEl('opt-show-notification').checked = await Storage.getShowNotification();
  // v2.6.2
  if (optEl('opt-notif-stay-open')) optEl('opt-notif-stay-open').checked = (await Storage.get(StorageKeys.NOTIF_STAY_OPEN)) === true;
  if (optEl('opt-notif-stay-open-row') && KA_IS_FIREFOX) optEl('opt-notif-stay-open-row').style.display = 'none';
  if (optEl('opt-missed-summary')) optEl('opt-missed-summary').checked = (await Storage.get(StorageKeys.MISSED_SUMMARY)) !== false;
  if (optEl('opt-reward-notif')) optEl('opt-reward-notif').checked = (await Storage.get(StorageKeys.REWARD_NOTIF)) !== false; // v2.6.3
  if (optEl('opt-streak-remind')) optEl('opt-streak-remind').checked = (await Storage.get(StorageKeys.STREAK_REMIND)) !== false; // v2.6.3
  if (optEl('opt-reward-auto')) optEl('opt-reward-auto').checked = (await Storage.get(StorageKeys.REWARD_AUTO_CLAIM)) === true; // v2.6.4
  if (optEl('opt-remember-volume')) optEl('opt-remember-volume').checked = (await Storage.get(StorageKeys.REMEMBER_VOLUME)) !== false;
  optSyncRememberVolume();
  optEl('opt-auto-refresh').checked = await Storage.getAutoRefreshPopup();
  // v2.3.0: Bot skorunu her zaman göster (default false)
  optEl('opt-bot-score-always-visible').checked = await Storage.getBotScoreAlwaysVisible();
  optUpdateBotScoreInfoVisibility();

  const vol = await Storage.getSoundVolume();
  optEl('opt-volume-slider').value = vol;
  optEl('opt-volume-value').textContent = vol;
  optUpdateSliderFill(optEl('opt-volume-slider'));

  // v2.5.63: kanal olayı sesi
  // v2.5.99
  try {
    const per = await Storage.getEventSoundByType();
    document.querySelectorAll('.opt-evtype-select').forEach(sel => { sel.value = per[sel.dataset.evtype] || 'default'; });
    optUpdateEvTypeSummary();
  } catch (e) {}
  if (optEl('opt-event-sound')) {
    optEl('opt-event-sound').value = await Storage.getEventSound();
    const evVol = await Storage.getEventSoundVolume();
    optEl('opt-event-volume-slider').value = evVol;
    optEl('opt-event-volume-value').textContent = evVol;
    optUpdateSliderFill(optEl('opt-event-volume-slider'));
    optUpdateEventSoundRow();
    // v2.5.65: Windows sesi notu sadece Firefox'ta (Firefox sessiz bildirim isteyemiyor)
    const evNote = optEl('opt-event-sound-note');
    if (evNote) evNote.style.display = chrome.runtime.getManifest().background?.service_worker ? 'none' : '';
  }

  const interval = await Storage.getCheckInterval();
  optEl('opt-interval-slider').value = interval;
  optEl('opt-interval-value').textContent = interval;
  optUpdateSliderFill(optEl('opt-interval-slider'));

  await optUpdateSoundStatus('main');
  await optUpdateSoundStatus('sub');

  // Sound mode
  const soundMode = await Storage.getSoundMode();
  optEl('opt-sound-extension').checked = soundMode === 'extension';
  optEl('opt-sound-windows').checked = soundMode === 'windows';
  optUpdateSoundModeVisibility();

  // DND
  optPopulateDndSelects();
  optEl('opt-dnd-enabled').checked = await Storage.getDndEnabled();
  optEl('opt-dnd-start').value = await Storage.getDndStart();
  optEl('opt-dnd-end').value = await Storage.getDndEnd();
  optEl('opt-dnd-mute-notif').checked = await Storage.getDndMuteNotif();
  optEl('opt-dnd-mute-sound').checked = await Storage.getDndMuteSound();
  optEl('opt-dnd-mute-autolaunch').checked = await Storage.getDndMuteAutolaunch();
  optUpdateDndVisibility();

  // Cloud Sync
  // Anomaly settings
  const anomalySettings = await Storage.getAnomalySettings();
  optEl('opt-anomaly-enabled').checked = anomalySettings.enabled;
  optUpdateAnomalyVisibility(anomalySettings.enabled);
  const anomalyMode = anomalySettings.notifyMode || 'both';
  const anomalyModeEl = document.querySelector(`input[name="anomaly-mode"][value="${anomalyMode}"]`);
  if (anomalyModeEl) anomalyModeEl.checked = true;
  const spikeEnabledEl = optEl('opt-anomaly-spike-enabled');
  if (spikeEnabledEl) {
    spikeEnabledEl.checked = anomalySettings.spikeEnabled !== false;
    setSensitivityDisabled('opt-spike-sensitivity-body', !spikeEnabledEl.checked);
  }

  const dropEl = optEl('opt-anomaly-drop-enabled');
  if (dropEl) {
    dropEl.checked = !!anomalySettings.dropEnabled;
    setSensitivityDisabled('opt-drop-sensitivity-body', !dropEl.checked);
  }

  const spikeSlider = optEl('opt-spike-sensitivity-slider');
  if (spikeSlider) { spikeSlider.value = ['min','avg','max'].indexOf(anomalySettings.spikeSensitivity || 'avg'); updateSensitivityFill(spikeSlider, SPIKE_LABELS); }

  const dropSlider = optEl('opt-drop-sensitivity-slider');
  if (dropSlider) { dropSlider.value = ['min','avg','max'].indexOf(anomalySettings.dropSensitivity || 'avg'); updateSensitivityFill(dropSlider, DROP_LABELS); }

  // v2.3.5: Auto-open (tab açma) gecikmesi (slider)
  const autoOpenDelay = await Storage.getAutoOpenDelay();
  const autoOpenDelaySlider = optEl('opt-auto-open-delay-slider');
  if (autoOpenDelaySlider) {
    autoOpenDelaySlider.value = autoOpenDelay;
    optEl('opt-auto-open-delay-value').textContent = autoOpenDelay;
    optUpdateSliderFill(autoOpenDelaySlider);
  }

  optEl('opt-cloud-sync').checked = await Storage.getCloudSyncEnabled();

  // Ad Block (v2.3.18, DENEYSEL)
  optEl('opt-ad-block').checked = (await Storage.get(StorageKeys.AD_BLOCK_ENABLED)) === true;
  await optSyncAdDiagBox(); // v2.5.74

  // v2.5.74: varsayılan kanal bildirimi + Geri al görünürlüğü
  if (optEl('opt-default-channel-mode')) {
    optEl('opt-default-channel-mode').value = await Storage.getDefaultChannelMode();
    await optSyncApplyUndo();
  }

  // Channel Thumbnails (v2.3.26, DENEYSEL)
  optEl('opt-channel-thumbnails').checked = (await Storage.get(StorageKeys.CHANNEL_THUMBNAILS_ENABLED)) === true;

  // Chat Integration
  const chatEnabled = await Storage.getChatIntegrationEnabled();
  optEl('opt-chat-integration').checked = chatEnabled;
  optUpdateChatNotifPresence(chatEnabled); // v2.5.96
  document.getElementById('chat-btn').style.display = chatEnabled ? '' : 'none';
  await loadChatSettings();

  // v2.4.6: Sadece bilgi metni olan (kontrol içermeyen) 4 bölümün açıklamasını
  // toggle kapalıyken gizle - Chat sekmesindeki filtre paterniyle aynı mantık.
  syncCollapsibleDesc('opt-chat-integration', 'chat-integration-desc');
  syncCollapsibleDesc('opt-ad-block', 'ad-block-desc');
  syncCollapsibleDesc('opt-channel-thumbnails', 'thumbnails-desc');
  syncCollapsibleDesc('opt-cloud-sync', 'cloud-sync-collapsible');
  optRenderSyncIssues(); // v2.5.66

  // Theme
  const theme = await Storage.getTheme();
  document.querySelectorAll('.opt-theme-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.theme === theme);
  });
  const density = await Storage.getCardDensity(); // v2.5.95
  document.querySelectorAll('.opt-density-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.density === density);
  });

  // v2.5.30: Chat Bildirimleri - chatSettings'i Ayarlar panelinde ayrıca
  // okuyoruz (Chat sekmesinden bağımsız bir görünüm burası).
  const chatSettingsForOpt = await Storage.getChatSettings();
  const optShowPopupOn = chatSettingsForOpt?.showPopupNotification !== false;
  const optMentionSoundOn = chatSettingsForOpt?.mentionSoundEnabled !== false;
  if (optEl('opt-chat-show-popup')) optEl('opt-chat-show-popup').checked = optShowPopupOn;
  if (optEl('opt-chat-mention-sound-enabled')) optEl('opt-chat-mention-sound-enabled').checked = optMentionSoundOn;
  if (optEl('opt-chat-mention-sound-smart')) optEl('opt-chat-mention-sound-smart').checked = !!chatSettingsForOpt?.mentionSoundSmart;
  optUpdateChatNotifSoundBodyVisibility();
  updateChatNotifSoundSectionState(chatSettingsForOpt);

  await updateBackupRestoreUI(); // v2.5.19: son yedek zamanı + geri alma butonu durumu
}

// v2.5.19: Options paneli her açıldığında çağrılır - "son yedek" göstergesini
// ve "Son Değişikliği Geri Al" butonunun görünürlüğünü günceller.
async function updateBackupRestoreUI() {
  const infoEl = document.getElementById('opt-last-export-info');
  if (infoEl) {
    const ts = await getLastExportTimestamp();
    if (ts) {
      const days = Math.floor((Date.now() - ts) / 86400000);
      const dateStr = new Date(ts).toLocaleDateString();
      let text;
      if (days <= 0) text = Utils.i18n('lastExportToday') || `Last backup: today (${dateStr})`;
      else text = (Utils.i18n('lastExportDaysAgo', [String(days)]) || `Last backup: ${days} days ago (${dateStr})`);
      infoEl.textContent = text;
    } else {
      infoEl.textContent = Utils.i18n('lastExportNever') || 'No backup taken yet';
    }
  }

  const restoreWrap = document.getElementById('opt-restore-snapshot-wrap');
  if (restoreWrap) {
    const hasSnapshot = await hasPreChangeSnapshot();
    restoreWrap.style.display = hasSnapshot ? 'block' : 'none';
  }
}

function optPopulateDndSelects() {
  const startSel = optEl('opt-dnd-start');
  const endSel = optEl('opt-dnd-end');
  if (startSel.options.length > 0) return;
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 30) {
      const val = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
      startSel.add(new Option(val, val));
      endSel.add(new Option(val, val));
    }
  }
}

function optUpdateDndVisibility() {
  const on = optEl('opt-dnd-enabled').checked;
  const body = optEl('opt-dnd-body');
  if (body) body.classList.toggle('disabled', !on);
}

// v2.4.7: Bot Tespiti bölümündeki formül+renk lejantını, "her zaman göster"
// toggle'ının durumuna göre soluklaştırır (DND/Anomaly ile aynı .disabled
// deseni). NOT: Bu, özelliğin kendisini kapatmıyor - bot tespiti her zaman
// çalışır, bu sadece rozetin popup'ta ne zaman göründüğünü değiştirir. Bu
// yüzden GİZLEME değil SOLUKLAŞTIRMA kullanıyoruz - bilgi hâlâ okunabilir
// kalmalı, sadece daha az öne çıkmalı.
function optUpdateBotScoreInfoVisibility() {
  const on = optEl('opt-bot-score-always-visible')?.checked;
  const info = document.getElementById('bot-score-info');
  if (info) info.classList.toggle('disabled', !on);
}

// ─── v2.5.76: Onay penceresi butonları her dilde sığsın ───
// Pencere açılınca (display değişince) butonların metni tek satıra sığıyor
// mu ölçülür; sığmayan varsa butonlar alt alta dizilir (tam genişlik).
function fitConfirmButtons(modal) {
  try {
    modal.querySelectorAll('.confirm-modal-actions').forEach(row => {
      row.classList.remove('ka-stacked');
      const btns = [...row.querySelectorAll('.confirm-modal-btn')].filter(b => b.offsetParent !== null);
      if (btns.length < 2) return;
      // Normal (yan yana) düzende metin birden fazla satıra kırılıyor mu?
      const wraps = btns.some(b => {
        const lh = parseFloat(getComputedStyle(b).lineHeight) || 16;
        const rg = document.createRange();
        rg.selectNodeContents(b);
        return rg.getBoundingClientRect().height > lh * 1.5 || b.scrollWidth > b.clientWidth + 1;
      });
      if (wraps) row.classList.add('ka-stacked');
    });
  } catch (e) {}
}
function setupConfirmButtonFit() {
  document.querySelectorAll('.confirm-modal').forEach(modal => {
    const run = () => { if (modal.style.display !== 'none' && modal.style.display !== '') requestAnimationFrame(() => fitConfirmButtons(modal)); };
    new MutationObserver(run).observe(modal, { attributes: true, attributeFilter: ['style'] }); // sadece pencerenin görünürlüğü (ölçüm buton stilini geçici değiştirir, döngü olmasın)
  });
}

// ─── v2.5.74: Varsayılan kanal bildirimi / Tüm kanallara uygula / Geri al ───
async function optSyncApplyUndo() {
  const undo = optEl('opt-apply-mode-undo');
  if (!undo) return;
  const b = (await chrome.storage.local.get(StorageKeys.CHANNEL_MODE_BACKUP))[StorageKeys.CHANNEL_MODE_BACKUP];
  undo.style.display = (b && typeof b.map === 'object' && Date.now() - (b.at || 0) <= 24 * 3600e3) ? '' : 'none'; // 24 saat geçerli
}
function setupDefaultChannelModeControls() {
  const sel = optEl('opt-default-channel-mode');
  const applyBtn = optEl('opt-apply-mode-all');
  const undoBtn = optEl('opt-apply-mode-undo');
  const modal = document.getElementById('apply-mode-confirm-modal');
  if (!sel || !applyBtn || !modal) return;
  sel.addEventListener('change', async () => {
    await Storage.setDefaultChannelMode(sel.value);
    await dismissMutedBanner(); // kullanıcı ayarı gördü, bilgi bandına gerek kalmadı
  });
  const close = () => { modal.style.display = 'none'; };
  applyBtn.addEventListener('click', () => {
    // #options-panel dışında: metinler açılışta Utils.i18n ile dolduruluyor
    const modeName = Utils.i18n(BELL_TITLES[sel.value] || 'bellSilent') || sel.value;
    modal.querySelector('.confirm-modal-title').textContent = Utils.i18n('applyModeConfirmTitle') || 'Apply to all channels?';
    modal.querySelector('.confirm-modal-body').textContent = (Utils.i18n('applyModeConfirmBody', [modeName]) || 'Every channel will be set to "$1". Bell settings you chose on channel cards will be replaced. You can undo this right after.').replace('$1', modeName);
    document.getElementById('apply-mode-confirm-cancel').textContent = Utils.i18n('cancel') || 'Cancel';
    document.getElementById('apply-mode-confirm-accept').textContent = Utils.i18n('applyModeConfirmAccept') || 'Apply';
    modal.style.display = 'flex';
  });
  document.getElementById('apply-mode-confirm-cancel')?.addEventListener('click', close);
  modal.querySelector('.confirm-modal-backdrop')?.addEventListener('click', close);
  document.getElementById('apply-mode-confirm-accept')?.addEventListener('click', async () => {
    close();
    const r = await Storage.applyModeToAllChannels(sel.value);
    if (r && r.ok) { await dismissMutedBanner(); optFlashStatus(Utils.i18n('applyModeDone') || 'Applied to all channels'); }
    await optSyncApplyUndo();
  });
  undoBtn?.addEventListener('click', async () => {
    const r = await Storage.undoApplyModeToAll();
    sel.value = await Storage.getDefaultChannelMode();
    if (r && r.ok) optFlashStatus(Utils.i18n('applyModeUndone') || 'Previous channel settings restored');
    await optSyncApplyUndo();
  });
}
// Ayarlar içinde kısa durum mesajı (içe/dışa aktarma satırını kullanır, 3 sn)
function optFlashStatus(text) {
  const box = document.getElementById('opt-apply-mode-status') || (() => {
    const b = document.createElement('div');
    b.id = 'opt-apply-mode-status';
    b.style.cssText = 'font-size:11px;color:var(--accent);padding:2px 0 0 0;';
    optEl('opt-apply-mode-all')?.closest('.opt-row')?.after(b);
    return b;
  })();
  box.textContent = text;
  clearTimeout(box._t);
  box._t = setTimeout(() => { box.textContent = ''; }, 3000);
}

// ─── v2.5.74: Yeni kurulum bilgi bandı (kanal bildirimleri kapalı) ───
async function mutedBannerDue() {
  const d = await chrome.storage.local.get([StorageKeys.DEFAULT_CHANNEL_MODE, StorageKeys.INSTALL_DEFAULT_MODE, StorageKeys.CHANNEL_SOUND_MODE, '_mutedNoticeDismissed']);
  if (d._mutedNoticeDismissed) return false;
  if (d[StorageKeys.INSTALL_DEFAULT_MODE] !== 'muted' || d[StorageKeys.DEFAULT_CHANNEL_MODE] !== 'muted') return false;
  return Object.keys(d[StorageKeys.CHANNEL_SOUND_MODE] || {}).length === 0;
}
async function maybeShowMutedBanner() {
  const banner = document.getElementById('muted-banner');
  if (!banner || !(await mutedBannerDue())) return false;
  document.getElementById('muted-banner-text').textContent = Utils.i18n('mutedNoticeText') || 'Channel alerts are off on a new install. Turn on the channels you want with the bell on their card, or all at once in';
  document.getElementById('muted-banner-settings').textContent = Utils.i18n('mutedNoticeSettings') || 'Settings';
  banner.style.display = 'flex';
  return true;
}
async function dismissMutedBanner() {
  const banner = document.getElementById('muted-banner');
  if (banner) banner.style.display = 'none';
  await chrome.storage.local.set({ _mutedNoticeDismissed: true });
}
function setupMutedBanner() {
  document.getElementById('muted-banner-close')?.addEventListener('click', () => dismissMutedBanner());
  document.getElementById('muted-banner-settings')?.addEventListener('click', async (e) => {
    e.preventDefault();
    await dismissMutedBanner();
    showOptionsPanel();
    // Bildirimler grubunu açıp varsayılan ayara kaydır
    setTimeout(() => {
      const grp = document.getElementById('opt-group-notifications');
      if (grp && grp.classList.contains('collapsed')) grp.querySelector('.opt-group-header')?.click();
      setTimeout(() => optEl('opt-default-channel-mode')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
    }, 100);
  });
}

// ─── v2.5.74: Reklam teşhisi paylaşımı (isteğe bağlı, varsayılan kapalı) ───
const KA_IS_FIREFOX = typeof browser !== 'undefined' && !!browser.runtime && typeof browser.runtime.getBrowserInfo === 'function';
// v2.6.2: "Son ses seviyesi" sadece otomatik ses açma açıkken anlamlı
function optSyncRememberVolume() {
  const row = optEl('opt-remember-volume-row');
  if (!row) return;
  row.style.display = optEl('opt-auto-unmute')?.checked ? '' : 'none';
  try { refreshAllOptGroupHeights?.(); } catch (e) {}
}
async function optSyncAdDiagBox() {
  const box = optEl('opt-ad-diag-box');
  if (!box) return;
  const adOn = optEl('opt-ad-block')?.checked === true;
  box.style.display = adOn ? '' : 'none';
  try { // v2.6.2: alt ayarlar (varsayılan açık)
    const sp = await chrome.storage.local.get([StorageKeys.AD_BLOCK_STREAM, StorageKeys.AD_BLOCK_PAGE]);
    if (optEl('opt-ad-block-stream')) optEl('opt-ad-block-stream').checked = sp[StorageKeys.AD_BLOCK_STREAM] !== false;
    if (optEl('opt-ad-block-page')) optEl('opt-ad-block-page').checked = sp[StorageKeys.AD_BLOCK_PAGE] !== false;
  } catch (e) {}
  const share = (await chrome.storage.local.get('adDiagShareEnabled')).adDiagShareEnabled === true;
  let ok = share;
  if (share && KA_IS_FIREFOX) {
    try { ok = await browser.permissions.contains({ data_collection: ['technicalAndInteraction'] }); } catch (e) { ok = false; }
  }
  if (optEl('opt-ad-diag-share')) optEl('opt-ad-diag-share').checked = ok;
  refreshAllOptGroupHeights?.();
}
function setupAdDiagToggle() {
  const cb = optEl('opt-ad-diag-share');
  const denied = optEl('opt-ad-diag-denied');
  if (!cb) return;
  cb.addEventListener('change', async () => {
    if (denied) denied.style.display = 'none';
    if (cb.checked) {
      if (KA_IS_FIREFOX) {
        // Firefox: veri izni kullanıcı hareketi içinde, ilk await olarak istenmeli
        let granted = false;
        try { granted = await browser.permissions.request({ data_collection: ['technicalAndInteraction'] }); } catch (e) { granted = false; }
        if (!granted) { cb.checked = false; if (denied) denied.style.display = ''; await chrome.storage.local.set({ adDiagShareEnabled: false }); return; }
      }
      await chrome.storage.local.set({ adDiagShareEnabled: true });
    } else {
      await chrome.storage.local.set({ adDiagShareEnabled: false });
      if (KA_IS_FIREFOX) { try { await browser.permissions.remove({ data_collection: ['technicalAndInteraction'] }); } catch (e) {} }
    }
  });
}

// v2.4.8: Reklam Engelleme AÇARKEN onay modalı gösterir, KAPATIRKEN doğrudan uygular.
function setupAdBlockToggle() {
  const checkbox = optEl('opt-ad-block');
  const modal = document.getElementById('adblock-confirm-modal');
  const backdrop = modal?.querySelector('.confirm-modal-backdrop');
  const cancelBtn = document.getElementById('adblock-confirm-cancel');
  const acceptBtn = document.getElementById('adblock-confirm-accept');
  if (!checkbox || !modal) return;

  async function applyEnabled(v) {
    await Storage.set(StorageKeys.AD_BLOCK_ENABLED, v);
    syncCollapsibleDesc('opt-ad-block', 'ad-block-desc');
    await optSyncAdDiagBox(); // v2.5.74
  }

  function closeModal() {
    modal.style.display = 'none';
  }

  function openModal() {
    // v2.4.9: Bu modal #options-panel dışında olduğu için genel data-i18n
    // tarayıcısı (applyOptionsI18n) buraya hiç bakmıyor - vh-modal'daki gibi
    // doğrudan Utils.i18n() ile açılış anında çeviriyoruz.
    const titleEl = modal.querySelector('.confirm-modal-title');
    const bodyEl = modal.querySelector('.confirm-modal-body');
    if (titleEl) titleEl.textContent = Utils.i18n('adBlockConfirmTitle') || 'Enable Ad Blocking?';
    if (bodyEl) bodyEl.textContent = Utils.i18n('adBlockConfirmBody') || "This is experimental and unofficial - it depends on Kick's internal API structure and may break without notice, and Kick could flag the behavior. By enabling it, you accept responsibility for these risks.";
    if (cancelBtn) cancelBtn.textContent = Utils.i18n('cancel') || 'Cancel';
    if (acceptBtn) acceptBtn.textContent = Utils.i18n('adBlockConfirmAccept') || 'I understand, enable it';
    // v2.5.82: reklam alan adı izni yoksa tarayıcının soracağını önceden söyle
    const note = document.getElementById('adblock-confirm-note');
    if (note) {
      note.textContent = Utils.i18n('adBlockConfirmPermNote') || note.textContent;
      note.style.display = 'none';
      permHas(KA_AD_ORIGINS).then((ok) => { note.style.display = ok ? 'none' : ''; }).catch(() => {});
    }
    modal.style.display = 'flex';
  }

  checkbox.addEventListener('change', async (e) => {
    if (e.target.checked) {
      // Kapalıdan açığa geçiş - anında uygulamadan ÖNCE onay iste.
      // Checkbox'ı görsel olarak geri al, sadece onaylanırsa gerçekten aç.
      checkbox.checked = false;
      openModal();
    } else {
      // Açıktan kapalıya geçiş - onay gerekmiyor, hemen uygula.
      await applyEnabled(false);
    }
  });

  cancelBtn?.addEventListener('click', () => {
    closeModal(); // checkbox zaten false, ek işlem yok
  });
  backdrop?.addEventListener('click', () => {
    closeModal();
  });
  acceptBtn?.addEventListener('click', () => {
    // v2.5.82: Reklam alan adı engeli (DNR) bu alan adlarında site izni olmadan
    // hiçbir isteğe uygulanmıyordu. İzin bu tıklamanın içinde, ilk işlem
    // olarak istenir (permissions.request kullanıcı hareketi ister). Zaten
    // verilmişse tarayıcı sormadan true döner. Reddedilse de reklam engeli
    // oynatıcı katmanlarıyla çalışmaya devam eder.
    if (KA_PERM_VIA_TAB()) {
      // Firefox: önce engeli aç (sihirbaz reklam adımını buna göre gösterir),
      // izin eksikse sihirbazı kapanmayan bir sekmede aç.
      checkbox.checked = true;
      closeModal();
      Promise.resolve(applyEnabled(true)).catch(() => {})
        .then(() => permHas(KA_AD_ORIGINS))
        .then((has) => { if (!has) openPermTab('ads'); });
      return;
    }
    let req = null;
    try { req = chrome.permissions.request({ origins: KA_AD_ORIGINS }); } catch (e) { req = null; }
    checkbox.checked = true;
    applyEnabled(true);
    closeModal();
    if (req) Promise.resolve(req).catch(() => {});
  });
}

// v2.4.6: Ayarlar sayfasında sadece bilgi metni içeren (kontrol taşımayan)
// bölümlerin açıklamasını, ilişkili checkbox'ın durumuna göre gizler/gösterir.
// checkboxId: durumu okunacak checkbox'ın id'si. descId: gizlenecek/gösterilecek elementin id'si.
function syncCollapsibleDesc(checkboxId, descId) {
  const checkbox = document.getElementById(checkboxId);
  const desc = document.getElementById(descId);
  if (!checkbox || !desc) return;
  desc.classList.toggle('collapsed', !checkbox.checked);
  // v2.5.13: KRİTİK DÜZELTME. Bu fonksiyon bazen (örn. Reklam Engelleme onay
  // modalının "Anladım, aç" butonundan) DOĞRUDAN çağrılıyor - normal bir
  // checkbox 'change' event'i tetiklenmeden. Grup yüksekliğini SADECE
  // 'change' event'ine bağlı dinleyiciyle yeniliyorduk, bu yüzden bu yoldan
  // açılan açıklamalar üst grubun (bayat kalan) max-height'ı tarafından
  // KIRPILIYORDU - açıklama görünür oluyordu ama grup içindeki SONRAKİ
  // bölümler (örn. Kanal Önizleme Resimleri) görünmez oluyordu. Artık her
  // çağrıda doğrudan tazeliyoruz, çağıran yol ne olursa olsun.
  setTimeout(refreshAllOptGroupHeights, 220);
}

function optUpdateSoundModeVisibility() {
  const isExtension = optEl('opt-sound-extension').checked;
  const settings = optEl('opt-extension-sound-settings');
  if (settings) settings.classList.toggle('disabled', !isExtension);
}

let optListenersAttached = false;

function setupOptionsListeners() {
  if (optListenersAttached) return;
  optListenersAttached = true;

  optBind('opt-auto-unmute', async v => { await Storage.setAutoUnmute(v); optSyncRememberVolume(); });
  if (optEl('opt-remember-volume')) optBind('opt-remember-volume', v => Storage.set(StorageKeys.REMEMBER_VOLUME, !!v)); // v2.6.2
  if (optEl('opt-notif-stay-open')) optBind('opt-notif-stay-open', v => Storage.set(StorageKeys.NOTIF_STAY_OPEN, !!v)); // v2.6.2
  if (optEl('opt-missed-summary')) optBind('opt-missed-summary', v => Storage.set(StorageKeys.MISSED_SUMMARY, !!v)); // v2.6.2
  if (optEl('opt-reward-notif')) optBind('opt-reward-notif', v => Storage.set(StorageKeys.REWARD_NOTIF, !!v)); // v2.6.3
  if (optEl('opt-streak-remind')) optBind('opt-streak-remind', v => Storage.set(StorageKeys.STREAK_REMIND, !!v)); // v2.6.3
  if (optEl('opt-reward-auto')) optBind('opt-reward-auto', async v => { // v2.6.4: açılınca hazır bekleyen ödül hemen alınır
    await Storage.set(StorageKeys.REWARD_AUTO_CLAIM, !!v);
    if (v) { try { const p = chrome.runtime.sendMessage({ type: 'REWARD_AUTO_ON' }); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {} }
  });
  optEl('opt-streak-test')?.addEventListener('click', async (e) => { // v2.6.3: seri hatırlatması önizlemesi
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await chrome.runtime.sendMessage({ type: 'TEST_STREAK_NOTIF' });
      if (!r || !r.success) kaToast(Utils.i18n('rewardTestNone') || 'No Kick rewards found. Are you signed in to Kick?');
    } catch (err) {
      kaToast(Utils.i18n('rewardTestNone') || 'No Kick rewards found. Are you signed in to Kick?');
    } finally { setTimeout(() => { btn.disabled = false; }, 1500); }
  });
  optEl('opt-reward-test')?.addEventListener('click', async (e) => { // v2.6.3: gerçek ödül listesinden önizleme
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await chrome.runtime.sendMessage({ type: 'TEST_REWARD_NOTIF' });
      if (!r || !r.success) kaToast(Utils.i18n('rewardTestNone') || 'No Kick rewards found. Are you signed in to Kick?');
    } catch (err) {
      kaToast(Utils.i18n('rewardTestNone') || 'No Kick rewards found. Are you signed in to Kick?');
    } finally { setTimeout(() => { btn.disabled = false; }, 1500); }
  });
  if (optEl('opt-ad-block-stream')) optBind('opt-ad-block-stream', v => Storage.set(StorageKeys.AD_BLOCK_STREAM, !!v)); // v2.6.2
  if (optEl('opt-ad-block-page')) optBind('opt-ad-block-page', v => Storage.set(StorageKeys.AD_BLOCK_PAGE, !!v)); // v2.6.2
  optBind('opt-reset-suspend', v => Storage.setResetSuspendOnRestart(v));
  optBind('opt-raid-guard', v => Storage.setRaidGuardClose(v));
  optBind('opt-show-offline', v => Storage.setShowOfflineChannels(v));
  optBind('opt-special-day-icons', v => Storage.set(StorageKeys.SPECIAL_DAY_ICONS, !!v)); // v2.6.0
  if (optEl('opt-watch-time')) optBind('opt-watch-time', async v => { await Storage.setWatchTimeEnabled(v); renderWatchSummary(); }); // v2.5.55
  optBind('opt-show-notification', v => Storage.setShowNotification(v));
  setupDefaultChannelModeControls(); // v2.5.74
  setupAdDiagToggle(); // v2.5.74
  optBind('opt-auto-refresh', v => Storage.setAutoRefreshPopup(v));
  // v2.3.0: Bot skor görünürlüğü değişince popup'ı anında yenile
  optBind('opt-bot-score-always-visible', async (v) => {
    await Storage.setBotScoreAlwaysVisible(v);
    optUpdateBotScoreInfoVisibility();
    await renderFollowing();
  });

  // Sound mode radio
  optEl('opt-sound-extension').addEventListener('change', () => {
    Storage.setSoundMode('extension');
    optUpdateSoundModeVisibility();
  });
  optEl('opt-sound-windows').addEventListener('change', () => {
    Storage.setSoundMode('windows');
    optUpdateSoundModeVisibility();
  });

  // DND listeners
  optBind('opt-dnd-enabled', v => { Storage.setDndEnabled(v); optUpdateDndVisibility(); });
  optEl('opt-dnd-start').addEventListener('change', e => Storage.setDndStart(e.target.value));
  optEl('opt-dnd-end').addEventListener('change', e => Storage.setDndEnd(e.target.value));
  optBind('opt-dnd-mute-notif', v => Storage.setDndMuteNotif(v));
  optBind('opt-dnd-mute-sound', v => Storage.setDndMuteSound(v));
  optBind('opt-dnd-mute-autolaunch', v => Storage.setDndMuteAutolaunch(v));

  // v2.5.30: Chat Bildirimleri - optBind KULLANILMIYOR çünkü chatSettings
  // tek bir obje (ayrı bir StorageKey değil), Storage.updateChatSetting()
  // ile yazılıyor (chat.js/popup.js'in geri kalanıyla aynı desen).
  optEl('opt-chat-show-popup')?.addEventListener('change', async e => {
    await Storage.updateChatSetting('showPopupNotification', e.target.checked);
  });
  optEl('opt-chat-mention-sound-enabled')?.addEventListener('change', async e => {
    await Storage.updateChatSetting('mentionSoundEnabled', e.target.checked);
    optUpdateChatNotifSoundBodyVisibility();
  });
  optEl('opt-chat-mention-sound-smart')?.addEventListener('change', async e => {
    await Storage.updateChatSetting('mentionSoundSmart', e.target.checked);
  });

  // Anomaly listeners
  optEl('opt-anomaly-enabled').addEventListener('change', async e => {
    const s = await Storage.getAnomalySettings();
    s.enabled = e.target.checked;
    await Storage.setAnomalySettings(s);
    optUpdateAnomalyVisibility(e.target.checked);
    // Background threshold güncelle
    chrome.runtime.sendMessage({ type: 'SET_ANOMALY_SETTINGS', settings: s }).catch(()=>{});
  });
  document.querySelectorAll('input[name="anomaly-mode"]').forEach(radio => {
    radio.addEventListener("change", async () => {
      const s = await Storage.getAnomalySettings();
      s.notifyMode = radio.value;
      await Storage.setAnomalySettings(s);
      chrome.runtime.sendMessage({ type: 'SET_ANOMALY_SETTINGS', settings: s }).catch(()=>{});
    });
  });

  // Düşüş tespiti toggle
  const dropToggleEl = optEl('opt-anomaly-drop-enabled');
  if (dropToggleEl) {
    dropToggleEl.addEventListener('change', async e => {
      setSensitivityDisabled('opt-drop-sensitivity-body', !e.target.checked);
      const s = await Storage.getAnomalySettings();
      s.dropEnabled = e.target.checked;
      await Storage.setAnomalySettings(s);
      chrome.runtime.sendMessage({ type: 'SET_ANOMALY_SETTINGS', settings: s }).catch(()=>{});
    });
  }

  // Spike switch
  const spikeSwEl = optEl('opt-anomaly-spike-enabled');
  if (spikeSwEl) {
    spikeSwEl.addEventListener('change', async e => {
      setSensitivityDisabled('opt-spike-sensitivity-body', !e.target.checked);
      const s = await Storage.getAnomalySettings();
      s.spikeEnabled = e.target.checked;
      await Storage.setAnomalySettings(s);
      chrome.runtime.sendMessage({ type: 'SET_ANOMALY_SETTINGS', settings: s }).catch(()=>{});
    });
  }

  // Tarayıcı dili switch
  const browserLangSw = optEl('opt-use-browser-lang');
  if (browserLangSw) {
    browserLangSw.addEventListener('change', async e => {
      await Storage.setUseBrowserLanguage(e.target.checked);
      if (e.target.checked) {
        // Otomatik moda dönünce kullanıcı tercihini temizle
        await Storage.setUserLanguage(null);
        const lang = await Utils.detectLanguage();
        await Utils.loadLocale(lang);
        applyOptionsI18n();
        setupI18n();
        refreshLanguageDependentUI();
      }
      renderLangSelector();
    });
  }

  // Sensitivity slider'ları
  setupSensitivitySlider('opt-spike-sensitivity-slider', 'spikeSensitivity');
  setupSensitivitySlider('opt-drop-sensitivity-slider', 'dropSensitivity');

  // v2.3.5: Auto-open (tab açma) gecikmesi (slider)
  const autoOpenSlider = optEl('opt-auto-open-delay-slider');
  if (autoOpenSlider) {
    autoOpenSlider.addEventListener('input', () => {
      optEl('opt-auto-open-delay-value').textContent = autoOpenSlider.value;
      optUpdateSliderFill(autoOpenSlider);
    });
    autoOpenSlider.addEventListener('change', () => Storage.setAutoOpenDelay(+autoOpenSlider.value));
  }

  // Cloud Sync listener
  optBind('opt-cloud-sync', async v => {
    await Storage.setCloudSyncEnabled(v);
    syncCollapsibleDesc('opt-cloud-sync', 'cloud-sync-collapsible');
    optRenderSyncIssues();
  });

  // v2.3.7: Manuel "Şimdi Senkronize Et" butonu - açma/kapama switch'inden
  // bağımsız, kullanıcı istediği an tetikleyebilir. pull+push birleştirme yapar.
  const syncNowBtn = document.getElementById('opt-cloud-sync-now');
  const syncNowStatus = document.getElementById('opt-cloud-sync-now-status');
  if (syncNowBtn) {
    syncNowBtn.addEventListener('click', async () => {
      syncNowBtn.disabled = true;
      syncNowStatus.textContent = Utils.i18n('cloudSyncNowRunning') || 'Syncing...';
      const result = await Storage.syncNow();
      optRenderSyncIssues();
      if (result.success) {
        syncNowStatus.textContent = Utils.i18n('cloudSyncNowSuccess') || 'Synced!';
      } else if (result.reason === 'disabled') {
        syncNowStatus.textContent = Utils.i18n('cloudSyncNowDisabled') || 'Enable sync first';
      } else {
        syncNowStatus.textContent = Utils.i18n('cloudSyncNowFail') || 'Sync failed';
      }
      syncNowBtn.disabled = false;
      setTimeout(() => { syncNowStatus.textContent = ''; }, 4000);
    });
  }

  // v2.5.17: Ayarları Dışa/İçe Aktar.
  // v2.5.38: Bu artık popup İÇİNDE yapılmıyor - Firefox, bir extension
  // popup'ı içinde <input type="file"> veya indirme diyaloğu açıldığında
  // popup'ı otomatik kapatıyor (Mozilla Bugzilla #1658694, #1292701).
  // Bunun sonucu: kullanıcı "İçe Aktar"a tıklayıp dosya seçse bile popup
  // zaten kapandığı için 'change' olayı hiç tetiklenmiyor, ayarlar
  // sessizce hiç yüklenmiyordu. Çözüm: bu iki butonu, kendi sekmesinde
  // açılan bağımsız bir sayfaya (html/backup.html, src/backup.js)
  // yönlendiriyoruz - sekmeler bu şekilde kapanmaz.
  const exportBtn = document.getElementById('opt-export-settings');
  const importBtn = document.getElementById('opt-import-settings');
  const importExportStatus = document.getElementById('opt-import-export-status');
  function showImportExportStatus(text, isError) {
    if (!importExportStatus) return;
    importExportStatus.textContent = text;
    importExportStatus.style.color = isError ? 'var(--red, #e05252)' : 'var(--accent)';
    setTimeout(() => { importExportStatus.textContent = ''; }, 5000);
  }
  function openBackupPage() {
    // v2.5.41: Sekme (tabs.create) YERİNE, tarayıcı çerçevesi (adres çubuğu,
    // sekme şeridi) OLMAYAN bağımsız bir PENCERE açıyoruz. Firefox'un
    // popup'ı kapatma davranışı (bkz. üstteki not) SADECE browserAction
    // popup'ına özgü - chrome.windows.create ile açılan bir pencere bu
    // sorunu YAŞAMAZ, VE kullanıcıya "yeni bir web sekmesine gittim" hissi
    // vermez, eklentinin kendi küçük bir penceresi gibi görünür.
    chrome.windows.create({
      url: chrome.runtime.getURL('html/backup.html'),
      type: 'popup',
      width: 480,
      height: 620,
    });
  }
  exportBtn?.addEventListener('click', openBackupPage);
  importBtn?.addEventListener('click', openBackupPage);

  // v2.5.19: "Son Değişikliği Geri Al" - import ya da reset öncesindeki
  // duruma tek tıkla döner. Kullanıldıktan sonra yedek temizlenir (tek seferlik).
  document.getElementById('opt-restore-snapshot')?.addEventListener('click', async () => {
    const result = await restorePreChangeSnapshot();
    if (result.ok) {
      showImportExportStatus(Utils.i18n('restoreSnapshotSuccess') || 'Restored! Reloading...', false);
      setTimeout(() => location.reload(), 1200);
    } else {
      showImportExportStatus(Utils.i18n('restoreSnapshotFail') || 'Nothing to restore', true);
    }
  });

  // v2.5.19: Varsayılanlara Sıfırla - mevcut yıkıcı-onay desenini (import-confirm)
  // aynen tekrar kullanıyor, ayrı bir modal ile.
  document.getElementById('opt-reset-defaults')?.addEventListener('click', () => {
    document.getElementById('reset-confirm-modal').style.display = 'flex';
  });
  document.getElementById('reset-confirm-cancel')?.addEventListener('click', () => {
    document.getElementById('reset-confirm-modal').style.display = 'none';
  });
  document.getElementById('reset-confirm-modal')?.querySelector('.confirm-modal-backdrop')?.addEventListener('click', () => {
    document.getElementById('reset-confirm-modal').style.display = 'none';
  });
  document.getElementById('reset-confirm-accept')?.addEventListener('click', async () => {
    document.getElementById('reset-confirm-modal').style.display = 'none';
    await resetSettingsToDefaults();
    showImportExportStatus(Utils.i18n('resetDefaultsSuccess') || 'Reset! Reloading...', false);
    setTimeout(() => location.reload(), 1200);
  });

  // Ad Block (v2.3.18, DENEYSEL) - sadece storage'a yazıyoruz, DNR ruleset
  // toggle'ı background.js'teki storage.onChanged dinleyicisinde yapılıyor.
  // content.js/adblock-worker-hook.js tarafı da aynı dinleyiciyle canlı güncellenir.
  // v2.4.8: AÇARKEN onay modalı gösteriliyor (Mo'Kick'in "consent" ekranından
  // esinlenildi) - KAPATIRKEN onay istenmiyor, anında uygulanıyor.
  setupAdBlockToggle();

  // Channel Thumbnails (v2.3.26, DENEYSEL) - açılınca/kapanınca listeyi
  // hemen yeniden çiz, kullanıcı popup'ı kapatıp açmak zorunda kalmasın.
  optBind('opt-channel-thumbnails', async v => {
    await Storage.set(StorageKeys.CHANNEL_THUMBNAILS_ENABLED, v);
    await loadChannels();
    syncCollapsibleDesc('opt-channel-thumbnails', 'thumbnails-desc');
  });

  // Chat Integration master switch
  optBind('opt-chat-integration', async v => {
    await Storage.setChatIntegrationEnabled(v);
    document.getElementById('chat-btn').style.display = v ? '' : 'none';
    optUpdateChatNotifPresence(v); // v2.5.96
    syncCollapsibleDesc('opt-chat-integration', 'chat-integration-desc');
    if (!v && document.querySelector('.tab-button[data-tab="chat-panel"].active')) {
      // If chat tab was active, switch back to following
      document.getElementById('following-btn').click();
    }
  });

  // Chat sub-settings
  setupChatHandlers();
  setupChatNotifJump(); // v2.5.96

  // v2.5.95: kart yoğunluğu
  document.querySelectorAll('.opt-density-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const d = btn.dataset.density === 'compact' ? 'compact' : 'comfortable';
      await Storage.setCardDensity(d);
      document.documentElement.setAttribute('data-density', d);
      document.querySelectorAll('.opt-density-btn').forEach(b => b.classList.toggle('active', b === btn));
      markSettingsChangedForRating();
    });
  });

  // Theme buttons
  document.querySelectorAll('.opt-theme-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const theme = btn.dataset.theme;
      await Storage.setTheme(theme);
      // v2.6.0: tema değişimi yumuşak geçişle (tarayıcı destekliyorsa)
      const swap = () => document.documentElement.setAttribute('data-theme', resolveTheme(theme));
      if (document.startViewTransition && !KAMotion.reduced()) document.startViewTransition(swap); else swap();
      document.querySelectorAll('.opt-theme-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  const volSlider = optEl('opt-volume-slider');
  volSlider.addEventListener('input', () => {
    optEl('opt-volume-value').textContent = volSlider.value;
    optUpdateSliderFill(volSlider);
  });
  volSlider.addEventListener('change', () => Storage.setSoundVolume(+volSlider.value));

  const intSlider = optEl('opt-interval-slider');
  intSlider.addEventListener('input', () => {
    optEl('opt-interval-value').textContent = intSlider.value;
    optUpdateSliderFill(intSlider);
  });
  intSlider.addEventListener('change', () => Storage.setCheckInterval(+intSlider.value));

  optEl('opt-test-sound').addEventListener('click', async () => {
    await popupPlaySound('NEW_LIVE_MAIN');
  });

  // v2.5.63: kanal olayı sesi
  optEl('opt-event-sound')?.addEventListener('change', async e => {
    await Storage.setEventSound(e.target.value);
    optUpdateEventSoundRow();
    if (e.target.value !== 'silent' && e.target.value !== 'windows') optPlayEventSoundTest();
  });
  const evSlider = optEl('opt-event-volume-slider');
  evSlider?.addEventListener('input', () => {
    optEl('opt-event-volume-value').textContent = evSlider.value;
    optUpdateSliderFill(evSlider);
  });
  evSlider?.addEventListener('change', async () => {
    await Storage.setEventSoundVolume(+evSlider.value);
    optPlayEventSoundTest();
  });
  optEl('opt-event-sound-test')?.addEventListener('click', optPlayEventSoundTest);
  // v2.5.99: olay türüne göre ses
  document.querySelectorAll('.opt-evtype-select').forEach(sel => {
    sel.addEventListener('change', async () => { await Storage.setEventSoundForType(sel.dataset.evtype, sel.value); optUpdateEvTypeSummary(); });
  });
  document.querySelectorAll('.opt-evtype-test').forEach(btn => {
    btn.setAttribute('aria-label', Utils.i18n('testSoundVolume') || 'Test');
    btn.addEventListener('click', () => {
      const v = document.querySelector(`.opt-evtype-select[data-evtype="${btn.dataset.evtype}"]`)?.value;
      const sound = v && v !== 'default' ? v : optEl('opt-event-sound')?.value;
      if (!sound || sound === 'silent') return;
      chrome.runtime.sendMessage({ type: 'PLAY_EVENT_SOUND_TEST', sound, volume: +optEl('opt-event-volume-slider').value }).catch(() => {});
    });
  });
  optEl('opt-evtype')?.addEventListener('toggle', () => { try { refreshAllOptGroupHeights(); } catch (e) {} });
  optEl('opt-event-winsound-test')?.addEventListener('click', optPlayEventSoundTest);

  optSetupSound('main');
  optSetupSound('sub');

  // Groups management
  optEl('opt-group-add-btn').addEventListener('click', async () => {
    const input = optEl('opt-group-input');
    const name = input.value.trim();
    if (!name) return;
    await Storage.addChannelGroup(name);
    input.value = '';
    await optRenderGroups();
    await buildGroupFilterBar();
  });
  optEl('opt-group-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') optEl('opt-group-add-btn').click();
  });
  optRenderGroups();
}

async function optRenderGroups() {
  const list = document.getElementById('opt-groups-list');
  if (!list) return;
  const groups = await Storage.getChannelGroups();
  list.innerHTML = '';
  for (const g of groups) {
    const tag = document.createElement('span');
    tag.className = 'opt-group-tag';
    tag.innerHTML = `${esc(g)}<button class="remove-group" title="${esc(Utils.i18n('msRemove') || 'Remove')}">&times;</button>`;
    tag.querySelector('.remove-group').addEventListener('click', async () => {
      const oldGroups = await Storage.getChannelGroups(); // v2.6.0: geri alınabilsin
      const oldMap = await Storage.getChannelGroupMap();
      await Storage.removeChannelGroup(g);
      await optRenderGroups();
      await buildGroupFilterBar();
      kaToast(Utils.i18n('toastGroupRemoved', [g]) || ('Group "' + g + '" deleted'), async () => {
        await Storage.setChannelGroups(oldGroups);
        await Storage.set(StorageKeys.CHANNEL_GROUP_MAP, oldMap);
        await optRenderGroups();
        await buildGroupFilterBar();
        await renderFollowing();
      });
    });
    list.appendChild(tag);
  }
}

function optBind(id, fn) {
  optEl(id).addEventListener('change', e => fn(e.target.checked));
}

function optSetupSound(type) {
  const file = optEl(`opt-${type}-sound-file`);
  const test = optEl(`opt-${type}-sound-test`);
  const clear = optEl(`opt-${type}-sound-clear`);

  file.addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      optSetSoundStatus(type, Utils.i18n('customSoundStatusErrorTooLarge', [(f.size / 1048576).toFixed(1)]));
      return;
    }
    try {
      const url = await optToDataUrl(f);
      await Storage.setCustomSoundFile(type, f.name, url);
      await optUpdateSoundStatus(type);
    } catch { optSetSoundStatus(type, Utils.i18n('customSoundStatusErrorSave')); }
  });

  test.addEventListener('click', async () => {
    await popupPlaySound(type === 'main' ? 'NEW_LIVE_MAIN' : 'NEW_LIVE_SUB');
  });

  clear.addEventListener('click', async () => {
    await Storage.clearCustomSoundFile(type);
    file.value = '';
    await optUpdateSoundStatus(type);
  });
}

// Popup context'inde ses çal - Chrome ve Firefox uyumlu
// Chrome'da background offscreen'e ilet, Firefox'ta doğrudan Audio() kullan
async function popupPlaySound(soundType) {
  try {
    const soundMode = await Storage.getSoundMode();
    if (soundMode === 'windows') {
      // Windows sesi - background'a bırak
      chrome.runtime.sendMessage({ type: 'PLAY_TEST_SOUND', soundType });
      return;
    }
    const volume = (await Storage.getSoundVolume()) / 100;
    const key = soundType === 'NEW_LIVE_MAIN' ? 'main' : 'sub';
    const customFile = await Storage.getCustomSoundFile(key);

    if (chrome.offscreen) {
      // Chrome: offscreen üzerinden çal
      chrome.runtime.sendMessage({ type: 'PLAY_TEST_SOUND', soundType });
    } else {
      // Firefox: popup context'inde doğrudan Audio() - çalışır
      const SoundPaths = {
        NEW_LIVE_MAIN: chrome.runtime.getURL('sounds/new_live_main.mp3'),
        NEW_LIVE_SUB:  chrome.runtime.getURL('sounds/new_live_sub.mp3'),
      };
      const src = customFile?.dataUrl || SoundPaths[soundType] || SoundPaths.NEW_LIVE_MAIN;
      const audio = new Audio(src);
      audio.volume = volume;
      await audio.play();
    }
  } catch (e) {
    console.warn('[KickAlert] popupPlaySound error:', e.message);
  }
}

// v2.5.66: Bulut senkronu - 8 KB sınırını aşan ayarlar için uyarı
const SYNC_ISSUE_NAMES = {
  channelAlertPrefs: 'chAlertButtonTooltip', channelGroups: 'groupsTitle', channelGroupMap: 'groupsTitle',
  favoriteChannels: 'syncNameFavorites', autoOpenChannels: 'syncNameAutoOpen', channelSoundMode: 'syncNameSoundModes',
  chatSettings: 'syncNameChat',
};
async function optRenderSyncIssues() {
  const box = optEl('opt-cloud-sync-issue');
  if (!box) return;
  const on = await Storage.getCloudSyncEnabled();
  const issues = on ? await Storage.getSyncIssues() : {};
  const keys = Object.keys(issues);
  if (!keys.length) { box.style.display = 'none'; box.textContent = ''; return; }
  const names = [...new Set(keys.map(k => (SYNC_ISSUE_NAMES[k] && Utils.i18n(SYNC_ISSUE_NAMES[k])) || k))].join(', ');
  box.textContent = Utils.i18n('cloudSyncIssue', [names]) || `Too large to sync (over 8 KB): ${names}. Kept on this device but not sent to your other devices.`;
  box.style.display = '';
}

// v2.5.99: en az bir türe özel ses seçiliyse bölüm açık başlasın
function optUpdateEvTypeSummary() {
  const d = optEl('opt-evtype');
  if (!d) return;
  // v2.6.3: ödül satırının varsayılanı kendi sesi (reward_coins), 'default' değil
  const custom = [...document.querySelectorAll('.opt-evtype-select')].some(s => s.value !== (s.dataset.evtype === 'reward' ? 'reward_coins' : 'default'));
  d.classList.toggle('has-custom', custom);
  if (custom && !d._kaOpened) { d.open = true; d._kaOpened = true; }
}

// v2.5.63: olay sesi satırı - "Sessiz" seçiliyken seviye/test pasif
function optUpdateEventSoundRow() {
  const v = optEl('opt-event-sound')?.value;
  // v2.5.64: Windows sesi seçiliyse seviye satırı yerine açıklama + test
  const vol = optEl('opt-event-volume-row');
  if (vol) { vol.style.display = v === 'windows' ? 'none' : ''; vol.classList.toggle('is-disabled', v === 'silent'); }
  const win = optEl('opt-event-winsound-row');
  if (win) win.style.display = v === 'windows' ? '' : 'none';
}
function optPlayEventSoundTest() {
  const sound = optEl('opt-event-sound')?.value;
  if (!sound || sound === 'silent') return;
  chrome.runtime.sendMessage({ type: 'PLAY_EVENT_SOUND_TEST', sound, volume: +optEl('opt-event-volume-slider').value }).catch(() => {});
}

async function optUpdateSoundStatus(type) {
  const data = await Storage.getCustomSoundFile(type);
  optSetSoundStatus(type, data?.fileName || Utils.i18n('customSoundStatusUnset'));
}

function optSetSoundStatus(type, text) { optEl(`opt-${type}-sound-status`).textContent = text; }

function optUpdateSliderFill(slider) {
  const min = parseFloat(slider.min) || 0;
  const max = parseFloat(slider.max) || 100;
  const val = parseFloat(slider.value) || 0;
  const pct = ((val - min) / (max - min)) * 100;
  slider.style.background = `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--border-strong) ${pct}%, var(--border-strong) 100%)`;
}

function optToDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function optEl(id) { return document.getElementById(id); }

// Segment buton yardımcıları
function setSegActive(groupId, val) {
  const group = optEl(groupId);
  if (!group) return;
  group.querySelectorAll('.anomaly-seg-btn').forEach(btn => {
    btn.classList.toggle('active', +btn.dataset.val === +val);
  });
}

// v2.5.48: "Warn"/"Alert" her dilde İngilizce kalıyordu; çeviriler
// (anomalyWarnLabel / anomalyAlertLabel) zaten vardı. Eşik değerleri aynı.
const SPIKE_LABELS = { min: ['+25%', '+75%'], avg: ['+50%', '+150%'], max: ['+75%', '+250%'] };
const DROP_LABELS = { min: ['-10%', '-20%'], avg: ['-20%', '-35%'], max: ['-30%', '-50%'] };
function formatSensitivityLabel(pair) {
  if (!pair) return '';
  const warn = Utils.i18n('anomalyWarnLabel') || 'Warn';
  const alert = Utils.i18n('anomalyAlertLabel') || 'Alert';
  return `${warn} ${pair[0]} · ${alert} ${pair[1]}`;
}

function setSensitivityDisabled(bodyId, disabled) {
  const el = optEl(bodyId);
  if (el) el.classList.toggle('disabled', disabled);
}

function updateSensitivityFill(slider, labels) {
  if (!slider) return;
  // min=0 max=2 step=1 - sabit 3 pozisyon, fill hesabı doğrudan
  const pct = (+slider.value / 2) * 100;
  slider.style.background = `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--border-strong) ${pct}%, var(--border-strong) 100%)`;
  const valEl = optEl(slider.id.replace('-slider', '-val'));
  if (valEl && labels) {
    const key = ['min','avg','max'][+slider.value];
    valEl.textContent = formatSensitivityLabel(labels[key]);
  }
}

function setupSensitivitySlider(sliderId, storageKey) {
  const slider = optEl(sliderId);
  if (!slider) return;
  const labels = sliderId.includes('spike') ? SPIKE_LABELS : DROP_LABELS;
  slider.addEventListener('input', () => updateSensitivityFill(slider, labels));
  slider.addEventListener('change', async () => {
    const val = ['min', 'avg', 'max'][+slider.value];
    const s = await Storage.getAnomalySettings();
    s[storageKey] = val;
    await Storage.setAnomalySettings(s);
    chrome.runtime.sendMessage({ type: 'SET_ANOMALY_SETTINGS', settings: s }).catch(()=>{});
  });
}

function setupSensitivityGroup(groupId, storageKey) {}
function setupSegGroup(groupId, storageKey) {}

// Viewer anomaly - background'a sorar
async function getViewerAnomaly(slug, viewerCount, startedAt) {
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'GET_VIEWER_ANOMALY',
      slug,
      viewerCount,
      startedAt: startedAt || null,
    });
    return res?.anomaly || null;
  } catch { return null; }
}

// Viewer drop - background'a sorar
async function getViewerDrop(slug, viewerCount, startedAt) {
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'GET_VIEWER_DROP',
      slug,
      viewerCount,
      startedAt: startedAt || null,
    });
    return res?.drop || null;
  } catch { return null; }
}

function optUpdateAnomalyVisibility(enabled) {
  const body = document.getElementById('opt-anomaly-body');
  if (body) body.classList.toggle('disabled', !enabled);
}

function optUpdateAnomalyForCardMode() {
  // Compact mod kaldırıldı - anomaly section her zaman aktif
  const section = document.getElementById('opt-anomaly-section');
  if (section) section.classList.remove('disabled');
}

// Sparkline - smooth curve + son nokta, yukarı=yeşil aşağı=kırmızı
async function buildSparkline(slug) {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_VIEWER_HISTORY', slug });
    const entries = res?.history?.current;
    if (!entries || entries.length < 2) return '';

    const vals = entries.map(e => e.v);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    if (max === min) return '';

    const W = 32, H = 10;

    // Trend yönü: ilk yarı ort vs ikinci yarı ort
    const mid = Math.floor(vals.length / 2);
    const firstHalfAvg = vals.slice(0, mid).reduce((s, v) => s + v, 0) / mid;
    const secondHalfAvg = vals.slice(mid).reduce((s, v) => s + v, 0) / (vals.length - mid);
    const color = secondHalfAvg >= firstHalfAvg ? '#53FC18' : '#E24B4A';

    // %5'ten az değişimde yapay dalga önle - görsel aralığı genişlet
    const changeRatio = (max - min) / (max || 1);
    const pad = changeRatio < 0.05 ? (max - min) * 2 : 0;
    const visMin = min - pad;
    const visMax = max + pad;
    const range = visMax - visMin || 1;

    const pts = vals.map((v, i) => ({
      x: (i / (vals.length - 1)) * (W - 6) + 2,
      y: H - 2 - ((v - visMin) / range) * (H - 5),
    }));

    // Bezier path
    let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const cp1x = (pts[i-1].x + pts[i].x) / 2;
      const cp2x = cp1x;
      d += ` C${cp1x.toFixed(1)},${pts[i-1].y.toFixed(1)} ${cp2x.toFixed(1)},${pts[i].y.toFixed(1)} ${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)}`;
    }

    const last = pts[pts.length - 1];

    return `<svg class="sparkline" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <path d="${d}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>
      <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.5" fill="${color}"/>
    </svg>`;
  } catch { return ''; }
}


// ─── Viewer History Modal ───

async function showViewerHistoryModal(ch) {
  const modal = document.getElementById('viewer-history-modal');
  const title = document.getElementById('vh-modal-title');
  const svg = document.getElementById('vh-chart-svg');
  const labels = document.getElementById('vh-chart-labels');
  const noData = document.getElementById('vh-no-data');
  const closeBtn = document.getElementById('vh-modal-close');
  const backdrop = modal.querySelector('.vh-modal-backdrop');

  if (!modal) return;

  title.textContent = ch.userUsername + ' - ' + (Utils.i18n('viewerTrendTitle') || 'Viewer Trend');

  // Navigasyon - canlı kanallar arasında geçiş
  const liveChannels = allChannels.filter(c => c.isLive);
  const currentIdx = liveChannels.findIndex(c => c.channelSlug === ch.channelSlug);

  let prevBtn = document.getElementById('vh-prev-btn');
  let nextBtn = document.getElementById('vh-next-btn');
  const header = modal.querySelector('.vh-modal-header');

  if (!prevBtn) {
    prevBtn = document.createElement('button');
    prevBtn.id = 'vh-prev-btn';
    prevBtn.className = 'vh-close-btn';
    prevBtn.innerHTML = '<span class="material-icons">chevron_left</span>';
    nextBtn = document.createElement('button');
    nextBtn.id = 'vh-next-btn';
    nextBtn.className = 'vh-close-btn';
    nextBtn.innerHTML = '<span class="material-icons">chevron_right</span>';
    header.insertBefore(prevBtn, header.firstChild);
    header.appendChild(nextBtn);
  }

  prevBtn.style.visibility = currentIdx > 0 ? 'visible' : 'hidden';
  nextBtn.style.visibility = currentIdx < liveChannels.length - 1 ? 'visible' : 'hidden';
  prevBtn.onclick = () => showViewerHistoryModal(liveChannels[currentIdx - 1]);
  nextBtn.onclick = () => showViewerHistoryModal(liveChannels[currentIdx + 1]);
  svg.innerHTML = '';
  labels.innerHTML = '';
  noData.style.display = 'none';
  // v2.3.7: Eski metrik kutularını temizle (başka kanala geçince / veri yoksa)
  const oldMetrics = modal.querySelector('.vh-metrics');
  if (oldMetrics) oldMetrics.remove();
  const oldMinMax2 = modal.querySelector('.vh-minmax-row');
  if (oldMinMax2) oldMinMax2.remove();
  // v2.3.3: Rozet dönüşüm timer'ını durdur (yeniden çizimde yeniden kurulur)
  const titleForClear = document.getElementById('vh-modal-title');
  if (titleForClear && titleForClear._vhBadgeTimer) {
    clearInterval(titleForClear._vhBadgeTimer);
    titleForClear._vhBadgeTimer = null;
  }
  modal.style.display = 'flex';

  // Veri çek
  const res = await chrome.runtime.sendMessage({ type: 'GET_VIEWER_HISTORY', slug: ch.channelSlug });
  const entries = res?.history?.current || [];

  if (entries.length < 2) {
    noData.style.display = 'block';
  } else {
    drawViewerChart(svg, labels, entries, ch);
  }

  // Kapat
  const close = () => {
    modal.style.display = 'none';
    document.removeEventListener('keydown', escHandler);
    // v2.3.3: Rozet dönüşüm timer'ını durdur (modal kapalıyken boşa dönmesin)
    const t = document.getElementById('vh-modal-title');
    if (t && t._vhBadgeTimer) { clearInterval(t._vhBadgeTimer); t._vhBadgeTimer = null; }
  };
  const escHandler = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', escHandler);
  closeBtn.onclick = close;
  backdrop.onclick = close;
}

// v2.3.3: Bir yüzde değerini eklentinin RESMİ spike/drop renk standardına çevirir.
// Hem genel trend hem "son 6 interval" ivmesi bu helper'ı kullanır (tek kaynak).
// Döndürür: { level, color } - level CSS class eki, color SVG çizgi rengi.
// v2.3.3: Bir yüzde değerini KART SPARKLINE standardına çevirir (birebir aynı):
//   yukarı → #53FC18 (Kick yeşili), aşağı → #E24B4A (kırmızı),
//   neredeyse sabit (<%3) → #8a8a8a (gri).
// Hem genel trend hem "şu an" ivmesi bu helper'ı kullanır (tek kaynak).
function _trendStyle(pct) {
  const FLAT = 3;
  if (pct >= FLAT)  return { level: 'up',   color: '#53FC18' };
  if (pct <= -FLAT) return { level: 'down', color: '#E24B4A' };
  return { level: 'flat', color: '#8a8a8a' };
}

function drawViewerChart(svg, labels, entries, ch) {
  const W = 400, H = 120, padX = 8, padY = 10;
  const vals = entries.map(e => e.v);
  const times = entries.map(e => e.t);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const range = maxV - minV || 1;

  // Trend rengi - _trendStyle helper'ı (3 katman: standart / soluk / gri)
  const mid = Math.floor(vals.length / 2);
  const firstAvg = vals.slice(0, mid).reduce((s, v) => s + v, 0) / mid;
  const secondAvg = vals.slice(mid).reduce((s, v) => s + v, 0) / (vals.length - mid);
  const _trendPct = firstAvg > 0 ? Math.round(((secondAvg - firstAvg) / firstAvg) * 100) : 0;
  const _genStyle = _trendStyle(_trendPct);
  const color = _genStyle.color;
  const trendLevel = _genStyle.level;

  // Nokta koordinatları
  const pts = vals.map((v, i) => ({
    x: padX + (i / (vals.length - 1)) * (W - padX * 2),
    y: padY + (1 - (v - minV) / range) * (H - padY * 2),
  }));

  // Fill path
  let fillD = `M${pts[0].x},${H - padY}`;
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) fillD += ` L${pts[0].x},${pts[0].y}`;
    else {
      const cp1x = (pts[i-1].x + pts[i].x) / 2;
      fillD += ` C${cp1x},${pts[i-1].y} ${cp1x},${pts[i].y} ${pts[i].x},${pts[i].y}`;
    }
  }
  fillD += ` L${pts[pts.length-1].x},${H - padY} Z`;

  // Line path
  let lineD = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const cp1x = (pts[i-1].x + pts[i].x) / 2;
    lineD += ` C${cp1x},${pts[i-1].y} ${cp1x},${pts[i].y} ${pts[i].x},${pts[i].y}`;
  }

  // Tüm dots
  const dotsHtml = pts.map((pt, i) =>
    i === pts.length - 1
      ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5" fill="${color}"/>`
      : `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3" fill="${color}" opacity="0.8"/>`
  ).join('');

  // SVG - min/max label'ları dışarıda, chart temiz
  svg.innerHTML = `
    <defs>
      <linearGradient id="vh-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <path d="${fillD}" fill="url(#vh-grad)"/>
    <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
    ${dotsHtml}`;

  // ── v2.3.7 (B): Metrikleri hesapla - hepsi mevcut entries verisinden ──
  const chartWrap = svg.closest('.vh-chart-wrap');
  // Yayın (tüm izleme) ortalaması
  const avgAll = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
  // Son 6 interval ortalaması (yaklaşık son 3 dk - 30sn aralıkla)
  const lastN = vals.slice(-6);
  const avgRecent = Math.round(lastN.reduce((s, v) => s + v, 0) / lastN.length);
  const maxIdx = vals.indexOf(maxV);                      // zirve hangi entry
  // İzlenen süre (ilk-son entry arası - yayın başı değil, izleme süresi)
  const watchedMs = times[times.length - 1] - times[0];
  const watchedMin = Math.max(1, Math.round(watchedMs / 60000));
  // v2.5.46: was hard-coded Turkish ("1s 20dk") in every language; now uses the
  // same "1h 20m" format as the stream duration on the channel cards.
  const durLabel = watchedMin >= 60
    ? `${Math.floor(watchedMin / 60)}h ${watchedMin % 60}m`
    : `${watchedMin}m`;

  const fmt = (t) => {
    const d = new Date(t);
    return d.getHours().toString().padStart(2,'0') + ':' + d.getMinutes().toString().padStart(2,'0');
  };

  // ── Son 6 interval ivmesi (anlık momentum - son ~3 dk) ──
  // Son 6 intervalin ilk değeri vs son değeri arası yüzde değişim.
  let recentPct = 0;
  if (lastN.length >= 2) {
    const rFirst = lastN[0], rLast = lastN[lastN.length - 1];
    recentPct = rFirst > 0 ? Math.round(((rLast - rFirst) / rFirst) * 100) : 0;
  }
  const _recentStyle = _trendStyle(recentPct);

  // Rozet metni üreten yardımcı (etiket + yön oku + yüzde + renk class)
  const buildBadgeData = (label, pct, style) => {
    const absT = Math.abs(pct);
    if (style.level === 'flat') {
      return { cls: 'vh-trend-flat', text: `${label} → ${Utils.i18n('trendStable') || 'sabit'}` };
    }
    const isUp = style.level === 'up';
    return { cls: `vh-trend-${style.level}`, text: `${label} ${isUp ? '↑' : '↓'} ${absT}%` };
  };

  // ── Başlığa DÖNÜŞÜMLÜ trend rozeti: Genel ↔ Son 6 (her 3.5sn'de geçiş) ──
  const titleEl = document.getElementById('vh-modal-title');
  if (titleEl) {
    const oldBadge = titleEl.querySelector('.vh-trend-badge');
    if (oldBadge) oldBadge.remove();
    // Önceki interval'ı temizle (başka kanala geçilince çift dönüş olmasın)
    if (titleEl._vhBadgeTimer) { clearInterval(titleEl._vhBadgeTimer); titleEl._vhBadgeTimer = null; }

    const badge = document.createElement('span');
    badge.className = 'vh-trend-badge';
    titleEl.appendChild(badge);

    const states = [
      buildBadgeData(Utils.i18n('vhTrendGeneral') || 'Genel', _trendPct, _genStyle),
      buildBadgeData(Utils.i18n('vhTrendRecent') || 'Şu an', recentPct, _recentStyle),
    ];
    let idx = 0;
    const apply = () => {
      const st = states[idx];
      badge.className = `vh-trend-badge ${st.cls} vh-badge-fade`;
      badge.textContent = st.text;
      // fade efektini yeniden tetikle
      void badge.offsetWidth;
      badge.classList.add('vh-badge-show');
    };
    apply();
    // İki durum farklıysa dönüşümü başlat (aynıysa sabit kalsın)
    if (states[0].text !== states[1].text) {
      titleEl._vhBadgeTimer = setInterval(() => {
        idx = (idx + 1) % states.length;
        badge.classList.remove('vh-badge-show');
        setTimeout(apply, 180); // kısa fade-out → fade-in
      }, 3500);
    }
  }

  // ── min/max row'u kaldır (artık metrik kutularında) ──
  const oldMinMax = chartWrap.parentElement.querySelector('.vh-minmax-row');
  if (oldMinMax) oldMinMax.remove();

  // ── 4 metrik kutusu: Zirve / Dip / Yayın ort. / Son 6 ort. ──
  let metricsRow = chartWrap.parentElement.querySelector('.vh-metrics');
  if (!metricsRow) {
    metricsRow = document.createElement('div');
    metricsRow.className = 'vh-metrics';
    chartWrap.parentElement.appendChild(metricsRow);
  }
  const L = {
    peak: Utils.i18n('vhPeak') || 'Zirve',
    low:  Utils.i18n('vhLow')  || 'Dip',
    avgAll: Utils.i18n('vhAvgAll') || 'Yayın ort.',
    avgRecent: Utils.i18n('vhAvgRecent') || 'Son 6 ort.',
  };
  metricsRow.innerHTML =
    `<div class="vh-metric"><div class="vh-m-label">${L.peak}</div><div class="vh-m-value vh-m-peak">${Utils.formatViewers(maxV)}</div></div>` +
    `<div class="vh-metric"><div class="vh-m-label">${L.low}</div><div class="vh-m-value vh-m-low">${Utils.formatViewers(minV)}</div></div>` +
    `<div class="vh-metric"><div class="vh-m-label">${L.avgAll}</div><div class="vh-m-value">${Utils.formatViewers(avgAll)}</div></div>` +
    `<div class="vh-metric"><div class="vh-m-label">${L.avgRecent}</div><div class="vh-m-value">${Utils.formatViewers(avgRecent)}</div></div>`;

  // ── X ekseni - başlangıç (+izleme süresi) · zirve zamanı · şu an ──
  labels.innerHTML =
    `<span>${fmt(times[0])} <span class="vh-peak-time">(${durLabel})</span></span>` +
    `<span class="vh-peak-time">${Utils.i18n('vhPeakAt') || 'zirve'}: ${fmt(times[maxIdx])}</span>` +
    `<span>${fmt(times[times.length-1])}</span>`;
}

// ─── Chat Settings ───

/**
 * Sync data-enabled attribute for all collapsible chat sections
 * based on their data-flag value in settings.
 * Must run on load AND whenever any flag checkbox changes.
 */
function syncChatSectionStates(s) {
  document.querySelectorAll('#chat-panel .chat-section[data-collapsible="true"]').forEach(section => {
    const flag = section.dataset.flag;
    if (!flag) return;
    const on = !!s[flag];
    section.setAttribute('data-enabled', on ? 'true' : 'false');
  });
}

// v2.5.29: Ana ses toggle'ı kapalıyken, alt seçenek (akıllı mod) kapsayıcısını
// pasifleştir - optUpdateDndVisibility() ile BİREBİR AYNI desen
// (.opt-dnd-body.disabled), tüm Options sayfası tutarlı olsun diye.
// v2.5.96: Chat entegrasyonu kapalıyken Bildirimler grubundaki "Chat
// bildirimleri" bölümü hiç gösterilmez (önceden pasif görünüyordu). Açılınca
// bölüm yerinde belirir; Chat entegrasyonu anahtarının altına da oraya götüren
// bir bağlantı çıkar (Bildirimler grubu yukarıda kaldığı için).
function optUpdateChatNotifPresence(enabled) {
  const outer = document.getElementById('opt-chat-notif-outer');
  if (outer) outer.style.display = enabled ? '' : 'none';
  const jump = document.getElementById('chat-notif-jump-row');
  if (jump) jump.style.display = enabled ? '' : 'none';
  try { refreshAllOptGroupHeights(); } catch (e) {}
}
function setupChatNotifJump() {
  const btn = document.getElementById('chat-notif-jump');
  if (!btn || btn._ka) return;
  btn._ka = true;
  btn.addEventListener('click', () => {
    const g = document.getElementById('opt-group-notifications');
    const wasCollapsed = !!(g && g.classList.contains('collapsed'));
    if (wasCollapsed) g.querySelector('.opt-group-header')?.click();
    const sec = document.getElementById('opt-chat-notif-sound-section');
    if (!sec) return;
    // Grup açılırken yükseklik animasyonu bitsin, sonra kaydır
    setTimeout(() => {
      sec.scrollIntoView({ behavior: 'auto', block: 'center' });
      sec.classList.remove('opt-flash'); void sec.offsetWidth; sec.classList.add('opt-flash');
    }, wasCollapsed ? 400 : 30);
  });
}

function optUpdateChatNotifSoundBodyVisibility() {
  const on = optEl('opt-chat-mention-sound-enabled')?.checked;
  const body = optEl('opt-chat-notif-sound-body');
  if (body) body.classList.toggle('disabled', !on);
}

// v2.5.29: Chat sekmesinde Tag/Yayıncı Mesajı bildirimlerinden EN AZ BİRİ
// açık değilse, TÜM bölümü (ana toggle dahil) .fully-disabled ile pasifleştir.
function updateChatNotifSoundSectionState(chatSettings) {
  const section = document.getElementById('opt-chat-notif-sound-section');
  const disabledNote = document.getElementById('opt-chat-notif-sound-disabled-note');
  if (!section) return;
  const anyEnabled = !!(chatSettings?.tagEnabled || chatSettings?.broadcasterNotif || chatSettings?.radarEnabled);
  section.classList.toggle('fully-disabled', !anyEnabled);
  if (disabledNote) disabledNote.style.display = anyEnabled ? 'none' : 'inline';
}

async function loadChatSettings() {
  const s = await Storage.getChatSettings();

  const set = (id, prop, val) => { const el = document.getElementById(id); if (el) el[prop] = val; };

  // Filter mode
  set('chat-filter-blur', 'checked', !!s.filterBlur);
  // Radio buttons: sync with filterBlur value
  const modeHide = document.getElementById('chat-mode-hide');
  const modeBlur = document.getElementById('chat-mode-blur');
  if (modeHide && modeBlur) {
    modeHide.checked = !s.filterBlur;
    modeBlur.checked = !!s.filterBlur;
  }

  // Section enable switches (9 total)
  set('chat-bot-filter', 'checked', !!s.botFilter);
  set('chat-emoji-filter', 'checked', !!s.emojiFilter);
  set('chat-repeat-filter', 'checked', !!s.repeatFilter);
  set('chat-word-enabled', 'checked', !!s.wordFilterEnabled);
  set('chat-user-enabled', 'checked', !!s.userFilterEnabled);
  set('chat-keyword-enabled', 'checked', !!s.keywordEnabled);
  set('chat-fav-enabled', 'checked', !!s.favEnabled);
  set('chat-tag-enabled', 'checked', !!s.tagEnabled);
  set('chat-broadcaster-notif', 'checked', !!s.broadcasterNotif);
  set('chat-radar-enabled', 'checked', !!s.radarEnabled);
  // v2.5.28: Ses ayarları artık Ayarlar > Bildirimler ve İzleme'de
  // ("Chat Bildirim Sesi" bölümü) - render'ı orada, loadOptionsSettings'te.

  // Text input
  set('chat-tag-username', 'value', s.tagUsername || '');

  // Chip lists
  renderChips('chat-bot-chips', s.botList || [], 'botList');
  renderChips('chat-word-chips', s.wordList || [], 'wordList');
  renderChips('chat-user-chips', s.userList || [], 'userList');
  renderChips('chat-keyword-chips', s.keywordList || [], 'keywordList');
  renderChips('chat-fav-chips', s.favList || [], 'favList');
  renderChips('chat-radar-ch-chips', s.radarChannels || [], 'radarChannels');
  renderChips('chat-radar-word-chips', s.radarWords || [], 'radarWords');
  updateRadarNotes(s);

  // Collapsible state
  syncChatSectionStates(s);
}

function renderChips(containerId, items, settingKey) {
  const el = document.getElementById(containerId);
  if (!el) return;
  // v2.6.0: yeni eklenen etiket küçük bir zıplamayla belirir, silinen küçülerek kaybolur
  const prevChips = el.dataset.kaChips ? new Set([...el.querySelectorAll('.chat-chip')].map(c => c.textContent)) : null;
  el.dataset.kaChips = '1';
  el.innerHTML = '';
  items.forEach(item => {
    const chip = document.createElement('span');
    chip.className = 'chat-chip';
    chip.textContent = item;
    chip.title = Utils.i18n('chatChipRemoveTooltip') || 'Click to remove';
    if (prevChips && !prevChips.has(item)) KAMotion.pulseClass(chip, 'ka-chip-in');
    chip.addEventListener('click', async () => {
      if (!KAMotion.reduced() && chip.animate) {
        chip.style.pointerEvents = 'none';
        try { await chip.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.4)', opacity: 0 }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished; } catch (e) {}
      }
      const s = await Storage.getChatSettings();
      const oldList = (s[settingKey] || []).slice(); // v2.6.0: geri alınabilsin
      s[settingKey] = (s[settingKey] || []).filter(x => x !== item);
      await Storage.setChatSettings(s);
      renderChips(containerId, s[settingKey], settingKey);
      kaToast(Utils.i18n('toastChipRemoved', [item]) || ('"' + item + '" removed'), async () => {
        const s2 = await Storage.getChatSettings();
        s2[settingKey] = oldList;
        await Storage.setChatSettings(s2);
        renderChips(containerId, oldList, settingKey);
      });
    });
    el.appendChild(chip);
  });
}

function setupChatHandlers() {
  /**
   * Bind a flag checkbox: save to storage AND update its section's data-enabled attr.
   * Returns nothing; assumes element exists.
   */
  const bindFlag = (checkboxId, settingKey) => {
    const el = document.getElementById(checkboxId);
    if (!el) return;
    el.addEventListener('change', async e => {
      const on = e.target.checked;
      await Storage.updateChatSetting(settingKey, on);
      // Update its containing section's data-enabled so the CSS collapse kicks in
      const section = el.closest('.chat-section[data-collapsible="true"]');
      if (section) section.setAttribute('data-enabled', on ? 'true' : 'false');
    });
  };

  // Filter mode - radio buttons (v2.0.1, Options-style)
  // Hidden checkbox `chat-filter-blur` is still the storage source of truth.
  const modeHide = document.getElementById('chat-mode-hide');
  const modeBlur = document.getElementById('chat-mode-blur');
  const hiddenBlur = document.getElementById('chat-filter-blur');
  const applyFilterMode = async (blur) => {
    if (hiddenBlur) hiddenBlur.checked = blur;
    if (modeHide) modeHide.checked = !blur;
    if (modeBlur) modeBlur.checked = blur;
    await Storage.updateChatSetting('filterBlur', blur);
  };
  modeHide?.addEventListener('change', e => { if (e.target.checked) applyFilterMode(false); });
  modeBlur?.addEventListener('change', e => { if (e.target.checked) applyFilterMode(true); });

  // 9 collapsible section flags
  bindFlag('chat-bot-filter', 'botFilter');
  bindFlag('chat-emoji-filter', 'emojiFilter');
  bindFlag('chat-repeat-filter', 'repeatFilter');
  bindFlag('chat-word-enabled', 'wordFilterEnabled');
  bindFlag('chat-user-enabled', 'userFilterEnabled');
  bindFlag('chat-keyword-enabled', 'keywordEnabled');
  bindFlag('chat-fav-enabled', 'favEnabled');
  bindFlag('chat-tag-enabled', 'tagEnabled');
  bindFlag('chat-broadcaster-notif', 'broadcasterNotif');
  bindFlag('chat-radar-enabled', 'radarEnabled');
  // v2.5.28: Ses ayarlarının event listener'ları artık Ayarlar panelinde
  // (setupOptionsListeners) - Chat sekmesinde sadece açma/kapama kalıyor.

  // Tag username (debounced while typing, ama popup kapanmadan HEMEN flush edilir)
  // v2.5.42: Popup, kullanıcı başka yere tıklayınca ya da tarayıcı kapanınca anında
  // yok oluyor. 500ms'lik setTimeout popup ile birlikte öldüğü için yazılan
  // kullanıcı adı hiç kaydedilmiyordu. Şimdi blur / visibilitychange / pagehide
  // anında bekleyen değeri senkron olarak kaydediyoruz.
  let tagTimeout = null;
  let tagPendingValue = null;
  const tagInputEl = document.getElementById('chat-tag-username');
  const flushTagUsername = () => {
    if (tagTimeout === null) return; // bekleyen değişiklik yok
    clearTimeout(tagTimeout);
    tagTimeout = null;
    const val = tagPendingValue;
    tagPendingValue = null;
    Storage.updateChatSetting('tagUsername', val);
  };
  tagInputEl?.addEventListener('input', e => {
    tagPendingValue = e.target.value.trim();
    clearTimeout(tagTimeout);
    tagTimeout = setTimeout(flushTagUsername, 500);
  });
  tagInputEl?.addEventListener('blur', flushTagUsername);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushTagUsername();
  });
  window.addEventListener('pagehide', flushTagUsername);

  // List add/remove handlers
  setupListHandler('chat-bot-input', 'chat-bot-add', 'chat-bot-chips', 'botList');
  setupListHandler('chat-word-input', 'chat-word-add', 'chat-word-chips', 'wordList');
  setupListHandler('chat-user-input', 'chat-user-add', 'chat-user-chips', 'userList');
  setupListHandler('chat-keyword-input', 'chat-keyword-add', 'chat-keyword-chips', 'keywordList');
  setupListHandler('chat-fav-input', 'chat-fav-add', 'chat-fav-chips', 'favList');
  setupListHandler('chat-radar-word-input', 'chat-radar-word-add', 'chat-radar-word-chips', 'radarWords');
  setupRadarChannelInput();
  tagInputEl?.addEventListener('input', e => updateRadarNotes({ tagUsername: e.target.value }));
}

// ─── v2.5.103: Sohbet radarı (Chat sekmesi) ───
const RADAR_MAX_CHANNELS = 5;
function radarFollowedSlugs() {
  return (allChannels || []).map(c => String(c.channelSlug || '').toLowerCase()).filter(Boolean);
}
function fillRadarDatalist() {
  const dl = document.getElementById('chat-radar-ch-list');
  if (!dl) return;
  dl.innerHTML = '';
  const seen = new Set();
  for (const c of (allChannels || [])) {
    const slug = String(c.channelSlug || '').toLowerCase();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const o = document.createElement('option');
    o.value = slug;
    if (c.userUsername && c.userUsername.toLowerCase() !== slug) o.label = c.userUsername;
    dl.appendChild(o);
  }
}
function radarNote(text) {
  const n = document.getElementById('chat-radar-ch-note');
  if (!n) return;
  n.textContent = text || '';
  n.style.display = text ? '' : 'none';
}
function updateRadarNotes(s) {
  const me = document.getElementById('chat-radar-me-note');
  if (!me) return;
  const name = String(s?.tagUsername || '').trim();
  me.textContent = name
    ? (Utils.i18n('radarMeNoteSet', [name]) || `Mentions of ${name} are also caught (username from Tag notification).`)
    : (Utils.i18n('radarMeNoteEmpty') || 'To catch mentions too, enter your username under Tag notification.');
}
function setupRadarChannelInput() {
  const input = document.getElementById('chat-radar-ch-input');
  const btn = document.getElementById('chat-radar-ch-add');
  if (!input || !btn || btn._ka) return;
  btn._ka = true;
  input.addEventListener('focus', fillRadarDatalist);
  const add = async () => {
    const raw = input.value.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?kick\.com\//i, '').split(/[/?#]/)[0].toLowerCase();
    if (!raw) return;
    if (!/^[a-z0-9_-]{1,64}$/.test(raw)) { radarNote(Utils.i18n('radarNoteInvalid') || 'Enter a channel name.'); return; }
    const followed = radarFollowedSlugs();
    if (followed.length && !followed.includes(raw)) { radarNote(Utils.i18n('radarNoteNotFollowed', [raw]) || `${raw} is not in your followed channels.`); return; }
    const s = await Storage.getChatSettings();
    const list = (s.radarChannels || []).map(x => String(x).toLowerCase());
    if (list.includes(raw)) { input.value = ''; radarNote(''); return; }
    if (list.length >= RADAR_MAX_CHANNELS) { radarNote(Utils.i18n('radarNoteMax', [String(RADAR_MAX_CHANNELS)]) || `Up to ${RADAR_MAX_CHANNELS} channels.`); return; }
    list.push(raw);
    await Storage.updateChatSetting('radarChannels', list);
    renderChips('chat-radar-ch-chips', list, 'radarChannels');
    input.value = '';
    radarNote('');
  };
  btn.addEventListener('click', add);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
}

function setupListHandler(inputId, btnId, chipsId, settingKey) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (!input || !btn) return;

  const addItem = async () => {
    const val = input.value.trim();
    if (!val) return;
    const s = await Storage.getChatSettings();
    const list = s[settingKey] || [];
    if (!list.includes(val)) {
      list.push(val);
      s[settingKey] = list;
      await Storage.setChatSettings(s);
      renderChips(chipsId, list, settingKey);
    }
    input.value = '';
  };

  btn.addEventListener('click', addItem);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addItem(); }
  });
}

// v2.5.79: Popup en fazla 600 px yüksekliğinde açılır (Chrome ve Firefox).
// Liste alanı (.content-container) sabit 480 px'ti; üstte Yenilikler veya
// "kanal bildirimleri kapalı" bandı görününce toplam yükseklik 600'ü aşıyor,
// popup'ta ikinci (dış) kaydırma çubuğu çıkıyordu. Liste alanı artık üstündeki
// öğelerin gerçek yüksekliğine göre küçülür (en fazla 480, en az 240 px).
const KA_POPUP_MAX_H = 600;
function fitContentContainer() {
  const cc = document.querySelector('.content-container');
  if (!cc || cc.style.display === 'none') return;
  const top = cc.getBoundingClientRect().top + window.scrollY;
  const h = Math.max(240, Math.min(480, Math.floor(KA_POPUP_MAX_H - top)));
  if (cc.style.maxHeight !== h + 'px') cc.style.maxHeight = h + 'px';
}
document.addEventListener('DOMContentLoaded', () => {
  const cc = document.querySelector('.content-container');
  if (!cc) return;
  fitContentContainer();
  // Liste alanının üstündeki öğelerin boyu değişince (bant açılıp kapanınca,
  // dil değişince) yeniden hesapla. Sadece üstteki kardeşler izlenir; liste
  // alanının kendisi izlenmediği için döngü oluşmaz.
  try {
    const ro = new ResizeObserver(() => fitContentContainer());
    for (const el of cc.parentElement.children) {
      if (el === cc) break;
      ro.observe(el);
    }
  } catch (e) {}
  window.addEventListener('resize', fitContentContainer);
});

// ─── v2.5.81: Güncelleme sonrası izin sihirbazı ───
// Firefox MV3, güncellemeyle eklenen site izinlerini kullanıcıya sormuyor ve
// vermiyor (Firefox hata 1893232); kullanıcı eklenti ayarlarından elle açmadıkça
// kapalı kalıyor. Chrome'da da kullanıcı "Site erişimi"ni kısıtlarsa aynı durum
// olur. Güncellemeden sonra (background: _permWizardPending) kapalı olan site
// izinleri tek tek, nedeniyle birlikte gösterilir; switch tarayıcının kendi onay
// penceresini açar (permissions.request sadece tıklama içinde çağrılabilir).
// Sihirbaz sadece kapalı izinleri gösterir; hepsi açıksa hiç görünmez.
// v2.5.82: reklam alan adları (manifest optional_host_permissions ile aynı liste)
const KA_AD_ORIGINS = [
  '*://*.doubleclick.net/*', '*://*.googlesyndication.com/*', '*://*.googleadservices.com/*',
  '*://imasdk.googleapis.com/*', '*://kickproduction.api.useinsider.com/*', '*://adservice.google.com/*',
  '*://*.2mdn.net/*', '*://*.googletagservices.com/*',
];
const PERM_STEPS = [
  { id: 'kick', key: 'Kick', origins: ['https://kick.com/*'], host: 'https://kick.com', short: 'kick.com', req: true, icon: 'group' },
  { id: 'web', key: 'Web', origins: ['https://web.kick.com/*'], host: 'https://web.kick.com', short: 'web.kick.com', req: false, icon: 'vpn_key' },
  { id: 'pusher', key: 'Pusher', origins: ['wss://ws-us2.pusher.com/*'], host: 'wss://ws-us2.pusher.com', short: 'ws-us2.pusher.com', req: false, icon: 'bolt' },
  // Sadece reklam engeli açıkken gösterilir
  { id: 'ads', key: 'Ads', origins: KA_AD_ORIGINS, host: 'doubleclick.net, googlesyndication.com +6', short: 'doubleclick.net +7', req: false, icon: 'block', onlyIfAdBlock: true },
  // v2.5.90 (b034/b040): Centrifugo yedeği. Sadece arka plan yedeğe ihtiyaç
  // duyduğunda (_rtFallbackNeeded) eksik sayılır; Ayarlar'da her zaman görünür.
  { id: 'rt', key: 'Rt', origins: ['*://*.kick.com/*', 'wss://*.kick.com/*'], host: '*.kick.com', short: '*.kick.com', req: false, icon: 'sync_alt', onlyIfRtNeeded: true },
];
let _permWiz = null; // { steps, idx, on: {id: bool} }
let _permDoneTimer = null;

// v2.5.83: Firefox'ta permissions.request popup'tan çağrılınca onay penceresi
// açılırken popup kapanıyor; isteği yapan sayfa yok olduğu için "İzin ver"
// hiçbir şey yapmıyor (Patron testi, 14.10). Firefox'ta izin isteği bu yüzden
// aynı sihirbazı gösteren eklentinin kendi küçük penceresinde (v2.5.84,
// popup.html?permtab=adım) yapılır; pencere kapanmadığı için onay penceresi çalışır. Chrome'da onay penceresi
// popup'ı kapatmaz, orada popup içinden istemeye devam edilir.
const KA_PERM_TAB = (() => { try { return new URLSearchParams(location.search).get('permtab'); } catch (e) { return null; } })();
const KA_PERM_VIA_TAB = () => typeof browser !== 'undefined' && !!browser.runtime && typeof browser.runtime.getBrowserInfo === 'function' && !KA_PERM_TAB;
async function openPermTab(stepId) {
  // Sekme yerine eklentinin kendi küçük penceresi (yedekleme penceresiyle aynı
  // yöntem, v2.5.41): tarayıcı penceresinin ortasında, sadece sihirbaz.
  const url = chrome.runtime.getURL('html/popup.html?permtab=' + encodeURIComponent(stepId || 'all'));
  const W = 440, H = 620;
  let pos = {};
  try {
    const cur = await chrome.windows.getCurrent();
    if (cur && cur.width && cur.height) pos = { left: Math.max(0, Math.round(cur.left + (cur.width - W) / 2)), top: Math.max(0, Math.round(cur.top + (cur.height - H) / 3)) };
  } catch (e) {}
  try { await chrome.windows.create({ url, type: 'popup', width: W, height: H, ...pos }); }
  catch (e) { try { await chrome.tabs.create({ url }); } catch (e2) {} }
  try { window.close(); } catch (e) {}
}
function closePermTab() {
  if (!KA_PERM_TAB) return;
  try { chrome.tabs.getCurrent((tab) => { if (tab && tab.id != null) chrome.tabs.remove(tab.id); else window.close(); }); } catch (e) { try { window.close(); } catch (e2) {} }
}

async function permHas(origins) {
  // Desteklenmeyen bir desen hata verirse izin var sayılır (adım gösterilmez)
  try { return await chrome.permissions.contains({ origins: Array.isArray(origins) ? origins : [origins] }); } catch (e) { return true; }
}
async function permMissingSteps() {
  let adOn = false, rtNeed = false;
  try { const d = await chrome.storage.local.get(['adBlockEnabled', '_rtFallbackNeeded']); adOn = d.adBlockEnabled === true; rtNeed = d._rtFallbackNeeded === true; } catch (e) {}
  const out = [];
  for (const s of PERM_STEPS) {
    if (s.onlyIfAdBlock && !adOn) continue;
    if (s.onlyIfRtNeeded && !rtNeed && KA_PERM_TAB !== 'rt') continue;
    if (!(await permHas(s.origins))) out.push(s);
  }
  return out;
}

async function maybeShowPermWizard() {
  let st = {};
  try { st = await chrome.storage.local.get(['_permWizardPending', '_permWizardStarted', '_permReminder']); } catch (e) { return false; }
  const missing = await permMissingSteps();
  if (KA_PERM_TAB) {
    document.documentElement.classList.add('ka-permtab');
    // v2.5.85: rehber popup'ta zaten anlatıldı; pencerede sadece tek düğme.
    // Reklam onayından gelindiyse sadece reklam izni, rehberden gelindiyse
    // kapalı olan bütün izinler tek istekte sorulur.
    // v2.5.86: 'all' = rehberden (kapalı olanların hepsi), diğerleri tek izin
    // (reklam onayı, Ayarlar > Eklenti izinleri satırı)
    const steps = KA_PERM_TAB === 'all' ? missing : missing.filter(s => s.id === KA_PERM_TAB);
    if (!steps.length) { showPermWizardDone([]); return true; }
    openPermWindowView(steps);
    return true;
  }
  if (st._permWizardPending) {
    if (!missing.length) {
      // Firefox onay penceresi popup'ı kapattıysa izin verilmiş olarak dönülür:
      // kullanıcı sihirbazı başlatmışsa bitiş ekranını göster.
      await chrome.storage.local.set({ _permWizardPending: false, _permWizardStarted: false, _permReminder: false });
      if (st._permWizardStarted) { showPermWizardDone([]); return true; }
      return false;
    }
    openPermWizard(missing);
    return true;
  }
  // v2.5.86: ilk kurulum karşılaması
  try {
    const w = await chrome.storage.local.get('_welcomePending');
    if (w._welcomePending) { openWelcome(missing); return true; }
  } catch (e) {}
  // v2.5.86: eksik izin varsa bant her açılışta görünür (kapatılırsa sadece o oturum)
  await refreshPermBand(missing);
  return false;
}

// ─── v2.5.86: izin bandı her açılışta, kapatma oturumluk ───
let _permBandHiddenMem = false;
async function permBandHidden() {
  if (_permBandHiddenMem) return true;
  try { if (chrome.storage.session) return (await chrome.storage.session.get('_permBandHidden'))._permBandHidden === true; } catch (e) {}
  return false;
}
async function hidePermBandForSession() {
  _permBandHiddenMem = true;
  try { if (chrome.storage.session) await chrome.storage.session.set({ _permBandHidden: true }); } catch (e) {}
}
async function refreshPermBand(missing) {
  if (KA_PERM_TAB) return;
  if (!Array.isArray(missing)) missing = await permMissingSteps();
  const wel = document.getElementById('ka-welcome');
  const busy = (wel && wel.style.display !== 'none') || !!_permWiz;
  const show = missing.length > 0 && !busy && !(await permBandHidden());
  const txt = document.querySelector('#perm-reminder .whatsnew-banner-text');
  if (txt) {
    // Sadece reklam izni eksikse bildirimler etkilenmez: ayrı metin
    const adsOnly = missing.length > 0 && missing.every(m => m.id === 'ads');
    txt.textContent = Utils.i18n(adsOnly ? 'permRemindAdsText' : 'permRemindText') || txt.textContent;
  }
  showPermReminder(show);
}

// ─── v2.5.86: Ayarlar > Eklenti izinleri ───
async function renderPermSettings() {
  const list = document.getElementById('opt-perm-list');
  if (!list) return;
  let adOn = false;
  try { adOn = (await chrome.storage.local.get('adBlockEnabled')).adBlockEnabled === true; } catch (e) {}
  const t = (k, f) => Utils.i18n(k) || f;
  const rows = [];
  for (const s of PERM_STEPS) {
    if (s.onlyIfAdBlock && !adOn) continue;
    const has = await permHas(s.origins);
    const row = document.createElement('div');
    row.className = 'opt-perm-row';
    row.dataset.perm = s.id;
    const ic = document.createElement('span'); ic.className = 'material-icons-outlined'; ic.textContent = s.icon;
    const tx = document.createElement('span'); tx.className = 'opt-perm-text';
    const nm = document.createElement('span'); nm.className = 'opt-perm-name'; nm.textContent = t(`permWiz${s.key}Label`, s.short);
    const hs = document.createElement('span'); hs.className = 'opt-perm-host'; hs.dir = 'ltr'; hs.textContent = s.host;
    tx.append(nm, hs);
    const st = document.createElement('span'); st.className = 'opt-perm-state ' + (has ? 'on' : 'off'); st.textContent = has ? t('permStateOn', 'On') : t('permStateOff', 'Off');
    row.append(ic, tx, st);
    if (!has) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'opt-perm-on-btn'; b.textContent = t('permTurnOn', 'Turn on');
      b.addEventListener('click', () => {
        if (KA_PERM_VIA_TAB()) { openPermTab(s.id); return; }
        // Chrome: istek tıklamanın içinde, ilk işlem olarak
        let req;
        try { req = chrome.permissions.request({ origins: s.origins }); } catch (e) { return; }
        Promise.resolve(req).then(() => { renderPermSettings(); refreshPermBand(); }).catch(() => {});
      });
      row.append(b);
    }
    rows.push(row);
  }
  list.replaceChildren(...rows);
  try { refreshAllOptGroupHeights?.(); } catch (e) {}
}
function setupPermLive() {
  const again = () => { renderPermSettings(); refreshPermBand(); };
  try { chrome.permissions.onAdded?.addListener(again); } catch (e) {}
  try { chrome.permissions.onRemoved?.addListener(again); } catch (e) {}
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.adBlockEnabled || ch._rtFallbackNeeded)) again(); }); } catch (e) {}
  renderPermSettings();
}

// ─── v2.5.86: ilk kurulum karşılaması ───
let _welcomeMissing = [];
const WELCOME_ROWS = [
  { id: 'kick', icon: 'group', title: 'kick.com', chip: 'req', why: 'welKickWhy', host: 'kick.com', steps: ['kick'] },
  { id: 'live', icon: 'bolt', titleKey: 'welLiveTitle', chip: 'rec', why: 'welLiveWhy', host: 'web.kick.com · ws-us2.pusher.com', steps: ['web', 'pusher'] },
  { id: 'notif', icon: 'notifications', titleKey: 'welNotifTitle', chip: 'req', why: 'welNotifWhy', host: '', steps: [] },
  { id: 'ads', icon: 'block', titleKey: 'welAdsTitle', chip: 'opt', why: 'welAdsWhy', host: '', steps: null },
];
function openWelcome(missing) {
  const wel = document.getElementById('ka-welcome');
  if (!wel) return;
  _welcomeMissing = (missing || []).filter(s => s.id !== 'ads' && s.id !== 'rt');
  const t = (k, f) => Utils.i18n(k) || f;
  const rows = WELCOME_ROWS.map(r => {
    const row = document.createElement('div');
    row.className = 'welcome-row' + (r.chip === 'opt' ? ' optional' : '');
    const ic = document.createElement('span'); ic.className = 'welcome-row-icon';
    const ii = document.createElement('span'); ii.className = 'material-icons-outlined'; ii.textContent = r.icon; ic.append(ii);
    const tx = document.createElement('span'); tx.className = 'welcome-row-text';
    const ti = document.createElement('span'); ti.className = 'welcome-row-title';
    const tn = document.createElement('span'); tn.textContent = r.titleKey ? t(r.titleKey, r.id) : r.title;
    if (!r.titleKey) tn.dir = 'ltr';
    const ch = document.createElement('span'); ch.className = 'welcome-chip ' + r.chip;
    ch.textContent = r.chip === 'req' ? t('permWizRequired', 'Required') : r.chip === 'rec' ? t('permWizRecommended', 'Recommended') : t('welOptional', 'Optional');
    ti.append(tn, ch);
    const wy = document.createElement('span'); wy.className = 'welcome-row-why'; wy.textContent = t(r.why, '');
    tx.append(ti, wy);
    if (r.host) { const h = document.createElement('span'); h.className = 'welcome-row-host'; h.dir = 'ltr'; h.textContent = r.host; tx.append(h); }
    row.append(ic, tx);
    // İzni zaten açık olan satıra onay işareti
    if (Array.isArray(r.steps) && r.steps.length && !r.steps.some(id => _welcomeMissing.some(m => m.id === id))) {
      const ok = document.createElement('span'); ok.className = 'material-icons-outlined welcome-row-ok'; ok.textContent = 'check_circle';
      row.append(ok);
    }
    return row;
  });
  document.getElementById('welcome-list').replaceChildren(...rows);
  const hint = document.getElementById('welcome-hint');
  hint.textContent = !_welcomeMissing.length ? '' : KA_PERM_VIA_TAB() ? t('welHintFirefox', '') : t('welHintChrome', '');
  wel.setAttribute('dir', permWizIsRtl() ? 'rtl' : 'ltr');
  document.getElementById('welcome-main').style.display = '';
  document.getElementById('welcome-done').style.display = 'none';
  document.documentElement.classList.add('ka-welcome-open');
  wel.style.display = 'flex';
  showPermReminder(false);
}
function closeWelcome() {
  const wel = document.getElementById('ka-welcome');
  if (wel) wel.style.display = 'none';
  document.documentElement.classList.remove('ka-welcome-open');
  refreshPermBand();
}
function welcomeClearFlag() { try { chrome.storage.local.set({ _welcomePending: false }); } catch (e) {} }
function showWelcomeDone() {
  document.getElementById('welcome-main').style.display = 'none';
  document.getElementById('welcome-done').style.display = '';
}
function setupWelcome() {
  const go = document.getElementById('welcome-continue');
  if (!go) return;
  go.addEventListener('click', () => {
    const missing = _welcomeMissing;
    if (!missing.length) { welcomeClearFlag(); showWelcomeDone(); return; }
    if (KA_PERM_VIA_TAB()) { welcomeClearFlag(); openPermTab('all'); return; }
    // Chrome: istek tıklamanın içinde, ilk işlem olarak (öncesinde await yok)
    let req;
    try { req = chrome.permissions.request({ origins: [...new Set(missing.flatMap(s => s.origins))] }); } catch (e) { req = Promise.resolve(false); }
    welcomeClearFlag();
    Promise.resolve(req).then((granted) => { if (granted) showWelcomeDone(); else closeWelcome(); }).catch(() => closeWelcome());
  });
  document.getElementById('welcome-skip')?.addEventListener('click', () => { welcomeClearFlag(); closeWelcome(); });
  document.getElementById('welcome-done-btn')?.addEventListener('click', () => closeWelcome());
}

let _permWinSteps = null;
function openPermWindowView(steps) {
  const wiz = document.getElementById('perm-wizard');
  if (!wiz) return;
  _permWinSteps = steps;
  permWizSetDir(wiz);
  document.getElementById('permwiz-step').style.display = 'none';
  document.getElementById('permwiz-done').style.display = 'none';
  document.getElementById('permwiz-win').style.display = '';
  document.getElementById('permwiz-win-denied').style.display = 'none';
  const hosts = document.getElementById('permwiz-win-hosts');
  const names = [];
  for (const s of steps) {
    if (s.id === 'ads') KA_AD_ORIGINS.forEach(o => names.push(o.replace(/^\*:\/\/(\*\.)?/, '').replace(/\/\*$/, '')));
    else names.push(s.short);
  }
  hosts.replaceChildren(...names.map(n => { const sp = document.createElement('span'); sp.textContent = n; return sp; }));
  wiz.style.display = 'flex';
}
async function finishPermWindow(closeNow) {
  const missing = await permMissingSteps();
  try { await chrome.storage.local.set({ _permWizardPending: false, _permWizardStarted: false, _permReminder: missing.length > 0 }); } catch (e) {}
  if (closeNow) { closePermTab(); return; }
  const left = _permWinSteps ? missing.filter(m => _permWinSteps.some(s => s.id === m.id)) : missing;
  showPermWizardDone(left);
}
function setupPermWindow() {
  const go = document.getElementById('permwiz-win-go');
  if (!go) return;
  go.addEventListener('click', () => {
    if (!_permWinSteps) return;
    // İstek tıklamanın içinde, ilk işlem olarak (öncesinde await yok)
    const origins = [...new Set(_permWinSteps.flatMap(s => s.origins))];
    let req;
    try { req = chrome.permissions.request({ origins }); } catch (e) { return; }
    Promise.resolve(req).then((granted) => {
      if (granted) { finishPermWindow(false); return; }
      document.getElementById('permwiz-win-denied').style.display = '';
    }).catch(() => { document.getElementById('permwiz-win-denied').style.display = ''; });
  });
  document.getElementById('permwiz-win-skip')?.addEventListener('click', () => finishPermWindow(true));
}

function showPermReminder(show) {
  const band = document.getElementById('perm-reminder');
  if (band) band.style.display = show ? 'flex' : 'none';
}

function openPermWizard(steps, startId) {
  const wiz = document.getElementById('perm-wizard');
  if (!wiz || !steps.length) return;
  const start = Math.max(0, steps.findIndex(s => s.id === startId));
  _permWiz = { steps, idx: start, on: {} };
  try { chrome.storage.local.set({ _permWizardStarted: true }); } catch (e) {}
  permWizSetDir(wiz);
  document.getElementById('permwiz-step').style.display = '';
  document.getElementById('permwiz-done').style.display = 'none';
  wiz.style.display = 'flex';
  renderPermWizard();
}

// Arapça metinler sağdan sola (popup'ın geri kalanından bağımsız)
function permWizIsRtl() { try { return /^ar/.test(Utils.getCurrentLang ? Utils.getCurrentLang() : ''); } catch (e) { return false; } }
function permWizSetDir(wiz) { if (wiz) wiz.setAttribute('dir', permWizIsRtl() ? 'rtl' : 'ltr'); }

function renderPermWizard() {
  if (!_permWiz) return;
  const { steps, idx } = _permWiz;
  const s = steps[idx];
  const t = (k, f) => Utils.i18n(k) || f;
  document.getElementById('permwiz-pos').textContent = `${idx + 1}/${steps.length}`;
  const dots = document.getElementById('permwiz-dots');
  dots.replaceChildren(...steps.map((_, i) => {
    const d = document.createElement('span');
    d.className = 'permwiz-dot' + (i === idx ? ' on' : i < idx ? ' past' : '');
    return d;
  }));
  document.getElementById('permwiz-icon').textContent = s.icon;
  document.getElementById('permwiz-title').textContent = t(`permWiz${s.key}Title`, s.short);
  const badge = document.getElementById('permwiz-badge');
  badge.textContent = s.req ? t('permWizRequired', 'Required') : t('permWizRecommended', 'Recommended');
  badge.classList.toggle('req', !!s.req);
  document.getElementById('permwiz-why').textContent = t(`permWiz${s.key}Why`, '');
  document.getElementById('permwiz-offtext').textContent = t(`permWiz${s.key}Off`, '');
  document.getElementById('permwiz-label').textContent = t(`permWiz${s.key}Label`, s.short);
  document.getElementById('permwiz-host').textContent = s.host;
  document.getElementById('permwiz-next').textContent = idx >= steps.length - 1 ? t('permWizFinish', 'Finish') : t('permWizNext', 'Next');
  renderPermSwitch();
}

function renderPermSwitch() {
  if (!_permWiz) return;
  const s = _permWiz.steps[_permWiz.idx];
  document.getElementById('permwiz-switch').setAttribute('aria-checked', _permWiz.on[s.id] ? 'true' : 'false');
}

async function advancePermWizard() {
  if (!_permWiz) return;
  if (_permWiz.idx < _permWiz.steps.length - 1) { _permWiz.idx++; renderPermWizard(); return; }
  // Bitti: güncel durumu tarayıcıdan oku (popup dışında değişmiş olabilir)
  const missing = await permMissingSteps();
  try { await chrome.storage.local.set({ _permWizardPending: false, _permWizardStarted: false, _permReminder: missing.length > 0 }); } catch (e) {}
  showPermWizardDone(missing);
}

function showPermWizardDone(missing) {
  const wiz = document.getElementById('perm-wizard');
  if (!wiz) return;
  const t = (k, f) => Utils.i18n(k) || f;
  const partial = missing.length > 0;
  permWizSetDir(wiz);
  document.getElementById('permwiz-step').style.display = 'none';
  const winBox = document.getElementById('permwiz-win');
  if (winBox) winBox.style.display = 'none';
  const done = document.getElementById('permwiz-done');
  done.style.display = '';
  document.getElementById('permwiz-done-icon').classList.toggle('partial', partial);
  document.getElementById('permwiz-done-glyph').textContent = partial ? 'info' : 'check';
  document.getElementById('permwiz-done-title').textContent = partial ? t('permWizPartialTitle', 'Some permissions are still off') : t('permWizDoneTitle', 'Thank you!');
  const bodyEl = document.getElementById('permwiz-done-body');
  if (partial) {
    // Alan adları satır sonunda tireden bölünmesin (ws-us2.pusher.com): her biri nowrap
    const MARK = '\u0001';
    const msg = Utils.i18n('permWizPartialBody', [MARK]) || `Still off: ${MARK}.`;
    const [before, after = ''] = msg.split(MARK);
    const nodes = [document.createTextNode(before)];
    missing.forEach((s, i) => {
      if (i) nodes.push(document.createTextNode(permWizIsRtl() ? '، ' : ', '));
      const sp = document.createElement('span');
      sp.style.whiteSpace = 'nowrap';
      sp.dir = 'ltr';
      sp.textContent = s.short;
      nodes.push(sp);
    });
    nodes.push(document.createTextNode(after));
    bodyEl.replaceChildren(...nodes);
  } else {
    bodyEl.textContent = t('permWizDoneBody', 'You have granted the permissions KickAlert needs.');
  }
  wiz.style.display = 'flex';
  done.classList.remove('running'); void done.offsetWidth; done.classList.add('running');
  clearTimeout(_permDoneTimer);
  _permDoneTimer = setTimeout(() => {
    wiz.style.display = 'none';
    done.classList.remove('running');
    _permWiz = null;
    refreshPermBand();
    closePermTab();
  }, 3000);
}

function setupPermWizard() {
  setupPermWindow(); // v2.5.85
  const sw = document.getElementById('permwiz-switch');
  if (!sw) return;
  sw.addEventListener('click', () => {
    if (!_permWiz) return;
    const s = _permWiz.steps[_permWiz.idx];
    if (_permWiz.on[s.id]) {
      // Geri kapatma: Chrome zorunlu izni kaldırmayı reddedebilir; o zaman açık kalır
      Promise.resolve(chrome.permissions.remove({ origins: s.origins }))
        .then((ok) => { if (ok) { _permWiz.on[s.id] = false; renderPermSwitch(); } })
        .catch(() => {});
      return;
    }
    // Firefox popup'ı: isteği kapanmayan bir sekmede yap (bkz. KA_PERM_TAB notu)
    if (KA_PERM_VIA_TAB()) { openPermTab('all'); return; }
    // İstek tıklamanın içinde, ilk işlem olarak yapılmalı (öncesinde await yok)
    let req;
    try { req = chrome.permissions.request({ origins: s.origins }); } catch (e) { return; }
    Promise.resolve(req).then((granted) => {
      if (!_permWiz) return;
      _permWiz.on[s.id] = !!granted;
      renderPermSwitch();
    }).catch(() => {});
  });
  document.getElementById('permwiz-next')?.addEventListener('click', () => advancePermWizard());
  document.getElementById('permwiz-skip')?.addEventListener('click', () => advancePermWizard());
  document.getElementById('perm-reminder-open')?.addEventListener('click', async () => {
    const missing = await permMissingSteps();
    if (!missing.length) { showPermReminder(false); return; }
    showPermReminder(false);
    openPermWizard(missing);
  });
  const close = document.getElementById('perm-reminder-close');
  if (close) {
    close.setAttribute('aria-label', Utils.i18n('close') || 'Close');
    close.addEventListener('click', async () => {
      showPermReminder(false);
      await hidePermBandForSession(); // v2.5.86: sadece bu tarayıcı oturumu
    });
  }
}
