document.addEventListener('DOMContentLoaded', function () {
  const API_URL = "https://scriptst.coach-accelerator.workers.dev/";

  // Вспомогательная функция чтения параметров из URL
  function getQueryParam(name) {
    const urlParams = new URLSearchParams(window.location.search);
    const value = urlParams.get(name);
    return value ? value.trim() : '';
  }

  // Читаем UTM сразу до очистки адресной строки
  const utmSource = getQueryParam('utm_source');
  const utmMedium = getQueryParam('utm_medium');
  const utmCampaign = getQueryParam('utm_campaign');

  // --- 1. ИНИЦИАЛИЗАЦИЯ TELEGRAM WEB APP ---
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  // --- 2. СЧИТЫВАНИЕ client_id ---
  let finalClientId = getQueryParam('client_id');
  if (!finalClientId && tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
    finalClientId = tg.initDataUnsafe.user.id || '';
  }

  // --- 3. СЧИТЫВАНИЕ И ОПРЕДЕЛЕНИЕ REAL TG USER / PLATFORM ID / FULL_NAME ---
  const urlUsername = getQueryParam('tg_username') || getQueryParam('username');
  const rawPlatformId = getQueryParam('platform_id') || (tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.id : '');

  let rawFullName = getQueryParam('full_name') || getQueryParam('first_name') || getQueryParam('name');
  if (!rawFullName && tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
    const u = tg.initDataUnsafe.user;
    const firstName = u.first_name || '';
    const lastName = u.last_name || '';
    rawFullName = `${firstName} ${lastName}`.trim();
  }

  let realTgUser = '';
  if (urlUsername && urlUsername.trim() !== '') {
    realTgUser = urlUsername.startsWith('@') ? urlUsername.trim() : '@' + urlUsername.trim();
  } else if (rawPlatformId && String(rawPlatformId).trim() !== '') {
    realTgUser = 'platform_id: ' + String(rawPlatformId).trim();
  } else if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
    const user = tg.initDataUnsafe.user;
    if (user.username) {
      realTgUser = '@' + user.username;
    } else if (user.id) {
      realTgUser = 'platform_id: ' + user.id;
    }
  }

  // --- 4. МГНОВЕННАЯ ОЧИСТКА АДРЕСНОЙ СТРОКИ ---
  if (window.history && window.history.replaceState) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // --- ССЫЛКИ НА ФОТО ---
  const photoDark = "/9_banner/1_banner_guide.jpg";
  const photoLight = "/9_banner/2_banner_guide.jpg";

  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const htmlElement = document.documentElement;
  const bannerImg = document.getElementById('expertBannerImg');

  // ==========================================================================
  // 🔊 ЗВУКИ (один AudioContext на всю страницу)
  // ==========================================================================
  let audioCtx = null;
  let lastThemeSoundAt = 0;

  function getAudioCtx() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) {
      return null;
    }
  }

  // Одна нота с мягкой атакой и плавным затуханием
  function playTone(ctx, freq, startOffset, duration, volume, type) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + startOffset;

    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  // 🔊 Подтверждение скачивания
  function playSuccessSound() {
    const ctx = getAudioCtx();
    if (!ctx) return;
    playTone(ctx, 587.33, 0, 0.09, 0.10, 'sine');
    playTone(ctx, 880.00, 0.07, 0.16, 0.10, 'sine');
  }

  // 🔊 Плавный фильтр-свип при смене темы (в тёмную — вниз, в светлую — вверх)
  function playToggleSound(toDark = false) {
    const ctx = getAudioCtx();
    if (!ctx) return;

    // Троттлинг по системным часам, а не по audio-часам:
    // ctx.currentTime у нового AudioContext равен ~0, и первый клик
    // раньше глушился проверкой (0 - 0 < 0.08).
    const nowMs = Date.now();
    if (nowMs - lastThemeSoundAt < 80) return;
    lastThemeSoundAt = nowMs;

    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    const startFreq = toDark ? 760 : 420;
    const endFreq = toDark ? 420 : 760;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.14);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(toDark ? 2600 : 1100, now);
    filter.frequency.exponentialRampToValueAtTime(toDark ? 1100 : 2800, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.17);
  }

  // ==========================================================================
  // 🌗 ТЕМА
  // ==========================================================================
  function applyTheme(theme) {
    if (theme === 'light') {
      htmlElement.setAttribute('data-theme', 'light');
      if (bannerImg) bannerImg.src = photoLight;
      if (themeToggleBtn) themeToggleBtn.textContent = '☀️';
      localStorage.setItem('guide_theme', 'light');
    } else {
      htmlElement.removeAttribute('data-theme');
      if (bannerImg) bannerImg.src = photoDark;
      if (themeToggleBtn) themeToggleBtn.textContent = '🌙';
      localStorage.setItem('guide_theme', 'dark');
    }
  }

  const savedTheme = localStorage.getItem('guide_theme');
  if (savedTheme) {
    applyTheme(savedTheme);
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    applyTheme('light');
  } else {
    applyTheme('dark');
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', function () {
      const currentTheme = htmlElement.getAttribute('data-theme');
      const newTheme = currentTheme === 'light' ? 'dark' : 'light';
      playToggleSound(newTheme === 'dark');
      applyTheme(newTheme);
    });
  }

  // ==========================================================================
  // 📥 КНОПКА СКАЧИВАНИЯ
  // ==========================================================================
  const downloadBtn = document.getElementById('downloadBtn');
  const btnText = downloadBtn ? downloadBtn.querySelector('.btn-text') : null;
  const btnIcon = downloadBtn ? downloadBtn.querySelector('.btn-icon') : null;

  const BTN_TEXT_DEFAULT = 'Скачать гайд PDF';
  const BTN_ICON_DEFAULT = '📥';
  const LOADING_MAX_MS = 1500;

  let loadingStartedAt = 0;
  let openTimer = null;
  let guardTimer = null;
  let openPending = false;   // true, пока файл ещё не открыт

  function setBtnLoading() {
    if (!downloadBtn) return;
    loadingStartedAt = Date.now();
    downloadBtn.classList.add('clicked');
    if (btnText) btnText.textContent = 'Загружаем...';
    if (btnIcon) btnIcon.textContent = '⏳';

    // 🛡 Страховка: если «Загружаем...» почему-то зависло — снимаем сами.
    // Одноразовый таймер вместо вечного setInterval.
    clearTimeout(guardTimer);
    guardTimer = setTimeout(function () {
      guardTimer = null;
      resetBtn();
    }, LOADING_MAX_MS);
  }

  function resetBtn() {
    if (!downloadBtn) return;
    loadingStartedAt = 0;
    clearTimeout(guardTimer);
    guardTimer = null;
    downloadBtn.classList.remove('clicked');
    if (btnText) btnText.textContent = BTN_TEXT_DEFAULT;
    if (btnIcon) btnIcon.textContent = BTN_ICON_DEFAULT;
  }

  // Сброс, который не вмешивается, пока открытие файла ещё в процессе
  function resetBtnIfIdle() {
    if (openPending) return;
    resetBtn();
  }

  if (downloadBtn) {
    downloadBtn.addEventListener('click', function (event) {
      const fileUrl = downloadBtn.getAttribute('href');
      if (!fileUrl) return;

      event.preventDefault();

      openPending = true;
      setBtnLoading();

      if (tg && tg.HapticFeedback) {
        tg.HapticFeedback.notificationOccurred('success');
      }

      playSuccessSound();

      const payload = {
        full_name: rawFullName ? rawFullName.trim() : 'Аноним',
        tg_username: realTgUser || 'Не указан',
        platform_id: rawPlatformId ? String(rawPlatformId).trim() : '',
        event_type: "guide_download",
        client_id: finalClientId || '',
        utm_source: utmSource || '',
        utm_medium: utmMedium || '',
        utm_campaign: utmCampaign || '',
        status_lida: 'Скачал гайд',
        guide_name: 'Как подготовиться к жесткому разговору за 20 минут'
      };

      fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        keepalive: true
      })
        .then(res => {
          if (!res.ok) {
            console.error('Аналитика не ушла, HTTP', res.status);
            return;
          }
          console.log('🎯 [EVENT]: Пользователь скачал гайд, данные ушли в таблицу', payload);
        })
        .catch(err => console.error('Ошибка отправки аналитики:', err));

      clearTimeout(openTimer);
      openTimer = setTimeout(function () {
        openTimer = null;
        openPending = false;

        // ❗ СНАЧАЛА возвращаем кнопку в исходный вид, ПОТОМ открываем файл.
        // Иначе страница уйдёт на PDF в состоянии «Загружаем...»,
        // и телефон вернёт её из снимка именно с этой надписью.
        resetBtn();

        let win = null;
        try {
          win = window.open(fileUrl, '_blank');
        } catch (err) {
          win = null;
        }

        if (win) {
          try { win.opener = null; } catch (e) {}
        } else {
          // Попап заблокирован (iOS Safari / Telegram) — открываем в текущей вкладке
          window.location.href = fileUrl;
        }
      }, 400);
    });
  }

  // 🛡 Сброс при уходе/возврате — но не мешаем уже запущенному открытию
  window.addEventListener('pagehide', resetBtnIfIdle);
  window.addEventListener('pageshow', resetBtnIfIdle);
  window.addEventListener('focus', resetBtnIfIdle);
  window.addEventListener('load', resetBtnIfIdle);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') resetBtnIfIdle();
  });
});
