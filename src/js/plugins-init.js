import { initLazyLoadAndFancybox } from './LibrayJS/lazy-fancybox';
import { swiperInit } from './LibrayJS/swiper';
import { emblaInit } from './LibrayJS/embla';
import { paralaxInit } from './LibrayJS/paralax';
import { gsapInit, initGsapTabs } from './LibrayJS/gsap-init';
import { aosInit } from './LibrayJS/aos';
import lenis from './LibrayJS/lenis-setup';
import marquee from './LibrayJS/marquee';
import { initTooltip } from './LibrayJS/tooltip';
import { gumshoeInit } from './LibrayJS/gumshoe-init';
/**
 * Hàm tổng hợp các lời gọi khởi tạo plugin (Bên thứ ba + Slider cục bộ)
 */
const initExternalPlugins = () => {
	// 1. AOS (Animate On Scroll)
	aosInit();

	// 3. Lenis (Smooth Scroll)
	lenis.init();

	// 1. Swiper slider
	swiperInit();

	// 2. GSAP (ScrollTrigger, Parallax...)
	gsapInit();
	initGsapTabs();

	// 3. Embla Carousel

	// 6. Embla Carousel
	if (document.querySelector('.embla')) {
		emblaInit({
			align: 'start',
			loop: true,
			dragFree: true,
			containScroll: 'trimSnaps',
			autoplay: true,
			delay: 4000,
			duration: 1000,
		});
	}

	// 7. Parallax Scene
	if (document.querySelector('.parallax-scene')) {
		paralaxInit('.parallax-scene');
	}

	// 8. Marquee (Embla AutoScroll)
	if (document.querySelector('.marquee')) {
		marquee.init();
	}

	// 9. Tippy.js Tooltip
	initTooltip();

	// 10. Gumshoe ScrollSpy
	gumshoeInit();

	// Bỏ lớp loading sau khi init xong để tránh giật/nháy khi mới load
	requestAnimationFrame(() => {
		document.documentElement.classList.remove('js-init-loading');
	});
};

const pluginsInit = {
	initExternalPlugins,
	initLazyLoadAndFancybox,
};

export { initExternalPlugins, initLazyLoadAndFancybox };
export default pluginsInit;
