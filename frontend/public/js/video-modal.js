/**
 * Round 15: accessible pop-up player for the on-site care video (no YouTube).
 * - The file never loads with the page: preload="none" and the src is only set on open.
 * - Dialog semantics: focus trap, Esc / overlay / X to close, background scroll locked,
 *   focus returned to the opener, video paused and rewound on close.
 * - GTM dataLayer: "video_play" (first play per open) and "video_complete",
 *   with the video name and page path only.
 */
(function () {
    'use strict';

    var opener = document.querySelector('[data-video-open]');
    if (!opener) return;
    var modal = document.querySelector(opener.getAttribute('data-video-open'));
    if (!modal) return;
    var video = modal.querySelector('video');
    var errorNote = modal.querySelector('.video-modal__error');
    var playTracked = false;

    function track(event) {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({
            event: event,
            video_name: video.getAttribute('data-video-name') || 'video',
            page_path: window.location.pathname
        });
    }

    function focusables() {
        return [].filter.call(
            modal.querySelectorAll('button, video, [href], [tabindex]:not([tabindex="-1"])'),
            function (el) { return !el.disabled && el.offsetParent !== null; }
        );
    }

    function open() {
        if (!video.getAttribute('poster')) video.setAttribute('poster', video.getAttribute('data-poster'));
        if (!video.getAttribute('src')) video.setAttribute('src', video.getAttribute('data-src'));
        errorNote.hidden = true;
        modal.hidden = false;
        document.body.classList.add('video-modal-open');
        playTracked = false;
        var p = video.play();
        if (p && p.catch) p.catch(function () { /* blocked autoplay: the user still has the controls */ });
        modal.querySelector('.video-modal__close').focus();
        document.addEventListener('keydown', onKeydown, true);
    }

    function close() {
        video.pause();
        try { video.currentTime = 0; } catch (e) { /* not seekable yet */ }
        modal.hidden = true;
        document.body.classList.remove('video-modal-open');
        document.removeEventListener('keydown', onKeydown, true);
        // back to the play button, explicitly: Safari never focuses a clicked button,
        // so document.activeElement at open time is not a reliable return target
        opener.focus();
    }

    function onKeydown(e) {
        if (e.key === 'Escape') { e.preventDefault(); close(); return; }
        if (e.key !== 'Tab') return;
        var items = focusables();
        if (!items.length) return;
        var first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    opener.addEventListener('click', open);
    modal.querySelectorAll('[data-video-close]').forEach(function (el) {
        el.addEventListener('click', close);
    });

    video.addEventListener('play', function () {
        if (!playTracked) { playTracked = true; track('video_play'); }
    });
    video.addEventListener('ended', function () { track('video_complete'); });
    video.addEventListener('error', function () {
        if (!modal.hidden) errorNote.hidden = false;
    });
})();
