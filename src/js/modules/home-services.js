import Swiper from 'swiper';
import { Autoplay } from 'swiper/modules';

const homeServices = {
	initSlider() {
		const sliderEl = document.querySelector('.services-slider');
		if (!sliderEl) return;

		new Swiper(sliderEl, {
			modules: [Autoplay],
			slidesPerView: 1.15,
			spaceBetween: 16,
			speed: 700,
			loop: true,
			autoplay: {
				delay: 4500,
				disableOnInteraction: false,
				pauseOnMouseEnter: true,
			},
			breakpoints: {
				768: {
					slidesPerView: 2,
					spaceBetween: 24,
				},
				1200: {
					slidesPerView: 3,
					spaceBetween: 30,
				},
			},
		});
	},
	initFieldsTabs() {
		const tabs = Array.from(document.querySelectorAll('[data-field-tab]'));
		const bgs = Array.from(document.querySelectorAll('[data-field-bg]'));
		if (!tabs.length) return;

		const activateTab = (tab) => {
			const targetIdx = tab.getAttribute('data-field-tab');
			tabs.forEach((item) => item.classList.toggle('is-active', item === tab));
			bgs.forEach((bg) => bg.classList.toggle('is-active', bg.getAttribute('data-field-bg') === targetIdx));
		};

		tabs.forEach((tab) => {
			tab.addEventListener('mouseenter', () => activateTab(tab));
			tab.addEventListener('focus', () => activateTab(tab));
			tab.addEventListener('click', () => activateTab(tab));
		});
	},
	init() {
		this.initSlider();
		this.initFieldsTabs();
	},
};

export default homeServices;
