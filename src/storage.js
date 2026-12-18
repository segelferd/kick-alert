/**
 * KickAlert - Storage Module
 * Handles all chrome.storage.local operations with optional cloud sync.
 * © 2025-2026 Segelferd. All rights reserved.
 */

// v2.5.107: eklentideki olay sesleri (sounds/event_<ad>.mp3). İlk üçü v2.5.63'ten;
// diğerleri olay türlerine göre üretilmiş özgün sesler (raid, yayın bitti, taşındı, değişim, genel).
const EVENT_SOUND_CHOICES = ['soft', 'chime', 'tick', 'pop', 'marimba',
  'raid_fanfare', 'raid_drums', 'end_goodnight', 'end_powerdown',
  'host_whoosh', 'host_hop', 'change_flip', 'change_blip',
  'reward_coins', 'reward_chest']; // v2.6.3: Kick ödülü / seri hatırlatması sesleri

const StorageKeys = {
  SHOW_NOTIFICATION: 'showNotification',
  SOUND_VOLUME: 'soundVolume',
  SUSPEND_FROM_DATE: 'suspendFromDate',
  RESET_SUSPEND_ON_RESTART: 'resetSuspendOnRestart',
  RAID_GUARD_CLOSE: 'raidGuardClose', // v2.5.100
  DUPLICATE_TAB_GUARD: 'duplicateTabGuard',
  AUTO_OPEN_CHANNELS: 'autoOpenChannels',
  AUTO_UNMUTE: 'autoUnmute',
  CHECK_INTERVAL: 'checkInterval',
  NOTIFICATION_HISTORY: 'notificationHistory',
  SHOW_OFFLINE_CHANNELS: 'showOfflineChannels',
  AUTO_REFRESH_POPUP: 'autoRefreshPopup',
  CUSTOM_SOUND_MAIN: 'customSoundMain',
  CUSTOM_SOUND_SUB: 'customSoundSub',
  USER_LANGUAGE: 'userLanguage',
  USE_BROWSER_LANGUAGE: 'useBrowserLanguage',
  DND_ENABLED: 'dndEnabled',
  DND_START: 'dndStart',
  DND_END: 'dndEnd',
  DND_MUTE_NOTIF: 'dndMuteNotif',
  DND_MUTE_SOUND: 'dndMuteSound',
  DND_MUTE_AUTOLAUNCH: 'dndMuteAutolaunch',
  SOUND_MODE: 'soundMode',
  CHANNEL_SOUND_MODE: 'channelSoundMode',
  // v2.5.74: kendi zil ayarı olmayan (ve yeni takip edilen) kanalların modu.
  // 'main' | 'sub' | 'silent' | 'muted'. Yeni kurulumda 'muted' yazılır;
  // güncellemede ve anahtar hiç yoksa eski davranış ('silent') geçerlidir.
  DEFAULT_CHANNEL_MODE: 'defaultChannelMode',
  CHANNEL_MODE_BACKUP: '_channelModeBackup',      // "Tümüne uygula" öncesi yedek (Geri al)
  INSTALL_DEFAULT_MODE: '_installDefaultMode',    // kurulum türüne göre sıfırlama varsayılanı
  // v2.5.49: kanal bazlı ek bildirim tercihleri, hepsi varsayılan KAPALI.
  // { slug: { change: bool, end: bool, raid: bool, host: bool, cats: [str], words: [str] } }
  CHANNEL_ALERT_PREFS: 'channelAlertPrefs',
  WATCH_TIME_ENABLED: 'watchTimeEnabled', // v2.5.55: varsayılan açık (undefined = açık)
  // v2.5.63: kanal olayı (değişim / yayın bitti / raid) bildirim sesi ve seviyesi
  EVENT_SOUND_BY_TYPE: 'eventSoundByType', // v2.5.99: { change|end|raid|host|reward(v2.6.3): 'default' | EVENT_SOUND_CHOICES | 'windows' | 'silent' }
  EVENT_SOUND: 'eventSound',               // 'soft' | 'chime' | 'tick' | 'windows' | 'silent' (varsayılan soft)
  EVENT_SOUND_VOLUME: 'eventSoundVolume',  // 0-100 (varsayılan 60)
  FAVORITE_CHANNELS: 'favoriteChannels',
  CLOUD_SYNC_ENABLED: 'cloudSyncEnabled',
  THEME: 'theme', // 'dark' | 'light' | 'system' (v2.5.46)
  CARD_DENSITY: 'cardDensity', // 'comfortable' | 'compact' (v2.5.95)
  SPECIAL_DAY_ICONS: 'specialDayIcons', // v2.6.0: özel günlerde ikon değişsin (varsayılan açık)
  NOTIF_STAY_OPEN: 'notifStayOpen', // v2.6.2: canlı bildirimi kullanıcı kapatana kadar ekranda tut (Chrome, varsayılan kapalı)
  MISSED_SUMMARY: 'missedSummary', // v2.6.2: duraklatma / sessiz saat bitince kaçırılanların özeti (varsayılan açık)
  REWARD_NOTIF: 'rewardNotif', // v2.6.3: Kick ödülü (Daily Reward vb.) alınabilir olunca bildirim (varsayılan açık)
  STREAK_REMIND: 'streakRemind', // v2.6.3: Daily Reward serisi bozulmadan 3 saat önce hatırlat (varsayılan açık)
  REWARD_AUTO_CLAIM: 'rewardAutoClaim', // v2.6.4: hazır Kick ödüllerini otomatik al (varsayılan kapalı)
  AD_BLOCK_STREAM: 'adBlockStream', // v2.6.2: reklam engeli açıkken yayın içi reklamlar (varsayılan açık)
  AD_BLOCK_PAGE: 'adBlockPage', // v2.6.2: reklam engeli açıkken sayfa reklamları (varsayılan açık)
  REMEMBER_VOLUME: 'rememberVolume', // v2.6.2: otomatik sesi açmada son ses seviyesi (varsayılan açık)
  CHANNEL_GROUPS: 'channelGroups', // ['Türk yayıncılar', 'FPS', ...]
  CHANNEL_GROUP_MAP: 'channelGroupMap', // { slug: 'groupName' }
  VIEWER_HISTORY: 'viewerHistory',   // { slug: [{v, t}, ...] }
  ANOMALY_SETTINGS: 'anomalySettings',
  NOTIF_DELAY: 'notifDelay',            // dakika: 0,5,10,15
  AUTO_OPEN_DELAY: 'autoOpenDelay',     // v2.3.5: WS sonrası tab açma gecikmesi (sn): 3,5,7,9
  FOLLOW_SORT_BY: 'followSortBy',       // v2.3.5: follow tab sıralama: kick|alphabetic|liveTime|viewers
  FOLLOW_SORT_DIR: 'followSortDir',     // v2.3.5: yön: asc|desc
  CHAT_INTEGRATION_ENABLED: 'chatIntegrationEnabled',
  CHAT_SETTINGS: 'chatSettings',        // { filterBlur, botFilter, botList, emojiFilter, repeatFilter, wordFilterEnabled, wordList, userFilterEnabled, userList, keywordEnabled, keywordList, favEnabled, favList, tagEnabled, tagUsername, broadcasterNotif }
  // v2.3.0: Bot tracker
  BOT_TRACKER_ENABLED: 'botTrackerEnabled',  // master toggle
  BOT_TRACKER_NOTIFY: 'botTrackerNotify',    // skor bildirimde göster (default false)
  BOT_SCORE_ALWAYS_VISIBLE: 'botScoreAlwaysVisible',  // popup'ta her zaman göster (default false - sadece anomaly'de)
  CHATROOM_ID_CACHE: '_chatroomIdCache',      // { slug: chatroomId, ... } - internal
  BOT_SCORES: '_botScores',                   // { slug: { score, msgPerMin, ratio, computedAt }, ... } - internal
  // v2.3.15: Ayarlar sekmesinde bir kez gösterilen "email ile giriş yap" bildirimi
  EMAIL_LOGIN_NOTICE_DISMISSED: 'emailLoginNoticeDismissed', // cihaza özel, senkronize edilmez
  // v2.3.18: Reklam Engelleme (DENEYSEL) - kapalı başlar, kullanıcı bilerek açar
  AD_BLOCK_ENABLED: 'adBlockEnabled',
  // v2.3.26: Kanal önizleme resimleri (thumbnail) - varsayılan kapalı
  CHANNEL_THUMBNAILS_ENABLED: 'channelThumbnailsEnabled',
  // v2.4.4: Kategori/grup filtre çubuğunun açık/kapalı tercihi (dikey yer tasarrufu için varsayılan kapalı)
  GROUP_FILTER_EXPANDED: 'groupFilterExpanded',
  // v2.5.9: "Yenilikler" banner'ının son görüldüğü sürüm + Ayarlar grup açık/kapalı durumları
  WHATSNEW_DISMISSED_VERSION: 'whatsnewDismissedVersion',
  OPT_GROUP_COLLAPSED_STATE: 'optGroupCollapsedState',
  PREVIEW_FIRST_USE_STATE: 'previewFirstUseState',
  // v2.3.23: "Session var ama Kick reddetti" durumu aktif mi (cihaza özel, internal)
  AUTH_SESSION_REJECTED: '_authSessionRejected',
  // v2.5.19: İçe aktarmadan hemen önceki durumun güvenlik-ağı yedeği (internal,
  // dışa aktarılmaz) + en son dışa aktarma zaman damgası (internal)
  PRE_IMPORT_SNAPSHOT: '_preImportSnapshot',
  LAST_EXPORT_TIMESTAMP: '_lastExportTimestamp',
};

// Keys that should NOT be synced (too large, device-specific, or internal)
const SYNC_EXCLUDE_KEYS = new Set([
  StorageKeys.CUSTOM_SOUND_MAIN,       // base64 audio, MB size
  StorageKeys.CUSTOM_SOUND_SUB,        // base64 audio, MB size
  StorageKeys.NOTIFICATION_HISTORY,     // grows large, device-specific
  StorageKeys.SUSPEND_FROM_DATE,        // device-specific runtime state
  StorageKeys.CLOUD_SYNC_ENABLED,      // meta - each device decides independently
  StorageKeys.VIEWER_HISTORY,          // grows very large (60 entries × N channels)
  StorageKeys.ANOMALY_SETTINGS,        // device-specific sensitivity prefs
  StorageKeys.CHATROOM_ID_CACHE,       // v2.3.0: internal API cache
  StorageKeys.BOT_SCORES,              // v2.3.0: runtime calculated, no need to sync
  StorageKeys.EMAIL_LOGIN_NOTICE_DISMISSED, // v2.3.15: cihaza özel, her cihaz bir kez görmeli
  'adDiagShareEnabled',               // v2.5.74: teşhis paylaşım onayı cihaza özel, senkronize edilmez
  '_liveSlugs', '_notifiedLives', '_lastCheckDone', // internal state
]);

const StorageDefaults = {
  [StorageKeys.SPECIAL_DAY_ICONS]: true, // v2.6.0
  [StorageKeys.NOTIF_STAY_OPEN]: false, // v2.6.2
  [StorageKeys.MISSED_SUMMARY]: true, // v2.6.2
  [StorageKeys.REWARD_NOTIF]: true, // v2.6.3
  [StorageKeys.STREAK_REMIND]: true, // v2.6.3
  [StorageKeys.REWARD_AUTO_CLAIM]: false, // v2.6.4
  [StorageKeys.AD_BLOCK_STREAM]: true, // v2.6.2
  [StorageKeys.AD_BLOCK_PAGE]: true, // v2.6.2
  [StorageKeys.REMEMBER_VOLUME]: true, // v2.6.2
  [StorageKeys.SHOW_NOTIFICATION]: true,
  [StorageKeys.SOUND_VOLUME]: 80,
  [StorageKeys.RESET_SUSPEND_ON_RESTART]: false,
  [StorageKeys.RAID_GUARD_CLOSE]: false,
  [StorageKeys.DUPLICATE_TAB_GUARD]: true,
  [StorageKeys.AUTO_OPEN_CHANNELS]: {},
  [StorageKeys.AUTO_UNMUTE]: false,
  [StorageKeys.CHECK_INTERVAL]: 60,
  [StorageKeys.NOTIFICATION_HISTORY]: [],
  [StorageKeys.SHOW_OFFLINE_CHANNELS]: false,
  [StorageKeys.AUTO_REFRESH_POPUP]: false,
  // v2.3.0: Bot tracker - default açık (Chrome only)
  [StorageKeys.BOT_TRACKER_ENABLED]: true,
  [StorageKeys.BOT_TRACKER_NOTIFY]: false,
  [StorageKeys.BOT_SCORE_ALWAYS_VISIBLE]: false,
  [StorageKeys.CHATROOM_ID_CACHE]: {},
  [StorageKeys.BOT_SCORES]: {},
  [StorageKeys.EMAIL_LOGIN_NOTICE_DISMISSED]: false,
  [StorageKeys.AD_BLOCK_ENABLED]: false,
  [StorageKeys.CHANNEL_THUMBNAILS_ENABLED]: false,
  [StorageKeys.GROUP_FILTER_EXPANDED]: false,
  [StorageKeys.WHATSNEW_DISMISSED_VERSION]: '',
  [StorageKeys.OPT_GROUP_COLLAPSED_STATE]: {},
  [StorageKeys.PREVIEW_FIRST_USE_STATE]: false,
  [StorageKeys.AUTH_SESSION_REJECTED]: false,
};

let _syncEnabled = false;
// v2.5.88: _syncEnabled her sayfa (arka plan, popup, yedek, test) için ayrı bir
// değişken. Eskiden sadece arka plan initSyncState() ile dolduruyordu; popup'ta
// hep false kaldığı için popup'tan yapılan ayar değişiklikleri buluta hiç
// yazılmıyor, güncellemede / tarayıcı açılışında buluttaki eski kopya yereli
// eziyordu (b042: Chat sekmesi ayarları kayboluyordu). Artık her bağlam bayrağı
// ilk kullanımda depodan okuyor ve değişikliği canlı izliyor.
let _syncKnown = false;
let _syncReady = null;
function _syncOn() {
  if (_syncKnown) return Promise.resolve(_syncEnabled);
  if (!_syncReady) {
    _syncReady = chrome.storage.local.get('cloudSyncEnabled')
      .then((r) => { if (!_syncKnown) { _syncEnabled = r.cloudSyncEnabled === true; _syncKnown = true; } return _syncEnabled; })
      .catch(() => _syncEnabled);
  }
  return _syncReady;
}
try {
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'local' && ch.cloudSyncEnabled) { _syncEnabled = ch.cloudSyncEnabled.newValue === true; _syncKnown = true; }
  });
} catch (e) {}
let _syncListenerAttached = false;

// v2.5.42: chatSettings için yazma kuyruğu. updateChatSetting/setChatSettings
// read-modify-write yaptığından, art arda hızlı çağrılar (ör. bir checkbox
// + nickname aynı anda) birbirinin yazdığını eski bir okumayla ezebiliyordu.
// Tüm chatSettings yazmalarını tek bir zincirden geçirerek sıralı hale getiriyoruz.
let _chatSettingsWriteChain = Promise.resolve();

// v2.5.43: Aynı sorun chatSettings dışında da vardı - favoriler, kanal grupları,
// kanal başına ses modu, auto-open listesi, chatroom/channel_id cache, bot skorları
// ve bildirim geçmişi de hepsi TEK bir storage anahtarındaki objeyi "oku → değiştir →
// geri yaz" şeklinde güncelliyor. İki çağrı üst üste binerse (ör. hızlıca iki
// favori yıldızına tıklamak, ya da iki Kick sekmesini aynı anda açıp her ikisinin
// content script'inin channel_id'yi aynı anda cache'lemeye çalışması) biri
// diğerinin yazdığını eski bir kopyayla ezip kaybediyordu.
// Genel amaçlı, anahtar bazlı bir yazma kuyruğu: aynı storage key'e yapılan
// tüm oku-değiştir-yaz işlemlerini sıraya sokar, farklı key'ler birbirini beklemez.
const _keyWriteChains = new Map();
function _withKeyLock(key, task) {
  const prev = _keyWriteChains.get(key) || Promise.resolve();
  const next = prev.then(task, task); // önceki başarısız olsa bile devam et
  _keyWriteChains.set(key, next.catch(() => {}));
  return next;
}

// ─── v2.5.66: Bulut senkronu güvenliği ───
// Sorun 1: İçe aktarma / sıfırlama / geri alma sadece yerel depoya yazıyordu;
//   buluttaki eski kopya bir sonraki tarayıcı açılışında (pullFromSync) yereli ezip
//   yüklenen ayarları geri alıyordu.
// Sorun 2: chrome.storage.sync'te anahtar başına 8 KB sınırı var. Sınırı aşan bir
//   ayar buluta sessizce yazılamıyor, sonra buluttaki eski değer yereli eziyordu.
// Çözüm: buluta yazılamayan anahtarlar "_syncPending" listesinde tutulur (bu cihaz
//   daha yeni); pull ve başka cihazdan gelen değişiklik bu anahtarlara dokunmaz ve
//   ilk fırsatta tekrar buluta yazılır. Sınırı aşanlar "_syncIssues"a düşer ve
//   Ayarlar'da uyarı olarak gösterilir.
const SYNC_ITEM_LIMIT = 8192; // chrome.storage.sync.QUOTA_BYTES_PER_ITEM (anahtar + JSON)
const SYNC_PENDING_KEY = '_syncPending'; // { key: zaman } - buluta yazılamamış, yerel daha yeni
const SYNC_ISSUE_KEY = '_syncIssues';    // { key: bayt } - 8 KB sınırını aşanlar
function _isSyncableKey(key) { return !SYNC_EXCLUDE_KEYS.has(key) && !String(key).startsWith('_'); }
function _syncItemBytes(key, value) {
  try { return new TextEncoder().encode(key + JSON.stringify(value)).length; } catch (e) { return Infinity; }
}
async function _getSyncPending() {
  try { return (await chrome.storage.local.get(SYNC_PENDING_KEY))[SYNC_PENDING_KEY] || {}; } catch (e) { return {}; }
}
// Verilen anahtar/değerleri buluta yazar; sonuca göre bekleyen/sorunlu listesini günceller.
async function _syncWriteKeys(obj) {
  const res = { ok: [], failed: [], tooBig: [] };
  const batch = {};
  const sizes = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (!_isSyncableKey(k) || v === undefined) continue;
    sizes[k] = _syncItemBytes(k, v);
    if (sizes[k] > SYNC_ITEM_LIMIT) res.tooBig.push(k); else batch[k] = v;
  }
  const keys = Object.keys(batch);
  if (keys.length) {
    try { await chrome.storage.sync.set(batch); res.ok.push(...keys); }
    catch (e) {
      if (keys.length === 1) res.failed.push(keys[0]);
      else for (const k of keys) {
        try { await chrome.storage.sync.set({ [k]: batch[k] }); res.ok.push(k); } catch (e2) { res.failed.push(k); }
      }
      console.warn('[KickAlert] Sync write failed:', res.failed.join(', '), e.message);
    }
  }
  if (!res.ok.length && !res.failed.length && !res.tooBig.length) return res;
  await _withKeyLock(SYNC_PENDING_KEY, async () => {
    const d = await chrome.storage.local.get([SYNC_PENDING_KEY, SYNC_ISSUE_KEY]);
    const pend = d[SYNC_PENDING_KEY] || {}, iss = d[SYNC_ISSUE_KEY] || {};
    const before = JSON.stringify([Object.keys(pend).sort(), iss]);
    const now = Date.now();
    for (const k of res.ok) { delete pend[k]; delete iss[k]; }
    for (const k of res.failed) pend[k] = pend[k] || now;
    for (const k of res.tooBig) { pend[k] = pend[k] || now; iss[k] = sizes[k]; }
    if (JSON.stringify([Object.keys(pend).sort(), iss]) === before) return; // değişiklik yoksa yazma
    await chrome.storage.local.set({ [SYNC_PENDING_KEY]: pend, [SYNC_ISSUE_KEY]: iss });
  });
  return res;
}
// Toplu yerel yazımdan (içe aktarma, sıfırlama, geri alma) sonra: senkron açıksa buluta da yaz.
async function _mirrorBulkToSync(obj) {
  try {
    const on = (await chrome.storage.local.get('cloudSyncEnabled')).cloudSyncEnabled === true;
    if (on) await _syncWriteKeys(obj);
  } catch (e) { console.warn('[KickAlert] Bulk sync mirror failed:', e.message); }
}

const Storage = {
  async get(key) {
    const result = await chrome.storage.local.get(key);
    if (result[key] !== undefined) return result[key];
    return StorageDefaults[key] !== undefined ? StorageDefaults[key] : undefined;
  },

  async set(key, value) {
    // v2.1.0: storage.local.set quota aşımı veya başka hata atabilir.
    // Eklentinin çökmesini engellemek için sarıldı; hata olursa warn'la
    // ve sessizce devam et (eski veri korunur).
    try {
      await chrome.storage.local.set({ [key]: value });
    } catch (e) {
      console.warn('[KickAlert] Storage write failed:', key, e.message);
      return; // sync'e de yazma anlamsız - vazgeç
    }
    // Mirror to sync if enabled and key is syncable (v2.5.66: sınır ve hata takibiyle)
    if (_isSyncableKey(key) && await _syncOn()) {
      await _syncWriteKeys({ [key]: value });
    }
  },

  async remove(key) {
    await chrome.storage.local.remove(key);
    if (_isSyncableKey(key) && await _syncOn()) {
      try {
        await chrome.storage.sync.remove(key);
        await _withKeyLock(SYNC_PENDING_KEY, async () => {
          const d = await chrome.storage.local.get([SYNC_PENDING_KEY, SYNC_ISSUE_KEY]);
          const pend = d[SYNC_PENDING_KEY] || {}, iss = d[SYNC_ISSUE_KEY] || {};
          delete pend[key]; delete iss[key];
          await chrome.storage.local.set({ [SYNC_PENDING_KEY]: pend, [SYNC_ISSUE_KEY]: iss });
        });
      }
      catch (e) { console.warn('[KickAlert] Sync remove failed:', key, e.message); }
    }
  },

  // ─── Cloud Sync ───

  async getCloudSyncEnabled() {
    return (await this.get(StorageKeys.CLOUD_SYNC_ENABLED)) || false;
  },

  async setCloudSyncEnabled(enabled) {
    _syncEnabled = enabled; _syncKnown = true;
    await chrome.storage.local.set({ [StorageKeys.CLOUD_SYNC_ENABLED]: enabled });
    if (enabled) {
      this._listenForSyncChanges();
      // v2.3.7 FIX: Önceden burada SADECE _pushAllToSync() çağrılıyordu -
      // bu, yeni/temiz bir cihazda (yerel depolama boş) switch açıldığında,
      // buluttaki GERÇEK ayarları hiç okumadan, boş/varsayılan yerel veriyi
      // buluta yazıp mevcut bulut verisini SİLİYORDU. Şimdi önce buluttan
      // çekiyoruz (varsa gerçek veriyi yerel'e uyguluyoruz), SONRA push
      // ediyoruz (yerelde olup buluta hiç gitmemiş anahtarları ekliyoruz).
      // Sonuç: iki yönlü, veri kaybetmeyen bir birleştirme.
      await this.pullFromSync();
      await this._pushAllToSync();
    }
  },

  /**
   * v2.3.7: Manuel "Şimdi Senkronize Et" - kullanıcının popup'tan tetikleyebildiği,
   * açma/kapama switch'inden BAĞIMSIZ bir buton. Aynı güvenli sırayı izler:
   * önce pull (buluttaki başka cihaz değişikliklerini al), sonra push (yerelde
   * olup buluta gitmemiş anahtarları tamamla). Sync kapalıyken çağrılırsa
   * hiçbir şey yapmadan bunu bildirir.
   */
  async syncNow() {
    if (!(await _syncOn())) {
      return { success: false, reason: 'disabled' };
    }
    try {
      await this.pullFromSync();
      await this._pushAllToSync();
      return { success: true };
    } catch (e) {
      console.warn('[KickAlert] syncNow failed:', e.message);
      return { success: false, reason: 'error', message: e.message };
    }
  },

  async initSyncState() {
    _syncEnabled = await this.getCloudSyncEnabled(); _syncKnown = true;
    if (_syncEnabled) {
      this._listenForSyncChanges();
    }
  },

  /** Push all syncable local settings to chrome.storage.sync */
  async _pushAllToSync() {
    const allLocal = await chrome.storage.local.get(null);
    const toSync = {};
    for (const [key, value] of Object.entries(allLocal)) {
      if (_isSyncableKey(key)) toSync[key] = value;
    }
    // v2.5.66: tek büyük yazım yerine sınır kontrollü; 8 KB'ı aşan bir anahtar
    // artık diğer tüm anahtarların yazımını düşürmüyor.
    const r = await _syncWriteKeys(toSync);
    console.debug('[KickAlert] Cloud sync: pushed', r.ok.length, 'keys', r.failed.length ? `(failed: ${r.failed.join(',')})` : '', r.tooBig.length ? `(over 8KB: ${r.tooBig.join(',')})` : '');
    return r;
  },

  /** v2.5.66: Buluta yazılamamış (bekleyen) anahtarları tekrar dene */
  async flushSyncPending() {
    if (!(await _syncOn())) return;
    const pend = await _getSyncPending();
    const keys = Object.keys(pend);
    if (!keys.length) return;
    const local = await chrome.storage.local.get(keys);
    await _syncWriteKeys(local);
  },

  /** v2.5.66: Ayarlar'daki uyarı için - 8 KB sınırını aşan anahtarlar { key: bayt } */
  async getSyncIssues() {
    try { return (await chrome.storage.local.get(SYNC_ISSUE_KEY))[SYNC_ISSUE_KEY] || {}; } catch (e) { return {}; }
  },

  /** Pull all sync data and apply to local (for initial sync on new device) */
  async pullFromSync() {
    if (!(await _syncOn())) return;
    try {
      const syncData = await chrome.storage.sync.get(null);
      const pending = await _getSyncPending(); // v2.5.66: bu cihazdaki daha yeni değerler ezilmez
      const toLocal = {};
      for (const [key, value] of Object.entries(syncData)) {
        if (_isSyncableKey(key) && !pending[key]) {
          toLocal[key] = value;
        }
      }
      // v2.5.74: eski sürümden gelen kanal modları 'sessiz'i saklamazdı
      // (varsayılandı). Bulutta varsayılan yoksa eski anlamı koru.
      // Bulutta veri var ama varsayılan anahtarı yoksa veri eski sürümden gelir
      // (hiç zil ayarı yapılmamışsa channelSoundMode anahtarı da olmayabilir).
      if (Object.keys(toLocal).length > 0 && syncData[StorageKeys.DEFAULT_CHANNEL_MODE] === undefined && !pending[StorageKeys.DEFAULT_CHANNEL_MODE]) {
        toLocal[StorageKeys.DEFAULT_CHANNEL_MODE] = 'silent';
      }
      if (Object.keys(toLocal).length > 0) {
        // v2.5.88: buluttan gelen değer yereldekinden farklıysa hangi ayarın
        // değiştiği loglanır (b042 gibi bir geri dönüşü hemen görmek için)
        try {
          const cur = await chrome.storage.local.get(Object.keys(toLocal));
          const changed = Object.keys(toLocal).filter(k => cur[k] !== undefined && JSON.stringify(cur[k]) !== JSON.stringify(toLocal[k]));
          if (changed.length) {
            const msg = `Buluttan gelen değer yerel ayarı değiştirdi: ${changed.join(', ')}`;
            if (typeof KLog !== 'undefined' && KLog.info) KLog.info('SYNC-01', msg); else console.info('[KickAlert][SYNC-01] ' + msg);
          }
        } catch (e) {}
        await chrome.storage.local.set(toLocal);
        console.debug('[KickAlert] Cloud sync: pulled', Object.keys(toLocal).length, 'keys', Object.keys(pending).length ? `(kept local: ${Object.keys(pending).join(',')})` : '');
      }
      await this.flushSyncPending();
    } catch (e) {
      console.warn('[KickAlert] Cloud sync pull failed:', e.message);
    }
  },

  /** Listen for changes from other devices via chrome.storage.sync */
  _listenForSyncChanges() {
    if (_syncListenerAttached) return;
    _syncListenerAttached = true;
    chrome.storage.onChanged.addListener(async (changes, area) => {
      if (area !== 'sync' || !(await _syncOn())) return;
      const pending = await _getSyncPending(); // v2.5.66: buluta yazılamamış yerel değer ezilmez
      const toLocal = {};
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (_isSyncableKey(key) && !pending[key] && newValue !== undefined) {
          toLocal[key] = newValue;
        }
      }
      if (Object.keys(toLocal).length > 0) {
        chrome.storage.local.set(toLocal);
        console.debug('[KickAlert] Cloud sync: received', Object.keys(toLocal).length, 'keys from another device');
      }
    });
  },

  async getShowNotification() { return this.get(StorageKeys.SHOW_NOTIFICATION); },
  async setShowNotification(v) { return this.set(StorageKeys.SHOW_NOTIFICATION, v); },

  async getSoundVolume() { return this.get(StorageKeys.SOUND_VOLUME); },
  async setSoundVolume(v) { return this.set(StorageKeys.SOUND_VOLUME, v); },

  async getSuspendFromDate() { return this.get(StorageKeys.SUSPEND_FROM_DATE); },
  async setSuspendFromDate(v) { return this.set(StorageKeys.SUSPEND_FROM_DATE, v); },

  async getResetSuspendOnRestart() { return this.get(StorageKeys.RESET_SUSPEND_ON_RESTART); },
  async setResetSuspendOnRestart(v) { return this.set(StorageKeys.RESET_SUSPEND_ON_RESTART, v); },
  // v2.5.100: otomatik açılan sekme yayın taşınınca kapatılsın mı (varsayılan kapalı)
  async getRaidGuardClose() { return (await this.get(StorageKeys.RAID_GUARD_CLOSE)) === true; },
  async setRaidGuardClose(v) { return this.set(StorageKeys.RAID_GUARD_CLOSE, !!v); },

  async isDuplicateTabGuard() { return this.get(StorageKeys.DUPLICATE_TAB_GUARD); },
  async setDuplicateTabGuard(v) { return this.set(StorageKeys.DUPLICATE_TAB_GUARD, v); },

  async getAutoOpenChannels() { return this.get(StorageKeys.AUTO_OPEN_CHANNELS); },
  async isAutoOpenChannel(slug) {
    const channels = await this.getAutoOpenChannels();
    return channels[slug] === true;
  },
  async setAutoOpenChannel(slug, enabled) {
    return _withKeyLock(StorageKeys.AUTO_OPEN_CHANNELS, async () => {
      const channels = await this.getAutoOpenChannels();
      if (enabled) {
        channels[slug] = true;
      } else {
        delete channels[slug]; // BUG 11 FIX: Remove instead of storing false
      }
      return this.set(StorageKeys.AUTO_OPEN_CHANNELS, channels);
    });
  },

  async getAutoUnmute() { return this.get(StorageKeys.AUTO_UNMUTE); },
  async setAutoUnmute(v) { return this.set(StorageKeys.AUTO_UNMUTE, v); },

  async getCheckInterval() { return this.get(StorageKeys.CHECK_INTERVAL); },
  async setCheckInterval(v) { return this.set(StorageKeys.CHECK_INTERVAL, v); },

  async getNotificationHistory() { return this.get(StorageKeys.NOTIFICATION_HISTORY); },
  async addNotificationHistory(entry) {
    return _withKeyLock(StorageKeys.NOTIFICATION_HISTORY, async () => {
      const history = await this.getNotificationHistory();
      history.unshift(entry);
      if (history.length > 100) history.length = 100;
      return this.set(StorageKeys.NOTIFICATION_HISTORY, history);
    });
  },

  async getShowOfflineChannels() { return this.get(StorageKeys.SHOW_OFFLINE_CHANNELS); },
  async setShowOfflineChannels(v) { return this.set(StorageKeys.SHOW_OFFLINE_CHANNELS, v); },

  async getAutoRefreshPopup() { return this.get(StorageKeys.AUTO_REFRESH_POPUP); },
  async setAutoRefreshPopup(v) { return this.set(StorageKeys.AUTO_REFRESH_POPUP, v); },

  async getCustomSoundFile(type) {
    return this.get(type === 'main' ? StorageKeys.CUSTOM_SOUND_MAIN : StorageKeys.CUSTOM_SOUND_SUB);
  },
  async setCustomSoundFile(type, fileName, dataUrl) {
    const key = type === 'main' ? StorageKeys.CUSTOM_SOUND_MAIN : StorageKeys.CUSTOM_SOUND_SUB;
    return this.set(key, { fileName, dataUrl });
  },
  async clearCustomSoundFile(type) {
    const key = type === 'main' ? StorageKeys.CUSTOM_SOUND_MAIN : StorageKeys.CUSTOM_SOUND_SUB;
    return this.remove(key);
  },

  async getUserLanguage() { return this.get(StorageKeys.USER_LANGUAGE); },
  async setUserLanguage(v) { return this.set(StorageKeys.USER_LANGUAGE, v); },
  async getUseBrowserLanguage() { const v = await this.get(StorageKeys.USE_BROWSER_LANGUAGE); return v !== false; }, // default true
  async setUseBrowserLanguage(v) { return this.set(StorageKeys.USE_BROWSER_LANGUAGE, v); },

  async getDndEnabled() { return this.get(StorageKeys.DND_ENABLED); },
  async setDndEnabled(v) { return this.set(StorageKeys.DND_ENABLED, v); },
  async getDndStart() { return (await this.get(StorageKeys.DND_START)) || '23:00'; },
  async setDndStart(v) { return this.set(StorageKeys.DND_START, v); },
  async getDndEnd() { return (await this.get(StorageKeys.DND_END)) || '08:00'; },
  async setDndEnd(v) { return this.set(StorageKeys.DND_END, v); },
  async getDndMuteNotif() { const v = await this.get(StorageKeys.DND_MUTE_NOTIF); return v !== undefined ? v : true; },
  async setDndMuteNotif(v) { return this.set(StorageKeys.DND_MUTE_NOTIF, v); },
  async getDndMuteSound() { const v = await this.get(StorageKeys.DND_MUTE_SOUND); return v !== undefined ? v : true; },
  async setDndMuteSound(v) { return this.set(StorageKeys.DND_MUTE_SOUND, v); },
  async getDndMuteAutolaunch() { return this.get(StorageKeys.DND_MUTE_AUTOLAUNCH); },
  async setDndMuteAutolaunch(v) { return this.set(StorageKeys.DND_MUTE_AUTOLAUNCH, v); },

  async getSoundMode() { return (await this.get(StorageKeys.SOUND_MODE)) || 'extension'; },
  async setSoundMode(v) { return this.set(StorageKeys.SOUND_MODE, v); },

  async getDefaultChannelMode() {
    const v = (await chrome.storage.local.get(StorageKeys.DEFAULT_CHANNEL_MODE))[StorageKeys.DEFAULT_CHANNEL_MODE];
    return ['main', 'sub', 'silent', 'muted'].includes(v) ? v : 'silent'; // yoksa eski davranış
  },
  async setDefaultChannelMode(v) {
    if (!['main', 'sub', 'silent', 'muted'].includes(v)) return;
    return this.set(StorageKeys.DEFAULT_CHANNEL_MODE, v);
  },
  async getChannelSoundMode(slug) {
    const modes = (await this.get(StorageKeys.CHANNEL_SOUND_MODE)) || {};
    return modes[slug] || (await this.getDefaultChannelMode()); // v2.5.74: varsayılan ayarlanabilir
  },
  // v2.5.74: { mode, explicit } - explicit=false ise kanal varsayılanı izliyor.
  // Varsayılan 'muted' iken kullanıcının kanal için AÇIKÇA seçtiği otomatik
  // açma / kanal olayı bildirimleri engellenmez; sadece kanal zilinden yapılan
  // 'Bildirim yok' seçimi bunları da susturur (eski davranış).
  async getChannelSoundModeInfo(slug) {
    const modes = (await this.get(StorageKeys.CHANNEL_SOUND_MODE)) || {};
    if (modes[slug]) return { mode: modes[slug], explicit: true };
    return { mode: await this.getDefaultChannelMode(), explicit: false };
  },
  // v2.5.74: tüm kanallara tek mod. Önce mevcut durum yedeklenir (Geri al, 24 saat).
  // 'Bildirim yok' seçilirse bilinen her kanal AÇIKÇA susturulur: kanal zilinden
  // yapılan susturma gibi otomatik açmayı ve kanal olaylarını da durdurur
  // ("tüm bildirimleri kapat"). Diğer modlarda harita boşaltılıp varsayılan
  // değiştirilir (8 KB senkron sınırına yük bindirmemek için).
  async applyModeToAllChannels(mode) {
    if (!['main', 'sub', 'silent', 'muted'].includes(mode)) return { ok: false };
    return _withKeyLock(StorageKeys.CHANNEL_SOUND_MODE, async () => {
      const cur = await chrome.storage.local.get([StorageKeys.CHANNEL_SOUND_MODE, StorageKeys.DEFAULT_CHANNEL_MODE, '_cachedChannels']);
      const oldMap = cur[StorageKeys.CHANNEL_SOUND_MODE] || {};
      await chrome.storage.local.set({ [StorageKeys.CHANNEL_MODE_BACKUP]: { at: Date.now(), map: oldMap, def: cur[StorageKeys.DEFAULT_CHANNEL_MODE] || null } });
      const next = {};
      if (mode === 'muted') {
        const slugs = new Set(Object.keys(oldMap));
        (Array.isArray(cur._cachedChannels) ? cur._cachedChannels : []).forEach(c => { if (c && c.channelSlug) slugs.add(c.channelSlug); });
        slugs.forEach(sl => { next[sl] = 'muted'; });
      }
      await this.set(StorageKeys.CHANNEL_SOUND_MODE, next);
      await this.set(StorageKeys.DEFAULT_CHANNEL_MODE, mode);
      return { ok: true };
    });
  },
  async undoApplyModeToAll() {
    return _withKeyLock(StorageKeys.CHANNEL_SOUND_MODE, async () => {
      const b = (await chrome.storage.local.get(StorageKeys.CHANNEL_MODE_BACKUP))[StorageKeys.CHANNEL_MODE_BACKUP];
      if (!b || typeof b.map !== 'object' || Date.now() - (b.at || 0) > 24 * 3600e3) return { ok: false };
      await this.set(StorageKeys.CHANNEL_SOUND_MODE, b.map);
      if (b.def) await this.set(StorageKeys.DEFAULT_CHANNEL_MODE, b.def);
      else { await chrome.storage.local.remove(StorageKeys.DEFAULT_CHANNEL_MODE); try { if (await _syncOn()) await chrome.storage.sync.remove(StorageKeys.DEFAULT_CHANNEL_MODE); } catch (e) {} }
      await chrome.storage.local.remove(StorageKeys.CHANNEL_MODE_BACKUP);
      return { ok: true };
    });
  },
  async getAllChannelSoundModes() {
    // channelSoundMode key'inde { slug: mode } formatında saklanıyor
    return (await this.get(StorageKeys.CHANNEL_SOUND_MODE)) || {};
  },

  async setChannelSoundMode(slug, mode) {
    return _withKeyLock(StorageKeys.CHANNEL_SOUND_MODE, async () => {
      const modes = (await this.get(StorageKeys.CHANNEL_SOUND_MODE)) || {};
      // v2.5.74: varsayılan artık ayarlanabilir; kullanıcının seçimi (sessiz
      // dahil) her zaman açıkça saklanır, varsayılan değişse de korunur.
      modes[slug] = mode;
      return this.set(StorageKeys.CHANNEL_SOUND_MODE, modes);
    });
  },

  // v2.5.49: Kanal bazlı ek bildirim tercihleri (değişim, yayın bitti, raid,
  // kategori/anahtar kelime filtresi). Boş kalan kanal kaydı saklanmaz.
  async getChannelAlertPrefs() {
    const v = await this.get(StorageKeys.CHANNEL_ALERT_PREFS);
    return v && typeof v === 'object' ? v : {};
  },
  async getChannelAlertPref(slug) {
    const all = await this.getChannelAlertPrefs();
    return all[slug] || {};
  },
  async updateChannelAlertPref(slug, patch) {
    return _withKeyLock(StorageKeys.CHANNEL_ALERT_PREFS, async () => {
      const all = await this.getChannelAlertPrefs();
      const next = { ...(all[slug] || {}), ...patch };
      Object.keys(next).forEach(k => {
        const v = next[k];
        if (v === false || v === null || v === undefined || (Array.isArray(v) && v.length === 0)) delete next[k];
      });
      if (Object.keys(next).length) all[slug] = next; else delete all[slug];
      await this.set(StorageKeys.CHANNEL_ALERT_PREFS, all);
      return all[slug] || {};
    });
  },

  async getEventSound() {
    const v = await this.get(StorageKeys.EVENT_SOUND);
    return EVENT_SOUND_CHOICES.concat(['windows', 'silent']).includes(v) ? v : 'soft';
  },
  async setEventSound(v) { return this.set(StorageKeys.EVENT_SOUND, v); },
  // v2.5.99: olay türüne göre ses ('default' = genel olay sesi)
  async getEventSoundByType() {
    const v = (await this.get(StorageKeys.EVENT_SOUND_BY_TYPE)) || {};
    const ok = ['default'].concat(EVENT_SOUND_CHOICES, ['windows', 'silent']);
    const out = {};
    for (const k of ['change', 'end', 'raid', 'host']) out[k] = ok.includes(v[k]) ? v[k] : 'default';
    // v2.6.3: ödül bildirimi varsayılan olarak kendi sesiyle (duyan ödül olduğunu anlasın)
    out.reward = ok.includes(v.reward) ? v.reward : 'reward_coins';
    return out;
  },
  async setEventSoundForType(type, value) {
    if (!['change', 'end', 'raid', 'host', 'reward'].includes(type)) return;
    const cur = await this.getEventSoundByType();
    cur[type] = value;
    return this.set(StorageKeys.EVENT_SOUND_BY_TYPE, cur);
  },
  async getEventSoundVolume() {
    const v = Number(await this.get(StorageKeys.EVENT_SOUND_VOLUME));
    return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 60;
  },
  async setEventSoundVolume(v) { return this.set(StorageKeys.EVENT_SOUND_VOLUME, Math.max(0, Math.min(100, Math.round(+v || 0)))); },

  async getWatchTimeEnabled() { return (await this.get(StorageKeys.WATCH_TIME_ENABLED)) !== false; },
  async setWatchTimeEnabled(v) { return this.set(StorageKeys.WATCH_TIME_ENABLED, !!v); },

  async getFavoriteChannels() {
    return (await this.get(StorageKeys.FAVORITE_CHANNELS)) || {};
  },
  async isFavoriteChannel(slug) {
    const favs = await this.getFavoriteChannels();
    return favs[slug] === true;
  },
  async toggleFavoriteChannel(slug) {
    return _withKeyLock(StorageKeys.FAVORITE_CHANNELS, async () => {
      const favs = await this.getFavoriteChannels();
      if (favs[slug]) {
        delete favs[slug];
      } else {
        favs[slug] = true;
      }
      await this.set(StorageKeys.FAVORITE_CHANNELS, favs);
      return !!favs[slug];
    });
  },

  async getTheme() { return (await this.get(StorageKeys.THEME)) || 'dark'; },
  async setTheme(v) { return this.set(StorageKeys.THEME, v); },
  async getCardDensity() { return (await this.get(StorageKeys.CARD_DENSITY)) === 'compact' ? 'compact' : 'comfortable'; },
  async setCardDensity(v) { return this.set(StorageKeys.CARD_DENSITY, v === 'compact' ? 'compact' : 'comfortable'); },

  // ─── Channel Groups ───
  async getChannelGroups() { return (await this.get(StorageKeys.CHANNEL_GROUPS)) || []; },
  async setChannelGroups(groups) { return this.set(StorageKeys.CHANNEL_GROUPS, groups); },
  // v2.5.43: Bu üçü CHANNEL_GROUPS ve/veya CHANNEL_GROUP_MAP'i birlikte
  // okuyup değiştirdiği için tek bir ortak kilit anahtarı kullanıyoruz -
  // yoksa örn. bir kanalı gruba atarken aynı anda bir grup silinirse ikisi
  // birbirinin yazdığını eski bir kopyayla ezebilir.
  async addChannelGroup(name) {
    return _withKeyLock('_channelGroupsLock', async () => {
      const groups = await this.getChannelGroups();
      if (!groups.includes(name)) groups.push(name);
      return this.setChannelGroups(groups);
    });
  },
  async removeChannelGroup(name) {
    return _withKeyLock('_channelGroupsLock', async () => {
      let groups = await this.getChannelGroups();
      groups = groups.filter(g => g !== name);
      await this.setChannelGroups(groups);
      // Also unassign channels from deleted group
      const map = await this.getChannelGroupMap();
      for (const slug of Object.keys(map)) {
        if (map[slug] === name) delete map[slug];
      }
      return this.set(StorageKeys.CHANNEL_GROUP_MAP, map);
    });
  },
  async getChannelGroupMap() { return (await this.get(StorageKeys.CHANNEL_GROUP_MAP)) || {}; },
  async getChannelGroup(slug) {
    const map = await this.getChannelGroupMap();
    return map[slug] || null;
  },
  async setChannelGroup(slug, groupName) {
    return _withKeyLock('_channelGroupsLock', async () => {
      const map = await this.getChannelGroupMap();
      if (groupName) {
        map[slug] = groupName;
      } else {
        delete map[slug];
      }
      return this.set(StorageKeys.CHANNEL_GROUP_MAP, map);
    });
  },

  /**
   * Check if current time is within DND hours.
   */
  // ─── Viewer Anomaly History ───
  // v2.3.5: notifDelay UI'ı kaldırıldı, davranış her zaman "Hemen" (0).
  // Backward compatibility: getter her zaman 0 döner, setter no-op.
  // (Eski kullanıcının storage'da 5/10/15 değeri olsa bile yok sayılır.)
  async getNotifDelay() { return 0; },
  async setNotifDelay() { /* no-op: UI kaldırıldı */ },

  // v2.3.5: WS → tab açma güvenlik gecikmesi (saniye). İzinli: 3, 5, 7, 9.
  // Default 5 (yeni kullanıcılar için). Mevcut kullanıcının ayarı kaydedildiyse
  // o ayar korunur - sadece hiç set edilmemişse 5'e düşer.
  async getAutoOpenDelay() {
    const v = await this.get(StorageKeys.AUTO_OPEN_DELAY);
    return [3, 5, 7, 9].includes(v) ? v : 5;
  },
  async setAutoOpenDelay(v) {
    if (![3, 5, 7, 9].includes(v)) v = 5; // güvenlik: sadece izinli değerler
    return this.set(StorageKeys.AUTO_OPEN_DELAY, v);
  },

  // v2.3.5: Follow tab sıralama tercihi
  // by: 'kick' (varsayılan, Kick API sırası) | 'alphabetic' | 'liveTime' | 'viewers'
  // dir: 'asc' | 'desc'
  async getFollowSort() {
    const by = await this.get(StorageKeys.FOLLOW_SORT_BY);
    const dir = await this.get(StorageKeys.FOLLOW_SORT_DIR);
    return {
      by: ['kick', 'alphabetic', 'liveTime', 'viewers'].includes(by) ? by : 'kick',
      dir: ['asc', 'desc'].includes(dir) ? dir : 'desc',
    };
  },
  async setFollowSort(by, dir) {
    if (by) await this.set(StorageKeys.FOLLOW_SORT_BY, by);
    if (dir) await this.set(StorageKeys.FOLLOW_SORT_DIR, dir);
  },


  async getAnomalySettings() {
    const stored = await this.get(StorageKeys.ANOMALY_SETTINGS);
    return Object.assign({ enabled: false, spikeEnabled: true, spikeSensitivity: 'avg', notifyMode: 'both', dropEnabled: false, dropSensitivity: 'avg' }, stored || {});
  },
  async setAnomalySettings(obj) { return this.set(StorageKeys.ANOMALY_SETTINGS, obj); },

  async getViewerHistory() {
    return (await this.get('viewerHistory')) || {};
  },
  async setViewerHistory(obj) {
    return this.set('viewerHistory', obj);
  },

  async isDndActive() {
    const enabled = await this.getDndEnabled();
    if (!enabled) return false;
    const start = await this.getDndStart();
    const end = await this.getDndEnd();
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;
    // Handle overnight range (e.g. 23:00 - 08:00)
    if (startMins <= endMins) {
      return nowMins >= startMins && nowMins < endMins;
    } else {
      return nowMins >= startMins || nowMins < endMins;
    }
  },

  // ─── Chat Integration ───

  async getChatIntegrationEnabled() {
    return (await this.get(StorageKeys.CHAT_INTEGRATION_ENABLED)) || false;
  },

  async setChatIntegrationEnabled(enabled) {
    // v2.5.45 FIX: chatSettings ile aynı hata - doğrudan chrome.storage.local.set
    // kullanıyordu, this.set() üzerinden geçmediği için buluta hiç yansımıyordu.
    return this.set(StorageKeys.CHAT_INTEGRATION_ENABLED, enabled);
  },

  async getChatSettings() {
    const stored = await this.get(StorageKeys.CHAT_SETTINGS);
    const merged = Object.assign({
      filterBlur: false,       // false = hide, true = blur
      botFilter: false,
      botList: ['Nightbot', 'StreamElements', 'Moobot', 'Fossabot', 'KickBot', 'BotRix', 'Kicklet'], // v2.6.3: BotRix, Kicklet
      emojiFilter: false,
      emojiThreshold: 5,
      repeatFilter: false,
      repeatWindow: 60,
      repeatThreshold: 3,
      // Per-category switches (v1.9.10+). Existing lists with data auto-migrate to enabled.
      wordFilterEnabled: false,
      wordList: [],
      userFilterEnabled: false,
      userList: [],
      keywordEnabled: false,
      keywordList: [],
      favEnabled: false,
      favList: [],
      tagEnabled: false,
      tagUsername: '',
      broadcasterNotif: false,
      // v2.5.103: arka plan sohbet radarı
      radarEnabled: false,
      radarChannels: [],
      radarWords: [],
    }, stored || {});

    // ─── Migration for existing users (v1.9.10 chat panel upgrade) ───
    // If a user already has list items but no explicit enabled flag stored, auto-enable.
    // Only runs once - after first save, stored flags win.
    if (stored) {
      const migrations = [
        ['wordFilterEnabled', 'wordList'],
        ['userFilterEnabled', 'userList'],
        ['keywordEnabled', 'keywordList'],
        ['favEnabled', 'favList'],
        ['tagEnabled', 'tagUsername'],
      ];
      let migrated = false;
      for (const [flag, listKey] of migrations) {
        if (stored[flag] === undefined) {
          const v = stored[listKey];
          const hasData = Array.isArray(v) ? v.length > 0 : !!(v && String(v).trim());
          if (hasData) {
            merged[flag] = true;
            migrated = true;
          }
        }
      }
      if (migrated) {
        // Persist migrated flags so this runs only once. Yazma kuyruğuna alınıyor
        // ki eş zamanlı bir updateChatSetting çağrısıyla çakışıp birbirini ezmesin.
        try { await this.setChatSettings(merged); } catch (_) {}
      }
    }

    return merged;
  },

  async setChatSettings(settings) {
    // Kuyruğa al: önceki bir updateChatSetting/setChatSettings çağrısı henüz
    // bitmemişse, bu yazma onun tamamlanmasını bekler (stale-overwrite'ı önler).
    const task = _chatSettingsWriteChain.then(async () => {
      await chrome.storage.local.set({ [StorageKeys.CHAT_SETTINGS]: settings });
      await this._mirrorChatSettingsToSync(settings);
    });
    _chatSettingsWriteChain = task.catch(() => {});
    return task;
  },

  async updateChatSetting(key, value) {
    // Okuma + değiştirme + yazmayı ATOMİK yapmak için tek adımı da kuyruğa alıyoruz.
    // Böylece iki updateChatSetting çağrısı üst üste bindiğinde, ikincisi
    // birincinin yazdığı güncel veriyi okur; eski (stale) bir kopyayı geri yazıp
    // öncekini ezmez.
    const task = _chatSettingsWriteChain.then(async () => {
      const current = await this.getChatSettings();
      current[key] = value;
      await chrome.storage.local.set({ [StorageKeys.CHAT_SETTINGS]: current });
      await this._mirrorChatSettingsToSync(current);
      return current;
    });
    _chatSettingsWriteChain = task.catch(() => {});
    return task;
  },

  // v2.5.45 FIX: setChatSettings/updateChatSetting chrome.storage.local'a DOĞRUDAN
  // yazıyordu (Storage.set() üzerinden geçmiyordu), bu yüzden chatSettings hiçbir
  // zaman chrome.storage.sync'e yansımıyordu. Buluttaki kopya hep bayat/boş kalıyordu.
  // Her ~1 dakikada bir (alarm ile) service worker uyanıp initialize() → pullFromSync()
  // çalıştırdığında, bu bayat bulut kopyası yerel depoyu SESSİZCE eziyordu - kullanıcı
  // hiçbir şeye dokunmadan saatler sonra ayarların "sıfırlanmış" görünmesinin sebebi buydu.
  // Artık her chatSettings yazımı buluta da yansıyor, böylece pull hep güncel veriyi geri getiriyor.
  async _mirrorChatSettingsToSync(settings) {
    if (SYNC_EXCLUDE_KEYS.has(StorageKeys.CHAT_SETTINGS) || !(await _syncOn())) return;
    await _syncWriteKeys({ [StorageKeys.CHAT_SETTINGS]: settings });
  },

  // ─── v2.3.0: Bot Tracker ───

  async getBotTrackerEnabled() {
    return this.get(StorageKeys.BOT_TRACKER_ENABLED);
  },
  async setBotTrackerEnabled(v) {
    return this.set(StorageKeys.BOT_TRACKER_ENABLED, v);
  },

  async getBotTrackerNotify() {
    return this.get(StorageKeys.BOT_TRACKER_NOTIFY);
  },
  async setBotTrackerNotify(v) {
    return this.set(StorageKeys.BOT_TRACKER_NOTIFY, v);
  },

  // v2.3.0: Bot skoru popup'ta her zaman görünsün mü (default false)
  async getBotScoreAlwaysVisible() {
    return this.get(StorageKeys.BOT_SCORE_ALWAYS_VISIBLE);
  },
  async setBotScoreAlwaysVisible(v) {
    return this.set(StorageKeys.BOT_SCORE_ALWAYS_VISIBLE, v);
  },

  // chatroom_id cache: { slug → chatroomId }
  async getChatroomIdCache() {
    return (await this.get(StorageKeys.CHATROOM_ID_CACHE)) || {};
  },
  async getChatroomId(slug) {
    const cache = await this.getChatroomIdCache();
    return cache[slug] || null;
  },
  async setChatroomId(slug, chatroomId) {
    // v2.5.43: İki Kick sekmesi aynı anda açılırsa her ikisinin content
    // script'i bu cache'i eş zamanlı güncelleyebiliyordu - kilitlendi.
    return _withKeyLock(StorageKeys.CHATROOM_ID_CACHE, async () => {
      const cache = await this.getChatroomIdCache();
      cache[slug] = chatroomId;
      await this.set(StorageKeys.CHATROOM_ID_CACHE, cache);
    });
  },

  // v2.3.1 Plan F: channel_id cache (slug → channelId) - Pusher subscribe için.
  // Pusher 'channel.{channel_id}' format kullanır; bu chatroomId'den farklı.
  async getChannelIdCache() {
    return (await this.get('channelIdCache')) || {};
  },
  async getChannelId(slug) {
    const cache = await this.getChannelIdCache();
    return cache[slug] || null;
  },
  async setChannelId(slug, channelId) {
    return _withKeyLock('channelIdCache', async () => {
      const cache = await this.getChannelIdCache();
      cache[slug] = channelId;
      await this.set('channelIdCache', cache);
    });
  },

  // bot scores: { slug → { score, msgPerMin, ratio, computedAt } }
  async getBotScores() {
    return (await this.get(StorageKeys.BOT_SCORES)) || {};
  },
  async getBotScore(slug) {
    const scores = await this.getBotScores();
    return scores[slug] || null;
  },
  async setBotScore(slug, scoreData) {
    return _withKeyLock(StorageKeys.BOT_SCORES, async () => {
      const scores = await this.getBotScores();
      scores[slug] = scoreData;
      await this.set(StorageKeys.BOT_SCORES, scores);
    });
  },
  async removeBotScore(slug) {
    return _withKeyLock(StorageKeys.BOT_SCORES, async () => {
      const scores = await this.getBotScores();
      delete scores[slug];
      await this.set(StorageKeys.BOT_SCORES, scores);
    });
  },
};

// v2.5.17: Ayarları Dışa/İçe Aktar - kullanıcı eklentiyi yeniden kurduğunda
// (Bulut Senkronu kullanmıyorsa) tüm tercihlerini bir dosyadan geri
// yükleyebilsin. BİLİNÇLİ OLARAK HARİÇ TUTULANLAR:
//   - SUSPEND_FROM_DATE: belirli bir tarihe kadar geçerli, geri yüklenince
//     bayat/anlamsız bir zaman damgası olurdu
//   - NOTIFICATION_HISTORY, VIEWER_HISTORY: ayar değil, geçmiş kayıt/önbellek
//   - CHATROOM_ID_CACHE, BOT_SCORES: dahili önbellekler (_ önekli)
//   - EMAIL_LOGIN_NOTICE_DISMISSED, AUTH_SESSION_REJECTED: zaten "cihaza özel,
//     senkronize edilmez" olarak işaretli
//   - WHATSNEW_DISMISSED_VERSION, OPT_GROUP_COLLAPSED_STATE,
//     PREVIEW_FIRST_USE_STATE: tercih değil, arayüz durumu/onboarding bayrağı
const EXPORTABLE_SETTINGS_KEYS = [
  StorageKeys.SHOW_NOTIFICATION, StorageKeys.SOUND_VOLUME, StorageKeys.RESET_SUSPEND_ON_RESTART, StorageKeys.RAID_GUARD_CLOSE,
  StorageKeys.DUPLICATE_TAB_GUARD, StorageKeys.AUTO_OPEN_CHANNELS, StorageKeys.AUTO_UNMUTE,
  StorageKeys.CHECK_INTERVAL, StorageKeys.SHOW_OFFLINE_CHANNELS, StorageKeys.AUTO_REFRESH_POPUP,
  StorageKeys.CUSTOM_SOUND_MAIN, StorageKeys.CUSTOM_SOUND_SUB, StorageKeys.USER_LANGUAGE,
  StorageKeys.USE_BROWSER_LANGUAGE, StorageKeys.DND_ENABLED, StorageKeys.DND_START, StorageKeys.DND_END,
  StorageKeys.DND_MUTE_NOTIF, StorageKeys.DND_MUTE_SOUND, StorageKeys.DND_MUTE_AUTOLAUNCH,
  StorageKeys.SOUND_MODE, StorageKeys.CHANNEL_SOUND_MODE, StorageKeys.DEFAULT_CHANNEL_MODE, StorageKeys.FAVORITE_CHANNELS,
  StorageKeys.CLOUD_SYNC_ENABLED, StorageKeys.THEME, StorageKeys.CARD_DENSITY, StorageKeys.SPECIAL_DAY_ICONS, StorageKeys.CHANNEL_GROUPS,
  StorageKeys.CHANNEL_GROUP_MAP, StorageKeys.ANOMALY_SETTINGS, StorageKeys.NOTIF_DELAY,
  StorageKeys.AUTO_OPEN_DELAY, StorageKeys.FOLLOW_SORT_BY, StorageKeys.FOLLOW_SORT_DIR,
  StorageKeys.CHAT_INTEGRATION_ENABLED, StorageKeys.CHAT_SETTINGS, StorageKeys.BOT_TRACKER_ENABLED,
  StorageKeys.BOT_TRACKER_NOTIFY, StorageKeys.BOT_SCORE_ALWAYS_VISIBLE, StorageKeys.AD_BLOCK_ENABLED,
  StorageKeys.CHANNEL_THUMBNAILS_ENABLED, StorageKeys.GROUP_FILTER_EXPANDED,
  StorageKeys.CHANNEL_ALERT_PREFS, StorageKeys.WATCH_TIME_ENABLED,
  StorageKeys.EVENT_SOUND, StorageKeys.EVENT_SOUND_VOLUME, StorageKeys.EVENT_SOUND_BY_TYPE,
  StorageKeys.NOTIF_STAY_OPEN, StorageKeys.MISSED_SUMMARY, StorageKeys.AD_BLOCK_STREAM, StorageKeys.AD_BLOCK_PAGE, StorageKeys.REMEMBER_VOLUME, // v2.6.2
  StorageKeys.REWARD_NOTIF, // v2.6.3
  StorageKeys.STREAK_REMIND, // v2.6.3
  StorageKeys.REWARD_AUTO_CLAIM, // v2.6.4
];

const SETTINGS_EXPORT_FORMAT_VERSION = 1;

// v2.5.38: chrome.storage.local.get/set için, chrome.runtime.lastError'ı
// kontrol edip reddeden küçük bir sarmalayıcı. Önceki hali (çıplak
// `new Promise(resolve => chrome.storage.local.set(data, resolve))`) bir
// kota/izin hatasında lastError set edilse bile resolve() çağrılmaya
// devam ettiği için "sessizce başarılı gibi görünme" riski taşıyordu;
// bazı durumlarda ise callback hiç tetiklenmeyip Promise sonsuza kadar
// askıda kalabiliyordu. Bu, özellikle Ayarları İçe Aktar akışında
// kullanıcıya hiçbir hata göstermeden "hiçbir şey olmamış" bir deneyime
// yol açabiliyordu.
function storageGet(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(keys, (result) => {
      if (chrome.runtime.lastError) { reject(new Error(chrome.runtime.lastError.message || 'storage.get failed')); return; }
      resolve(result);
    });
  });
}
function storageSet(items) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(items, () => {
      if (chrome.runtime.lastError) { reject(new Error(chrome.runtime.lastError.message || 'storage.set failed')); return; }
      resolve();
    });
  });
}
function storageRemove(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.remove(keys, () => {
      if (chrome.runtime.lastError) { reject(new Error(chrome.runtime.lastError.message || 'storage.remove failed')); return; }
      resolve();
    });
  });
}

async function exportSettingsToObject() {
  const data = await storageGet(EXPORTABLE_SETTINGS_KEYS);
  // v2.5.19: En son dışa aktarma zamanını kaydet - kullanıcı "en son ne zaman
  // yedek aldım?" diye merak ettiğinde gösterebilelim.
  await storageSet({ [StorageKeys.LAST_EXPORT_TIMESTAMP]: Date.now() });
  return {
    kickAlertSettingsExport: true,
    exportFormatVersion: SETTINGS_EXPORT_FORMAT_VERSION,
    extensionVersion: chrome.runtime.getManifest().version,
    exportedAt: new Date().toISOString(),
    settings: data,
  };
}

async function getLastExportTimestamp() {
  const result = await storageGet(StorageKeys.LAST_EXPORT_TIMESTAMP);
  return result[StorageKeys.LAST_EXPORT_TIMESTAMP] || null;
}

// v2.5.19: İçe aktarma ve Sıfırlama gibi YIKICI (mevcut ayarların üzerine
// yazan) işlemlerden HEMEN ÖNCE çağrılır - sadece DEĞİŞECEK anahtarların
// MEVCUT değerlerini bir "geri al" yedeği olarak saklar. Sonradan
// restorePreChangeSnapshot() ile tek tıkla geri alınabilir. Kendisi
// EXPORTABLE_SETTINGS_KEYS'in dışında (internal), dışa aktarılmaz.
async function createPreChangeSnapshot(affectedKeys) {
  const current = await storageGet(affectedKeys);
  await storageSet({
    [StorageKeys.PRE_IMPORT_SNAPSHOT]: { timestamp: Date.now(), keys: current },
  });
}

async function hasPreChangeSnapshot() {
  const result = await storageGet(StorageKeys.PRE_IMPORT_SNAPSHOT);
  return !!(result[StorageKeys.PRE_IMPORT_SNAPSHOT] && result[StorageKeys.PRE_IMPORT_SNAPSHOT].keys);
}

// Döndürür: { ok: true } ya da { ok: false, error: 'NO_SNAPSHOT' }
// Tek seferlik "geri al" - kullanıldıktan sonra yedek temizlenir (üst üste
// geri almanın anlamı olmadığı için, established "undo" mantığıyla tutarlı).
async function restorePreChangeSnapshot() {
  const result = await storageGet(StorageKeys.PRE_IMPORT_SNAPSHOT);
  const snapshot = result[StorageKeys.PRE_IMPORT_SNAPSHOT];
  if (!snapshot || !snapshot.keys) return { ok: false, error: 'NO_SNAPSHOT' };
  await storageSet(snapshot.keys);
  await _mirrorBulkToSync(snapshot.keys); // v2.5.66
  await storageRemove(StorageKeys.PRE_IMPORT_SNAPSHOT);
  return { ok: true };
}

// Döndürür: { ok: true, importedCount } ya da { ok: false, error }
async function importSettingsFromObject(obj) {
  if (!obj || obj.kickAlertSettingsExport !== true || typeof obj.settings !== 'object') {
    return { ok: false, error: 'INVALID_FILE' };
  }
  if (typeof obj.exportFormatVersion !== 'number' || obj.exportFormatVersion > SETTINGS_EXPORT_FORMAT_VERSION) {
    return { ok: false, error: 'UNSUPPORTED_VERSION' };
  }
  // Sadece bilinen, dışa aktarılabilir anahtarları yaz - dosyada başka/zararlı
  // bir anahtar olsa bile (elle düzenlenmiş olabilir) yoksayılır.
  const toWrite = {};
  let importedCount = 0;
  for (const key of EXPORTABLE_SETTINGS_KEYS) {
    if (Object.prototype.hasOwnProperty.call(obj.settings, key)) {
      toWrite[key] = obj.settings[key];
      importedCount++;
    }
  }
  if (importedCount === 0) return { ok: false, error: 'EMPTY' };
  // v2.5.74: eski yedeklerde varsayılan kanal modu yok ve 'sessiz' kanallar
  // saklanmazdı; o dosyanın anlamını korumak için 'sessiz' varsayılanı yaz.
  // (Hiç zil ayarı yapmamış eski kullanıcının dosyasında channelSoundMode da yoktur;
  // bu yüzden karar sadece varsayılan anahtarının yokluğuna göre verilir.)
  if (!Object.prototype.hasOwnProperty.call(toWrite, StorageKeys.DEFAULT_CHANNEL_MODE)) {
    toWrite[StorageKeys.DEFAULT_CHANNEL_MODE] = 'silent';
  }
  // v2.5.19: Üzerine yazmadan HEMEN ÖNCE, sadece değişecek anahtarların
  // mevcut halini yedekle - kullanıcı yanlış dosyayı seçtiyse tek tıkla geri dönebilsin.
  try {
    await createPreChangeSnapshot(Object.keys(toWrite));
    await storageSet(toWrite);
    await _mirrorBulkToSync(toWrite); // v2.5.66: yoksa bir sonraki açılışta buluttaki eski kopya geri gelirdi
  } catch (e) {
    // v2.5.38: Artık storage yazma hatası (kota aşımı, izin sorunu vb.)
    // burada YAKALANIYOR ve çağıran tarafa açıkça bildiriliyor - sessizce
    // "hiçbir şey olmamış" gibi görünmüyor.
    return { ok: false, error: (e && e.message) || 'STORAGE_WRITE_FAILED' };
  }
  return { ok: true, importedCount };
}

// v2.5.19: Tüm dışa aktarılabilir ayarları varsayılan değerlerine döndürür.
// Aynı güvenlik-ağı mekanizmasını (createPreChangeSnapshot) kullanır.
async function resetSettingsToDefaults() {
  const toWrite = {};
  for (const key of EXPORTABLE_SETTINGS_KEYS) {
    if (Object.prototype.hasOwnProperty.call(StorageDefaults, key)) {
      toWrite[key] = StorageDefaults[key];
    }
  }
  // v2.5.74: varsayılan kanal modu kurulum türüne göre (yeni kurulum: kapalı, güncelleme: sessiz)
  try {
    const inst = (await chrome.storage.local.get(StorageKeys.INSTALL_DEFAULT_MODE))[StorageKeys.INSTALL_DEFAULT_MODE];
    toWrite[StorageKeys.DEFAULT_CHANNEL_MODE] = inst === 'muted' ? 'muted' : 'silent';
  } catch (e) {}
  try {
    await createPreChangeSnapshot(Object.keys(toWrite));
    await storageSet(toWrite);
    await _mirrorBulkToSync(toWrite); // v2.5.66
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'STORAGE_WRITE_FAILED' };
  }
  return { ok: true };
}
