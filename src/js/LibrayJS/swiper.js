import Swiper from 'swiper';
import { Autoplay, Grid, Mousewheel, Navigation, Pagination, Thumbs, EffectFade, Scrollbar, Controller } from 'swiper/modules';
import { getVw } from '../animations';
import { playGsapAnimate } from './gsap-init';
/**
 * Cấu hình chung cho hiệu ứng fade (tránh lỗi chồng chữ)
 */
export const fadeConfig = { effect: 'fade', fadeEffect: { crossFade: true } };

/**
 * Hàm parse JSON an toàn cho Swiper - Hỗ trợ getVw(min, max)
 */
/**
 * Cập nhật các class trạng thái dựa trên khoảng cách tới slide đang hoạt động
 * Giúp tạo hiệu ứng thị giác cho các slide lân cận (step-1, step-2...)
 */
export const updateDistanceClasses = (swiper) => {
	const { slides, activeIndex } = swiper;
	if (!slides || !slides.length) return;

	slides.forEach((slide, index) => {
		// Xóa các class cũ (hỗ trợ tối đa 5 cấp độ xa tâm)
		for (let i = 1; i <= 5; i++) {
			slide.classList.remove(`swiper-slide-step-${i}`, `swiper-slide-next-${i}`, `swiper-slide-prev-${i}`);
		}

		const diff = index - activeIndex;
		const distance = Math.abs(diff);

		if (distance > 0 && distance <= 5) {
			slide.classList.add(`swiper-slide-step-${distance}`);
			if (diff > 0) {
				slide.classList.add(`swiper-slide-next-${distance}`);
			} else {
				slide.classList.add(`swiper-slide-prev-${distance}`);
			}
		}
	});
};

/**
 * Tính toán kích thước (Width/Height) động cho Swiper container
 * Dựa trên kích thước của item con đầu tiên và cấu hình breakpoint
 */
export const calculateDynamicSize = (node, config) => {
	if (!node) return;
	const firstItem = node.querySelector('.swiper-slide > *') || node.querySelector('.swiper-slide');
	if (!firstItem) return;

	const { type = 'width', breakpoint = 1024, gap = 0 } = config;
	const isDesktop = window.innerWidth >= breakpoint;

	if (type === 'width') {
		if (isDesktop) {
			const slidesToView = config.slidesToView || 2;
			const itemWidth = firstItem.getBoundingClientRect().width;
			node.style.width = `${itemWidth * slidesToView + gap * (slidesToView - 1)}px`;
		} else {
			node.style.width = '100%';
		}
	} else if (type === 'height') {
		const items = isDesktop ? config.desktopItems || 5 : config.mobileItems || 3;
		node.style.height = `${firstItem.offsetHeight * items + gap * (items - 1)}px`;
	}
};

/**
 * Đồng bộ chiều cao Swiper Wrapper theo phần tử con/slide có chiều cao lớn nhất.
 * Tự động tính toán lại khi thu/phóng màn hình (resize) kết hợp Debounce để tối ưu hiệu năng.
 * @param {Object} swiper - Instance của Swiper
 * @param {string|string[]|Object} [options] - Selector phần tử con hoặc object cấu hình
 * @param {string|string[]} [options.targetSelector] - Class/Selector của phần tử con bên trong slide
 * @param {number} [options.debounceTime=200] - Thời gian debounce khi resize (ms)
 * @param {number} [options.extraOffset=0] - Khoảng bù chiều cao (px)
 */
export const setSwiperMaxHeight = (swiper, options = {}) => {
	if (!swiper || !swiper.wrapperEl) return;

	const config = typeof options === 'string' || Array.isArray(options)
		? { targetSelector: options }
		: options;

	const {
		targetSelector = null,
		debounceTime = 200,
		extraOffset = 0
	} = config;

	const calculateHeight = () => {
		requestAnimationFrame(() => {
			const wrapperNode = swiper.wrapperEl;
			const slides = Array.from(swiper.slides || []);
			if (!slides.length) return;

			// Reset height để đo chính xác kích thước tự nhiên mới khi resize
			wrapperNode.style.height = '';

			let maxHeight = 0;

			slides.forEach((slide) => {
				let innerNode = slide;

				if (targetSelector) {
					if (Array.isArray(targetSelector)) {
						for (const selector of targetSelector) {
							const found = slide.querySelector(selector);
							if (found) {
								innerNode = found;
								break;
							}
						}
					} else {
						innerNode = slide.querySelector(targetSelector) || slide;
					}
				}

				const height = innerNode.getBoundingClientRect().height
					|| innerNode.offsetHeight
					|| innerNode.scrollHeight;

				if (height > maxHeight) {
					maxHeight = height;
				}
			});

			if (maxHeight > 0) {
				wrapperNode.style.height = `${Math.ceil(maxHeight + extraOffset)}px`;
				swiper.update();
			}
		});
	};

	// Tính lần đầu tiên khi gọi hàm
	calculateHeight();

	// Đăng ký sự kiện resize với Debounce khi người dùng thu/phóng màn hình
	let resizeTimer;
	const swiperId = swiper.el ? (swiper.el.getAttribute('data-id-swiper') || swiper.el.id || Math.random()) : Math.random();

	$(window).off(`resize.swiperMaxHeight_${swiperId}`).on(`resize.swiperMaxHeight_${swiperId}`, () => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(calculateHeight, debounceTime);
	});
};

/**
 * Tự động lắng nghe các sự kiện Swiper (init, slideChange) để tính toán max height.
 * @param {Object} swiper - Instance của Swiper
 * @param {string|string[]|Object} [options] - Cấu hình tương tự setSwiperMaxHeight
 */
export const bindSwiperMaxHeight = (swiper, options = {}) => {
	if (!swiper) return;

	const updateHeight = () => setSwiperMaxHeight(swiper, options);

	swiper.on('init', updateHeight);
	swiper.on('slideChange', updateHeight);

	if (swiper.initialized) {
		updateHeight();
	}
};



/**
 * Khởi tạo một Swiper với các tính năng mở rộng (Dynamic Size, Distance Classes)
 * @param {string|HTMLElement} selector - Selector hoặc Element của Swiper
 * @param {Object} options - Cấu hình Swiper chuẩn + các tính năng mở rộng
 */
export const createSwiper = (selector, options = {}) => {
	const node = typeof selector === 'string' ? document.querySelector(selector) : selector;
	if (!node) return null;

	// Tự động đọc và trộn cấu hình từ data-swiper-options nếu có
	const htmlOptions = parseOptions(node.parentElement.classList.contains('swiper-column-auto') || node.parentElement.classList.contains('swiper-featured-center') ? node.parentElement : node);
	const mergedOptions = { ...htmlOptions, ...options };

	const {
		dynamicSize = mergedOptions.dynamicSize || null,
		watchDistance = mergedOptions.watchDistance || false,
		...swiperOptions
	} = mergedOptions;

	// 1. Xử lý Dynamic Size trước khi init
	if (dynamicSize) {
		calculateDynamicSize(node, dynamicSize);
		window.addEventListener('resize', () => {
			if (dynamicSize.type === 'width') node.style.width = 'auto';
			calculateDynamicSize(node, dynamicSize);
			if (instance) instance.update();
		});
	}

	// 2. Mixin sự kiện mở rộng vào Swiper options
	const originalOn = swiperOptions.on || {};
	swiperOptions.on = {
		...originalOn,
		init: function () {
			if (watchDistance) updateDistanceClasses(this);
			const activeSlide = this.slides[this.activeIndex];
			if (activeSlide) playGsapAnimate(activeSlide);
			if (originalOn.init) originalOn.init.call(this);
		},
		slideChange: function () {
			if (watchDistance) updateDistanceClasses(this);
			if (originalOn.slideChange) originalOn.slideChange.call(this);
		},
		slideChangeTransitionStart: function () {
			const activeSlide = this.slides[this.activeIndex];
			if (activeSlide) playGsapAnimate(activeSlide);
			if (originalOn.slideChangeTransitionStart) originalOn.slideChangeTransitionStart.call(this);
		},
		slideChangeTransitionEnd: function () {
			if (watchDistance) updateDistanceClasses(this);
			if (originalOn.slideChangeTransitionEnd) originalOn.slideChangeTransitionEnd.call(this);
		},
	};

	// 3. Init Swiper
	const instance = new Swiper(node, {
		modules: [Navigation, Pagination, Autoplay, Grid, Thumbs, EffectFade, Scrollbar, Mousewheel, Controller],
		speed: 800,
		...swiperOptions,
	});

	return instance;
};

/**
 * Ẩn Navigation & Pagination nếu chỉ có 1 slide
 * Có thể kích hoạt bằng cấu hình JSON: {"hideOnSingleSlide": true}
 */
export const handleSingleSlideHide = (swiper, config) => {
	if (!config || !config.hideOnSingleSlide) return;

	// Đếm số lượng slide thật sự (không tính các slide được nhân bản do loop)
	const slidesCount = swiper.slides.filter((slide) => !slide.classList.contains('swiper-slide-duplicate')).length;

	if (slidesCount <= 1) {
		// Hàm tiện ích để ẩn phần tử (hỗ trợ cả mảng, NodeList và phần tử DOM đơn lẻ)
		const hideElement = (el) => {
			if (!el) return;
			// Swiper có thể trả về mảng, NodeList hoặc 1 element duy nhất
			if (Array.isArray(el) || el instanceof NodeList || (el.length !== undefined && !el.nodeType)) {
				Array.from(el).forEach((node) => {
					if (node && node.style) node.style.display = 'none';
				});
			} else if (el.style) {
				el.style.display = 'none';
			}
		};

		// Ẩn Navigation
		if (swiper.navigation) {
			hideElement(swiper.navigation.nextEl);
			hideElement(swiper.navigation.prevEl);
		}
		// Ẩn Pagination
		if (swiper.pagination) {
			hideElement(swiper.pagination.el);
		}

		// Tắt một số tính năng không cần thiết khi chỉ có 1 slide
		swiper.params.loop = false;
		swiper.params.autoplay = false;
		swiper.params.allowTouchMove = false;
		swiper.update();
	}
};

/**
 * Đồng bộ hóa một nhóm các Swiper dựa trên cấu hình JS trực tiếp
 */
export const syncSwiperGroup = (config) => {
	const {
		items = [], // Array: { name, selector, options, isTrigger, interactionBreakpoint, indexOffset }
		defaultIndex = 0,
		resetOnLeave = false,
		wrapper = document
	} = config;

	const instances = {};
	const allSlides = {};
	const $wrapper = $(wrapper);

	// 1. Khởi tạo từng Swiper
	items.forEach((item) => {
		const swiperNode = $wrapper.find(item.selector)[0];
		if (!swiperNode) return;

		// Sử dụng createSwiper để tận dụng các tính năng mở rộng
		instances[item.name] = createSwiper(swiperNode, item.options || {});

		if (item.isTrigger) {
			allSlides[item.name] = swiperNode.querySelectorAll('.swiper-slide');
		}
	});

	// 2. Hàm điều hướng chung
	const goToSlide = (index) => {
		Object.keys(instances).forEach((name) => {
			const ins = instances[name];
			if (ins && ins.activeIndex !== index) ins.slideTo(index);
			if (allSlides[name]) {
				allSlides[name].forEach((s) => s.classList.remove('is-active-thumb'));
				if (allSlides[name][index]) allSlides[name][index].classList.add('is-active-thumb');
			}
		});
	};

	// 3. Gán sự kiện trigger (Hover/Click)
	items.forEach((item) => {
		if (!item.isTrigger || !allSlides[item.name]) return;
		const bp = item.interactionBreakpoint || 1024;
		const offset = item.indexOffset || 0;

		const checkTrigger = (type) => {
			if (typeof item.triggerCondition === 'function') {
				return item.triggerCondition(type, window.innerWidth);
			}

			const triggerEvent = item.triggerEvent || 'hover'; // 'hover' là mặc định

			if (triggerEvent === 'click') {
				return type === 'click'; // Nếu set là 'click' thì luôn dùng click
			}

			if (triggerEvent === 'hover') {
				if (type === 'hover') return window.innerWidth >= bp;
				if (type === 'click') return window.innerWidth < bp;
			}

			return false;
		};

		allSlides[item.name].forEach((slide, index) => {
			slide.addEventListener('mouseenter', () => {
				if (checkTrigger('hover')) goToSlide(index + offset);
			});

			if (resetOnLeave) {
				slide.addEventListener('mouseleave', () => {
					if (checkTrigger('hover')) goToSlide(defaultIndex);
				});
			}

			slide.addEventListener('click', () => {
				if (checkTrigger('click')) goToSlide(index + offset);
			});
		});

		// Đồng bộ ngược lại khi swipe
		if (instances[item.name]) {
			instances[item.name].on('slideChange', () => {
				goToSlide(instances[item.name].activeIndex);
			});
		}
	});

	// Khởi tạo trạng thái đầu tiên
	setTimeout(() => goToSlide(defaultIndex), 200);

	return instances;
};

const parseOptions = (el) => {
	const raw = el.getAttribute('data-swiper-options');
	if (!raw) return {};
	try {
		// 1. Parse JSON cơ bản
		let options = JSON.parse(raw.replace(/'/g, '"'));

		// 2. Đệ quy quét qua các thuộc tính để tìm chuỗi "getVw(min, max)"
		const processVwValues = (obj) => {
			for (const key in obj) {
				if (typeof obj[key] === 'string' && obj[key].includes('getVw(')) {
					const match = obj[key].match(/getVw\(([^)]+)\)/);
					if (match) {
						const args = match[1].split(',').map((arg) => arg.trim());
						obj[key] = getVw(...args);
					}
				} else if (typeof obj[key] === 'object' && obj[key] !== null) {
					processVwValues(obj[key]);
				}
			}
		};

		processVwValues(options);
		return options;
	} catch (e) {
		console.error('Swiper: Lỗi định dạng JSON trong data-swiper-options', raw, e);
		return {};
	}
};

/**
 * Chuẩn hóa selector navigation theo data-id-swiper
 * - Nếu có customId: luôn dùng selector global theo ID
 * - Nếu không có: fallback theo phạm vi local
 */
const getNavigationTargets = ($scope, customId, localPrev = '.btn-prev', localNext = '.btn-next') => {
	if (customId) {
		return {
			nextEl: `.btn-next[data-id-swiper="${customId}"]`,
			prevEl: `.btn-prev[data-id-swiper="${customId}"]`,
		};
	}

	return {
		prevEl: $scope.find(localPrev)[0],
		nextEl: $scope.find(localNext)[0],
	};
};

/**
 * @param swiperInit
 */
export function swiperInit() {
	$('.swiper-column-auto').each(function (index) {
		const $this = $(this);
		const options = parseOptions(this);

		// --- LẤY ID TÙY CHỈNH (Logic Mới) ---
		const customId = $this.attr('data-id-swiper') || options.id;

		// Configuration flags
		const config = {
			loop: $this.hasClass('swiper-loop') || options.loop,
			touchMove: $this.hasClass('allow-touchMove') || options.allowTouchMove || true,
			mouseWheel: $this.hasClass('allow-mouseWheel') || options.mousewheel ? { forceToAxis: true } : false,
			autoHeight: $this.hasClass('auto-height') || options.autoHeight,
			progressbar: $this.hasClass('progressbar') || options.pagination === 'progressbar',
			time: $this.attr('data-time') || options.autoplay?.delay || 3500,
			autoplay: $this.hasClass('autoplay') || !!options.autoplay,
		};

		// "Chắt lọc": Trỏ chuẩn trực tiếp Element thay vì tạo Class rác để global DOM Query!
		const swiperNode = $this.find('.swiper')[0];
		const paginationNode = $this.find('.swiper-pagination')[0];
		const nav = getNavigationTargets($this, customId);

		if (!swiperNode) return;

		new Swiper(swiperNode, {
			modules: [Navigation, Pagination, Mousewheel, EffectFade, Autoplay],
			speed: 500,
			observer: true,
			observeParents: true,
			spaceBetween: 0,
			loop: config.loop,
			...(config.autoplay && {
				autoplay: {
					delay: config.time,
					disableOnInteraction: false,
				},
			}),
			slidesPerView: 'auto',
			pagination: {
				el: paginationNode, // Bắn thẳng Node vào, chạy cực mượt
				clickable: true,
				...(config.progressbar && {
					type: 'progressbar',
				}),
			},
			mousewheel: config.mouseWheel,
			allowTouchMove: config.touchMove,
			navigation: {
				prevEl: nav.prevEl || $this.find('.btn-prev')[0],
				nextEl: nav.nextEl || $this.find('.btn-next')[0],
			},
			watchSlidesProgress: true,
			autoHeight: config.autoHeight,
			slideActiveClass: 'swiper-slide-active',
			...options,
		});
	});

	// ============================================BANNER VIDEO======================================
	let isGlobalPaused = false;
	const controlBtn = document.querySelector('.btn-video-control');

	const basicBannerSwiper = new Swiper('.section-banner-video .swiper', {
		slidesPerView: 1,
		spaceBetween: 0,
		speed: 1000,
		loop: true,
		effect: 'fade',
		fadeEffect: { crossFade: true },
		autoplay: {
			delay: 4000,
			disableOnInteraction: false,
		},
		modules: [Pagination, Navigation, Autoplay, EffectFade],
		pagination: {
			el: '.section-banner-video .swiper-pagination',
			clickable: true,
			renderBullet: function (index, className) {
				const realIndex = index;
				const slide = this.slides.filter(
					(s) => parseInt(s.getAttribute('data-swiper-slide-index')) === realIndex
				)[0];
				const title = slide?.getAttribute('data-title') || `Slide ${index + 1}`;
				return `<span class="${className}">${title}</span>`;
			},
		},
		navigation: {
			nextEl: '.section-banner-video .btn-next',
			prevEl: '.section-banner-video .btn-prev',
		},
		on: {
			init: function () {
				handleMedia(this);
			},
			slideChange: function () {
				handleMedia(this);
			},
		},
	});

	function handleMedia(swiper) {
		const activeSlide = swiper.slides[swiper.activeIndex];
		const video = activeSlide?.querySelector('video');

		swiper.slides.forEach((slide) => {
			const v = slide.querySelector('video');
			if (v) {
				v.pause();
				v.currentTime = 0;
				v.onended = null;
			}
		});

		if (video) {
			swiper.autoplay.stop();
			video.muted = true;
			if (!isGlobalPaused) {
				video.play().catch(() => {});
				updateControlButton(true);
			}
			video.onended = () => {
				if (!isGlobalPaused) swiper.slideNext();
			};
		} else {
			if (!isGlobalPaused) {
				swiper.autoplay.start();
				updateControlButton(true);
			} else {
				swiper.autoplay.stop();
				updateControlButton(false);
			}
		}
	}

	if (controlBtn) {
		controlBtn.addEventListener('click', function () {
			const swiper = basicBannerSwiper;
			const activeSlide = swiper.slides[swiper.activeIndex];
			const video = activeSlide.querySelector('video');

			if (!isGlobalPaused) {
				isGlobalPaused = true;
				if (video) video.pause();
				swiper.autoplay.stop();
				updateControlButton(false);
			} else {
				isGlobalPaused = false;
				if (video) {
					video.play().catch(() => {});
				} else {
					swiper.autoplay.start();
				}
				updateControlButton(true);
			}
		});
	}

	function updateControlButton(isPlaying) {
		if (!controlBtn) return;
		controlBtn.classList.toggle('is-playing', isPlaying);
		controlBtn.classList.toggle('is-paused', !isPlaying);
	}

	// ======================================================BANNER NORMAL==================================================
	new Swiper('.section-home-banner-basic .swiper', {
		slidesPerView: 1,
		spaceBetween: 0,
		speed: 1000,
		effect: 'fade',
		autoplay: { delay: 3500 },
		modules: [Pagination, Navigation, Autoplay, EffectFade],
		pagination: {
			el: '.section-home-banner-basic .swiper-pagination',
			clickable: true,
			renderBullet: function (index, className) {
				const slide = this.slides[index];
				const title = slide.getAttribute('data-title') || `Slide ${index + 1}`;
				return `<span class="${className}">${title}</span>`;
			},
		},
		navigation: {
			nextEl: '.section-home-banner .btn-next',
			prevEl: '.section-home-banner .btn-prev',
		},
	});

	// ========================================== PRODUCT SLIDER (DẠNG GRID - HOVER TO CHANGE) ==============================
	$('.product-slider-grid').each(function () {
		const $this = $(this);
		const $mainSwiper = $this.find('.product-slider-main .swiper');
		const $thumbSwiper = $this.find('.product-slider-thumbs .swiper');

		if (!$mainSwiper.length || !$thumbSwiper.length) return;

		const customId = $this.attr('data-id-swiper');
		const nav = getNavigationTargets(
			$this,
			customId,
			'.product-slider-main .btn-prev',
			'.product-slider-main .btn-next'
		);

		const productThumbs = new Swiper($thumbSwiper[0], {
			modules: [Grid],
			slidesPerView: 1,
			grid: { rows: 3, fill: 'row' },
			spaceBetween: 20,
			watchSlidesProgress: true,
			breakpoints: { 768: { slidesPerView: 2 } },
		});

		const productMain = new Swiper($mainSwiper[0], {
			modules: [EffectFade, Navigation],
			slidesPerView: 1,
			spaceBetween: 0,
			effect: 'fade',
			fadeEffect: { crossFade: true },
			speed: 500,
			navigation: { nextEl: nav.nextEl, prevEl: nav.prevEl },
		});

		const thumbSlides = $thumbSwiper[0].querySelectorAll('.swiper-slide');
		thumbSlides.forEach((slide, index) => {
			slide.addEventListener('mouseenter', () => {
				thumbSlides.forEach((s) => s.classList.remove('is-active-thumb'));
				slide.classList.add('is-active-thumb');
				if (productMain) productMain.slideToLoop ? productMain.slideToLoop(index) : productMain.slideTo(index);
			});
		});

		if (thumbSlides.length > 0) thumbSlides[0].classList.add('is-active-thumb');

		productMain.on('slideChange', function () {
			thumbSlides.forEach((s) => s.classList.remove('is-active-thumb'));
			if (thumbSlides[productMain.activeIndex]) {
				thumbSlides[productMain.activeIndex].classList.add('is-active-thumb');
			}
		});
	});

	// ========================================== PRODUCT SLIDER (DẠNG STANDARD - CLICK TO CHANGE) ============================
	$('.product-slider-standard').each(function () {
		const $this = $(this);
		const $mainSwiper = $this.find('.product-main .swiper');
		const $thumbSwiper = $this.find('.product-thumbs .swiper');

		if (!$mainSwiper.length || !$thumbSwiper.length) return;

		const customId = $this.attr('data-id-swiper');
		const nav = getNavigationTargets($this, customId);

		const productThumbs = new Swiper($thumbSwiper[0], {
			modules: [Navigation, Thumbs],
			slidesPerView: 4,
			spaceBetween: 10,
			watchSlidesProgress: true,
			breakpoints: {
				768: { slidesPerView: 5 },
				1024: { slidesPerView: 6 },
			},
		});

		new Swiper($mainSwiper[0], {
			modules: [Navigation, Thumbs, EffectFade],
			slidesPerView: 1,
			effect: 'fade',
			thumbs: { swiper: productThumbs },
			navigation: { nextEl: nav.nextEl, prevEl: nav.prevEl },
		});
	});

	// ========================================== DYNAMIC CONFIG SWIPER =======================================
	$('.swiper-dynamic-config').each(function (index) {
		const $this = $(this);
		const jsonOptions = parseOptions(this);
		const customId = jsonOptions['id-swiper'] || jsonOptions.id || $this.attr('data-id-swiper');

		const getVal = (attr, defaultVal) => {
			const val = $this.attr(attr);
			if (val === undefined) return defaultVal;
			if (val === 'true') return true;
			if (val === 'false') return false;
			return isNaN(val) ? val : parseFloat(val);
		};

		// --- TÍNH NĂNG ĐÃ CHỈNH SỬA: LẤY MAX-ITEMS TỪ TRONG OPTIONS ---
		const totalSlides = $this.find('.swiper-wrapper > .swiper-slide:not(.swiper-slide-duplicate)').length;

		// Ưu tiên lấy từ jsonOptions.maxItems, nếu không có mới tìm data-max-items
		const maxItemsConfig = jsonOptions.maxItems || getVal('data-max-items', false);

		const calcItems = (configuredVal) => {
			if (!maxItemsConfig || isNaN(configuredVal)) {
				return isNaN(configuredVal) ? configuredVal : parseFloat(configuredVal);
			}
			return Math.min(totalSlides, parseFloat(configuredVal), parseFloat(maxItemsConfig));
		};
		// -----------------------------------------------------------

		const breakpointsMap = { xs: 320, sm: 576, md: 768, lg: 1024, xl: 1200 };
		const swiperBreakpoints = {};

		// Xử lý 'res' shorthand
		if (jsonOptions.res) {
			Object.keys(jsonOptions.res).forEach((key) => {
				const bp = breakpointsMap[key];
				if (bp) {
					const val = jsonOptions.res[key];
					if (typeof val === 'object') {
						if (val.slidesPerView !== undefined) {
							val.slidesPerView = calcItems(val.slidesPerView);
						}
						swiperBreakpoints[bp] = val;
					} else {
						swiperBreakpoints[bp] = { slidesPerView: calcItems(val) };
					}
				}
			});
			delete jsonOptions.res;
		}

		// Xử lý chuẩn breakpoints
		if (jsonOptions.breakpoints) {
			Object.keys(jsonOptions.breakpoints).forEach((bp) => {
				if (jsonOptions.breakpoints[bp].slidesPerView !== undefined) {
					jsonOptions.breakpoints[bp].slidesPerView = calcItems(jsonOptions.breakpoints[bp].slidesPerView);
				}
			});
		}

		// --- XỬ LÝ NÚT NAVIGATION theo data-id-swiper ---
		const nav = getNavigationTargets($this, customId);
		const prevBtn = nav.prevEl || $this.parent().find('.btn-prev')[0];
		const nextBtn = nav.nextEl || $this.parent().find('.btn-next')[0];

		// Các cấu hình còn lại...
		const config = {
			speed: getVal('data-speed', 800),
			loop: getVal('data-loop', false),
			slidesPerView: calcItems(getVal('data-items', 1)),
			...jsonOptions,
			breakpoints: { ...swiperBreakpoints, ...jsonOptions.breakpoints },
		};

		// Init Swiper...
		const swiperInstance = new Swiper($this.find('.swiper')[0], {
			modules: [Navigation, Pagination, Autoplay, Grid, Thumbs, Scrollbar, EffectFade],
			...config,
			navigation: {
				prevEl: prevBtn,
				nextEl: nextBtn,
			},
			on: {
				init: function () {
					const activeSlide = this.slides[this.activeIndex];
					if (activeSlide) playGsapAnimate(activeSlide);
				},
				slideChangeTransitionStart: function () {
					const activeSlide = this.slides[this.activeIndex];
					if (activeSlide) playGsapAnimate(activeSlide);
				},
			},
		});

		$this.data('swiper', swiperInstance);
	});

	// ========================================== SYNCED GROUP SWIPER (Logic Mới) ==============================
	// Ví dụ gọi trực tiếp bằng JS, không dùng JSON trong HTML:
	/*
	syncSwiperGroup({
		wrapper: '.section-my-custom',
		items: [
			{ name: 'main', selector: '.main-sw', options: { effect: 'fade', watchDistance: true } },
			{ name: 'thumb', selector: '.thumb-sw', isTrigger: true, options: { slidesPerView: 5 } }
		]
	});
	*/

	// Khởi tạo Swiper Lịch sử hình thành (History / Milestone / Years Slider)
	initHistorySlider();
}

/**
 * Khởi tạo Swiper Lịch sử hình thành (Dual Swiper: Thumbs Years + Main Fade Content)
 * Tự động đồng bộ class .is-active-year và tự động lướt lộ các năm tiếp theo khi click gần mép nhìn thấy.
 */
export function initHistorySlider() {
	$('.section-History').each(function () {
		const $wrapper = $(this);
		const $mainSwiper = $wrapper.find('.main-history');
		const $thumbSwiper = $wrapper.find('.thumb-years');

		if (!$mainSwiper.length || !$thumbSwiper.length) return;

		const thumbsSwiper = new Swiper($thumbSwiper[0], {
			slidesPerView: 3,
			spaceBetween: 10,
			slideToClickedSlide: false,
			centeredSlides: false,
			initialSlide: 0,
			watchSlidesProgress: true,
			breakpoints: {
				768: {
					slidesPerView: 4,
					spaceBetween: 20,
				},
				1024: {
					slidesPerView: 5,
					spaceBetween: 25,
				},
				1200: {
					slidesPerView: 6,
					spaceBetween: 30,
				},
			},
		});

		const mainSwiper = new Swiper($mainSwiper[0], {
			modules: [EffectFade, Thumbs],
			slidesPerView: 1,
			spaceBetween: 0,
			initialSlide: 0,
			effect: 'fade',
			fadeEffect: { crossFade: true },
			speed: 600,
			thumbs: {
				swiper: thumbsSwiper,
			},
		});

		const thumbSlides = $thumbSwiper[0].querySelectorAll('.swiper-slide');

		const syncActiveState = (activeIndex) => {
			thumbSlides.forEach((slide, idx) => {
				if (idx === activeIndex) {
					slide.classList.add('is-active-year');
				} else {
					slide.classList.remove('is-active-year');
				}
			});
		};

		// Tự động lướt lộ các năm tiếp theo khi click gần mép nhìn thấy (cách mép phải <= 2 slide)
		const checkAndScrollThumbs = (targetIndex) => {
			const visibleCount = thumbsSwiper.slidesPerViewDynamic
				? Math.floor(thumbsSwiper.slidesPerViewDynamic())
				: 6;

			if (thumbSlides.length <= visibleCount) return;

			const firstVisible = thumbsSwiper.activeIndex;
			const lastVisible = firstVisible + visibleCount - 1;

			// Khi click gần mép phải (visible - 2 hoặc mép ngoài cùng)
			if (targetIndex >= lastVisible - 1) {
				const targetScroll = Math.min(
					thumbSlides.length - visibleCount,
					firstVisible + (targetIndex === lastVisible ? 2 : 1)
				);
				thumbsSwiper.slideTo(targetScroll);
			}
			// Khi click gần mép trái
			else if (targetIndex <= firstVisible + 1) {
				const targetScroll = Math.max(0, firstVisible - (targetIndex === firstVisible ? 2 : 1));
				thumbsSwiper.slideTo(targetScroll);
			}
		};

		thumbSlides.forEach((slide, index) => {
			slide.addEventListener('click', () => {
				mainSwiper.slideTo(index);
				checkAndScrollThumbs(index);
			});
		});

		syncActiveState(mainSwiper.activeIndex);

		mainSwiper.on('slideChange', function () {
			syncActiveState(mainSwiper.activeIndex);
			checkAndScrollThumbs(mainSwiper.activeIndex);
		});
	});
}
