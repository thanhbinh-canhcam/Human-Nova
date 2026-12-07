import lazyload from '../modules/lazyload';
import lenis from './lenis-setup';

/**
 * Hàm khởi tạo Lazyload và Fancybox chạy bên ngoài document.ready
 */
export const initLazyLoadAndFancybox = () => {
	// 1. Lozad (Dùng chung singleton từ modules/lazyload)
	lazyload.init();

	// 2. Fancybox Init (Pro-Max with options support)
	if (typeof Fancybox !== 'undefined') {
		const coreOptions = {
			on: {
				ready: () => lenis.stop(),
				closing: () => lenis.start(),
			},
		};

		const $elements = $('[data-fancybox-options]');

		if ($elements.length) {
			$elements.each(function () {
				const $this = $(this);
				const raw = $this.attr('data-fancybox-options');

				try {
					const userOptions = JSON.parse(raw.replace(/'/g, '"'));
					const finalOptions = $.extend(true, {}, coreOptions, userOptions);
					Fancybox.bind(this, finalOptions);
				} catch (e) {
					console.error('❌ Fancybox Options Error:', $this, e);
				}
			});
		}

		Fancybox.bind('[data-fancybox]:not([data-fancybox-options])', coreOptions);
	}
};
