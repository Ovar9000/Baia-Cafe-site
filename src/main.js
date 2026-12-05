import './styles/main.css';
import { initMenuExplorer } from './components/menuExplorer.js';
import { initBoardsRental } from './components/boardsRental.js';
import { initCartDrawer } from './components/cartDrawer.js';
import { initNewDrops } from './components/newDrops.js';
import { initCommunityWall } from './components/communityWall.js';
import { initOpenStatus } from './components/openStatus.js';
import { initHeroPoster } from './components/heroPoster.js';
import { initLiquidGlass } from './components/liquidGlass.js';
import { initGlassNav } from './components/glassNav.js';
import { initNavDrawer } from './components/navDrawer.js';
import { cartStore } from './components/cartStore.js';
import { whenNear } from './utils/whenNear.js';
import { openModal, closeModal, wireModal } from './utils/modalDialog.js';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { inject } from '@vercel/analytics';

// Initialize Vercel Speed Insights
injectSpeedInsights();

// Initialize Vercel Web Analytics
inject();

/**
 * ============================================================================
 * PROMOS & SEASONAL EVENTS TOGGLE
 * ============================================================================
 * Set SHOW_PROMOS_SECTION = true to activate and display the seasonal events
 * & holiday promotions section on the landing page.
 * When false (default), the section remains completely hidden with zero layout impact.
 */
export const SHOW_PROMOS_SECTION = false;

function initSeasonalPromosToggle() {
  const section = document.getElementById('seasonal-events');
  if (!section) return;
  if (SHOW_PROMOS_SECTION) {
    section.hidden = false;
    section.classList.remove('is-hidden');
  } else {
    section.hidden = true;
    section.classList.add('is-hidden');
  }
}

function handleRootAuthCallback() {
  if (
    window.location.search.includes('code=') ||
    window.location.hash.includes('access_token=') ||
    window.location.hash.includes('error=')
  ) {
    window.location.replace('/card/' + window.location.search + window.location.hash);
  }
}

// Fallback for browsers without speculation rules (index.html prefetches
// /card/ there); elsewhere this would fetch the card a second time.
function initLoyaltyPrefetch() {
  if (HTMLScriptElement.supports?.('speculationrules')) return;
  const cardLinks = document.querySelectorAll('a[href*="/card"]');
  let prefetched = false;

  const prefetchCard = () => {
    if (prefetched) return;
    prefetched = true;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = '/card/';
    document.head.appendChild(link);
  };

  const schedulePrefetch = () => {
    if ('requestIdleCallback' in window) requestIdleCallback(prefetchCard, { timeout: 4000 });
    else setTimeout(prefetchCard, 2000);
  };
  if (document.readyState === 'complete') schedulePrefetch();
  else window.addEventListener('load', schedulePrefetch, { once: true });

  cardLinks.forEach(link => {
    link.addEventListener('mouseenter', prefetchCard, { passive: true });
    link.addEventListener('touchstart', prefetchCard, { passive: true });
  });
}

function initApp() {
  const safeInit = (name, fn) => {
    try {
      fn();
    } catch (e) {
      console.warn(`[BAIA] Error initializing ${name}:`, e);
    }
  };

  safeInit('rootAuth', handleRootAuthCallback);
  safeInit('heroPoster', initHeroPoster);
  safeInit('openStatus', initOpenStatus);
  safeInit('liquidGlass', initLiquidGlass);
  safeInit('glassNav', initGlassNav);
  safeInit('navDrawer', initNavDrawer);
  safeInit('loyaltyPrefetch', initLoyaltyPrefetch);
  safeInit('cartDrawer', initCartDrawer);
  safeInit('seasonalPromos', initSeasonalPromosToggle);
  safeInit('polaroidWall', initPolaroidWall);

  // Let the hero paint first, then hydrate below-the-fold sections on the next frame
  requestAnimationFrame(() => {
    setTimeout(() => {
      safeInit('menuExplorer', initMenuExplorer);
      whenNear(document.getElementById('boards'), () => safeInit('boardsRental', initBoardsRental), '900px');
      safeInit('newDrops', initNewDrops);
      safeInit('communityWall', initCommunityWall);
      if (window.location.hash) {
        document.querySelector(window.location.hash)?.scrollIntoView();
      }
    }, 0);
  });

  // Scroll Header Glassmorphism & Deferred Reveal over the Vintage Poster Hero
  // On the poster frontpage, keep the nav & logo tucked cleanly away while the
  // opening poster commands the screen, then glide them down as you scroll in.
  const header = document.getElementById('site-header');
  const heroSection = document.getElementById('hero');
  const isPosterHero = document.documentElement.hasAttribute('data-hero-poster');
  const menuToggle = document.querySelector('.nav-menu-toggle');
  const updateHeader = () => {
    const revealAt = isPosterHero && heroSection
      ? Math.max(220, heroSection.offsetHeight * 0.52)
      : 30;
    const pastHero = window.scrollY > revealAt;
    header?.classList.toggle('scrolled', window.scrollY > 30);
    if (isPosterHero) {
      header?.classList.toggle('is-revealed', pastHero);
    }
    menuToggle?.classList.toggle('is-tucked', isPosterHero ? !pastHero : window.scrollY < 60);
  };
  window.addEventListener('scroll', updateHeader, { passive: true });
  window.addEventListener('resize', updateHeader, { passive: true });
  requestAnimationFrame(updateHeader);

  // Phone order bar: hidden over the story, photos and shore; it appears once
  // the menu comes into view (and stays below it), or anywhere once the order
  // has an item.
  function initScrollAwareStickyBar() {
    const stickyBar = document.getElementById('mobile-sticky-bar');
    const menuSection = document.getElementById('menu');
    if (!stickyBar || !menuSection) return;

    let reachedMenu = false;
    let hasItems = cartStore.items.length > 0;
    const update = () => stickyBar.classList.toggle('is-visible', reachedMenu || hasItems);

    let ticking = false;
    const check = () => {
      ticking = false;
      reachedMenu = menuSection.getBoundingClientRect().top < window.innerHeight * 0.8;
      update();
    };
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(check);
    }, { passive: true });

    cartStore.subscribe((store) => {
      hasItems = store.items.length > 0;
      update();
    });
    requestAnimationFrame(check);
  }

  initScrollAwareStickyBar();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

/**
 * Interactive Lightbox for Wall of Supporters Polaroid Gallery
 */
function initPolaroidWall() {
  const modal = document.getElementById('polaroid-modal');
  const closeBtn = document.getElementById('polaroid-modal-close');
  const modalImg = document.getElementById('polaroid-modal-img');
  const modalQuote = document.getElementById('polaroid-modal-quote');
  const modalAuthor = document.getElementById('polaroid-modal-author');
  const modalMeta = document.getElementById('polaroid-modal-meta');
  const modalFbBtn = document.getElementById('polaroid-modal-fb-btn');

  if (!modal) return;
  if (!document.querySelector('.mosaic-photo-card')) return;

  wireModal(modal);

  const openPhoto = (card) => {
    const photo = card.dataset.photo || card.querySelector('img')?.src;
    const quote = card.dataset.quote || card.querySelector('.polaroid-quote')?.textContent?.trim();
    const author = card.dataset.author || card.querySelector('.polaroid-author-name')?.textContent?.trim();
    const meta = card.dataset.meta || card.querySelector('.polaroid-author-meta')?.textContent?.trim();
    const permalink = card.dataset.permalink || 'https://www.facebook.com/thebaiacafe';

    if (modalImg && photo) {
      modalImg.src = photo;
      modalImg.alt = author ? `Customer moment by ${author}` : 'Community photo';
    }
    if (modalQuote) modalQuote.textContent = quote ? `"${quote.replace(/^["']|["']$/g, '')}"` : '';
    if (modalAuthor) modalAuthor.textContent = author || 'Shared on Facebook';
    if (modalMeta) modalMeta.textContent = meta || 'Shared Community Moment';
    if (modalFbBtn) modalFbBtn.href = permalink;

    modal.setAttribute('aria-label', author ? `Photo by ${author}` : 'Community photo');
    openModal(modal);
  };

  // Delegated binding so runtime-hydrated community cards
  // (prepended by initCommunityWall after fetch) also open the lightbox.
  // The cards are <button>s, so Enter and Space arrive here as clicks.
  document.addEventListener('click', (e) => {
    const card = e.target?.closest?.('.mosaic-photo-card');
    if (!card || !document.contains(card)) return;
    e.preventDefault();
    openPhoto(card);
  });

  closeBtn?.addEventListener('click', () => closeModal(modal));
}

