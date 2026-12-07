import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import SplitText from 'gsap/SplitText';
import { GSAP_ANIMATIONS } from '../animations';

gsap.registerPlugin(ScrollTrigger, SplitText);

/**
 * CẤU HÌNH MẶC ĐỊNH CHO MOBILE
 * - false: Chặn các hiệu ứng Parallax/Text trên Mobile (< 1024px)
 * - true: Cho phép chạy tất cả trên mọi thiết bị
 */
const GSAP_MOBILE_DEFAULT = false;

/**
 * CẤU HÌNH LẶP LẠI HIỆU ỨNG KHI CUỘN (SCROLL)
 * - true: Hiệu ứng sẽ lặp lại mỗi khi cuộn lên/xuống (Dùng khi DEV để test nhanh)
 * - false: Hiệu ứng chỉ chạy 1 lần duy nhất rồi đứng yên (Dùng khi lên PRODUCTION)
 */
const GSAP_REPEAT_ON_SCROLL = false;

/**
 * Hàm parse JSON an toàn
 */
const parseOptions = (el, attr) => {
	const raw = el.getAttribute(attr);
	if (!raw) return {};
	try {
		return JSON.parse(raw.replace(/'/g, '"'));
	} catch (e) {
		console.error(`GSAP: Lỗi định dạng JSON trong ${attr}`, raw, e);
		return {};
	}
};
/**
 * Hàm ngắt toàn bộ hiệu ứng GSAP và hoàn tác SplitText cho một khối (dùng cho debug/reset)
 * @param {HTMLElement} parent - Element chứa các data-gsap
 */
export const killGsapAnimate = (parent) => {
	if (!parent) return;

	// Lấy tất cả các phần tử có gsap (Bao gồm cả parent nếu có và các con)
	const children = Array.from(parent.querySelectorAll('[data-gsap], [data-gsap-options]'));
	const targets = [parent, ...children];

	// Ngắt toàn bộ tween đang chạy
	gsap.killTweensOf(targets);

	// Hoàn tác SplitText nếu có
	targets.forEach(el => {
		if (el._gsapSplitText) {
			el._gsapSplitText.revert();
			el._gsapSplitText = null;
		}
	});
};

// Gắn vào window để dễ dàng gọi trong tab Console khi debug
if (typeof window !== 'undefined') {
	window.killGsapAnimate = killGsapAnimate;
}

/**
 * Hàm thực thi animation cho các node con bên trong một parent
 * @param {HTMLElement} parent - Element chứa các data-gsap hoặc data-gsap-options
 */
export const playGsapAnimate = (parent) => {
	if (!parent) return;

	// Sử dụng hàm killGsapAnimate để dọn dẹp sạch sẽ trước khi chạy
	killGsapAnimate(parent);

	const tl = gsap.timeline({
		smoothChildTiming: true, // Chống khựng vỡ giao diện khi bị scroll quá nhanh
		defaults: {
			ease: 'power2.out',
			duration: 1,
		},
	});
	const children = Array.from(parent.querySelectorAll('[data-gsap], [data-gsap-options]'));
	const targets = parent.matches('[data-gsap], [data-gsap-options]') ? [parent, ...children] : children;

	let lastElementStartTime = 0;

	targets.forEach((el, index) => {
		const options = parseOptions(el, 'data-gsap-options');
		const type = options.type || el.getAttribute('data-gsap');
		if (!type) return;

		// KIỂM TRA MOBILE:
		const isParallaxEffect = type.includes('parallax');
		const allowMobileHeavy =
			GSAP_MOBILE_DEFAULT || options.mobile === true || el.getAttribute('data-gsap-mobile') === 'true';

		let finalType = type;
		if (window.innerWidth < 1024 && !allowMobileHeavy) {
			if (el._gsapSplitText) el._gsapSplitText.revert();
			if (isParallaxEffect) {
				// Parallax trên Mobile thì tắt hẳn (tĩnh)
				gsap.set(el, { clearProps: 'all' });
				return; // Bỏ qua phần tử này, không add vào timeline
			} else {
				// Text, Flip, Zoom, v.v... trên Mobile ghi đè hết thành fade-up để mượt mà
				finalType = 'fade-up';
			}
		}

		const delay = parseFloat(el.getAttribute('data-gsap-delay')) || options.delay || 0;
		const customDuration = parseFloat(el.getAttribute('data-gsap-duration')) || options.duration || 1;
		const staggerAttr = parseFloat(el.getAttribute('data-gsap-stagger')) || options.stagger || 0.05;
		const ease = el.getAttribute('data-gsap-ease') || options.ease || 'power2.out';

		// Tính toán startTime tuyệt đối chính xác thay vì dùng relative position '-=0.7'
		// giúp bảo toàn giá trị delay và tránh lỗi tất cả chạy cùng lúc khi duration ngắn.
		let startTime = 0;
		if (index === 0) {
			startTime = delay;
		} else {
			const staggerStep = parseFloat(el.getAttribute('data-gsap-stagger')) || options.stagger || 0.2;
			startTime = lastElementStartTime + staggerStep + delay;
		}
		lastElementStartTime = startTime;

		if (el._gsapSplitText) {
			el._gsapSplitText.revert();
		}
		// Thực thi animation từ Presets
		if (GSAP_ANIMATIONS[finalType]) {
			GSAP_ANIMATIONS[finalType](el, tl, startTime, {
				...options,
				stagger: staggerAttr,
				duration: customDuration,
				ease: ease,
				delay: delay,
			});
		}
	});
	return tl;
};
export const gsapInit = () => {
	console.log('GSAP Master Initialized with Option-based properties');

	// 1. ĐĂNG KÝ CÁC HIỆU ỨNG GLOBAL LÀM SẴN (Dùng được ở mọi nơi)
	gsap.registerEffect({
		name: 'premiumPulse',
		effect: (targets, config) => {
			return gsap.to(targets, {
				scale: config.scale || 1.05,
				duration: config.duration || 0.5,
				yoyo: true,
				repeat: 1,
				ease: 'power1.inOut',
			});
		},
		extendTimeline: true,
	});

	// 2. KHỞI TẠO MATCH MEDIA CHO RESPONSIVE ANIMATION
	let mm = gsap.matchMedia();

	// TÌM CÁC LAYOUT TỰ ĐỘNG
	const layouts = document.querySelectorAll('[data-gsap-layout], [data-gsap-layout-options]');
	layouts.forEach((layout) => {
		// Chỉ chặn tự động chạy nếu nó là Slide (vì slide sẽ do Swiper điều khiển)
		if (!layout.closest('.swiper-slide')) {
			ScrollTrigger.create({
				trigger: layout,
				//điểm kích hoạt
				start: 'top 100%',
				onEnter: () => playGsapAnimate(layout),
				onLeaveBack: () => {
					if (GSAP_REPEAT_ON_SCROLL) {
						// Reset lại layout khi cuộn ngược lên để lần sau cuộn xuống chạy lại
						killGsapAnimate(layout);
						gsap.set(layout.querySelectorAll('[data-gsap], [data-gsap-options]'), { clearProps: 'all' });
					}
				},
				toggleActions: GSAP_REPEAT_ON_SCROLL ? 'play none none reverse' : 'play none none none',
			});
		}
	});

	// Tự động bật Parallax mặc định cho ảnh chỉ cần gắn class .img-parallax (không cần data-gsap)
	document
		.querySelectorAll('.img-parallax:not([data-gsap]):not([data-gsap-options])')
		.forEach((el) => el.setAttribute('data-gsap', 'img-parallax'));

	// Các hiệu ứng lẻ có data-gsap nhưng không nằm trong layout cha
	const singles = document.querySelectorAll(
		'[data-gsap]:not([data-gsap-layout] [data-gsap], [data-gsap-layout-options] [data-gsap]), [data-gsap-options]:not([data-gsap-layout] [data-gsap-options], [data-gsap-layout-options] [data-gsap-options])'
	);

	singles.forEach((el) => {
		const options = parseOptions(el, 'data-gsap-options');
		const type = options.type || el.getAttribute('data-gsap');

		// Chỉ chặn nếu không phải là các loại Parallax và đang nằm trong Swiper
		const isParallax = type && type.includes('parallax');
		if (!el.closest('.swiper') || isParallax) {
			// Đóng gói logic khởi tạo hiệu ứng
			const createAnimation = () => {
				const opts = parseOptions(el, 'data-gsap-options');
				const animType = opts.type || el.getAttribute('data-gsap');
				const delay = parseFloat(el.getAttribute('data-gsap-delay')) || opts.delay || 0;
				const duration = parseFloat(el.getAttribute('data-gsap-duration')) || opts.duration || 0;
				const ease = el.getAttribute('data-gsap-ease') || opts.ease || 'power2.out';
				const stagger = parseFloat(el.getAttribute('data-gsap-stagger')) || opts.stagger || 0;

				if (GSAP_ANIMATIONS[animType]) {
					// 1. Nếu là hiệu ứng đặc biệt như Parallax (tự quản lý ScrollTrigger riêng)
					if (animType && animType.includes('parallax')) {
						GSAP_ANIMATIONS[animType](el, null, 0, opts);
					}
					// 2. Nếu là các hiệu ứng Preset khác (cần bọc ScrollTrigger)
					else {
						const tl = gsap.timeline({
							scrollTrigger: {
								trigger: el,
								start: 'top 100%',
								toggleActions: GSAP_REPEAT_ON_SCROLL ? 'play none none reverse' : 'play none none none',
							},
						});
						GSAP_ANIMATIONS[animType](el, tl, delay, {
							stagger: stagger,
							duration: duration,
							ease: ease,
						});
					}
				} else {
					// 3. Hiệu ứng mặc định nếu không khớp preset
					gsap.from(el, {
						scrollTrigger: {
							trigger: el,
							start: 'top 100%',
							toggleActions: GSAP_REPEAT_ON_SCROLL ? 'play none none reverse' : 'play none none none',
						},
						opacity: 0,
						y: 30,
						delay: delay,
						duration: duration,
						ease: ease,
					});
				}
			};

			// KIỂM TRA MOBILE: Phân loại hiệu ứng để xử lý riêng trên mobile
			const isParallaxEffect = type && type.includes('parallax');
			const allowMobileHeavy =
				GSAP_MOBILE_DEFAULT || options.mobile === true || el.getAttribute('data-gsap-mobile') === 'true';

			if (!allowMobileHeavy) {
				// Dùng MatchMedia để quản lý an toàn vòng đời hiệu ứng trên cả 2 thiết bị
				mm.add(
					{
						isDesktop: '(min-width: 1024px)',
						isMobile: '(max-width: 1023px)',
					},
					(context) => {
						let { isDesktop, isMobile } = context.conditions;
						if (isDesktop) {
							// Desktop: Chạy hiệu ứng nặng gốc
							createAnimation();
						}
						if (isMobile) {
							if (isParallaxEffect) {
								// Mobile: Parallax thì tĩnh (ngắt hoàn toàn, dọn style nếu có)
								gsap.set(el, { clearProps: 'all' });
							} else {
								// Mobile: TẤT CẢ hiệu ứng khác (Text, Flip, Zoom) đều ghi đè thành fade-up an toàn
								gsap.fromTo(
									el,
									{ opacity: 0, y: 30 },
									{
										scrollTrigger: {
											trigger: el,
											start: 'top 100%',
											toggleActions: GSAP_REPEAT_ON_SCROLL
												? 'play none none reverse'
												: 'play none none none',
										},
										opacity: 1,
										y: 0,
										duration: 0.8,
										ease: 'power2.out',
										clearProps: 'all',
									}
								);
							}
						}
					}
				);
			} else {
				// Các hiệu ứng nhẹ hoặc khi enable mobile:true
				createAnimation();
			}
		}
	});

	// Logic riêng cho Section Stacking
	const stackingSections = document.querySelectorAll(
		'[data-gsap="stacking-section"], [data-gsap-options*="stacking-section"]'
	);
	stackingSections.forEach((section) => {
		ScrollTrigger.create({
			trigger: section,
			start: 'top top',
			pin: true,
			pinSpacing: false,
			anticipatePin: 1,
		});
	});
};

/**
 * Gợi ý sử dụng (HTML Template):
 *
 * .my-wrapper(data-gsap-tabs-options="{'effect': 'fade-up', 'event': 'hover', 'duration': 0.4}")
 *    .tab-triggers
 *        button(data-tab-trigger="0") Tab 1
 *        button(data-tab-trigger="1") Tab 2
 *    .tab-contents
 *        div(data-tab-content="0") Content 1
 *        div(data-tab-content="1") Content 2
 */
export const initGsapTabs = () => {
	const wrappers = document.querySelectorAll('[data-gsap-tabs-options]');

	wrappers.forEach((wrapper) => {
		// Tìm all triggers và contents bên trong
		const triggers = wrapper.querySelectorAll('[data-tab-trigger]');
		const contents = wrapper.querySelectorAll('[data-tab-content]');

		if (!triggers.length || !contents.length) return;

		// Parse Options từ HTML (nếu có)
		const options = parseOptions(wrapper, 'data-gsap-tabs-options');

		const effect = options.effect || 'fade-up'; // Các loại hiệu ứng: 'fade', 'fade-up', 'fade-left', 'scale'
		const duration = options.duration || 0.4;
		const desktopEvent = options.event || 'hover'; // 'hover' hoặc 'click' trên PC
		const mobileEvent = options.mobileEvent || 'click'; // 'hover' hoặc 'click' trên Mobile
		const bp = options.breakpoint || 1024; // Điểm gãy giao diện thiết bị
		const triggerActiveScale = options.triggerScale || 1; // Có phóng to thẻ trigger không (Mặc định: 1 không phóng)
		const autoScrollTop = options.scrollToTop || false; // Có tự cuộn lên đầu Tabs khi đổi tab không?
		let activeIndex = -1;
		// Reset toàn bộ contents ban đầu (Không dùng display: none để Swiper tính được kích thước)
		gsap.set(contents, {
			visibility: 'hidden',
			height: 0,
			overflow: 'hidden',
			opacity: 0,
			position: 'absolute',
			top: 0,
			left: 0,
			width: '100%',
			pointerEvents: 'none',
		});

		const activateTab = (index) => {
			if (index < 0 || index >= triggers.length) return;

			const currentTrigger = triggers[index];

			// 1. Xử lý UI của Trigger (nút bấm)
			// Đồng bộ: Gỡ active ở tất cả các tab khác
			triggers.forEach((trigger, i) => {
				if (i !== index) {
					trigger.classList.remove('active');
					const parentLi = trigger.closest('li');
					if (parentLi) parentLi.classList.remove('active');
				}
			});

			currentTrigger.classList.add('active');
			const parentLi = currentTrigger.closest('li');
			if (parentLi) parentLi.classList.add('active');

			if (triggerActiveScale !== 1) {
				gsap.to(currentTrigger, { scale: triggerActiveScale, duration, ease: 'power3.out', overwrite: 'auto' });
			}
			// 2. Xử lý xuất hiện Content
			const content = contents[index];
			if (content) {
				gsap.killTweensOf(content); // Dừng tất cả hiệu ứng cũ tránh giật
				// Đẩy content này lên relative để chiếm không gian Layout
				gsap.set(content, {
					visibility: 'visible',
					height: 'auto',
					overflow: 'visible',
					position: 'relative',
					zIndex: 2,
				});
				content.querySelectorAll('.swiper').forEach((el) => {
					if (el.swiper && typeof el.swiper.update === 'function') {
						el.swiper.update();
					}
				});
				let fromProps = { opacity: 0 };
				let toProps = { opacity: 1, pointerEvents: 'auto', duration, ease: 'power3.out' };
				// Cấu hình tuỳ chọn mượt mà (Effect mapping)
				if (effect === 'fade-up') {
					fromProps.y = 20;
					toProps.y = 0;
				} else if (effect === 'fade-left') {
					fromProps.x = -20;
					toProps.x = 0;
				} else if (effect === 'scale') {
					fromProps.scale = 0.95;
					toProps.scale = 1;
					toProps.transformOrigin = 'center center';
				}

				// Loại bỏ gọi .refresh() ở đây vì Refresh() kết hợp với thủ thuật cuộn SmoothScroll (Lenis)
				// sẽ khiến GSAP cuộn tạm về tung độ 0 để lấy lại tọa độ bounding, gây ra bug nhảy/nháy trang khi hover
				// toProps.onComplete = () => {
				// 	ScrollTrigger.refresh();
				// };

				gsap.fromTo(content, fromProps, toProps);
			}
		};

		const deactivateTab = (index) => {
			if (index < 0 || index >= triggers.length) return;
			// 1. Gỡ trạng thái Trigger (nút bấm)
			triggers[index].classList.remove('active');
			const parentLi = triggers[index].closest('li');
			if (parentLi) parentLi.classList.remove('active');

			if (triggerActiveScale !== 1) {
				gsap.to(triggers[index], { scale: 1, duration, ease: 'power3.out', overwrite: 'auto' });
			}
			// 2. Xử lý dọn Content
			const content = contents[index];
			if (content) {
				gsap.killTweensOf(content); // Dừng các animation đang dở
				// Bắt buộc set absolute NGAY LẬP TỨC để content cũ KHÔNG đẩy content mới xuống dưới
				gsap.set(content, { position: 'absolute', zIndex: 1 });
				let toProps = {
					opacity: 0,
					duration: duration * 0.6, // Tắt nhanh hơn mở một chút để nhường chỗ
					pointerEvents: 'none',
					ease: 'power3.out',
					onComplete: () => {
						// Ẩn xong thì xoá để không chiếm chỗ
						gsap.set(content, {
							visibility: 'hidden',
							height: 0,
							overflow: 'hidden',
						});
					},
				};

				// Các đuôi hiệu ứng khi tắt
				if (effect === 'fade-up') toProps.y = -10;
				else if (effect === 'fade-left') toProps.x = 10;
				else if (effect === 'scale') toProps.scale = 0.98;
				gsap.to(content, toProps);
			}
		};
		// Kích hoạt mặc định cái đầu tiên ngay khi tải
		activateTab(0);
		activeIndex = 0;
		// Gắn sự kiện click / hover
		triggers.forEach((trigger, index) => {
			const handleEvent = function (e, type) {
				const isMobile = window.innerWidth <= bp;
				const activeEvent = isMobile ? mobileEvent : desktopEvent;

				// Kiểm tra: Chỉ xử lý nếu hành vi của con trỏ khớp với sự kiện được định nghĩa cho loại màn hình
				if (type !== activeEvent) return;

				// Nếu sự kiện đang được kích hoạt là "click", chặn hành vi nhảy trang của thẻ <a>
				if (activeEvent === 'click') {
					e.preventDefault();
				}

				if (activeIndex !== index) {
					// Lấy container chung
					const container = contents[0]?.parentElement;
					if (container) {
						// Ghi nhận chiều cao cũ và khoá cứng lại để tránh sụp layout đột ngột (nguyên nhân gây jump to top nếu tab nằm ở cuối trang)
						const currentHeight = container.offsetHeight;
						gsap.set(container, { height: currentHeight });
					}

					if (activeIndex !== -1) deactivateTab(activeIndex);
					activateTab(index);
					activeIndex = index;

					if (container) {
						// Mở khoá và cho phép container giãn nở mượt mà tới chiều cao auto mới của tab hiện tại
						gsap.to(container, { height: 'auto', duration: duration, ease: 'power3.out' });
					}

					// Tích hợp Lenis: Cuộn trang mượt mà về đầu khối Tabs
					if (autoScrollTop && window.lenis) {
						// Nếu đang làm thao tác cuộn, ưu tiên dừng việc người dùng tự tay lướt để máy tính kéo dùm
						window.lenis.scrollTo(wrapper, { offset: -50, duration: 1 });
					}
				}
			};

			// Lắng nghe độc lập cả 2 hành vi, hàm handleEvent sẽ đưa ra bộ lọc màn hình sau
			trigger.addEventListener('mouseenter', (e) => handleEvent(e, 'hover'));
			trigger.addEventListener('click', (e) => handleEvent(e, 'click'));
		});
	});
};
