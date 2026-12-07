import AOS from 'aos';
import { getVw } from '../animations';

/**
 * AOS (Animate On Scroll) Initialization Module
 *
 * PHIÊN BẢN: PRO-MAX + SHORTHAND SUPPORT (STABLE)
 */

const DEFAULT_SETTINGS = {
	duration: 1000,
	once: true,
	offset: 120,
	delay: 0,
	easing: 'ease',
	anchorPlacement: 'top-bottom',
};

const PRESETS = {
	'fade-up': {
		name: 'fade-up',
		duration: 1200,
		easing: 'ease-out-back',
		offset: 150,
	},
	'fade-down': {
		name: 'fade-down',
		duration: 1200,
		easing: 'ease-out-back',
		offset: 150,
	},
	'zoom-in': {
		name: 'zoom-in',
		duration: 800,
		easing: 'ease-in-out',
	},
	'slide-up': {
		name: 'fade-up',
		duration: 2000,
		easing: 'ease-in-out-sine',
	},
};

const AOS_MAP = {
	name: 'data-aos',
	type: 'data-aos',
	delay: 'data-aos-delay',
	duration: 'data-aos-duration',
	easing: 'data-aos-easing',
	offset: 'data-aos-offset',
	anchor: 'data-aos-anchor-placement',
	placement: 'data-aos-anchor-placement',
	once: 'data-aos-once',
	mirror: 'data-aos-mirror',
	anchorId: 'data-aos-anchor',
};

const processResponsiveValues = (obj) => {
	const processed = { ...obj };
	for (const key in processed) {
		if (Object.prototype.hasOwnProperty.call(processed, key)) {
			const val = processed[key];
			if (typeof val === 'string' && val.includes('getVw(')) {
				const match = val.match(/getVw\(([^)]+)\)/);
				if (match) {
					const args = match[1].split(',').map((arg) => arg.trim());
					processed[key] = getVw(...args);
				}
			} else if (typeof val === 'object' && val !== null) {
				processed[key] = processResponsiveValues(val);
			}
		}
	}
	return processed;
};

const transformElements = () => {
	// Chọn các phần tử có cấu hình AOS hoặc đã được xử lý để cập nhật lại responsive
	const elements = document.querySelectorAll('[data-aos-options], [data-aos], [data-aos-processed]');
	const parsedElements = [];

	elements.forEach((el) => {
		const isBody = el === document.body;
		if (isBody) {
			return;
		}

		let options = el._originalAosOptions;

		if (!options) {
			const raw = el.getAttribute('data-aos-options');
			const standardAos = el.getAttribute('data-aos');
			options = {};

			if (raw) {
				try {
					const trimmedRaw = raw.trim();
					if (trimmedRaw.startsWith('{')) {
						options = JSON.parse(trimmedRaw.replace(/'/g, '"'));
					} else {
						if (PRESETS[trimmedRaw]) {
							options = { preset: trimmedRaw };
						} else {
							options = { name: trimmedRaw };
						}
					}
				} catch (e) {
					console.error('❌ AOS Shorthand Error:', el, e);
				}
			} else if (standardAos) {
				options = { name: standardAos };
			}

			// Lưu cấu hình gốc để phục vụ cập nhật responsive khi resize màn hình
			el._originalAosOptions = options;
		}

		parsedElements.push({ el, options });
	});

	// Xử lý Stagger (Hiệu ứng thác nước cho các phần tử con)
	parsedElements.forEach(({ el, options }) => {
		if (options.stagger) {
			const staggerTime = parseInt(options.stagger, 10) || 100;
			const children = Array.from(el.children);

			children.forEach((child, index) => {
				let childData = parsedElements.find((p) => p.el === child);
				if (!childData) {
					const newOptions = { name: options.childAnimation || 'fade-up' };
					childData = { el: child, options: newOptions };
					parsedElements.push(childData);
				}
				if (childData.options.delay === undefined) {
					childData.options.delay = (options.delay || 0) + index * staggerTime;
				}
				if (!child._originalAosOptions) {
					child._originalAosOptions = childData.options;
				}
			});
		}
	});

	const isMobile = window.innerWidth < 1024;

	// Áp dụng thuộc tính data-aos tiêu chuẩn vào DOM
	parsedElements.forEach(({ el, options }) => {
		// Đánh dấu phần tử đã được module này xử lý thành công
		el.setAttribute('data-aos-processed', 'true');

		if (options.stagger && !options.name && !options.preset) {
			el.removeAttribute('data-aos-options');
			return;
		}

		let baseOptions = {};
		let targetPreset = options.preset || options.name || 'fade-up';

		// Ép các hiệu ứng phức tạp về fade-up trên thiết bị di động để tối ưu hiệu năng
		if (isMobile) {
			targetPreset = 'fade-up';
		}

		if (PRESETS[targetPreset]) {
			baseOptions = { ...PRESETS[targetPreset] };
		} else {
			baseOptions.name = targetPreset;
		}

		baseOptions = { ...baseOptions, ...options };

		if (isMobile) {
			baseOptions.name = 'fade-up';
		}

		// Khóa cứng thuộc tính once = true để đảm bảo không bị lặp lại khi resize/scroll
		baseOptions.once = true;

		delete baseOptions.preset;
		delete baseOptions.stagger;
		delete baseOptions.childAnimation;

		const processed = processResponsiveValues(baseOptions);
		for (const key in processed) {
			if (Object.prototype.hasOwnProperty.call(processed, key)) {
				const attr = AOS_MAP[key];
				if (attr) {
					el.setAttribute(attr, processed[key]);
				}
			}
		}
		el.removeAttribute('data-aos-options');
	});
};

export const aosInit = () => {
	if (window._aosInitialized) {
		return;
	}

	const body = document.body;
	const rawOptions = body.getAttribute('data-aos-options');
	let globalOptions = {};

	if (rawOptions) {
		try {
			const trimmed = rawOptions.trim();
			if (trimmed.startsWith('{')) {
				globalOptions = JSON.parse(trimmed.replace(/'/g, '"'));
			}
			globalOptions = processResponsiveValues(globalOptions);
		} catch (e) {
			console.error('❌ AOS Global Config Error:', e);
		}
	}

	transformElements();

	const finalSettings = {
		...DEFAULT_SETTINGS,
		...globalOptions,
	};

	setTimeout(() => {
		AOS.init(finalSettings);
		window._aosInitialized = true;
		console.log('%c🚀 AOS System Ready', 'color: #00ff00; font-weight: bold;', finalSettings);
	}, 100);

	// Đảm bảo chạy mượt mà ngay cả khi hình ảnh tải chậm hơn script
	if (document.readyState === 'complete') {
		AOS.refresh();
	} else {
		window.addEventListener('load', () => AOS.refresh());
	}

	// Lắng nghe sự kiện resize để chuyển đổi hiệu ứng giữa desktop và mobile (< 1024px)
	let resizeTimeout;
	let lastIsMobile = window.innerWidth < 1024;
	window.addEventListener('resize', () => {
		clearTimeout(resizeTimeout);
		resizeTimeout = setTimeout(() => {
			const currentIsMobile = window.innerWidth < 1024;
			if (currentIsMobile !== lastIsMobile) {
				lastIsMobile = currentIsMobile;
				transformElements();
				AOS.refresh();
			}
		}, 100);
	});

	// Hàm global phục vụ cho việc re-render (Ajax, Single Page App chuyển trang, Nuxt/NextJS)
	window.refreshAOS = () => {
		transformElements();
		AOS.refresh();
	};
};
