/* ============================================================
   Zenkai Edits — portfolio script
   ------------------------------------------------------------
   WHERE THE VIDEO LIST LIVES
   ------------------------------------------------------------
   The work is listed in .data/videos.csv — one row per video:

       id,title,duration,category,highlight
       LYTCaT9zAZw,Kinoq - Death space,00:39,gaming,

       id         the YouTube id, the part after watch?v=
       title      shown under the player and read by screen readers
       duration   small badge on the thumbnail, e.g. 00:39
       category   script | gaming | other — matches the filter buttons
       highlight  1, 2 or 3 pins the video to the top row in that
                  order; leave it empty for a normal card

   Rows appear in file order, so sorting the file sorts the page.

   Open the site through a web server — Python's
   `python -m http.server`, VS Code Live Server, or GitHub Pages. A
   browser refuses to read a CSV from a file:// page, and the page
   will say so instead of showing an empty grid.

   HOVER PREVIEW
   ------------------------------------------------------------
   Hovering a thumbnail cycles through still frames from the video so
   the grid feels alive. The real player opens when you click.
   ============================================================ */

const DATA_URL = '.data/videos.csv';

/* how long the pointer must rest before a preview starts, in ms */
const PREVIEW_DELAY = 220;
/* stills from three points in the video, at 640x480 */
const PREVIEW_FRAMES = ['sd1', 'sd2', 'sd3'];
const PREVIEW_INTERVAL = 520;
const canPreview = window.matchMedia('(hover: hover)').matches;

/* how many cards the portfolio shows before "Load more", and how many
   each press adds. Set it to 99 to show everything at once. */
const PAGE_SIZE = 6;

const PLAY_ICON =
    '<i><svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">' +
    '<path d="M8 5v14l11-7L8 5Z"/></svg></i>';

/* filled from the CSV at boot */
let VIDEOS = [];
let HIGHLIGHTS = [];

/* ---------- helpers ---------- */

function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function thumbnail(id) {
    return 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
}

function watchUrl(id) {
    return 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);
}

function findVideo(id) {
    return VIDEOS.find(function (video) { return video.id === id; });
}

function resolveHighlight(slot) {
    const base = findVideo(slot.id) || {};
    return {
        id: slot.id,
        title: slot.title || base.title || 'Untitled edit',
        duration: slot.duration || base.duration || ''
    };
}

/* ---------- reading the CSV ---------- */

/* a small RFC 4180 reader: quotes, doubled quotes, CRLF, blank lines */
function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;

    text = text.replace(/^\uFEFF/, '');

    for (let i = 0; i < text.length; i++) {
        const char = text[i];

        if (quoted) {
            if (char === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i += 1;
                } else {
                    quoted = false;
                }
            } else {
                field += char;
            }
            continue;
        }

        if (char === '"') {
            quoted = true;
        } else if (char === ',') {
            row.push(field);
            field = '';
        } else if (char === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else if (char !== '\r') {
            field += char;
        }
    }

    if (field !== '' || row.length) {
        row.push(field);
        rows.push(row);
    }

    return rows;
}

/* header row becomes the key names; "#" rows are comments */
function csvRecords(text) {
    const rows = parseCsv(text).filter(function (row) {
        return row.some(function (cell) { return cell.trim() !== ''; });
    });

    if (!rows.length) return [];

    const header = rows.shift().map(function (name) {
        return name.trim().toLowerCase();
    });

    return rows
        .filter(function (row) { return row[0].trim().charAt(0) !== '#'; })
        .map(function (row) {
            const record = {};
            header.forEach(function (name, index) {
                record[name] = (row[index] || '').trim();
            });
            return record;
        });
}

async function loadVideos() {
    const response = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!response.ok) throw new Error('HTTP ' + response.status);

    const records = csvRecords(await response.text()).filter(function (record) {
        return record.id;
    });

    if (!records.length) throw new Error('no video rows in the file');

    VIDEOS = records.map(function (record) {
        return {
            id: record.id,
            title: record.title || 'Untitled edit',
            duration: record.duration || '',
            type: record.category || 'other'
        };
    });

    HIGHLIGHTS = records
        .filter(function (record) { return record.highlight; })
        .sort(function (a, b) { return Number(a.highlight) - Number(b.highlight); })
        .map(function (record) { return { id: record.id }; });

    if (!HIGHLIGHTS.length) {
        HIGHLIGHTS = VIDEOS.slice(0, 3).map(function (video) {
            return { id: video.id };
        });
    }
}

/* ---------- render ---------- */

function renderHighlights() {
    const grid = document.getElementById('highlight-grid');
    if (!grid) return;

    grid.innerHTML = HIGHLIGHTS.slice(0, 3).map(function (slot, index) {
        const video = resolveHighlight(slot);
        const title = escapeHtml(video.title);

        return '' +
            '<article class="highlight' + (index === 1 ? ' highlight--lead' : '') + '">' +
                '<button type="button" class="highlight-media js-play" ' +
                        'data-video-id="' + escapeHtml(video.id) + '" ' +
                        'aria-label="Play ' + title + '">' +
                    '<img src="' + thumbnail(video.id) + '" alt="' + title + '"' +
                         (index === 0 ? '' : ' loading="lazy"') + '>' +
                    '<span class="highlight-rank">0' + (index + 1) + '</span>' +
                    '<span class="highlight-play" aria-hidden="true">' + PLAY_ICON + '</span>' +
                    (video.duration ? '<span class="duration">' + escapeHtml(video.duration) + '</span>' : '') +
                '</button>' +
            '</article>';
    }).join('');

    bindMedia(grid);
}

function renderFeed() {
    const feed = document.getElementById('youtube-feed');
    if (!feed) return;

    currentFilter = 'all';
    visibleCount = PAGE_SIZE;

    feed.innerHTML = VIDEOS.map(function (video) {
        const title = escapeHtml(video.title);

        return '' +
            '<article class="card" data-type="' + escapeHtml(video.type) + '">' +
                '<button type="button" class="card-media js-play" ' +
                        'data-video-id="' + escapeHtml(video.id) + '" ' +
                        'aria-label="Play ' + title + '">' +
                    '<img src="' + thumbnail(video.id) + '" alt="' + title + '" loading="lazy">' +
                    '<span class="card-play" aria-hidden="true">' + PLAY_ICON + '</span>' +
                    '<span class="duration">' + escapeHtml(video.duration) + '</span>' +
                '</button>' +
            '</article>';
    }).join('');

    bindMedia(feed);
    syncFilterButtons('all');
    applyFeedLimit();
}

function showDataError(error) {
    const grid = document.getElementById('highlight-grid');
    if (grid) grid.innerHTML = '';

    const wrap = document.querySelector('.more-wrap');
    if (wrap) wrap.hidden = true;

    const feed = document.getElementById('youtube-feed');
    if (!feed) return;

    feed.innerHTML =
        '<div class="placeholder placeholder--error">' +
            '<p><b>The video list did not load.</b> Reading <code>' + escapeHtml(DATA_URL) +
            '</code> failed (' + escapeHtml(error.message) + ').</p>' +
            '<p>A browser will not read a CSV from a page opened straight from disk. ' +
            'Open this folder through a web server — <code>python -m http.server</code> ' +
            'in the project folder, then visit <code>localhost:8000</code> — or view it ' +
            'on GitHub Pages.</p>' +
        '</div>';
}

/* ---------- hover preview: a frame flipbook ----------
   YouTube exposes stills from different points in the video. Cycling
   them on hover reads as a live preview, costs three small images,
   and can never fail the way an embedded autoplay player can. Real
   playback happens in the lightbox. */

let previewTimer = null;
let previewEl = null;

function frameUrl(id, n) {
    return 'https://i.ytimg.com/vi/' + id + '/' + n + '.jpg';
}

/* warm the browser cache the first time a card is hovered */
function preloadFrames(id) {
    PREVIEW_FRAMES.forEach(function (n) {
        const img = new Image();
        img.src = frameUrl(id, n);
    });
}

function stopPreview() {
    clearTimeout(previewTimer);
    previewTimer = null;

    if (!previewEl) return;
    clearInterval(previewEl.previewInterval);
    previewEl.previewInterval = null;
    previewEl.removeAttribute('data-previewing');

    const img = previewEl.querySelector('img');
    if (img && previewEl.dataset.originalSrc) img.src = previewEl.dataset.originalSrc;

    previewEl = null;
}

function startPreview(el) {
    if (previewEl === el) return;
    stopPreview();

    preloadFrames(el.dataset.videoId);

    const img = el.querySelector('img');
    if (!img) return;

    el.dataset.originalSrc = img.src;
    el.setAttribute('data-previewing', 'true');
    previewEl = el;

    let step = 0;
    el.previewInterval = setInterval(function () {
        step = (step + 1) % PREVIEW_FRAMES.length;
        img.src = frameUrl(el.dataset.videoId, PREVIEW_FRAMES[step]);
    }, PREVIEW_INTERVAL);
}

function bindMedia(scope) {
    scope.querySelectorAll('.js-play').forEach(function (button) {
        button.addEventListener('click', function () {
            stopPreview();
            const video = findVideo(button.dataset.videoId);
            openLightbox(button.dataset.videoId, video ? video.title : '');
        });

        if (!canPreview) return;

        button.addEventListener('mouseenter', function () {
            if (previewEl === button) return;
            stopPreview();
            previewTimer = setTimeout(function () { startPreview(button); }, PREVIEW_DELAY);
        });

        button.addEventListener('mouseleave', stopPreview);
        button.addEventListener('focus', stopPreview);
        button.addEventListener('blur', stopPreview);
    });
}

/* ---------- player ----------
   YouTube shows its "Error 153 — video player configuration error"
   card when an embed arrives without a usable HTTP referrer. That
   happens when the page is served from file:// (no referrer at all)
   or when a browser strips it. So: state the origin explicitly, ask
   for the referrer policy we want, and on a page with no http(s)
   origin show a plain link instead of an iframe that cannot play. */

const CAN_EMBED = location.protocol === 'http:' || location.protocol === 'https:';

function getLightbox() {
    var box = document.getElementById('playerLightbox');
    if (box) return box;

    box = document.createElement('div');
    box.id = 'playerLightbox';
    box.className = 'lightbox';
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML =
        '<div class="lightbox-inner">' +
            '<div class="lightbox-frame"></div>' +
            '<div class="lightbox-bar">' +
                '<span class="lightbox-title"></span>' +
                '<div class="lightbox-bar-actions">' +
                    '<a class="lightbox-link" target="_blank" rel="noopener">Open on YouTube</a>' +
                    '<button type="button" class="lightbox-close" data-close aria-label="Close player">&times;</button>' +
                '</div>' +
            '</div>' +
        '</div>';

    document.body.appendChild(box);

    box.addEventListener('click', function (event) {
        if (event.target === box || event.target.closest('[data-close]')) closeLightbox();
    });

    document.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        closeLightbox();
        closeConsult();
    });

    return box;
}

function fallbackPlayer(videoId, title) {
    return '' +
        '<div class="lightbox-fallback">' +
            '<img src="' + thumbnail(videoId) + '" alt="">' +
            '<div class="lightbox-fallback-body">' +
                '<p>YouTube will not run its player on a page opened straight from disk. ' +
                'Serve the folder over http, or watch this one on YouTube.</p>' +
                '<a class="btn btn--solid" href="' + watchUrl(videoId) + '" ' +
                   'target="_blank" rel="noopener">Play on YouTube</a>' +
            '</div>' +
        '</div>';
}

function openLightbox(videoId, title) {
    var box = getLightbox();
    var frame = box.querySelector('.lightbox-frame');

    box.querySelector('.lightbox-title').textContent = title || '';
    box.querySelector('.lightbox-link').href = watchUrl(videoId);

    if (CAN_EMBED) {
        frame.innerHTML =
            '<iframe src="https://www.youtube.com/embed/' + encodeURIComponent(videoId) +
            '?autoplay=1&rel=0&playsinline=1&origin=' + encodeURIComponent(location.origin) + '" ' +
            'title="' + escapeHtml(title || 'Video player') + '" frameborder="0" ' +
            'referrerpolicy="strict-origin-when-cross-origin" ' +
            'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ' +
            'allowfullscreen></iframe>';
    } else {
        frame.innerHTML = fallbackPlayer(videoId, title);
    }

    box.classList.add('is-open');
    box.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');

    if (typeof gtag === 'function') {
        gtag('event', 'video_play', { video_id: videoId, embedded: CAN_EMBED });
    }
}

function closeLightbox() {
    var box = document.getElementById('playerLightbox');
    if (!box || !box.classList.contains('is-open')) return;
    box.classList.remove('is-open');
    box.setAttribute('aria-hidden', 'true');
    box.querySelector('.lightbox-frame').innerHTML = '';
    document.body.classList.remove('is-locked');
}

/* ---------- show more / show less ----------
   The feed starts at PAGE_SIZE cards and grows PAGE_SIZE at a time.
   Filters run before the limit, so "Scripted" only ever counts the
   cards that match it. */

let visibleCount = PAGE_SIZE;
let currentFilter = 'all';

function allCards() {
    return Array.prototype.slice.call(document.querySelectorAll('#youtube-feed .card'));
}

function matchingCards() {
    return allCards().filter(function (card) {
        return currentFilter === 'all' || card.dataset.type === currentFilter;
    });
}

function applyFeedLimit() {
    stopPreview();

    /* walk every card so the ones filtered out are hidden too, not left
       over from the previous press */
    let index = 0;
    allCards().forEach(function (card) {
        const matches = currentFilter === 'all' || card.dataset.type === currentFilter;
        card.classList.toggle('is-hidden', !matches || index >= visibleCount);
        if (matches) index += 1;
    });

    const total = index;
    const wrap = document.querySelector('.more-wrap');
    const button = document.getElementById('feed-more');
    const label = document.getElementById('feed-more-label');
    const count = document.querySelector('.more-count');
    if (!button || !wrap) return;

    if (total <= PAGE_SIZE) {
        wrap.hidden = true;
        return;
    }

    wrap.hidden = false;

    const expanded = visibleCount >= total;
    const remaining = total - visibleCount;

    label.textContent = expanded ? 'Show less' : 'Load more';
    count.textContent = expanded ? '' : '+' + remaining;
    button.classList.toggle('is-expanded', expanded);
    button.setAttribute('aria-expanded', expanded ? 'true' : 'false');
}

function toggleFeed() {
    const total = matchingCards().length;

    if (visibleCount >= total) {
        visibleCount = PAGE_SIZE;
        applyFeedLimit();
        document.getElementById('portfolio').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }

    visibleCount = Math.min(visibleCount + PAGE_SIZE, total);
    applyFeedLimit();

    if (typeof gtag === 'function') {
        gtag('event', 'feed_load_more', { shown: visibleCount, filter: currentFilter });
    }
}

/* ---------- filters ---------- */

function syncFilterButtons(filter) {
    document.querySelectorAll('.filter').forEach(function (button) {
        const active = button.dataset.filter === filter;
        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
}

function filterFeed(filter) {
    stopPreview();
    currentFilter = filter;
    visibleCount = PAGE_SIZE;
    syncFilterButtons(filter);
    applyFeedLimit();
}

/* ---------- consult modal ---------- */

function openConsult() {
    var modal = document.getElementById('consultModal');
    if (!modal) return;
    stopPreview();
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');
    modal.querySelector('.modal-close').focus();
}

function closeConsult() {
    var modal = document.getElementById('consultModal');
    if (!modal || !modal.classList.contains('is-open')) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('is-locked');
}

/* ---------- boot ---------- */

function wireUi() {
    var year = document.getElementById('footer-year');
    if (year) year.textContent = new Date().getFullYear();

    document.querySelectorAll('.filter').forEach(function (filter) {
        filter.addEventListener('click', function () {
            if (!VIDEOS.length) return;
            filterFeed(filter.dataset.filter);
        });
    });

    var moreButton = document.getElementById('feed-more');
    if (moreButton) moreButton.addEventListener('click', toggleFeed);

    document.querySelectorAll('.js-consult').forEach(function (trigger) {
        trigger.addEventListener('click', openConsult);
    });

    var modal = document.getElementById('consultModal');
    if (modal) {
        modal.addEventListener('click', function (event) {
            if (event.target === modal || event.target.closest('.modal-close')) closeConsult();
        });
    }

    document.querySelectorAll('a[href^="#"]').forEach(function (link) {
        link.addEventListener('click', function (event) {
            var target = document.querySelector(link.getAttribute('href'));
            if (!target) return;
            event.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
}

document.addEventListener('DOMContentLoaded', function () {
    wireUi();

    loadVideos()
        .then(function () {
            renderHighlights();
            renderFeed();
        })
        .catch(showDataError);
});
