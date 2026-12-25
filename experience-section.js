/**
 * ExperienceSection: "Where I've Been"
 * Optimized Horizontal Spatial Canvas driven by vertical scroll
 * - Frame-rate independent exponential damping (silky on 60/120/144Hz)
 * - GPU-composited scaleX progress bar (zero layout thrash)
 * - Cached DOM attributes & dirty-checked phase/button updates
 * - Single passive scroll listener (no duplicate StringTune scroll trigger)
 */

export async function initExperienceSection() {
  const section = document.getElementById('experience');
  if (!section) return;

  const stage = document.getElementById('exp-horizontal-stage');
  if (!stage) return;

  const tickerTop = document.getElementById('exp-ticker-top');
  const tickerBottom = document.getElementById('exp-ticker-bottom');
  const hudProgress = document.getElementById('exp-hud-progress');
  const hudPhase = document.getElementById('exp-hud-phase');

  const dateItems = Array.from(document.querySelectorAll('.exp-date-bg')).map((el) => ({
    el,
    factor: parseFloat(el.getAttribute('data-parallax-factor') || '0.15'),
  }));

  const jumpItems = Array.from(document.querySelectorAll('.exp-jump-btn')).map((el) => ({
    el,
    target: parseFloat(el.getAttribute('data-target-progress') || '0'),
    active: false,
  }));

  // Upgrade progress bar to GPU-composited scaleX
  if (hudProgress) {
    hudProgress.style.width = '100%';
    hudProgress.style.transformOrigin = 'left center';
    hudProgress.style.willChange = 'transform';
    hudProgress.style.transform = 'scaleX(0)';
  }

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let currentTranslateX = 0;
  let targetTranslateX = 0;
  let currentProgress = 0;
  let targetProgress = 0;
  let activePhase = '';
  let rafId = 0;
  let lastNow = performance.now();

  function getDimensions() {
    const totalDist = section.offsetHeight - window.innerHeight;
    const stageWidth = stage.scrollWidth;
    const maxTranslate = Math.max(0, stageWidth - window.innerWidth);
    return { totalDist, maxTranslate };
  }

  let { totalDist, maxTranslate } = getDimensions();

  window.addEventListener('resize', () => {
    ({ totalDist, maxTranslate } = getDimensions());
    if (prefersReducedMotion) {
      stage.style.transform = 'none';
    } else {
      onScroll();
    }
  }, { passive: true });

  function renderFrame(now) {
    rafId = 0;
    if (prefersReducedMotion) return;

    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;
    // Frame-rate independent smooth easing (~0.09 per 60Hz frame)
    const alpha = 1 - Math.exp(-dt * 7.2);

    currentProgress += (targetProgress - currentProgress) * alpha;
    currentTranslateX += (targetTranslateX - currentTranslateX) * alpha;

    // Snap cleanly when very close to settle so rAF stops promptly
    const dx = Math.abs(targetTranslateX - currentTranslateX);
    const dp = Math.abs(targetProgress - currentProgress);
    const settled = dx < 0.15 && dp < 0.0008;
    if (settled) {
      currentTranslateX = targetTranslateX;
      currentProgress = targetProgress;
    }

    // 1. Horizontal camera stage
    stage.style.transform = `translate3d(${currentTranslateX.toFixed(2)}px, 0, 0)`;

    // 2. Parallax drift for background dates
    for (let i = 0; i < dateItems.length; i++) {
      const item = dateItems[i];
      item.el.style.transform = `translate3d(${(-currentTranslateX * item.factor).toFixed(2)}px, 0, 0)`;
    }

    // 3. Counter-drifting tickers
    if (tickerTop) {
      tickerTop.style.transform = `translate3d(${(currentTranslateX * 0.35).toFixed(2)}px, 0, 0)`;
    }
    if (tickerBottom) {
      tickerBottom.style.transform = `translate3d(${(-currentTranslateX * 0.25).toFixed(2)}px, 0, 0)`;
    }

    // 4. GPU-composited progress bar
    if (hudProgress) {
      hudProgress.style.transform = `scaleX(${currentProgress.toFixed(4)})`;
    }

    // 5. Dirty-checked HUD phase title
    if (hudPhase) {
      const nextPhase =
        currentProgress < 0.30
          ? 'ORIGIN & FOUNDATIONS'
          : currentProgress < 0.65
          ? 'SELF-DIRECTED LEARNING'
          : 'FREELANCE / INDEPENDENT';
      if (nextPhase !== activePhase) {
        activePhase = nextPhase;
        hudPhase.textContent = nextPhase;
      }
    }

    // 6. Dirty-checked jump button state
    for (let i = 0; i < jumpItems.length; i++) {
      const item = jumpItems[i];
      const isCurrent = Math.abs(currentProgress - item.target) < 0.20;
      if (isCurrent !== item.active) {
        item.active = isCurrent;
        if (isCurrent) {
          item.el.classList.add('text-white', 'bg-white/20', 'border-white/40');
          item.el.classList.remove('text-neutral-500', 'border-white/5');
        } else {
          item.el.classList.remove('text-white', 'bg-white/20', 'border-white/40');
          item.el.classList.add('text-neutral-500', 'border-white/5');
        }
      }
    }

    if (!settled) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function schedule() {
    if (!rafId && !prefersReducedMotion) {
      lastNow = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function onScroll() {
    if (totalDist <= 0) return;
    const rect = section.getBoundingClientRect();
    const rawProgress = -rect.top / totalDist;
    targetProgress = Math.min(Math.max(rawProgress, 0), 1);
    targetTranslateX = -targetProgress * maxTranslate;
    schedule();
  }

  window.addEventListener('scroll', onScroll, { passive: true });

  // Interactive Chapter Jump Click Handlers
  jumpItems.forEach((item) => {
    item.el.addEventListener('click', (e) => {
      e.preventDefault();
      const sectionTop = section.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({
        top: sectionTop + item.target * totalDist,
        behavior: 'smooth',
      });
    });
  });

  // Initial sync
  onScroll();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initExperienceSection);
} else {
  initExperienceSection();
}
