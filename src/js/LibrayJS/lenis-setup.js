import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// Helper chuẩn hóa đường dẫn
const getNormalizedPath = (path) => {
	return (
		path
			.replace(/\/index\.html$/, '/')
			.replace(/\.html$/, '')
			.replace(/\/$/, '') || '/'
	).toLowerCase();
};

const lenisManager = {
	instance: null,
	_handlersInit: false,
	_gsapTicker: null,
	_ro: null,

	init: function () {
		// Chỉ khởi tạo Lenis trên trang Home và About
		const isAllowedPage =
			document.body.classList.contains('homepage') ||
			document.body.classList.contains('page-template-template-about');
		if (!isAllowedPage) return;

		// Quản lý trạng thái bằng MatchMedia để tự động đóng/mở Lenis
		const mq = window.matchMedia('(min-width: 1024px)');
		const handleMq = (e) => {
			if (e.matches) {
				this._createLenis();
			} else {
				this._destroyLenis();
			}
		};

		// Chạy lần đầu
		handleMq(mq);
		// Lắng nghe sự kiện resize màn hình
		mq.addEventListener('change', handleMq);

		// Chỉ gán sự kiện click/hash 1 lần duy nhất để dùng chung được cả mượt lẫn ko mượt
		if (!this._handlersInit) {
			this.initClickHandlers();
			this.initHashScroll();
			this._handlersInit = true;
		}
	},

	_createLenis: function () {
		if (this.instance) return;

		let userOptions = {};
		const bodyLenisData = document.body.getAttribute('data-lenis-options');
		if (bodyLenisData) {
			try {
				userOptions = JSON.parse(bodyLenisData.replace(/'/g, '"'));
			} catch (error) {}
		}

		this.instance = new Lenis({
			duration: 1.2,
			easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
			smoothWheel: true,
			smoothTouch: false,
			syncTouch: true,
			allowNestedScroll: true,
			...userOptions,
		});

		// 1. TỐI ƯU GSAP TICKER
		this.instance.on('scroll', ScrollTrigger.update);

		this._gsapTicker = (time) => {
			if (this.instance) this.instance.raf(time * 1000);
		};
		gsap.ticker.add(this._gsapTicker);
		gsap.ticker.lagSmoothing(0);

		// 2. TỐI ƯU RESIZE OBSERVER
		let _roTimer = null;
		this._ro = new ResizeObserver((entries) => {
			for (let entry of entries) {
				if (entry.contentBoxSize) {
					clearTimeout(_roTimer);
					_roTimer = setTimeout(() => {
						if (this.instance && !this.instance.isScrolling) {
							ScrollTrigger.refresh();
						}
					}, 250);
				}
			}
		});
		const mainContainer = document.querySelector('main') || document.body;
		this._ro.observe(mainContainer);

		this.initScrollRestoration();

		window.lenis = this.instance;
	},

	_destroyLenis: function () {
		if (this.instance) {
			if (this._gsapTicker) gsap.ticker.remove(this._gsapTicker);
			if (this._ro) this._ro.disconnect();

			this.instance.destroy();
			this.instance = null;
			window.lenis = null;
		}
	},

	initHashScroll: function () {
		let hash = window.location.hash;
		const pendingHash = sessionStorage.getItem('pendingHashScroll');

		if (pendingHash) {
			hash = pendingHash;
			sessionStorage.removeItem('pendingHashScroll');
			history.replaceState(null, null, window.location.pathname + window.location.search + hash);
		}

		if (hash && hash !== '#' && hash !== '#!') {
			let targetEl = null;
			try {
				targetEl = document.querySelector(hash);
			} catch (err) {}
			if (targetEl) {
				window.scrollTo(0, 0);
				const smoothScrollToHash = () => {
					requestAnimationFrame(() => {
						ScrollTrigger.refresh();
						requestAnimationFrame(() => {
							const offset = this.getHeaderHeight();

							if (this.instance) {
								this.instance.scrollTo(targetEl, {
									duration: 2.5,
									offset: -offset,
									immediate: false,
									force: true,
									easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
								});
							} else {
								const topPos = targetEl.getBoundingClientRect().top + window.scrollY - offset;
								window.scrollTo({ top: topPos, behavior: 'smooth' });
							}
						});
					});
				};

				if (document.readyState === 'complete') {
					smoothScrollToHash();
				} else {
					window.addEventListener('load', smoothScrollToHash, { once: true });
				}
			}
		}
	},

	initScrollRestoration: function () {
		const allowRestoreScroll = document.body?.getAttribute('data-lenis-restore-scroll') === 'true';
		if (!allowRestoreScroll) return;

		if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

		const currentPath = getNormalizedPath(window.location.pathname);
		const scrollKey = 'devScrollPos_' + currentPath;
		const savedScroll = sessionStorage.getItem(scrollKey);

		if (savedScroll && !window.location.hash && !sessionStorage.getItem('pendingHashScroll')) {
			const navEntries = window.performance.getEntriesByType('navigation');
			const isReload =
				performance.navigation.type === 1 || (navEntries.length > 0 && navEntries[0].type === 'reload');

			if (isReload) {
				const targetScroll = Math.max(0, parseFloat(savedScroll) || 0);
				const finalizeRestore = () => {
					requestAnimationFrame(() => {
						if (this.instance) {
							this.instance.scrollTo(targetScroll, { immediate: true });
						} else {
							window.scrollTo(0, targetScroll);
						}
					});
				};
				if (document.readyState === 'complete') finalizeRestore();
				else window.addEventListener('load', finalizeRestore, { once: true });
			}
		}

		window.addEventListener('beforeunload', () => {
			sessionStorage.setItem('devScrollPos_' + getNormalizedPath(window.location.pathname), window.scrollY);
		});
	},

	initClickHandlers: function () {
		// Dùng bubbling phase (false) thay vì capture (true)
		// để không chặn các tương tác UI mặc định của trình duyệt ngay lập tức
		document.addEventListener(
			'click',
			(e) => {
				// 1. Xử lý Link Anchor
				const anchor = e.target.closest('a[href*="#"]');
				if (anchor) {
					// Guard cho các loại Tab, Popup, Modal để Lenis không nhảy/cuộn trang
					const IGNORE_SELECTORS = '[data-toggle], [data-tab-trigger], .tabs-link, [data-fancybox]';
					if (anchor.closest(IGNORE_SELECTORS)) return;

					try {
						const url = new URL(anchor.href, window.location.origin);
						const currentPath = getNormalizedPath(window.location.pathname);
						const targetPath = getNormalizedPath(url.pathname);
						const isSamePage =
							url.origin === window.location.origin &&
							currentPath === targetPath &&
							url.search === window.location.search;
						const targetId = url.hash;

						if (isSamePage) {
							if (targetId && targetId !== '#' && targetId !== '#!') {
								const targetEl = document.querySelector(targetId);
								if (targetEl) {
									e.preventDefault();
									const offset = this.getHeaderHeight();
									let options = {
										duration: 1.5,
										offset: -offset,
										easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
									};

									const scrollAttr = anchor.getAttribute('data-lenis-scroll-to');
									if (scrollAttr && scrollAttr.startsWith('{')) {
										try {
											const json = JSON.parse(scrollAttr.replace(/'/g, '"'));
											if (json.lerp !== undefined) {
												delete options.duration;
												delete options.easing;
											}
											options = { ...options, ...json };
										} catch (err) {}
									}

									if (this.instance) {
										this.instance.scrollTo(targetId, options);
									} else {
										// Fallback cho màn hình < 1024
										const finalOffset = options.offset !== undefined ? options.offset : -offset;
										const topPos =
											targetEl.getBoundingClientRect().top + window.scrollY + finalOffset;
										window.scrollTo({ top: topPos, behavior: 'smooth' });
									}
									history.pushState(null, null, targetId);
								}
							} else if (targetId === '#' || targetId === '#!') {
								// href="#" / href="#!" rỗng -> chặn nhảy trang, không làm gì thêm
								e.preventDefault();
							}
							return;
						}

						if (url.origin === window.location.origin && targetId && targetId !== '#' && targetId !== '#!') {
							e.preventDefault();
							sessionStorage.setItem('pendingHashScroll', targetId);
							window.location.href = url.origin + url.pathname + url.search;
						}
					} catch (err) {}
				}

				// 2. Xử lý data-lenis-scroll-to
				const scrollBtn = e.target.closest('[data-lenis-scroll-to]');
				if (scrollBtn) {
					const scrollAttr = scrollBtn.getAttribute('data-lenis-scroll-to');
					let scrollTarget = scrollAttr;
					let options = {
						duration: 1.5,
						easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
					};

					if (scrollAttr.startsWith('{')) {
						try {
							const json = JSON.parse(scrollAttr.replace(/'/g, '"'));
							scrollTarget = json.target || 'top';
							if (json.lerp !== undefined) {
								delete options.duration;
								delete options.easing;
							}
							options = { ...options, ...json };
						} catch (err) {}
					}

					let isTopOrBottom = false;
					if (scrollTarget === 'top') {
						scrollTarget = 0;
						isTopOrBottom = true;
					} else if (scrollTarget === 'bottom') {
						scrollTarget = document.body.scrollHeight;
						isTopOrBottom = true;
					}

					const headerOffset = this.getHeaderHeight();
					const finalOffset = (options.offset || 0) - headerOffset;

					if (this.instance) {
						this.instance.scrollTo(scrollTarget, { ...options, offset: finalOffset });
					} else {
						// Fallback Native
						let finalPos = 0;
						if (isTopOrBottom) {
							finalPos = scrollTarget;
						} else {
							const targetEl =
								typeof scrollTarget === 'string' ? document.querySelector(scrollTarget) : scrollTarget;
							if (targetEl)
								finalPos = targetEl.getBoundingClientRect().top + window.scrollY + finalOffset;
						}
						window.scrollTo({ top: finalPos, behavior: 'smooth' });
					}
				}
			},
			false
		); // <--- Đổi thành false để fix delay hover/click
	},

	getHeaderHeight: function () {
		const header = document.querySelector('header');
		if (header) return header.offsetHeight;
		const headerH = getComputedStyle(document.documentElement).getPropertyValue('--header-h');
		return headerH ? parseInt(headerH) : 0;
	},

	stop: function () {
		this.instance?.stop();
	},
	start: function () {
		this.instance?.start();
	},
	scrollTo: function (target, options) {
		this.instance?.scrollTo(target, options);
	},
};

export default lenisManager;
