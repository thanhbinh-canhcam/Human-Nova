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
		if (!tabs.length) return;

		tabs.forEach((tab) => {
			tab.addEventListener('click', () => {
				tabs.forEach((item) => item.classList.remove('is-active'));
				tab.classList.add('is-active');
			});
		});
	},
	init() {
		this.initSlider();
		this.initFieldsTabs();
	},
};

export default homeServices;
