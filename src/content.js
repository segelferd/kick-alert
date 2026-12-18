/**
 * KickAlert - Content Script
 * 1) Auto-unmute functionality for kick.com.
 * 2) Plan C (v2.3.1): API Proxy - background SW'in fetchKick'i bu sekmeyi
 *    proxy olarak kullanır. Cloudflare için 'gerçek tarayıcı sekmesi' olduğumuz
 *    için 403 baskısı kırılır.
 * © 2025 Segelferd. All rights reserved.
 */

// ─── v2.5.62: Eklenti bağlamı koruması ───
// Eklenti güncellenince / yeniden yüklenince açık kick.com sekmelerindeki eski
// içerik betiği "yetim" kalır; chrome.runtime.sendMessage bu durumda Promise
// reddetmek yerine ANINDA "Extension context invalidated" hatası fırlatır ve
// .catch() bunu yakalayamaz (chrome://extensions → Hatalar'a düşer). Tüm
// mesajlar bu yardımcıdan geçer; bağlam kopmuşsa sessizce hiçbir şey yapmaz.
function kaContextAlive() {
  try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
}
function kaSend(msg) {
  if (!kaContextAlive()) return;
  try {
    const p = chrome.runtime.sendMessage(msg);
    if (p && typeof p.catch === 'function') p.catch(() => { /* SW uykuda olabilir */ });
  } catch (e) { /* bağlam koptu */ }
}

// ─── 1) Auto-unmute (mevcut) ───
(async function () {
  const result = await chrome.storage.local.get(['autoUnmute', 'rememberVolume', '_lastVolume']);
  if (!result.autoUnmute) return;

  // v2.6.2: Ses seviyesini hatırla. Kick yeni sekmede sesi her zaman %100
  // açıyor; kullanıcının son elle ayarladığı seviye saklanıp sesi açarken uygulanır.
  // Sadece kullanıcı girdisinden (tık, tuş, tekerlek) hemen sonraki değişiklikler
  // kaydedilir, böylece Kick'in ya da bizim yaptığımız değişiklikler karışmaz.
  const rememberVol = result.rememberVolume !== false;
  const savedVol = Number(result._lastVolume);
  const hasSavedVol = rememberVol && savedVol > 0 && savedVol <= 1;
  let lastInput = 0;
  if (rememberVol) {
    let saveTimer = null;
    const markInput = () => { lastInput = Date.now(); };
    ['pointerdown', 'keydown', 'wheel'].forEach(t => document.addEventListener(t, markInput, { capture: true, passive: true }));
    document.addEventListener('volumechange', (e) => {
      const v = e.target;
      if (!(v instanceof HTMLMediaElement) || v.muted || !(v.volume > 0)) return;
      if (Date.now() - lastInput > 1500) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (!kaContextAlive()) return;
        try { chrome.storage.local.set({ _lastVolume: Math.round(v.volume * 100) / 100 }); } catch (err) {}
      }, 400);
    }, true);
  }

  let volApplied = false;
  const applySavedVol = (video) => {
    if (!hasSavedVol || volApplied) return;
    volApplied = true;
    try { video.volume = savedVol; } catch (e) {}
    // Kick oynatıcısı yüklenirken sesi kendi değerine çekebiliyor; bir kez daha uygula
    setTimeout(() => { try { if (!video.muted && Math.abs(video.volume - savedVol) > 0.01 && Date.now() - lastInput > 1500) video.volume = savedVol; } catch (e) {} }, 1500);
  };
  const observer = new MutationObserver(() => {
    const video = document.querySelector('video');
    // v2.6.2: oynatıcı sesli başladıysa (site izni) da son seviyeyi uygula; sessiz
    // başlama yolu aşağıda eskisi gibi çalışır.
    if (video && !video.muted && video.readyState > 0) applySavedVol(video);
    if (video && video.muted) {
      video.muted = false;
      applySavedVol(video);
      observer.disconnect();
      // v2.3.27: Tarayıcının otomatik oynatma politikası, kullanıcı etkileşimi
      // olmayan sekmelerde (örn. "Otomatik Aç" ile arka planda açılan sekmeler)
      // sesi açma girişimini engelleyip videoyu DURDURUYOR - sessiz ama oynayan
      // bir video yerine tamamen donmuş bir video elde ediyorduk. Kısa bir süre
      // sonra videonun durdurulup durdurulmadığını kontrol ediyoruz; durduysa
      // sessize geri dönüp oynatmayı devam ettiriyoruz - en azından akış kesilmesin.
      setTimeout(() => {
        if (video.paused) {
          video.muted = true;
          video.play().catch(() => {});
        }
      }, 300);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 30000);
})();

// v2.6.3: Kick'in "Ödülünü al" düğmesi (üst menüdeki ödül penceresi). Bildirimden
// gelindiyse (adreste ka_rewards=1) sayfa hazır olunca bir kez açılır.
function kaOpenRewards(tries = 30) {
  const b = document.querySelector('nav button[aria-haspopup="dialog"]');
  if (b) { if (b.getAttribute('aria-expanded') !== 'true') b.click(); return; }
  if (tries > 0) setTimeout(() => kaOpenRewards(tries - 1), 500);
}
try {
  const u = new URL(location.href);
  if (u.searchParams.get('ka_rewards') === '1') {
    u.searchParams.delete('ka_rewards');
    history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
    kaOpenRewards();
  }
} catch (e) {}

// v2.6.3: Ödül bildirimi için Kick'in anlık kanalı (private-<kullanıcı id>).
// Bağlantıyı arka plan değil bu sekme açar: Kick'in Centrifugo sunucusu sadece
// kick.com kaynaklı bağlantıyı kabul ediyor. Jetonları arka plan verir; birden
// çok Kick sekmesi açıksa sadece biri ("sahip") bağlanır. Sadece ödül olayı
// arka plana iletilir; başka hiçbir veri okunmaz ya da gönderilmez.
// var (const değil): eklenti güncellemesinde ve tarayıcı açılışında betik aynı dünyaya yeniden
// enjekte edilir; const 'already declared' hatası verip ikinci kopyanın hiç çalışmamasına yol açıyordu.
// Yeniden çalışmada önceki kopyanın açık soketi kapatılır, durum sıfırdan başlar.
var KA_RW_URL_RE = /^wss:\/\/realtime\.[a-z0-9-]+\.platform\.kick\.com\/connection\/websocket$/;
if (typeof kaRw !== 'undefined' && kaRw && kaRw.ws) { try { kaRw.ws.close(); } catch (e) {} }
var kaRw = { ws: null, connected: false, exp: 0, fail: 0, lastMsg: 0, channel: '' };
function kaRwClose() {
  const ws = kaRw.ws;
  kaRw.ws = null; kaRw.connected = false;
  if (ws) { try { ws.close(1000); } catch (e) {} }
}
function kaRwOpen() {
  return !!(kaRw.ws && kaRw.ws.readyState === 1 && kaRw.connected && Date.now() - kaRw.lastMsg < 70000);
}
function kaRwStart(cfg) {
  if (!cfg || !KA_RW_URL_RE.test(cfg.url || '') || !/^private-\d{1,15}$/.test(cfg.channel || '') ||
      typeof cfg.ctok !== 'string' || typeof cfg.stok !== 'string') return;
  kaRwClose();
  let ws;
  try { ws = new WebSocket(cfg.url); } catch (e) { kaRw.fail++; return; }
  kaRw.ws = ws; kaRw.exp = cfg.exp || 0; kaRw.channel = cfg.channel; kaRw.lastMsg = Date.now(); kaRw.staleLogged = false;
  ws.onopen = () => {
    try {
      ws.send(JSON.stringify({ connect: { token: cfg.ctok, name: 'js' }, id: 1 }) + '\n' +
              JSON.stringify({ subscribe: { channel: cfg.channel, token: cfg.stok }, id: 2 }));
    } catch (e) {}
  };
  ws.onmessage = (e) => {
    if (kaRw.ws !== ws) return;
    if (!kaContextAlive()) { kaRwClose(); return; }
    kaRw.lastMsg = Date.now();
    const lines = String(e.data || '').split('\n');
    for (const line of lines) {
      if (!line) continue;
      if (line === '{}') { try { ws.send('{}'); } catch (er) {} continue; } // Centrifugo ping
      let m; try { m = JSON.parse(line); } catch (er) { continue; }
      if (m.id === 1 && m.connect) { kaRw.connected = true; continue; }
      if ((m.id === 1 || m.id === 2) && m.error) { kaRw.fail++; kaSend({ type: 'REWARD_RT_STATE', state: `hata ${m.id === 1 ? 'bağlantı' : 'abonelik'} ${m.error.code || ''}` }); kaRwClose(); return; }
      if (m.id === 2 && m.subscribe) { kaRw.fail = 0; kaSend({ type: 'REWARD_RT_STATE', state: 'bağlandı, dinliyor' }); continue; }
      const push = m.push;
      if (!push || push.channel !== kaRw.channel) continue;
      if (push.disconnect || push.unsubscribe) { kaRwClose(); return; }
      const ev = push.pub && push.pub.data && push.pub.data.event;
      if (typeof ev === 'string' && /gamification/i.test(ev)) kaSend({ type: 'REWARD_PUSH', event: ev.slice(0, 120) });
    }
  };
  ws.onclose = (ev) => {
    if (kaRw.ws !== ws) return;
    kaSend({ type: 'REWARD_RT_STATE', state: `kapandı (${ev && ev.code}${kaRw.connected ? '' : ', bağlanamadan'})` });
    if (!kaRw.connected) kaRw.fail++;
    kaRw.ws = null; kaRw.connected = false;
  };
  ws.onerror = () => {};
}
async function kaRewardTick() {
  if (!kaContextAlive()) { kaRwClose(); return; }
  let r = null;
  // Teşhis: bağlantı açık görünüp 70 sn'dir hiç mesaj (Kick ping'i dahil) gelmediyse kaydet
  if (kaRw.ws && kaRw.ws.readyState === 1 && kaRw.connected && Date.now() - kaRw.lastMsg >= 70000 && !kaRw.staleLogged) {
    kaRw.staleLogged = true;
    kaSend({ type: 'REWARD_RT_STATE', state: `sessiz kaldı (${Math.round((Date.now() - kaRw.lastMsg) / 1000)} sn mesaj yok), yenilenecek` });
  }
  try {
    r = await chrome.runtime.sendMessage({ type: 'REWARD_TICK', rt: { open: kaRwOpen(), exp: kaRw.exp, fail: kaRw.fail } });
  } catch (e) { return; }
  if (!r) return;
  if (r.stop) { kaRwClose(); kaRw.fail = 0; return; }
  if (r.rt) kaRwStart(r.rt);
}
window.addEventListener('pagehide', kaRwClose);

// ─── 2) Plan C: API Proxy - background SW'in fetchKick proxy isteklerine cevap ───
//
// Background SW şu mesajı atar:
//   { type: 'KICK_API_PROXY_FETCH', url: '...', headers: {Authorization: 'Bearer ...', ...} }
// Biz cevap olarak şunu döneriz:
//   { ok: true, status: 200, body: '<json text>', headers: {<key:val>} }
//   veya { ok: false, error: '<msg>', status?: <num> }
//
// v2.3.1 fix: SW'den gelen headers (Authorization Bearer dahil) MUTLAKA fetch'e
// iletilmeli, yoksa kick.com 401 döner. Eski sürümde headers eklenmiyordu.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // v2.6.3: ödül hazır bildirimine tıklandı: Kick'in ödül penceresini aç
  if (msg && msg.type === 'KA_OPEN_REWARDS') { kaOpenRewards(); return false; }
  // v2.6.3: arka plan, yeniden enjekte etmeden önce bu sekmede canlı bir kopya var mı diye sorar
  if (msg && msg.type === 'KA_PING') { try { sendResponse({ ok: 1 }); } catch (e) {} return false; }
  // v2.6.4: Otomatik ödül alma. Kick'in "Talep et" düğmesinin attığı isteğin aynısı;
  // sayfadan gittiği için kick.com kaynaklıdır. Sadece ödül kimliği ve oturum jetonu kullanılır.
  if (msg && msg.type === 'KA_CLAIM_REWARD') {
    const id = String(msg.id || '');
    const token = String(msg.token || '');
    if (!/^[0-9a-f][0-9a-f-]{7,63}$/i.test(id) || !token) { try { sendResponse({ status: 0, error: 'badid' }); } catch (e) {} return false; }
    (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const r = await fetch('https://web.kick.com/api/v1/gamification/challenges/' + encodeURIComponent(id) + '/claim', {
          method: 'POST',
          headers: { 'Accept': 'application/json', 'X-App-Platform': 'web', 'Authorization': 'Bearer ' + token },
          credentials: 'include', signal: ctrl.signal,
        });
        let body = null;
        try { body = await r.json(); } catch (e) {}
        sendResponse({ status: r.status, body });
      } catch (e) {
        sendResponse({ status: 0, error: (e && e.name === 'AbortError') ? 'timeout' : 'net' });
      } finally { clearTimeout(timer); }
    })();
    return true;
  }
  if (msg && msg.type === 'KICK_API_PROXY_FETCH' && typeof msg.url === 'string') {
    (async () => {
      try {
        // Sadece kick.com domain'ine izin ver - güvenlik koruması
        const url = new URL(msg.url);
        if (url.hostname !== 'kick.com' && !url.hostname.endsWith('.kick.com')) {
          sendResponse({ ok: false, error: 'Only kick.com URLs allowed' });
          return;
        }
        const resp = await fetch(msg.url, {
          method: 'GET',
          credentials: 'include',
          headers: msg.headers || {},  // v2.3.1 fix: SW'den gelen Authorization vb. iletilir
        });
        const body = await resp.text();
        // Response header'larından önemli olanları yakala (Retry-After vb.)
        const respHeaders = {};
        // v2.5.80: Firefox'ta içerik betiğinin fetch yanıtı sayfa bölmesinden
        // gelebiliyor; headers.entries() yineleyicisi "is not iterable" hatası
        // verip her proxy isteğini düşürüyordu (Plan C Firefox'ta hiç çalışmıyordu).
        // forEach her iki tarayıcıda çalışır; o da olmazsa gereken başlıklar tek tek.
        try {
          resp.headers.forEach((v, k) => { respHeaders[String(k).toLowerCase()] = v; });
        } catch (e) {
          for (const k of ['retry-after', 'content-type', 'cf-mitigated', 'cf-ray']) {
            try { const v = resp.headers.get(k); if (v != null) respHeaders[k] = v; } catch (e2) {}
          }
        }
        sendResponse({
          ok: resp.ok,
          status: resp.status,
          body: body,
          headers: respHeaders,
        });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true; // async response
  }
  // Diğer mesaj tipleri için no-op
});

// ─── 3) Plan F (v2.3.1): channel_id harvest - sayfa context'inden ───
//
// Pusher WebSocket subscribe için channel_id gerekli. SW'den /api/v2/channels/{slug}
// çağırmak Cloudflare 403 riski taşıyor (peak saatte). AMA content script SAYFA
// context'inde çalışıyor → sayfa cf_clearance cookie'sine sahip → 403 ALMAZ.
//
// Kullanıcı bir kanal sayfası açtığında (kick.com/{slug}), o slug'ın channel_id'sini
// sayfa context'inde çekip SW'ye iletiyoruz. SW bunu kalıcı cache'ler. Sıfır SW-API
// baskısı ile Plan F'in yakıtı (channel_id) toplanmış olur.
(async function harvestChannelIdFromPage() {
  try {
    // Sadece kanal sayfalarında çalış: kick.com/{slug}
    // Hariç tutulan path'ler: ana sayfa, /browse, /following, /category vb.
    const path = location.pathname.replace(/^\/+|\/+$/g, ''); // baştaki/sondaki / temizle
    if (!path) return; // ana sayfa
    const slug = path.split('/')[0].toLowerCase();

    // Slug olmayan bilinen route'ları atla
    const NON_CHANNEL_ROUTES = new Set([
      'browse', 'following', 'category', 'categories', 'search', 'clips',
      'subscriptions', 'messages', 'settings', 'wallet', 'dashboard',
      'help', 'about', 'careers', 'partners', 'community', 'discover',
    ]);
    if (NON_CHANNEL_ROUTES.has(slug)) return;
    // Slug formatı kontrolü (Kick kullanıcı adları: harf/rakam/_/- )
    if (!/^[a-z0-9_-]{2,32}$/.test(slug)) return;

    // Sayfa context'inde channel verisini çek (cf_clearance korumalı → 403 yok)
    const resp = await fetch(`https://kick.com/api/v2/channels/${slug}`, {
      method: 'GET',
      credentials: 'include',
      headers: { 'Accept': 'application/json' },
    });
    if (!resp.ok) return; // 403/404 - sessiz, harvest fallback devreye girer
    const data = await resp.json();
    const channelId = data?.id ?? null;
    const chatroomId = data?.chatroom?.id ?? null;
    if (!channelId) return;

    // SW'ye ilet - kalıcı cache + Pusher subscribe
    kaSend({
      type: 'CHANNEL_ID_HARVESTED',
      slug,
      channelId,
      chatroomId,
    }); // SW uykuda olabilir, sorun değil - sonra tekrar denenir
  } catch (e) {
    // Sessiz - sayfa context'i hatası kritik değil
  }
})();

// ─── 4) Reklam Engelleme (DENEYSEL, v2.3.18) - ayar köprüsü ───
//
// adblock-worker-hook.js (MAIN dünya) reklam mantığını çalıştırır, ama Chrome
// storage'a MAIN dünyadan erişilemez. Bu köprü, ISOLATED dünyada storage'ı
// okuyup postMessage + localStorage ile MAIN dünyaya iletir. Jeton (nonce)
// sahte config mesajlarını engellemek için kullanılıyor (worker-hook.js
// içindeki mantıkla birebir aynı doğrulama).
(async function adBlockConfigBridge() {
  try {
    const result = await chrome.storage.local.get(['adBlockEnabled', 'adBlockStream', 'adBlockPage']);
    const enabled = result.adBlockEnabled === true;
    // v2.6.2: alt ayarlar (varsayılan açık; eski kullanıcıda davranış aynı)
    const abState = { m: enabled, s: result.adBlockStream !== false, p: result.adBlockPage !== false };
    const writeAbFlags = () => {
      const v = abState.m && abState.s, pg = abState.m && abState.p;
      try { localStorage.setItem('__ka_ab_video', v ? '1' : '0'); } catch (e) {}
      try { localStorage.setItem('__ka_ab_vod', v ? '1' : '0'); } catch (e) {}
      try { localStorage.setItem('__ka_ab_page', pg ? '1' : '0'); } catch (e) {}
      return v;
    };
    // localStorage bayrakları - worker sarmalama kararı document_start'ta,
    // storage.local'ı bekleyemeden ÖNCE alınıyor, bu yüzden senkron okunabilir
    // bir yere de yazmamız lazım.
    const videoOn = writeAbFlags();

    // v2.5.14: TEŞHİS LOGU - chrome.storage.local'dan GERÇEKTE ne okunduğunu
    // ve localStorage'a ne yazıldığını görmemiz için.
    try { console.log('%c KickAlert \u00b7 ADB-09 %c TEŞHİS: content.js koprusu calisti, chrome.storage.adBlockEnabled=' + JSON.stringify(result.adBlockEnabled) + ' -> localStorage yazildi=' + (enabled ? '1' : '0'), 'background:#616161;color:#fff;border-radius:3px;padding:1px 2px', 'color:inherit'); } catch (e) {}
    kaSend({
      type: 'AD_BLOCK_LOG', level: 'info', code: 'ADB-09',
      text: 'content.js koprusu calisti, chrome.storage.adBlockEnabled=' + JSON.stringify(result.adBlockEnabled) + ' -> localStorage yazildi=' + (enabled ? '1' : '0'),
    });

    const nonce = (crypto?.randomUUID?.() || String(Date.now()) + Math.random());
    kaAbNonce = nonce; // v2.5.74: teşhis köprüsü aynı jetonu doğrular
    window.postMessage({
      source: 'ka-ab-cfg',
      n: nonce,
      settings: { enabled: videoOn, blockVideoAds: videoOn, blockVodAds: videoOn },
    }, '*');

    // Ayar popup'tan değişirse (sayfa yeniden yüklenmeden), canlı güncelle
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || (!changes.adBlockEnabled && !changes.adBlockStream && !changes.adBlockPage)) return;
      if (changes.adBlockEnabled) abState.m = changes.adBlockEnabled.newValue === true;
      if (changes.adBlockStream) abState.s = changes.adBlockStream.newValue !== false;
      if (changes.adBlockPage) abState.p = changes.adBlockPage.newValue !== false;
      const newVideo = writeAbFlags();
      window.postMessage({
        source: 'ka-ab-cfg',
        n: nonce,
        settings: { enabled: newVideo, blockVideoAds: newVideo, blockVodAds: newVideo },
      }, '*');
    });
  } catch (e) {
    // Sessiz - reklam engelleme opsiyonel bir özellik, hata kritik değil
  }
})();

// ─── 5) Reklam Engelleme (DENEYSEL, v2.3.19) - log köprüsü ───
//
// adblock-worker-hook.js (MAIN dünya, hatta bazı loglar onun içindeki AYRI
// Worker thread'inde) kendi konsoluna yazıyor - bu, extension'ın arka plan
// konsolundan tamamen kopuk, DevTools'ta ayrı context'ler gerektiriyor.
// Bu köprü, o logları yakalayıp background.js'e iletir; background.js da
// KLog'a yazar → test panelindeki TEK Aktivite Logu'nda hepsi bir arada görünür.
window.addEventListener('message', function kaAdLogBridge(e) {
  if (e.source !== window) return;
  const d = e.data;
  if (d && d.source === 'ka-ab-log' && typeof d.text === 'string') {
    // v2.5.62: eklenti güncellendiyse bu eski betik artık log iletemez; dinlemeyi bırak
    if (!kaContextAlive()) { window.removeEventListener('message', kaAdLogBridge); return; }
    kaSend({
      type: 'AD_BLOCK_LOG',
      level: d.level || 'info',
      code: d.code || 'ADB-00',
      text: d.text,
    }); // SW uykuda olabilir, sorun değil - bu log kaybolur ama kritik değil
  }
});

// ─── 6) v2.5.74: Reklam teşhis köprüsü ───
// adblock-worker-hook.js (MAIN) yeni/tanımsız akış işaretlerini ve reklam
// aralarını 'ka-ab-diag' olarak yayınlar; burada jeton ve boyut doğrulanıp
// arka plana (AD_DIAG) iletilir, arka plan _adDiag deposunda biriktirir.
// Sayfa başına en fazla 40 mesaj (bozuk/döngüsel bir durumda taşmasın).
// var: eklenti güncellemesinde betik aynı dünyaya yeniden enjekte edilir; let/const 'already declared' hatası verirdi
var kaAbNonce = null;
var kaDiagCount = 0;
window.addEventListener('message', function kaAdDiagBridge(e) {
  if (e.source !== window) return;
  const d = e.data;
  if (!d || d.source !== 'ka-ab-diag') return;
  if (!kaContextAlive()) { window.removeEventListener('message', kaAdDiagBridge); return; }
  if (!kaAbNonce || d.n !== kaAbNonce) return;
  if (++kaDiagCount > 40) return;
  const kind = ['marker', 'adbreak', 'adbreak-end', 'leak'].includes(d.kind) ? d.kind : null; // v2.6.3: leak = oynatıcıya sızan reklamın sonucu
  if (!kind || typeof d.marker !== 'string' || !d.marker) return;
  kaSend({
    type: 'AD_DIAG', kind,
    marker: d.marker.slice(0, 120),
    sample: typeof d.sample === 'string' ? d.sample.slice(0, 6000) : '',
    durationSec: Number.isFinite(d.durationSec) ? Math.max(0, Math.min(3600, Math.round(d.durationSec))) : null,
  });
});

// ─── 3) v2.5.55: İzleme süresi (sadece bu cihazda) ───
// Bir kanal sayfasında video oynarken 30 sn'de bir arka plana "tik" gönderir.
// Sayılmayanlar: VOD/klip sayfaları, ana sayfa/gezinme sayfaları, arka planda
// sessiz oynayan sekme. Ayarlar'dan kapatılabilir (varsayılan açık).
(function () {
  const TICK_MS = 30000;
  const RESERVED = new Set(['browse', 'following', 'categories', 'category', 'search', 'subscriptions', 'settings',
    'dashboard', 'video', 'videos', 'clips', 'clip', 'auth', 'signup', 'login', 'terms', 'privacy', 'community-guidelines',
    'dmca', 'popout', 'embed', 'transparency', 'about', 'help', 'kick-streamer-program']);
  function slugNow() {
    const seg = location.pathname.split('/').filter(Boolean);
    if (!seg.length) return '';
    const s = seg[0].toLowerCase();
    if (RESERVED.has(s)) return '';
    if (seg[1] && ['videos', 'clips', 'about'].includes(seg[1].toLowerCase())) return '';
    return /^[a-z0-9_-]{2,40}$/.test(s) ? s : '';
  }
  const timer = setInterval(async () => {
    // v2.5.62: eklenti güncellendiyse yetim kalan sayaç kendini durdurur
    if (!kaContextAlive()) { clearInterval(timer); return; }
    try {
      const v = document.querySelector('video');
      if (!v || v.paused || v.ended || v.readyState < 3) return;
      const { watchTimeEnabled, rewardNotif, rewardAutoClaim } = await chrome.storage.local.get(['watchTimeEnabled', 'rewardNotif', 'rewardAutoClaim']);
      // v2.6.3: yayın oynarken ödül kontrolüne haber ver (izleme süresi ayarından bağımsız;
      // arka plan zamanı gelince Kick'e sorar, bu sekme sahipse anlık kanal jetonu döner)
      if (rewardNotif !== false || rewardAutoClaim === true) kaRewardTick(); // v2.6.4: otomatik alma da kontrol ister
      else kaRwClose();
      const slug = slugNow();
      if (!slug) return;
      if (document.visibilityState !== 'visible' && v.muted) return;
      if (watchTimeEnabled === false) return;
      kaSend({ type: 'WATCH_TICK', slug, sec: TICK_MS / 1000 });
    } catch (e) {}
  }, TICK_MS);
})();
