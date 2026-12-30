/**
 * Random Daily News — Homepage Script
 * Reads from `test_homepage/main` instead of `homepage/main`
 */

import { db } from './firebase.js'; 
import { doc, getDocFromServer } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';

const CONFIG = {
    headerUrl:     'components/header.html',
    footerUrl:     'components/footer.html',
    enableLogging: true,
};

function log(...args) {
    if (CONFIG.enableLogging) console.log('[RDN Test Home]', ...args);
}

/* --------------------------------------------
   Component Loader
   -------------------------------------------- */
async function loadComponent(url, mountId) {
    const mount = document.getElementById(mountId);
    if (!mount) return;
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const html = await response.text();
        mount.insertAdjacentHTML('beforebegin', html);
        mount.remove();
    } catch (err) {
        log(`Failed to load component: ${url}`, err.message);
        mount.remove();
    }
}

function initStickyHeader() {
    const header = document.getElementById('site-header');
    if (!header) return;
    window.addEventListener('scroll', () => {
        header.classList.toggle('is-scrolled', window.scrollY > 60);
    }, { passive: true });
}

function getPillClass(category) {
    const map = {
        tech:          'pill-tech',
        politics:      'pill-politics',
        lifestyle:     'pill-lifestyle',
        business:      'pill-business',
        entertainment: 'pill-entertainment',
        satire:        'pill-satire',
    };
    const key = (category || 'satire').toLowerCase().trim();
    return map[key] || 'pill-satire';
}

function setAttr(id, attr, value) {
    const el = document.getElementById(id);
    if (el) el.setAttribute(attr, value);
}

function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

function setClass(id, className) {
    const el = document.getElementById(id);
    if (el) el.className = className;
}

/* --------------------------------------------
   Data Fetching: Resolve IDs to Articles
   -------------------------------------------- */
async function loadHomepageData() {
    log("Fetching test_homepage/main...");
    const homeSnap = await getDocFromServer(doc(db, 'test_homepage', 'main'));
    if (!homeSnap.exists()) throw new Error('Homepage configuration unavailable.');

    const config = homeSnap.data();
    const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
    // Only the visible 1 + 3 + 6 slots matter. Permit bounded fallback candidates
    // without letting an oversized editorial config trigger unlimited paid reads.
    const maxRawIds = 64;
    const boundedIds = (raw, limit) => {
        if (!Array.isArray(raw)) return [];
        const unique = new Set();
        for (const id of raw.slice(0, maxRawIds)) {
            if (validId(id)) unique.add(id);
            if (unique.size >= limit) break;
        }
        return [...unique];
    };
    const reads = new Map();
    let transientFailure = false;
    function readArticle(id) {
        if (!reads.has(id)) {
            reads.set(id, (async () => {
                try {
                    const snap = await getDocFromServer(doc(db, 'articles', id));
                    if (!snap.exists()) return null;
                    const data = snap.data();
                    if (data?.status !== 'published') return null;
                    // Only the public card fields are needed by this page. The emergency
                    // rules still return the complete published document: this projection
                    // limits rendering, not the underlying Firestore response.
                    const stringField = value => typeof value === 'string' ? value : '';
                    return {
                        id,
                        title: stringField(data.title) || 'Untitled',
                        tagline: stringField(data.tagline),
                        category: stringField(data.category),
                        image: stringField(data.image),
                        imageUrl: stringField(data.imageUrl),
                        imageAlt: stringField(data.imageAlt),
                        createdAt: data.createdAt,
                        monthKey: stringField(data.monthKey)
                    };
                } catch (err) {
                    // An inaccessible or missing article is absent, not an outage.
                    // Unknown and transient errors leave availability uncertain.
                    const code = typeof err?.code === 'string' ? err.code.replace(/^firestore\//, '') : '';
                    if (code !== 'permission-denied' && code !== 'not-found') transientFailure = true;
                    return null;
                }
            })());
        }
        return reads.get(id);
    }
    async function fillSlots(raw, slots) {
        const candidates = boundedIds(raw, slots * 3);
        const output = [];
        for (let i = 0; i < candidates.length && output.length < slots;) {
            // Read at most the number of open slots per batch; backfill only
            // failures, never speculative reads once all visible slots are filled.
            const batch = candidates.slice(i, i + slots - output.length);
            i += batch.length;
            output.push(...(await Promise.all(batch.map(readArticle))).filter(Boolean));
        }
        return output;
    }

    // Distinct sections share one read cache but retain their own slot/fallback
    // budgets. Total article gets are at most 1 + 9 + 18 (plus one config get).
    const hero = validId(config.hero) ? await readArticle(config.hero) : null;
    const featured = await fillSlots(config.featured, 3);
    const topMonth = await fillSlots(config.top_month, 6);
    return { hero, featured, topMonth, transientFailure };
}

/* --------------------------------------------
   Rendering Functions
   -------------------------------------------- */
function renderCard(article, prefix) {
    if (!article) return;
    
    let url = `/article?id=${article.id}`;
    
    // Add title to URL if available
    if (article.title && article.title !== 'Untitled') {
        const safeTitle = encodeURIComponent(article.title.replace(/\s+/g, '-'));
        url = `/article?title=${safeTitle}&id=${article.id}`;
        
        // Add date to URL if available (only if title is also present to match structure)
        if (typeof article.createdAt?.toDate === 'function') {
            const d = article.createdAt.toDate();
            if (d && Number.isFinite(d.getTime?.())) {
                const safeDate = `${d.getMonth() + 1}-${d.getDate()}-${d.getFullYear()}`;
                url = `/article?title=${safeTitle}&date=${safeDate}&id=${article.id}`;
            }
        } else if (/^\d{4}-\d{1,2}$/.test(article.monthKey)) {
            url = `/article?title=${safeTitle}&date=${article.monthKey}&id=${article.id}`;
        }
    }
    
    const imageUrl = article.image || article.imageUrl || '';
    
    setAttr(`${prefix}-link`, 'href', url);
    setAttr(`${prefix}-image`, 'src', imageUrl);
    setAttr(`${prefix}-image`, 'alt', article.imageAlt || article.title);
    setText(`${prefix}-title`, article.title);
    setText(`${prefix}-tagline`, article.tagline);
    
    const badgeEl = document.getElementById(`${prefix}-badge`);
    if (badgeEl) {
        // If it's the hero, it uses category-pill, others use badge-overlay
        if (prefix === 'hero') {
            badgeEl.className = `category-pill ${getPillClass(article.category)}`;
        } else {
            badgeEl.className = `badge-overlay ${getPillClass(article.category)}`;
        }
        badgeEl.textContent = (article.category || 'Satire').toUpperCase();
    }
}

function renderSlot(article, prefix) {
    const link = document.getElementById(`${prefix}-link`);
    if (link) {
        link.hidden = !article;
        if (!article) link.style.display = 'none';
    }
    if (article) renderCard(article, prefix);
}

function renderHero(article) {
    renderSlot(article, 'hero');
}

function renderFeatured(articles) {
    for (let i = 0; i < 3; i++) renderSlot(articles[i], `card${i + 1}`);
}

function renderTopMonth(articles) {
    for (let i = 0; i < 6; i++) renderSlot(articles[i], `top${i + 1}`);
}

function showUnavailableMessage(message) {
    const main = document.getElementById('main-content');
    if (!main) return;
    const notice = document.createElement('p');
    notice.textContent = message;
    notice.setAttribute('role', 'status');
    main.prepend(notice);
}


/* --------------------------------------------
   Topbar Date
   -------------------------------------------- */
function setTopbarDate() {
    const el = document.getElementById('topbar-date');
    if (!el) return;
    el.textContent = new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        year:    'numeric',
        month:   'long',
        day:     'numeric',
    });
}

/* --------------------------------------------
   Initialize
   -------------------------------------------- */
async function init() {
    log('Initializing test homepage');

    loadComponent(CONFIG.headerUrl, 'header-mount')
        .then(() => { initStickyHeader(); setTopbarDate(); });
    
    loadComponent(CONFIG.footerUrl, 'footer-mount');

    try {
        const data = await loadHomepageData();

        renderHero(data.hero);
        renderFeatured(data.featured);
        renderTopMonth(data.topMonth);

        if (!data.hero && !data.featured.length && !data.topMonth.length) {
            showUnavailableMessage(data.transientFailure ? 'Articles are temporarily unavailable.' : 'No articles are available right now.');
        }
    } catch (err) {
        console.error("Error loading homepage.");
        renderHero(null);
        renderFeatured([]);
        renderTopMonth([]);
        showUnavailableMessage('Articles are temporarily unavailable.');
    } finally {
        const main = document.getElementById('main-content');
        if (main) main.classList.remove('is-loading');
    }
}

init();
