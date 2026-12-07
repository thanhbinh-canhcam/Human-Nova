import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// =============================================================================
// CORE HELPERS (INTERNAL)
// =============================================================================

/**
 * Kiểm tra xem môi trường hiện tại có phải là Development hay không
 */

const parseOptions = (attr) => {
	try {
		return attr ? JSON.parse(attr.replace(/'/g, '"')) : {};
	} catch (e) {
		console.error('Error parsing options:', attr, e);
		return {};
	}
};

const svgCache = {};

// =============================================================================
// LAYOUT & DIMENSIONS
// =============================================================================

/**
 * Tính chiều cao element và gán vào biến CSS bằng data attributes
 * data-height-options: JSON cấu hình { var, source }
 * data-height-child: Đặt vào phần tử con bên trong để làm nguồn tính chiều cao.
 * data-height-layout: Đặt vào thẻ cha để làm nguồn tính
 */
/**
 * Chuyển đổi giá trị px sang chuỗi calc tỷ lệ đồng bộ với r() của SASS và Tailwind
 * Sử dụng thống nhất công thức: calc((px / 19.2) * var(--vw, 1vw))
 * - Trên Desktop (> 1200px): --vw là 1vw (co giãn theo màn hình)
 * - Dưới 1200px: --vw là 16px (cố định theo base 16px)
 * @param {number|string} px - Số px
 * @returns {string} Chuỗi calc CSS
 */
export function pxToRem(px) {
	const numPx = parseFloat(px) || 0;
	if (numPx === 0) return '0px';
	return `calc(${+(numPx / 19.2).toFixed(5)} * var(--vw, 1vw))`;
}
export const r = pxToRem;

/**
 * Modern Height Tracker using ResizeObserver
 * Calculates height and assigns it to a CSS variable in rem.
 * data-height-options: { var: "--my-h", source: "child" | "parent" | "self" | selector }
 */
export function setHeightEl() {
	const targets = document.querySelectorAll('[data-height-options]');
	if (!targets.length) return;

	let allSources = new Set(); // Track sources for memory cleanup

	const observer = new ResizeObserver((entries) => {
		const heightMap = new Map(); // Cache để chống Layout Thrashing

		entries.forEach((entry) => {
			const targetList = entry.target._heightTargets;
			if (!targetList) return;

			targetList.forEach(({ el, varName, sources }) => {
				let maxHeight = 0;
				sources.forEach((s) => {
					if (!heightMap.has(s)) {
						heightMap.set(s, s.offsetHeight || 0); // Chỉ đo 1 lần duy nhất cho mỗi phần tử
					}
					const h = heightMap.get(s);
					if (h > maxHeight) maxHeight = h;
				});

				const newVal = `${maxHeight}px`;
				if (el.style.getPropertyValue(varName) !== newVal) {
					el.style.setProperty(varName, newVal);
				}
			});
		});
	});

	targets.forEach((el) => {
		const options = parseOptions(el.getAttribute('data-height-options'));
		const varName = options.var || '--height-el';
		let sources = [];

		if (options.source === 'child') {
			sources = Array.from(el.querySelectorAll('[data-height-child]'));
			if (!sources.length && el.firstElementChild) sources = [el.firstElementChild];
		} else if (options.source === 'layout' || options.source === 'parent') {
			const parent = el.closest('[data-height-layout]') || el.parentElement;
			if (parent) sources = [parent];
		} else if (options.source && options.source !== 'self') {
			sources = Array.from(document.querySelectorAll(options.source));
		} else {
			sources = [el];
		}

		if (sources.length) {
			sources.forEach((source) => {
				allSources.add(source);
				if (!source._heightTargets) source._heightTargets = [];

				// Chống duplicate
				if (!source._heightTargets.some((t) => t.el === el && t.varName === varName)) {
					source._heightTargets.push({ el, varName, sources });
				}
				observer.observe(source);
			});
		}
	});

	return () => {
		observer.disconnect();
		// Dọn dẹp memory (Garbage Collection)
		allSources.forEach((source) => {
			delete source._heightTargets;
		});
	};
}

/**
 * Modern Width Tracker using ResizeObserver
 * Calculates width and assigns it to a CSS variable.
 * data-width-options: { var: "--my-w", source: "child" | "parent" | "self" | selector }
 */
export function setWidthEl() {
	const targets = document.querySelectorAll('[data-width-options]');
	if (!targets.length) return;

	let allSources = new Set(); // Track sources for memory cleanup

	const observer = new ResizeObserver((entries) => {
		const widthMap = new Map(); // Cache để chống Layout Thrashing

		entries.forEach((entry) => {
			const targetList = entry.target._widthTargets;
			if (!targetList) return;

			targetList.forEach(({ el, varName, sources }) => {
				let maxWidth = 0;
				sources.forEach((s) => {
					if (!widthMap.has(s)) {
						widthMap.set(s, s.offsetWidth || 0);
					}
					const w = widthMap.get(s);
					if (w > maxWidth) maxWidth = w;
				});

				const newVal = `${maxWidth}px`;
				if (el.style.getPropertyValue(varName) !== newVal) {
					el.style.setProperty(varName, newVal);
				}
			});
		});
	});

	targets.forEach((el) => {
		const options = parseOptions(el.getAttribute('data-width-options'));
		const varName = options.var || '--width-el';
		let sources = [];

		if (options.source === 'child') {
			sources = Array.from(el.querySelectorAll('[data-width-child]'));
			if (!sources.length && el.firstElementChild) sources = [el.firstElementChild];
		} else if (options.source === 'layout' || options.source === 'parent') {
			const parent = el.closest('[data-width-layout]') || el.parentElement;
			if (parent) sources = [parent];
		} else if (options.source && options.source !== 'self') {
			sources = Array.from(document.querySelectorAll(options.source));
		} else {
			sources = [el];
		}

		if (sources.length) {
			sources.forEach((source) => {
				allSources.add(source);
				if (!source._widthTargets) source._widthTargets = [];

				// Chống duplicate
				if (!source._widthTargets.some((t) => t.el === el && t.varName === varName)) {
					source._widthTargets.push({ el, varName, sources });
				}
				observer.observe(source);
			});
		}
	});

	return () => {
		observer.disconnect();
		// Dọn dẹp memory (Garbage Collection)
		allSources.forEach((source) => {
			delete source._widthTargets;
		});
	};
}

/**
 * Tính khoảng cách từ bottom của item tới bottom của parent
 */
export function setOffsetToParent(items, parent) {
	const $fixedParent = parent ? $(parent) : null;

	$(items).each(function () {
		const $item = $(this);
		// Nếu có parent cố định thì dùng, không thì tự lấy cha định vị gần nhất
		const $parent = $fixedParent && $fixedParent.length ? $fixedParent : $item.offsetParent();

		if ($parent.length) {
			const offsetBottom = $parent.innerHeight() - ($item.position().top + $item.outerHeight());
			$item.css('--offset-bottom', `${offsetBottom}px`);
		}
	});
}

/**
 * Đẩy phần tử tràn ra mép màn hình dựa trên container layout
 */
export function stickElementToEdge() {
	const elements = document.querySelectorAll('[data-stick-options]');
	if (!elements.length) return;

	const parseOptions = (str) => {
		try {
			return JSON.parse(str);
		} catch {
			return {};
		}
	};

	const findLayout = (el, selector) => {
		if (selector) return document.querySelector(selector);

		return (
			el.closest('[data-stick-layout]') ||
			el.parentElement?.querySelector('[data-stick-layout]') ||
			el.closest('.container')?.querySelector('[data-stick-layout]')
		);
	};

	const calculate = () => {
		const winWidth = window.innerWidth;
		const winHeight = window.innerHeight;

		elements.forEach((el) => {
			const options = parseOptions(el.dataset.stickOptions || '{}');

			let {
				position = 'left',
				gutter = 0,
				container,
				useInnerWidth = false,
				stickBelow,
				stickAbove,
				positionBelow,
				positionAbove,
			} = options;

			// ===== BREAKPOINT (ĐƠN GIẢN) =====
			let shouldStick = true;

			if (stickBelow !== undefined && winWidth > stickBelow) {
				shouldStick = false;
			}

			if (stickAbove !== undefined && winWidth < stickAbove) {
				shouldStick = false;
			}

			if (!shouldStick) {
				el.style.marginLeft = '';
				el.style.marginRight = '';
				el.style.marginTop = '';
				el.style.marginBottom = '';
				return;
			}

			// Lấy position động theo màn hình nếu có
			let currentPosition = position;
			if (positionBelow && winWidth <= (stickBelow || 1200)) {
				currentPosition = positionBelow;
			}
			if (positionAbove && winWidth >= (stickAbove || 1200)) {
				currentPosition = positionAbove;
			}

			// ===== LAYOUT =====
			const layout = findLayout(el, container);

			let rect = layout
				? layout.getBoundingClientRect()
				: { left: 0, top: 0, width: winWidth, height: winHeight };

			if (useInnerWidth) {
				rect = { left: 0, top: 0, width: winWidth, height: winHeight };
			}

			const elRect = el.getBoundingClientRect();
			const styles = {};

			const useLeft = currentPosition === 'left' || currentPosition === 'both';
			const useRight = currentPosition === 'right' || currentPosition === 'both';
			const useTop = currentPosition === 'top';
			const useBottom = currentPosition === 'bottom';

			// ===== LEFT =====
			if (useLeft) {
				const currentML = parseFloat(getComputedStyle(el).marginLeft) || 0;
				const elLeft = elRect.left - currentML;

				const diff = elLeft - rect.left - gutter;

				styles.marginLeft = `${-diff}px`;
			} else {
				styles.marginLeft = '';
			}

			// ===== RIGHT =====
			if (useRight) {
				const currentMR = parseFloat(getComputedStyle(el).marginRight) || 0;

				const elRight = winWidth - (elRect.left + elRect.width) - currentMR;

				const layoutRight = winWidth - (rect.left + rect.width);

				const diff = elRight - layoutRight - gutter;

				styles.marginRight = `${-diff}px`;
			} else {
				styles.marginRight = '';
			}

			// ===== TOP =====
			if (useTop) {
				const currentMT = parseFloat(getComputedStyle(el).marginTop) || 0;
				const elTop = elRect.top - currentMT;

				const diff = elTop - rect.top - gutter;

				styles.marginTop = `${-diff}px`;
			} else {
				styles.marginTop = '';
			}

			// ===== BOTTOM =====
			if (useBottom) {
				const currentMB = parseFloat(getComputedStyle(el).marginBottom) || 0;

				const elBottom = winHeight - (elRect.top + elRect.height) - currentMB;

				const layoutBottom = winHeight - (rect.top + rect.height);

				const diff = elBottom - layoutBottom - gutter;

				styles.marginBottom = `${-diff}px`;
			} else {
				styles.marginBottom = '';
			}

			Object.assign(el.style, styles);
		});
	};

	// INIT
	calculate();

	let resizeTimer;
	const onResize = () => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(() => {
			calculate();
		}, 150);
	};

	window.addEventListener('resize', onResize);
	window.addEventListener('load', calculate);
}
// =============================================================================
// UI COMPONENTS & INTERACTION
// =============================================================================

/**
 * Toggle nội dung dạng Accordion / FAQ
 */
export function ToggleItem() {
	const nodeParent = $('.wrap-item-toggle');
	if (!nodeParent.length) return;
	nodeParent.each(function () {
		const wrap = $(this);
		const items = wrap.find('.item-toggle');
		const titles = items.find('.title');
		let options = {
			active: -1,
			noCloseOthers: wrap.hasClass('no-close-others'),
			autoActiveFirst: wrap.hasClass('auto-active-first'),
			keepInit: wrap.hasClass('keep-open-init'),
			event: 'click', // Mặc định là click (có thể đổi thành 'hover' qua HTML)
			breakpoint: 1024,
		};

		const rawOptions = wrap.attr('data-toggle-options');
		if (rawOptions) {
			try {
				options = { ...options, ...JSON.parse(rawOptions) };
			} catch (e) {
				console.error('ToggleItem: JSON options error', e);
			}
		}
		const shouldCloseOthers = !options.noCloseOthers;
		const updateWrapActive = (t) => {
			const currentWrap = t.closest('.wrap-item-toggle');
			if (currentWrap.length) {
				currentWrap.toggleClass('active', currentWrap.find('.title.active').length > 0);
			}
		};
		let targetIndex = options.active;
		if (targetIndex === -1 && options.autoActiveFirst) {
			targetIndex = 0;
		}
		titles.each(function (index) {
			const title = $(this);
			const content = title.next();
			if (!content.length) {
				title.closest('.item-toggle').addClass('no-next');
				return;
			}
			// Ép CSS Grid thông qua JS
			content.css({
				display: 'grid',
				transition: 'grid-template-rows 0.4s ease-out',
				'grid-template-rows': index === targetIndex ? '1fr' : '0fr',
			});

			// Tự động bọc nội dung bên trong bằng một div ẩn để grid hoạt động đúng cấu trúc
			if (!content.children('.grid-inner').length) {
				content.wrapInner('<div class="grid-inner" style="min-height: 0; overflow: hidden;"></div>');
			}

			title.attr('aria-expanded', 'false');
			if (index === targetIndex) {
				title.addClass('active').attr('aria-expanded', 'true');
			}
		});
		updateWrapActive(titles.first());
		const openItem = (title, content) => {
			title.addClass('active').attr('aria-expanded', 'true');
			updateWrapActive(title);

			// Ép mở bằng CSS Grid
			content.css('grid-template-rows', '1fr');

			setTimeout(() => {
				if (typeof ScrollTrigger !== 'undefined') ScrollTrigger.refresh();
				if (window.lenis) window.lenis.resize();
			}, 400); // 400ms tương ứng transition
		};

		const closeItem = (title, content) => {
			title.removeClass('active').attr('aria-expanded', 'false');
			updateWrapActive(title);

			// Ép đóng bằng CSS Grid
			content.css('grid-template-rows', '0fr');

			setTimeout(() => {
				if (typeof ScrollTrigger !== 'undefined') ScrollTrigger.refresh();
				if (window.lenis) window.lenis.resize();
			}, 400);
		};
		const handleEvent = function (e, type, title) {
			const isMobile = window.innerWidth <= options.breakpoint;
			// Ép kiểu: Dưới breakpoint (1024) thì luôn luôn là click, trên thì chạy theo options
			const activeEvent = isMobile ? 'click' : options.event;

			// Lọc: Chỉ xử lý nếu hành vi (chuột hoặc click) khớp với chế độ hiện tại
			if (type !== activeEvent) return;

			if (activeEvent === 'click') {
				e.stopPropagation();
			}

			const content = title.next();
			if (!content.length) return;
			const isActive = title.hasClass('active');

			// đóng item khác
			if (shouldCloseOthers && !isActive) {
				let group = wrap;
				if (wrap.find('.item-toggle').length <= 1) {
					group = wrap.closest('[data-toggle-layout]');
				}
				group
					.find('.title.active')
					.not(title)
					.each(function () {
						const t = $(this);
						closeItem(t, t.next());
					});
			}

			// toggle current
			if (isActive) {
				// Lưu ý: Nếu đang là chế độ hover thì rê chuột vào tab đang mở KHÔNG đóng nó lại
				if (activeEvent === 'click') {
					closeItem(title, content);
				}
			} else {
				openItem(title, content);
			}
		};

		titles.off('click mouseenter').on('click mouseenter', function (e) {
			const type = e.type === 'mouseenter' ? 'hover' : 'click';
			handleEvent(e, type, $(this));
		});
	});
}

/**
 * Sync nội dung theo trạng thái tabslet-hover
 */
export function syncTabsletHoverContent({
	tabSelector = '.tabslet-tab',
	contentSelector = '.content-hiden',
	activeClass = 'show',
} = {}) {
	const sync = () => {
		$(`${tabSelector} li`).each(function () {
			const isActive = $(this).hasClass('active');
			$(this).find(contentSelector).toggleClass(activeClass, isActive);
		});
	};

	// chạy lần đầu
	sync();

	// khi hover / click tab
	$(document).on('mouseover click', `${tabSelector} li`, () => requestAnimationFrame(sync));
}

/**
 * Hiệu ứng chỉ báo vuốt cho danh sách dài
 */
export function indicatorSlide() {
	const items = document.querySelectorAll('.indicator-swipe');
	if (!items.length) return;

	const observer = new IntersectionObserver(
		(entries) => {
			entries.forEach((entry) => {
				const el = entry.target;
				const timeOut = parseInt(el.dataset.timeout) || 3000;

				if (entry.isIntersecting) {
					if (el._indicatorTimer) clearTimeout(el._indicatorTimer);
					el.classList.add('active');
					el._indicatorTimer = setTimeout(() => {
						el.classList.remove('active');
						el._indicatorTimer = null;
					}, timeOut);
				} else {
					el.classList.remove('active');
					if (el._indicatorTimer) {
						clearTimeout(el._indicatorTimer);
						el._indicatorTimer = null;
					}
				}
			});
		},
		{ threshold: 0.2 }
	);

	items.forEach((item) => observer.observe(item));
}

// =============================================================================
// NAVIGATION & SCROLL
// =============================================================================

/**
 * Nút cuộn về đầu trang
 */
export function buttonToTop() {
	// Dùng ScrollTrigger để tracking scroll (hiệu năng tốt nhất) thay cho window.on("scroll")
	ScrollTrigger.create({
		start: 300, // Button hiện ra khi người dùng cuộn xuống 300px
		onEnter: () => $('.button-to-top').addClass('active'),
		onLeaveBack: () => $('.button-to-top').removeClass('active'),
	});

	$(document).on('click', '.button-to-top', function () {
		// Dùng Lenis có sẵn từ window.lenis nếu đã khởi tạo, ngược lại fallback về jQuery animate
		if (window.lenis) {
			window.lenis.scrollTo(0, { duration: 1.5 });
		} else {
			$('html, body').animate({ scrollTop: 0 });
		}
	});
}

/**
 * Click trượt đến phần tử (Anchor Link)
 */
export function clickScrollToDiv(nodeEle, heightSpacing = () => {}) {
	$(nodeEle).on('click', function (event) {
		if (this.hash !== '') {
			event.preventDefault();
			const hash = this.hash;
			const target = document.querySelector(hash);
			if (!target) return;

			$(this).addClass('active').siblings().removeClass('active');
			const offset = heightSpacing ? heightSpacing() : 0;

			// Sử dụng getBoundingClientRect().top + window.scrollY để tính toạ độ chính xác tuyệt đối 100% không bao giờ lệch
			const targetPosition = target.getBoundingClientRect().top + window.scrollY - offset;

			if (window.lenis) {
				// Truyền toạ độ bằng số học thay vì truyền Node DOM để lenis tự tính, tránh lỗi cuộn ngược không nhận
				window.lenis.scrollTo(targetPosition, {
					duration: 1.5,
				});
			} else {
				$('html, body').animate(
					{
						scrollTop: targetPosition,
					},
					800
				);
			}
		}
	});
}

/**
 * Theo dõi menu khi cuộn trang
 */
export function menuSpy() {
	const elm = document.querySelector('#menu-spy');
	if (!elm) return; // Phòng tránh lỗi JS nếu trang hiện tại không có phần tử #menu-spy

	let debounceTimer;
	const ms = new MenuSpy(elm, {
		activeClass: 'active',
		threshold: 300,
		callback: function (currentItem) {
			const nodeParent = document.querySelector('.section-scrollTo-active');
			if (!nodeParent) return;

			clearTimeout(debounceTimer);
			debounceTimer = setTimeout(function () {
				const activeItem = nodeParent.querySelector('li.active');
				if (activeItem && typeof $ !== 'undefined' && $.fn.scrollTo) {
					$(nodeParent).scrollTo(activeItem, 800);
				}
			}, 300); // Giảm thời gian debounce xuống 300ms để cập nhật nhạy hơn
		},
	});
}

/**
 * Xử lý Toggle Menu Mobile
 */
export function ToggleMenuMobile() {
	const nodeParent = $('.menu-list');
	const nodeItem = nodeParent.find('.menu-item-has-children');
	const nodeTitle = nodeItem.find('> a, > .nav-link-parent');

	nodeTitle.on('click', function (e) {
		const $target = $(e.target);
		const isLink =
			$target.is('a') &&
			$target.attr('href') &&
			$target.attr('href') !== '#' &&
			$target.attr('href') !== 'javascript:;' &&
			$target.attr('href') !== ' ';

		if (isLink) return;

		e.preventDefault();

		const $this = $(this);
		const $submenu = $this.next('ul');
		const $parent = $this.closest('.menu-item-has-children');

		// Xử lý mũi tên và trạng thái active
		$this.toggleClass('active');

		// Logic mở/đóng menu hiện tại
		if ($this.hasClass('active')) {
			// Mở: Set height bằng scrollHeight (chiều cao thực tế)
			$submenu.css('height', `${$submenu[0].scrollHeight}px`);
		} else {
			// Đóng: Set height về 0
			$submenu.css('height', '0px');
		}

		// Logic đóng các menu siblings (anh em) đang mở
		const $siblings = $parent.siblings('.menu-item-has-children');
		const $siblingTitles = $siblings.find('.nav-link-parent.active');
		const $siblingSubmenus = $siblings.find('ul');

		if ($siblingTitles.length > 0) {
			$siblingTitles.removeClass('active');
			$siblingSubmenus.css('height', '0px');
		}
	});
}

// =============================================================================
// MEDIA & SVG
// =============================================================================

/**
 * Thiết lập hình nền qua data-bg-options
 */
export function setBackgroundElement() {
	const applyBg = () => {
		$('[data-bg-options]').each(function () {
			const $this = $(this);
			const options = parseOptions($this.attr('data-bg-options'));
			if (options.src) {
				$this.css({
					'background-image': `url(${options.src})`,
					'background-size': options.size || 'cover',
					'background-position': options.position || 'center center',
				});
			}
		});
	};

	// Chạy lần đầu khi load trang
	applyBg();

	// Tự động chạy lại mỗi khi có request AJAX hoàn tất (Load thêm bài viết, filter, vv)
	$(document).ajaxComplete(function () {
		applyBg();
	});
}

/**
 * Thay thế <img> SVG thành mã <svg> inline
 */
export async function replaceSvgImages() {
	const $images = $('.js-inline-svg, .img-svg');
	if (!$images.length) return;

	$images.each(async function () {
		const $img = $(this);
		const imgURL = $img.attr('src');
		if (!imgURL || !imgURL.endsWith('.svg')) return;

		let svgContent;
		if (svgCache[imgURL]) {
			svgContent = svgCache[imgURL];
		} else {
			try {
				const response = await fetch(imgURL);
				svgContent = await response.text();
				svgCache[imgURL] = svgContent;
			} catch (error) {
				console.error('Lỗi tải SVG:', imgURL, error);
				return;
			}
		}

		const $svg = $(svgContent).filter('svg');
		if (!$svg.length) return;

		$.each($img[0].attributes, function () {
			if (this.name !== 'src' && this.name !== 'onerror') {
				$svg.attr(this.name, this.value);
			}
		});

		$svg.removeAttr('xmlns:a');
		$img.replaceWith($svg);
	});
}

// =============================================================================
// DOM UTILITIES
// =============================================================================

/**
 * Phát hiện click ra ngoài phần tử để đóng
 */
export function detectCloseElement(ele, ele2, funcRemove) {
	// close
	$(document).on('click', function (e) {
		if (!$(e.target).closest(ele).length && !$(e.target).hasClass(ele2)) {
			funcRemove();
		}
	});
	// esc
	$(document).keyup(function (e) {
		if (e.key === 'Escape') {
			funcRemove();
		}
	});
}

/**
 * Xóa class khỏi body khi click
 */
export function removeClassBody(btn, classRm) {
	const body = $('body');
	const elClick = $(btn);
	elClick.on('click', function () {
		body.removeClass(classRm);
	});
}

/**
 * Disable input qua class .disabled
 */
export function disabledInpClass() {
	$('input.disabled').attr('disabled', true);
}

// =============================================================================
// EFFECTS
// =============================================================================

/**
 * Tính chiều cao thực của nội dung ẩn cho các thẻ hover (vd: .box-content)
 * Phần tử khai báo: data-hover-height=".class-content-hidden"
 */
export function calcHoverHeight() {
	const elements = document.querySelectorAll('[data-hover-height]');
	if (!elements.length) return;

	const calculate = () => {
		elements.forEach((el) => {
			const target = el.querySelector(el.getAttribute('data-hover-height'));
			if (!target) return;

			// Lưu lại trạng thái cũ
			const oldTransition = target.style.transition;
			const oldHeight = target.style.height;

			// Tạm thời ngắt hiệu ứng và bung chiều cao tự nhiên để đo
			target.style.transition = 'none';
			target.style.height = 'auto';

			// Dùng scrollHeight để đo được kích thước trọn vẹn (bao gồm content dài bị ẩn)
			const h = target.scrollHeight;

			// Trả lại trạng thái ẩn ban đầu
			target.style.height = oldHeight;

			// Bắt buộc trình duyệt Reflow (áp dụng ngay) trước khi trả lại hiệu ứng
			target.offsetHeight;
			target.style.transition = oldTransition;

			// Gán biến CSS (Cộng dư 1px để bù sai số thập phân của trình duyệt)
			el.style.setProperty('--h-content', `${h + 1}px`);
		});
	};

	// Chạy tính toán lần đầu và khi resize
	calculate();
	window.addEventListener('load', calculate);
	window.addEventListener('resize', calculate);

	// Tính lại khi các Web Font đã tải xong hoàn tất (Phòng ngừa rớt dòng do font lớn)
	if (document.fonts && document.fonts.ready) {
		document.fonts.ready.then(calculate);
	}
}

/**
 * Chạy số tăng dần (Count Up)
 */
export function countUpInit() {
	const elements = document.querySelectorAll('[data-countup-options]');
	if (!elements.length) return;

	const parseOptions = (str) => {
		try {
			return JSON.parse(str);
		} catch {
			return {};
		}
	};

	elements.forEach((el) => {
		const options = parseOptions(el.dataset.countupOptions || '{}');

		const {
			number = 0,
			duration = 3,
			decimal = null,

			// ===== FORMAT OPTIONS =====
			groupSize = 3, // bao nhiêu số thì ngăn cách (3 = 1.000)
			separator = '.', // dấu phân cách hàng nghìn
			decimalChar = ',', // dấu thập phân

			padZero = false, // bật/tắt thêm số 0
			padLength = 2, // độ dài tối thiểu (vd: 2 → 01, 09)

			start = 'top 90%',
		} = options;

		const targetNumber = parseFloat(number) || 0;

		const decimalPlaces = decimal !== null ? decimal : number?.toString().includes('.') ? 2 : 0;

		const obj = { value: 0 };

		// ===== FORMAT FUNCTION =====
		const formatNumber = (val) => {
			let rawValue = val.toFixed(decimalPlaces);
			let parts = rawValue.split('.');

			let integerPart = parts[0];

			// ===== PAD ZERO =====
			if (padZero) {
				integerPart = integerPart.padStart(padLength, '0');
			}

			// ===== CUSTOM GROUPING =====
			if (groupSize > 0) {
				const regex = new RegExp(`\\B(?=(\\d{${groupSize}})+(?!\\d))`, 'g');
				integerPart = integerPart.replace(regex, separator);
			}

			return parts[1] ? `${integerPart}${decimalChar}${parts[1]}` : integerPart;
		};

		gsap.to(obj, {
			value: targetNumber,
			duration: duration,
			ease: 'power2.out',
			scrollTrigger: {
				trigger: el,
				start: start,
				once: true,
			},
			onUpdate: () => {
				el.innerHTML = formatNumber(obj.value);
			},
		});
	});
}
// =============================================================================
// PROJECT SPECIFIC (LEGACY / ASP.NET)
// =============================================================================

/**
 * Di chuyển Captcha vào vị trí mong muốn trong ASP.NET form
 */
export function appendCaptchaASP() {
	if (!$('#ctl00_mainContent_ctl01_pnlFormWizard').length) return;
	// Select the div element you want to observe
	const myDiv = document.querySelector('#ctl00_mainContent_ctl01_pnlFormWizard');
	// Create a new MutationObserver object
	const observer = new MutationObserver(function (mutations) {
		mutations.forEach(function (mutation) {
			appendCaptcha();
		});
	});
	// Configure the observer to listen for changes to the "class" attribute
	const config = { attributes: true, characterData: true, childList: true };
	// Start observing the target div element
	observer.observe(myDiv, config);
	function appendCaptcha() {
		$('.form-group.frm-captcha').appendTo('.wrap-form-submit');
		$('.form-group.frm-btnwrap').appendTo('.wrap-form-submit');
	}
	appendCaptcha();
}

/**
 * Thuật toán "Lưới 6 Cột" để tự động căn giữa các item dư ở dòng cuối của Grid 3 cột.
 * Sử dụng class 'js-math-grid' ở thẻ cha.
 */
export function alignMathGrid() {
	const grids = document.querySelectorAll('.js-math-grid');

	grids.forEach((grid) => {
		// Tạm thời gỡ bỏ inline style cũ để tính toán số cột gốc chính xác
		grid.style.display = '';
		grid.style.gridTemplateColumns = '';
		Array.from(grid.children).forEach((item) => {
			item.style.gridColumn = '';
			item.style.gridColumnStart = '';
		});

		const items = Array.from(grid.children);
		const itemsCount = items.length;

		// Lấy số cột thực tế mà CSS/SASS của bạn đang chia (ví dụ 3 hoặc 4)
		const gridStyle = window.getComputedStyle(grid);
		const computedCols = gridStyle.gridTemplateColumns.split(' ').length;

		// Nếu layout chỉ có 1 cột (như trên mobile) thì bỏ qua
		if (computedCols <= 1) return;

		// Tạo lưới ảo nhân đôi số cột gốc
		const virtualCols = computedCols * 2;

		grid.style.display = 'grid';
		grid.style.gridTemplateColumns = `repeat(${virtualCols}, minmax(0, 1fr))`;

		// Mặc định mỗi phần tử chiếm 2 cột ảo (tương đương 1 cột thật) -> KÍCH THƯỚC KHÔNG BAO GIỜ BỊ ĐỔI
		items.forEach((item) => {
			item.style.gridColumnStart = 'auto';
			item.style.gridColumn = 'span 2 / span 2';
		});

		// Toán học: Tính số phần tử rớt xuống hàng cuối cùng
		const remainder = itemsCount % computedCols;

		// Nếu không bị rớt lẻ, kết thúc
		if (remainder === 0) return;

		// Công thức ma thuật: Tính vị trí bắt đầu của phần tử lẻ đầu tiên để luôn nằm chính giữa
		const startPosition = computedCols - remainder + 1;

		// Áp dụng vị trí bắt đầu cho phần tử lẻ đầu tiên ở hàng cuối
		const firstRemainderItem = items[itemsCount - remainder];
		if (firstRemainderItem) {
			firstRemainderItem.style.gridColumnStart = startPosition;
		}
	});
}
