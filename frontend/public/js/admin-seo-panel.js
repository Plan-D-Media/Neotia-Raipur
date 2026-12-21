/*
 * Behaviour for the shared "SEO & Meta Tags" and "Hero Banner & Media" panels.
 * Phase 3, 21 December 2026. Markup: frontend/views/admin/partials/{seo,hero}-panel.ejs.
 *
 * Character counters, the live Google preview, image previews, the "you are changing a live
 * address" slug warning, and the alt-text rule.
 *
 * Progressive enhancement only. With JavaScript off every field still submits and the server
 * still validates — the server is where the rules are actually enforced
 * (backend/lib/seo-fields.js readPanels).
 */
(function () {
    'use strict';

    var ADVICE = {
        title: {
            short: 'Shorter than Google likes. Aim for about %min–%max characters so the result line reads in full.',
            long: 'Longer than Google shows. It still works — Google will trim the end — but the words after about %max characters are only seen by someone who looks at the page source.'
        },
        description: {
            short: 'Shorter than Google likes. Aim for about %min–%max characters so the grey summary fills the space.',
            long: 'Longer than Google shows. It still works — Google will trim the end — but the words after about %max characters usually do not appear in the result.'
        }
    };

    function text(el) {
        return el ? (el.value === undefined ? el.textContent : el.value) : '';
    }

    /* Counters + the ideal-length advice under the title and description. */
    function wireCounters(panel) {
        var fields = panel.querySelectorAll('[data-seo-field]');
        Array.prototype.forEach.call(fields, function (field) {
            var key = field.getAttribute('data-seo-field');
            var count = panel.querySelector('[data-seo-count="' + key + '"]');
            var warn = panel.querySelector('[data-seo-warn="' + key + '"]');
            var advice = ADVICE[key];
            var ideal = null;
            if (advice) {
                // The ideal range lives in the label the server rendered, so the numbers never
                // drift apart: "ideal 50–60".
                var label = field.closest('.mb-3');
                var m = label ? (label.textContent.match(/ideal\s+(\d+)\D+(\d+)/) || null) : null;
                if (m) ideal = [parseInt(m[1], 10), parseInt(m[2], 10)];
            }

            function update() {
                var n = text(field).length;
                if (count) count.textContent = String(n);
                if (warn && advice && ideal) {
                    var msg = '';
                    if (n > 0 && n < ideal[0]) msg = advice.short;
                    else if (n > ideal[1]) msg = advice.long;
                    if (msg) {
                        warn.textContent = msg.replace('%min', ideal[0]).replace(/%max/g, ideal[1]);
                        warn.classList.remove('d-none');
                    } else {
                        warn.textContent = '';
                        warn.classList.add('d-none');
                    }
                }
            }
            field.addEventListener('input', update);
            update();
        });
    }

    /* The Google result preview, kept in step with the title, description and slug. */
    function wirePreview(panel) {
        var titleEl = panel.querySelector('[data-seo-field="title"]');
        var descEl = panel.querySelector('[data-seo-field="description"]');
        var outTitle = panel.querySelector('[data-seo-preview="title"]');
        var outDesc = panel.querySelector('[data-seo-preview="description"]');
        var outUrl = panel.querySelector('[data-seo-preview="url"]');
        var mirror = panel.querySelector('[data-seo-slug-mirror]');
        var prefix = '';
        if (mirror) {
            var addon = mirror.parentNode.querySelector('.input-group-text');
            // Strip the site domain the addon shows; the preview prints the domain itself.
            if (addon) prefix = addon.textContent.replace(/^https?:\/\/[^/]*/, '');
        }

        function update() {
            if (outTitle && titleEl) {
                outTitle.textContent = text(titleEl) || 'Your meta title appears here';
            }
            if (outDesc && descEl) {
                outDesc.textContent = text(descEl)
                    || 'Your meta description appears here. It updates as you type.';
            }
            if (outUrl && mirror) outUrl.textContent = prefix + text(mirror);
        }
        if (titleEl) titleEl.addEventListener('input', update);
        if (descEl) descEl.addEventListener('input', update);
        if (mirror) mirror.addEventListener('input', update);
        update();
    }

    /*
     * Mirror the form's own slug box into the panel, and warn when a live page's address is
     * being changed. The slug input belongs to the form, not to the panel, so there is exactly
     * one editable slug field on the page.
     */
    function wireSlug(panel, form) {
        var mirror = panel.querySelector('[data-seo-slug-mirror]');
        if (!mirror || !form) return;
        var real = form.querySelector('input[name="slug"]');
        if (!real) return;
        var original = mirror.getAttribute('data-seo-slug-original') || '';
        var published = mirror.getAttribute('data-seo-published') === '1';
        var warning = panel.querySelector('[data-seo-slug-warning]');

        function update() {
            mirror.value = real.value;
            if (warning) {
                var changed = published && original && real.value.trim() !== original.trim();
                warning.classList.toggle('d-none', !changed);
            }
            mirror.dispatchEvent(new Event('input'));
        }
        real.addEventListener('input', update);
        update();
    }

    /* Live image previews for any field that names a preview <img> to drive. */
    function wireImagePreviews(root) {
        var fields = root.querySelectorAll('[data-seo-preview-target]');
        Array.prototype.forEach.call(fields, function (field) {
            var img = document.getElementById(field.getAttribute('data-seo-preview-target'));
            if (!img) return;
            var empty = root.querySelector('[data-seo-preview-empty="' + img.id + '"]');

            function update() {
                var value = field.value.trim();
                // Only a site path or an http(s) URL is previewed — the same allow-list the
                // server applies, so the preview can never render a javascript:/data: value.
                var safe = value && (/^\//.test(value) || /^https?:\/\//i.test(value)) && !/^\/\//.test(value);
                if (safe) {
                    img.src = value;
                    img.style.display = '';
                    if (empty) empty.style.display = 'none';
                } else {
                    img.removeAttribute('src');
                    img.style.display = 'none';
                    if (empty) {
                        empty.style.display = '';
                        if (value) empty.textContent = 'That is not an image path or https:// address';
                    }
                }
            }
            field.addEventListener('input', update);
            field.addEventListener('change', update);
        });
    }

    /*
     * Alt text is required once an image is set. The server is where this is enforced
     * (backend/lib/seo-fields.js readPanels); this just says so sooner, and it mirrors the
     * server's one exemption exactly: a picture that was ALREADY stored without alt text can be
     * carried through, because otherwise 7 of the 13 doctors and 62 of the articles could not be
     * saved at all until somebody wrote alt text they had not come to write.
     */
    function wireAltRule(panel, form) {
        var image = panel.querySelector('#hero-image');
        var alt = panel.querySelector('[data-hero-alt]');
        if (!image || !alt) return;
        var star = panel.querySelector('[data-hero-alt-required]');
        var warning = panel.querySelector('[data-hero-alt-warning]');
        var originalImage = (image.getAttribute('data-hero-image-original') || '').trim();
        var originalAlt = (alt.getAttribute('data-hero-alt-original') || '').trim();
        // The pre-existing gap: stored with a picture and no alt text.
        var preExistingGap = !!originalImage && !originalAlt;

        function blocked() {
            var hasImage = !!image.value.trim();
            var hasAlt = !!alt.value.trim();
            if (!hasImage || hasAlt) return false;
            // Carried through untouched? Allowed, with a warning the server also shows.
            if (preExistingGap && image.value.trim() === originalImage) return false;
            return true;
        }

        function update() {
            var hasImage = !!image.value.trim();
            if (star) star.style.display = hasImage ? '' : 'none';
            alt.setAttribute('aria-required', hasImage ? 'true' : 'false');
            if (warning) warning.classList.toggle('d-none', !blocked());
        }
        image.addEventListener('input', update);
        alt.addEventListener('input', update);
        update();

        if (form) {
            form.addEventListener('submit', function (e) {
                if (blocked()) {
                    e.preventDefault();
                    update();
                    alt.focus();
                    alt.scrollIntoView({ block: 'center', behavior: 'smooth' });
                }
            });
        }
    }

    function init() {
        var seoPanels = document.querySelectorAll('[data-seo-panel]');
        Array.prototype.forEach.call(seoPanels, function (panel) {
            var form = panel.closest('form');
            wireCounters(panel);
            wirePreview(panel);
            wireSlug(panel, form);
        });
        var heroPanels = document.querySelectorAll('[data-hero-panel]');
        Array.prototype.forEach.call(heroPanels, function (panel) {
            wireAltRule(panel, panel.closest('form'));
        });
        wireImagePreviews(document);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
