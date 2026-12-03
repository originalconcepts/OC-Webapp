/* OC Webapp – download-app banner. Printed inline right after the banner markup.
 * Decides in the browser (cache-safe) whether to show the banner and where,
 * then opens it once the page is up: at the top it slides down from above and
 * pushes the page down, fixed headers included; at the bottom it slides up from below the screen.
 * Closing reverses it. No animation for visitors who prefer reduced motion. */
(function () {
	var b = document.getElementById('oc-app-banner');
	if (!b) return;

	var KEY = 'oc_app_banner_closed';
	var cfg = {};
	try { cfg = JSON.parse(b.getAttribute('data-oc-ab')) || {}; } catch (e) {}

	// Closed recently? (days = 0 → it comes back on the next page.)
	try {
		var closed = +localStorage.getItem(KEY);
		if (closed && Date.now() - closed < (+cfg.days || 0) * 864e5) return;
	} catch (e) {}

	var html = document.documentElement;
	var ua = navigator.userAgent || '';
	var os = /android/i.test(ua) ? 'android'
		: (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) ? 'ios'
		: '';
	// Inside the app: the WebView user-agent substring, or the "oc-webapp" class
	// the plugin adds to <html> in <head> (either is enough).
	var inApp = (cfg.ua && ua.indexOf(cfg.ua) !== -1) || /(^|\s)oc-webapp(\s|$)/.test(html.className);
	var ctx = inApp ? 'app' : (os ? 'mobile' : 'desktop');
	var pos = cfg[ctx];
	if (pos !== 'top' && pos !== 'bottom') return;

	// On a phone offer only the matching store; no link for it → no banner.
	if (os && !b.querySelector('.oc-ab__btn--' + os)) return;

	var body = document.body;
	var top = pos === 'top';
	var prop = top ? 'margin-top' : 'transform';
	var SPEED = 500; // ms
	var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
	var padBefore = body.style.paddingBottom;

	b.className += ' oc-ab--' + (os || 'desktop') + ' oc-ab--' + pos;
	if (top && body.firstChild !== b) body.insertBefore(b, body.firstChild);

	// Closed position: top = tucked above the page (takes no room);
	// bottom = just below the screen.
	function tuck() {
		if (top) b.style.marginTop = -b.offsetHeight + 'px';
		else b.style.transform = 'translateY(100%)';
	}
	function animate(on) {
		b.style.transition = on ? prop + ' ' + SPEED + 'ms cubic-bezier(.22,.61,.36,1)' : 'none';
	}

	// A top banner is always the first thing on the page. Whatever the theme pins
	// to the top of the screen (a fixed header, a drawer, a popup backdrop) would
	// cover it, so while any part of the banner is on screen those elements are
	// moved down by exactly that much. Once it is scrolled away or closed they
	// get their own "top" back.
	var pinned = [];
	var watching = false;
	var scanTimer = 0;
	var observer = null;

	function scan() {
		var h = b.offsetHeight;
		var all = body.getElementsByTagName('*');
		for (var i = 0; i < all.length; i++) {
			var el = all[i];
			if (el.ocAbPinned || el === b || el.id === 'wpadminbar' || b.contains(el)) continue;
			var cs = window.getComputedStyle(el);
			if (cs.position !== 'fixed' || !/px$/.test(cs.top)) continue;
			var t = parseFloat(cs.top);
			if (t < 0 || t >= h) continue; // not anchored to the top of the screen
			el.ocAbPinned = 1;
			pinned.push({ el: el, on: false });
		}
	}

	// How much of the banner is on screen (below a fixed WP admin bar, if any).
	function offset() {
		if (b.hidden) return 0;
		var bar = document.getElementById('wpadminbar');
		var base = bar && window.getComputedStyle(bar).position === 'fixed' ? bar.offsetHeight : 0;
		var v = b.getBoundingClientRect().bottom - base;
		return v > 0 ? v : 0;
	}

	function sync() {
		var s = offset();
		for (var i = 0; i < pinned.length; i++) {
			var p = pinned[i];
			var st = p.el.style;
			if (s <= 0) {
				if (p.on) {
					if (p.inline) st.setProperty('top', p.inline, p.prio);
					else st.removeProperty('top');
					p.on = false;
				}
				continue;
			}
			if (!p.on) {
				p.inline = st.getPropertyValue('top');
				p.prio = st.getPropertyPriority('top');
				p.top = parseFloat(window.getComputedStyle(p.el).top) || 0;
				p.on = true;
			}
			st.setProperty('top', (p.top + s) + 'px', 'important');
		}
	}

	// Their own CSS transitions (a header with "transition: all") would make them
	// trail behind the sliding banner: switched off for the length of the slide.
	function freeze(on) {
		for (var i = 0; i < pinned.length; i++) {
			var p = pinned[i];
			var st = p.el.style;
			if (on && !p.frozen) {
				p.tr = st.getPropertyValue('transition');
				p.trPrio = st.getPropertyPriority('transition');
				st.setProperty('transition', 'none', 'important');
				p.frozen = true;
			} else if (!on && p.frozen) {
				if (p.tr) st.setProperty('transition', p.tr, p.trPrio);
				else st.removeProperty('transition');
				p.frozen = false;
			}
		}
	}

	// Keep the pinned elements glued to the banner while it slides.
	function follow(ms) {
		var end = Date.now() + ms;
		freeze(true);
		(function tick() {
			sync();
			if (Date.now() < end && window.requestAnimationFrame) window.requestAnimationFrame(tick);
		})();
		// Background tabs don't run animation frames, and may slide late.
		setTimeout(function () {
			sync();
			void body.offsetHeight; // land on the final "top" before transitions return
			freeze(false);
		}, ms + 60);
	}

	function rescan() {
		if (scanTimer || !watching) return;
		scanTimer = setTimeout(function () {
			scanTimer = 0;
			if (!watching || offset() <= 0) return;
			scan();
			sync();
		}, 300);
	}

	function watch() {
		if (!top || watching) return;
		watching = true;
		scan();
		window.addEventListener('scroll', sync, { passive: true });
		window.addEventListener('resize', sync);
		b.addEventListener('transitionend', sync);
		if (window.MutationObserver) {
			// Elements added later (a lazy-loaded header, a popup).
			observer = new MutationObserver(rescan);
			observer.observe(body, { childList: true, subtree: true });
		}
	}

	function unwatch() {
		if (!watching) return;
		sync(); // banner is hidden by now: gives every element its "top" back
		watching = false;
		window.removeEventListener('scroll', sync);
		window.removeEventListener('resize', sync);
		if (observer) observer.disconnect();
	}

	function open() {
		if (!reduce) {
			animate(false);
			tuck(); // measure again: web fonts may have changed the height
			void b.offsetHeight; // apply it, so the next change animates
		}
		b.style.visibility = '';
		if (!reduce) {
			animate(true);
			if (top) b.style.marginTop = '0px';
			else b.style.transform = 'none';
		}
		watch();
		if (top) follow(reduce ? 0 : SPEED + 100);
		if (!top) {
			// A bottom banner floats over the page: reserve room so it hides nothing.
			var pad = parseFloat(window.getComputedStyle(body).paddingBottom) || 0;
			body.style.paddingBottom = (pad + b.offsetHeight) + 'px';
		}
	}

	b.hidden = false;
	if (reduce) {
		open();
	} else {
		b.style.visibility = 'hidden';
		tuck();
		// Open shortly after the page is up, so the visitor sees it slide in.
		var later = function () { setTimeout(open, 500); };
		if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', later);
		else later();
	}

	b.querySelector('.oc-ab__close').addEventListener('click', function () {
		try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
		function done() {
			b.hidden = true;
			b.style.marginTop = b.style.transform = b.style.transition = '';
			if (!top) body.style.paddingBottom = padBefore;
			unwatch();
		}
		if (reduce) return done();
		animate(true);
		tuck();
		if (top) follow(SPEED);
		setTimeout(done, SPEED + 30);
	});
})();
