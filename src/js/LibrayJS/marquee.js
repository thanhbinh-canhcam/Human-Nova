import EmblaCarousel from 'embla-carousel';
import AutoScroll from 'embla-carousel-auto-scroll';

/**
 * Hàm parse JSON an toàn cho Marquee
 */
const parseOptions = (el) => {
	const raw = el.getAttribute('data-marquee-options');
	if (!raw) return {};
	try {
		return JSON.parse(raw.replace(/'/g, '"'));
	} catch (e) {
		console.error('Marquee: Lỗi định dạng JSON trong data-marquee-options', raw, e);
		return {};
	}
};

const marquee = {
	marqueeEl: '.marquee',
	marqueeViewEl: '.marquee-viewport',

	// Cấu hình khởi tạo
	setting: function () {
		const bind = this;
		$(this.marqueeEl).each(function () {
			const $el = $(this);

			// 1. Phân tích Options JSON từ thẻ HTML
			const jsonOptions = parseOptions(this);

			// 2. Trộn cấu hình (Mặc định + HTML Attributes + JSON)
			const config = {
				speed: 2,
				startDelay: 1000,
				stopOnInteraction: false,
				loop: true,
				stopOnMouseEnter: true,
				axis: 'x',
				direction: 'forward', // 'forward' hoặc 'backward'
				align: 'start',
				...jsonOptions
			};

			// Hỗ trợ legacy classes (Nếu có gắn class ở thẻ cha)
			if ($el.hasClass('marquee-stopOnInteraction')) config.stopOnInteraction = true;
			if ($el.hasClass('marquee-stopOnMouseEnter')) config.stopOnMouseEnter = true;
			if ($el.hasClass('marquee-reverse')) config.direction = 'backward';

			// --- HỖ TRỢ BREAKPOINTS (RES SHORTHAND GIỐNG SWIPER) ---
			// Ví dụ: data-marquee-options='{"speed": 1, "res": {"md": 2, "lg": 3}}'
			if (jsonOptions.res) {
				const breakpointsMap = { xs: 320, sm: 576, md: 768, lg: 1024, xl: 1200 };
				const emblaBreakpoints = {};

				Object.keys(jsonOptions.res).forEach((key) => {
					const bp = breakpointsMap[key];
					if (bp) {
						const val = jsonOptions.res[key];
						// Nếu truyền số (vd: {"md": 3.5}) -> Tự hiểu là thay đổi speed
						emblaBreakpoints[`(min-width: ${bp}px)`] = typeof val === 'object' ? val : { speed: val };
					}
				});
				config.breakpoints = emblaBreakpoints;
				delete config.res;
			}

			const $marqueeView = $el.find(bind.marqueeViewEl);
			const viewport = $marqueeView[0] || this;

			// 3. Khởi tạo Embla
			const emblaApi = EmblaCarousel(
				viewport,
				{
					loop: config.loop,
					axis: config.axis,
					align: config.align,
					breakpoints: config.breakpoints,
					dragFree: true, // Marquee thường cho phép kéo tự do
				},
				[
					AutoScroll({
						speed: config.speed,
						startDelay: config.startDelay,
						stopOnInteraction: config.stopOnInteraction,
						stopOnMouseEnter: config.stopOnMouseEnter,
						direction: config.direction,
					}),
				]
			);

			// Lưu Object API lại để có thể gọi từ bên ngoài qua: $('.marquee').data('marquee')
			$el.data('marquee', emblaApi);
		});
	},

	// --init
	init: function () {
		this.setting();
	},
};

export default marquee;
