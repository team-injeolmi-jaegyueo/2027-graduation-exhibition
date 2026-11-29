/* PASS 배경음악 — assets/audio/bgm.mp3 반복 재생.
   효과음(sfx.js)보다 작게 깔고, 시작할 때 서서히 커짐. 곡 끝 2초 무음은 건너뛰고 처음으로.
   M 키: 효과음과 같이 끄기/켜기(sfx.js 가 브라우저에 기억한 값을 같이 씀).
   자동재생이 막히면 첫 클릭·키 입력·카드 태그 때 시작. 사용: BGM.volume = 0.03 / BGM.duck(0.4, 2000) */
(function () {
  const SRC = '../assets/audio/bgm.mp3?v=1';
  const VOLUME = 0.03;       // 배경음악 볼륨(0~1). 효과음이 묻히면 낮춤
  const LOOP_END = 187.6;    // 이 시점(초)부터 끝까지는 무음 → 처음으로 돌아감
  const FADE_MS = 2500;

  const KEY = 'pass-sfx-muted';
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}

  const a = new Audio(SRC);
  a.loop = true; a.preload = 'auto'; a.volume = 0;
  let target = VOLUME, duckTo = 1, fadeRaf = 0, started = false;

  function level() { return muted ? 0 : target * duckTo; }
  function fadeTo(v, ms = FADE_MS) {
    cancelAnimationFrame(fadeRaf);
    const from = a.volume, t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      a.volume = Math.max(0, Math.min(1, from + (v - from) * k));
      if (k < 1) fadeRaf = requestAnimationFrame(step);
    };
    fadeRaf = requestAnimationFrame(step);
  }

  function start() {
    if (started || muted) return;
    a.play().then(() => { started = true; fadeTo(level()); unbind(); }).catch(() => {});
  }
  // 자동재생 정책: 막히면 첫 사용자 입력에서 다시 시도
  const EVS = ['pointerdown', 'keydown', 'touchstart'];
  function unbind() { EVS.forEach(ev => removeEventListener(ev, start, true)); }
  EVS.forEach(ev => addEventListener(ev, start, { capture: true, passive: true }));

  a.addEventListener('timeupdate', () => { if (a.currentTime >= LOOP_END) a.currentTime = 0; });
  // 탭이 다시 보이면(키오스크 화면 복귀 등) 멈춰 있던 재생을 이어감
  document.addEventListener('visibilitychange', () => { if (!document.hidden && started && a.paused && !muted) a.play().catch(() => {}); });

  // M 키 — sfx.js 의 리스너가 먼저 돌아 muted 를 바꾼 뒤에 따라감
  addEventListener('keydown', e => {
    if ((e.key === 'm' || e.key === 'M') && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      muted = window.SFX ? SFX.muted : !muted;
      if (muted) { fadeTo(0, 400); setTimeout(() => { if (muted) a.pause(); }, 450); }
      else if (started) { a.play().catch(() => {}); fadeTo(level(), 800); }
      else start();
    }
  });

  start();

  window.BGM = {
    el: a,
    get volume() { return target; },
    set volume(v) { target = Math.max(0, Math.min(1, +v || 0)); fadeTo(level(), 300); },
    get muted() { return muted; },
    // 잠깐 줄이기: 결과 연출 등에서 BGM.duck(0.4, 3000) → 3초 동안 40%
    duck(ratio = 0.4, ms = 2000) {
      duckTo = ratio; fadeTo(level(), 300);
      clearTimeout(this._dt); this._dt = setTimeout(() => { duckTo = 1; fadeTo(level(), 800); }, ms);
    },
  };
})();
