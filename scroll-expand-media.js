// ScrollExpandMedia Vanilla JS Component - Optimized 60/120 FPS
// Skips redundant DOM writes & offscreen work; caches dimensions on resize.
export function initScrollExpandMedia() {
  const section = document.getElementById('about');
  if (!section) return;

  const bgImg = document.getElementById('sem-bg-img');
  const mediaContainer = document.getElementById('sem-media-container');
  const mediaBlur = document.getElementById('sem-media-blur');
  const mediaOverlay = document.getElementById('sem-media-overlay');
  const titleFirst = document.getElementById('sem-title-first');
  const titleRest = document.getElementById('sem-title-rest');
  const dateTag = document.getElementById('sem-date');
  const scrollPrompt = document.getElementById('sem-scroll-prompt');
  const mediaContent = document.getElementById('sem-media-content');

  const ASPECT_RATIO = 1024 / 546;

  let isMobile = window.innerWidth < 768;
  let winW = window.innerWidth;
  let winH = window.innerHeight;
  let totalDist = section.offsetHeight - winH;
  let lastProgress = -1;
  let blurHidden = false;
  let contentHidden = false;
  let rafScheduled = false;

  if (mediaContainer) {
    mediaContainer.style.contain = 'layout style';
    mediaContainer.style.willChange = 'width, height';
  }

  function updateMetrics() {
    winW = window.innerWidth;
    winH = window.innerHeight;
    isMobile = winW < 768;
    totalDist = section.offsetHeight - winH;
    lastProgress = -1;
  }

  function applyFrame(progress) {
    if (Math.abs(progress - lastProgress) < 0.0005) return;
    lastProgress = progress;

    const startW = isMobile ? 280 : 300;
    const startH = isMobile ? 360 : 400;
    const endW = Math.min(winW * 0.94, (winH * 0.86) * ASPECT_RATIO);
    const endH = endW / ASPECT_RATIO;

    const currentW = startW + progress * (endW - startW);
    const currentH = startH + progress * (endH - startH);
    const textTranslateX = (progress * (isMobile ? 180 : 150)).toFixed(1);

    if (mediaBlur) {
      if (progress < 0.45) {
        if (blurHidden) {
          mediaBlur.style.visibility = 'visible';
          blurHidden = false;
        }
        mediaBlur.style.opacity = Math.max(0, 1 - progress * 2.3).toFixed(3);
      } else if (!blurHidden) {
        mediaBlur.style.opacity = '0';
        mediaBlur.style.visibility = 'hidden';
        blurHidden = true;
      }
    }

    if (mediaContainer) {
      mediaContainer.style.width = `${currentW.toFixed(1)}px`;
      mediaContainer.style.height = `${currentH.toFixed(1)}px`;
      mediaContainer.style.borderColor = `rgba(255, 255, 255, ${(0.1 + (1 - progress) * 0.25).toFixed(2)})`;
    }

    if (bgImg) {
      bgImg.style.opacity = Math.max(0, 1 - progress * 1.3).toFixed(3);
    }

    if (mediaOverlay) {
      mediaOverlay.style.opacity = Math.max(0.3, 0.8 - progress * 0.4).toFixed(3);
    }

    const titleOpacity = Math.max(0, 1 - progress * 1.6).toFixed(3);
    if (titleFirst) {
      titleFirst.style.transform = `translate3d(-${textTranslateX}vw, 0, 0)`;
      titleFirst.style.opacity = titleOpacity;
    }
    if (titleRest) {
      titleRest.style.transform = `translate3d(${textTranslateX}vw, 0, 0)`;
      titleRest.style.opacity = titleOpacity;
    }

    const subOpacity = Math.max(0, 1 - progress * 2.8).toFixed(3);
    if (dateTag) {
      dateTag.style.transform = `translate3d(-${textTranslateX}vw, 0, 0)`;
      dateTag.style.opacity = subOpacity;
    }
    if (scrollPrompt) {
      scrollPrompt.style.transform = `translate3d(${textTranslateX}vw, 0, 0)`;
      scrollPrompt.style.opacity = subOpacity;
    }

    if (mediaContent) {
      if (progress >= 0.85) {
        const contentFade = Math.min(1, (progress - 0.85) / 0.15);
        mediaContent.style.opacity = contentFade.toFixed(3);
        mediaContent.style.pointerEvents = contentFade > 0.5 ? 'auto' : 'none';
        mediaContent.style.transform = `translate3d(0, ${((1 - contentFade) * 12).toFixed(1)}px, 0)`;
        contentHidden = false;
      } else if (!contentHidden) {
        mediaContent.style.opacity = '0';
        mediaContent.style.pointerEvents = 'none';
        mediaContent.style.transform = 'translate3d(0, 15px, 0)';
        contentHidden = true;
      }
    }
  }

  function renderFrame() {
    rafScheduled = false;
    if (totalDist <= 0) return;

    const rect = section.getBoundingClientRect();
    let target = 0;
    if (rect.top < 0) {
      target = Math.min(Math.max((-rect.top / totalDist) / 0.90, 0), 1);
    }

    applyFrame(target);
  }

  function onScroll() {
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(renderFrame);
    }
  }

  window.addEventListener('resize', () => {
    updateMetrics();
    onScroll();
  }, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  renderFrame();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initScrollExpandMedia);
} else {
  initScrollExpandMedia();
}
