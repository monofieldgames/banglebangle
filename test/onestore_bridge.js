// 원스토어 웹게임 창구 — Godot(platform/backend_onestore.gd)이 window.BangleOneStore 로 부른다. 콜백에는 원시값만 넘긴다.
// 원스토어 Web SDK(https://onestore-dev.gitbook.io/dev/tools/web-sdk) v1.2.0 · 보상형 광고 · 생명주기만 쓴다.
// tools/build_web.py --onestore 가 Godot 이 뽑은 index.html 의 <head> 에 이 파일을 **보통 스크립트**로 끼운다.
// ⚠ 창구(window.BangleOneStore)는 SDK 를 받기 전에 바로 만든다 — SDK 를 못 받아도(오프라인 · 일반 브라우저) 창구는 있고
//    init 이 「SDK 없음」으로 답한다. 그래서 게임이 가짜 뒷단(광고 흉내)으로 새지 않는다.
(function () {
  'use strict';
  var SDK_URL = 'https://h5sdk.onestore.net/lib/v1.2.0/onestore-h5-sdk.min.js';
  var sdk = null;          // initializeAsync 가 성공한 SDK 만 (일반 브라우저면 null)
  var info = {};           // initializeAsync 결과 {playerId, locale, safeArea, …}
  var initErr = '';
  var lifecycleCb = null;
  var pending = [];        // 창구가 콜백을 받기 전에 온 pause/resume

  function reason(e) {
    if (!e) return 'unknown';
    return String(e.reason || e.message || e);
  }

  function fire(what, why) {
    if (lifecycleCb) lifecycleCb(what, why);
    else pending.push([what, why]);
  }

  var ready = import(SDK_URL).then(function (m) {
    var s = m.createSDK();
    // 리스너는 initializeAsync 전에 (문서 「생명주기」)
    s.on('pause', function (e) { fire('pause', (e && e.reason) || ''); });
    s.on('resume', function () { fire('resume', ''); });
    return s.initializeAsync().then(function (r) {
      info = r || {};
      if (info.err) {                       // 일반 브라우저: { err: "Platform Not Supported" }
        initErr = String(info.err);
        return;
      }
      sdk = s;
      try { sdk.setLoadingProgress(10); } catch (e) { /* 한 방향 요청 */ }
    });
  }).catch(function (e) {
    initErr = reason(e);
    sdk = null;
  });

  function newRequestId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  window.BangleOneStore = {
    // cb(ok, playerId, err)
    init: function (cb) {
      ready.then(function () { cb(!!sdk, String(info.playerId || ''), initErr); });
    },
    // cb(what, why) — what: "pause" · "resume". why(pause): "background" · "ad" · "payment"
    onLifecycle: function (cb) {
      lifecycleCb = cb;
      var queued = pending;
      pending = [];
      queued.forEach(function (p) { cb(p[0], p[1]); });
    },
    progress: function (n) {
      if (sdk) { try { sdk.setLoadingProgress(n); } catch (e) { /* 무시 */ } }
    },
    // 원스토어 앱의 로딩 화면을 걷는다. cb(ok, err)
    start: function (cb) {
      if (!sdk) { cb(false, initErr || 'no_sdk'); return; }
      sdk.startGameAsync().then(function () { cb(true, ''); }, function (e) { cb(false, reason(e)); });
    },
    adSupported: function () {
      if (!sdk) return false;
      try { return !!sdk.ads.isSupported('rewarded'); } catch (e) { return false; }
    },
    // 미리 불러 두기(답 없음) + 준비됐는지 묻기. cb(ready)
    adPrepare: function (placementId, cb) {
      if (!sdk) { cb(false); return; }
      try { sdk.ads.loadRewarded({ placementId: placementId }); } catch (e) { /* 한 방향 요청 */ }
      sdk.ads.isReadyAsync('rewarded', placementId).then(function (r) { cb(!!r); }, function () { cb(false); });
    },
    // cb(status, reason) — status: "rewarded" · "dismissed" · "failed". 광고는 reject 하지 않는다(문서).
    adShow: function (placementId, cb) {
      if (!sdk) { cb('failed', 'no_sdk'); return; }
      sdk.ads.showRewardedAsync({ placementId: placementId, requestId: newRequestId() }).then(function (r) {
        cb(String((r && r.status) || 'failed'), String((r && r.reason) || ''));
      }, function (e) { cb('failed', reason(e)); });
    },
    // 진단 한 줄 (설정 창 임시 진단 · 로그)
    describe: function () {
      return JSON.stringify({ sdk: !!sdk, err: initErr, locale: info.locale || '', safeArea: info.safeArea || null });
    }
  };
})();
