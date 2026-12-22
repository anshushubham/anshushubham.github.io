(() => {
  const progressEl = document.getElementById('scroll-progress');
  const lensToggle = document.getElementById('lens-toggle');
  const audioToggle = document.getElementById('audio-toggle');
  const audioEl = document.getElementById('wedding-audio');
  const jharokha = document.getElementById('jharokha-shell');
  const navLinks = Array.from(document.querySelectorAll('.nav-link[data-section]'));
  const sections = ['cover', 'celebrations', 'story', 'countdown-section']
    .map(id => document.getElementById(id))
    .filter(Boolean);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ============================================================
     1. OPTIONAL PERSONALIZED GUEST GREETING (?for=Family+Name)
     ============================================================ */
  try {
    const params = new URLSearchParams(window.location.search);
    const guest = (params.get('for') || params.get('guest') || '').trim();
    if (guest && guest.length <= 64) {
      const msg = `Warmly welcoming ${guest}`;
      for (const id of ['guest-welcome-desktop', 'guest-welcome-mobile']) {
        const el = document.getElementById(id);
        if (el) {
          el.textContent = msg;
          el.hidden = false;
        }
      }
    }
  } catch (_err) {
    // Ignore malformed query strings
  }

  /* ============================================================
     2. PASSIVE NATIVE SCROLL PROGRESS, REVEALS & SCROLL-SPY
     ============================================================ */
  const revealEls = Array.from(document.querySelectorAll('.reveal'));
  let ticking = false;

  function revealVisibleElements() {
    const cutoff = window.innerHeight * 0.95;
    for (const el of revealEls) {
      if (!el.classList.contains('is-visible') && el.getBoundingClientRect().top <= cutoff) {
        el.classList.add('is-visible');
      }
    }
  }

  function updateScrollState() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, scrollTop / maxScroll));
    progressEl.style.transform = `scaleX(${progress.toFixed(4)})`;

    document.body.classList.toggle('past-hero', scrollTop > window.innerHeight * 0.55);
    revealVisibleElements();

    // Highlight current section in top pill & mobile dock
    const probeY = scrollTop + window.innerHeight * 0.36;
    let activeId = sections[0]?.id || 'cover';
    for (const sec of sections) {
      if (sec.offsetTop <= probeY) activeId = sec.id;
    }
    navLinks.forEach(link => {
      link.classList.toggle('is-active', link.dataset.section === activeId);
    });

    ticking = false;
  }

  if (reducedMotion.matches) {
    revealEls.forEach(el => el.classList.add('is-visible'));
  } else if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });

    revealEls.forEach(el => io.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('is-visible'));
  }

  window.addEventListener('scroll', updateScrollState, { passive: true });
  window.addEventListener('resize', updateScrollState, { passive: true });
  window.addEventListener('hashchange', updateScrollState, { passive: true });
  updateScrollState();

  /* ============================================================
     4. PORTRAIT FOCUS LENS & SUBTLE DESKTOP PARALLAX
     ============================================================ */
  lensToggle.addEventListener('click', () => {
    const sharp = document.body.classList.toggle('is-sharp-focus');
    lensToggle.setAttribute('aria-pressed', String(sharp));
  });

  if (jharokha && !reducedMotion.matches) {
    window.addEventListener('pointermove', e => {
      if (window.innerWidth <= 900 || window.scrollY > window.innerHeight) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      jharokha.style.transform = `perspective(1200px) rotateY(${(nx * 2.2).toFixed(2)}deg) rotateX(${(-ny * 1.6).toFixed(2)}deg)`;
    }, { passive: true });
  }

  /* ============================================================
     5. CELEBRATIONS DAY FILTER TABS
     ============================================================ */
  const filterTabs = Array.from(document.querySelectorAll('.day-tab'));
  const eventCards = Array.from(document.querySelectorAll('.event-card[data-day]'));

  filterTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetDay = tab.dataset.dayFilter;
      filterTabs.forEach(t => {
        const selected = t === tab;
        t.classList.toggle('is-selected', selected);
        t.setAttribute('aria-selected', String(selected));
      });
      eventCards.forEach(card => {
        const match = targetDay === 'all' || card.dataset.day === targetDay;
        card.hidden = !match;
      });
    });
  });

  /* ============================================================
     6. CIRCULAR PLAY / PAUSE SOUNDTRACK ORB
     ============================================================ */
  let isPlaying = false;
  let audioBusy = false;
  let fallbackCtx = null;
  let fallbackBuffer = null;
  let fallbackSource = null;
  let fallbackGain = null;
  let usingFallback = false;
  let fadeTimer = null;

  // Prime MP3 metadata over HTTP/HTTPS for instant mobile tap-to-play while keeping file:// console clean
  if (window.location.protocol !== 'file:' && audioEl && !audioEl.getAttribute('src') && audioEl.dataset.src) {
    audioEl.preload = 'metadata';
    audioEl.src = audioEl.dataset.src;
  }

  function syncAudioButton(playing) {
    isPlaying = playing;
    audioToggle.classList.remove('is-loading');
    audioToggle.setAttribute('aria-pressed', String(playing));
    const label = playing ? 'Pause music' : 'Play music';
    audioToggle.setAttribute('aria-label', label);
    audioToggle.setAttribute('title', label);
  }

  function loadFallbackTrack() {
    if (window.__WEDDING_MP3_B64__) return Promise.resolve(window.__WEDDING_MP3_B64__);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'audio-fallback.js';
      script.onload = () => resolve(window.__WEDDING_MP3_B64__);
      script.onerror = () => reject(new Error('Fallback audio script unavailable'));
      document.head.appendChild(script);
    });
  }

  async function playWebAudioFallback() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error('WebAudio unsupported');
    if (!fallbackCtx) fallbackCtx = new Ctx();
    if (fallbackCtx.state === 'suspended') await fallbackCtx.resume();

    if (!fallbackBuffer) {
      audioToggle.classList.add('is-loading');
      const b64 = await loadFallbackTrack();
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      fallbackBuffer = await fallbackCtx.decodeAudioData(bytes.buffer);
    }

    if (!fallbackSource) {
      fallbackGain = fallbackCtx.createGain();
      fallbackGain.gain.setValueAtTime(0.03, fallbackCtx.currentTime);
      fallbackGain.gain.linearRampToValueAtTime(0.78, fallbackCtx.currentTime + 1.1);
      fallbackGain.connect(fallbackCtx.destination);

      fallbackSource = fallbackCtx.createBufferSource();
      fallbackSource.buffer = fallbackBuffer;
      fallbackSource.loop = true;
      fallbackSource.connect(fallbackGain);
      fallbackSource.start(0);
    } else if (fallbackGain) {
      fallbackGain.gain.cancelScheduledValues(fallbackCtx.currentTime);
      fallbackGain.gain.setValueAtTime(0.03, fallbackCtx.currentTime);
      fallbackGain.gain.linearRampToValueAtTime(0.78, fallbackCtx.currentTime + 0.3);
    }
    usingFallback = true;
    syncAudioButton(true);
  }

  audioToggle.addEventListener('click', async () => {
    if (audioBusy) return;
    audioBusy = true;
    clearInterval(fadeTimer);

    try {
      if (isPlaying) {
        if (usingFallback && fallbackCtx) await fallbackCtx.suspend();
        else audioEl.pause();
        syncAudioButton(false);
        return;
      }

      if (usingFallback) {
        await fallbackCtx.resume();
        if (fallbackGain) {
          fallbackGain.gain.cancelScheduledValues(fallbackCtx.currentTime);
          fallbackGain.gain.setValueAtTime(0.03, fallbackCtx.currentTime);
          fallbackGain.gain.linearRampToValueAtTime(0.78, fallbackCtx.currentTime + 0.3);
        }
        syncAudioButton(true);
        return;
      }

      // On file:// previews, Chromium aborts <audio src="*.mp3"> loads; use WebAudio directly
      if (window.location.protocol === 'file:') {
        await playWebAudioFallback();
        return;
      }

      try {
        if (!audioEl.getAttribute('src') && audioEl.dataset.src) {
          audioEl.src = audioEl.dataset.src;
        }
        audioEl.volume = 0.06;
        await audioEl.play();
        syncAudioButton(true);
        fadeTimer = setInterval(() => {
          if (audioEl.paused) {
            clearInterval(fadeTimer);
            return;
          }
          if (audioEl.volume < 0.74) audioEl.volume = Math.min(0.78, audioEl.volume + 0.06);
          else clearInterval(fadeTimer);
        }, 85);
      } catch (err) {
        if (window.location.protocol === 'file:') {
          await playWebAudioFallback();
        } else {
          throw err;
        }
      }
    } catch (err) {
      console.warn('Music could not start:', err);
      audioToggle.classList.remove('is-loading');
    } finally {
      audioBusy = false;
    }
  });

  /* ============================================================
     8. LIVE IST COUNTDOWN (11 February 2027, 7:00 PM IST)
     ============================================================ */
  const targetTime = new Date('2027-02-11T19:00:00+05:30').getTime();
  const elDays = document.getElementById('cd-days');
  const elHours = document.getElementById('cd-hours');
  const elMins = document.getElementById('cd-mins');
  const elSecs = document.getElementById('cd-secs');

  function updateCountdown() {
    const diff = Math.max(0, targetTime - Date.now());
    const secs = Math.floor(diff / 1000);
    elDays.textContent = String(Math.floor(secs / 86400)).padStart(2, '0');
    elHours.textContent = String(Math.floor((secs % 86400) / 3600)).padStart(2, '0');
    elMins.textContent = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
    elSecs.textContent = String(secs % 60).padStart(2, '0');
  }
  updateCountdown();
  setInterval(updateCountdown, 1000);

  /* ============================================================
     9. AMBIENT SUNLIGHT DUST & ROSE PETALS
     ============================================================ */
  const canvas = document.getElementById('ambient-canvas');
  const ctx = canvas.getContext('2d');
  let particles = [];

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function initParticles() {
    const count = window.innerWidth < 700 ? 15 : 24;
    particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: i % 3 === 0 ? 3 + Math.random() * 2.4 : 1.2 + Math.random() * 1.6,
      petal: i % 3 === 0,
      vx: -0.14 + Math.random() * 0.28,
      vy: 0.13 + Math.random() * 0.26,
      phase: Math.random() * Math.PI * 2,
      spin: -0.006 + Math.random() * 0.012,
      alpha: 0.16 + Math.random() * 0.26,
    }));
  }

  function renderParticles() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const p of particles) {
      p.x += p.vx + Math.sin(p.phase) * 0.1;
      p.y += p.vy;
      p.phase += p.spin;

      if (p.y > window.innerHeight + 12) p.y = -12;
      if (p.x < -12) p.x = window.innerWidth + 12;
      if (p.x > window.innerWidth + 12) p.x = -12;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      if (p.petal) {
        ctx.fillStyle = `rgba(198, 108, 130, ${(p.alpha * 0.6).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.35, p.r * 0.76, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(204, 156, 82, ${p.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    requestAnimationFrame(renderParticles);
  }

  if (!reducedMotion.matches) {
    resizeCanvas();
    initParticles();
    renderParticles();
    window.addEventListener('resize', () => {
      resizeCanvas();
      initParticles();
    });
  }
})();
