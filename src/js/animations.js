import { gsap } from 'gsap';
import SplitText from 'gsap/SplitText';

/**
 * Hàm tính toán giá trị responsive tương tự setVw trong CSS
 * @param {number} min - Giá trị nhỏ nhất (ở màn hình 768px)
 * @param {number} max - Giá trị lớn nhất (ở màn hình 1920px)
 * @returns {number} - Giá trị pixel hiện tại
 */
export const getVw = (min, max, minBp = 768, maxBp = 1920) => {
	// Parse số an toàn tuyệt đối (Không dùng eval/new Function)
	min = parseFloat(min) || 0;
	max = parseFloat(max) || 0;
	minBp = parseFloat(minBp) || 768;
	maxBp = parseFloat(maxBp) || 1920;

	const winWidth = window.innerWidth;

	if (winWidth <= minBp) return min;
	if (winWidth >= maxBp) return max;

	const slope = (max - min) / (maxBp - minBp);
	return min + slope * (winWidth - minBp);
};


export const GSAP_ANIMATIONS = {
	// ============================================================================
	// GROUP 1: TEXT & TYPOGRAPHY ANIMATIONS (Requires SplitText)
	// ============================================================================

	// ==========================================
	// EFFECT: split-chars
	// ==========================================
	// [VERSION 1: NORMAL]
	'split-chars': (el, tl, startTime, opts) => {
		const sc = new SplitText(el, { type: 'chars, words' });
		el._gsapSplitText = sc;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.02 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.from(
			sc.chars,
			{
				opacity: 0,
				y: 20,
				stagger: stagger,
				duration: duration,
				ease: ease,
			},
			startTime
		);
	},

	// [VERSION 2: TROLL LEVEL MAX - CHỮ NÉ CHUỘT + RAINBOW]
	// 'split-chars': (el, tl, startTime, opts) => {
	// 	const sc = new SplitText(el, { type: 'chars, words' });
	// 	el._gsapSplitText = sc;
	// 	const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.05 : opts.stagger;
	// 	const duration = opts.duration === 1 || opts.duration === 0 ? 1.5 : opts.duration;

	// 	// 1. Mở màn bằng hiệu ứng bay từ nhiều phía
	// tl.from(
	// 	sc.chars,
	// 	{
	// 		opacity: 0,
	// 		y: 'random(-300, 300)',
	// 		x: 'random(-300, 300)',
	// 		rotation: 'random(-360, 360)',
	// 		scale: 'random(0.2, 2)',
	// 		stagger: { each: stagger, from: 'random' },
	// 		duration: duration,
	// 		ease: 'bounce.out',
	// 	},
	// 	startTime
	// );
	// // =========================================================
	// // [PHẦN THÊM MỚI] HIỆU ỨNG JUMP SCARE / NỔ TUNG RỒI HỒI SINH
	// // =========================================================
	// let isHovered = false;
	// const jumpScareTl = gsap.timeline({
	// 	paused: true,
	// 	repeat: -1, // Lặp vô hạn
	// });
	// // A. Thu nhỏ lại, hơi rung lắc để "lấy đà" (Anticipation)
	// jumpScareTl
	// 	.to(sc.chars, {
	// 		scale: 0.2, // Thu nhỏ tí hon
	// 		rotation: () => gsap.utils.random(-20, 20), // Rung lắc nhẹ tạo cảm giác dồn nén
	// 		opacity: 0.8,
	// 		duration: 1.5,
	// 		ease: 'power2.inOut',
	// 		stagger: { each: 0.01, from: 'center' }, // Hút từ ngoài vào giữa
	// 	})

	// 	// B. Bùng nổ: Phóng to cực đại văng vào mặt user
	// 	.to(sc.chars, {
	// 		scale: () => gsap.utils.random(4, 8), // Phóng to khổng lồ
	// 		opacity: 0, // Mờ đi tạo cảm giác lao vút qua màn hình
	// 		duration: 0.4,
	// 		ease: 'power4.out',
	// 		stagger: { each: 0.01, from: 'center' }, // Nổ từ giữa ra
	// 	})

	// 	// C. Đợi 4s -> Kéo tất cả về vị trí cũ ban đầu (Reset toàn tập)
	// 	.to(
	// 		sc.chars,
	// 		{
	// 			x: 0, // Bắt buộc x, y = 0 để kéo những chữ bị user hover văng đi về lại chỗ cũ
	// 			y: 0,
	// 			scale: 1, // Về size chuẩn
	// 			rotation: 0, // Hết xoay
	// 			opacity: 1, // Hiện lại
	// 			clearProps: 'color', // Xóa màu random do hover gây ra, trả về màu gốc
	// 			duration: 2,
	// 			ease: 'elastic.out(1, 0.4)', // Rớt xuống nảy nảy (bounce nhẹ)
	// 			stagger: { each: 0.02, from: 'random' },
	// 		},
	// 		'+=4' // ĐỢI 4 GIÂY sau khi nổ tung trước khi lặp lại vòng mới
	// 	);

	// // Gọi vòng lặp chạy sau khi hiệu ứng 1 kết thúc 4s
	// tl.call(
	// 	() => {
	// 		if (!isHovered) jumpScareTl.play();
	// 	},
	// 	null,
	// 	'+=4'
	// );
	// // =========================================================

	// // 2. Chức năng Troll chính: ZOOM TO + VĂNG ĐI
	// sc.chars.forEach((char) => {
	// 	char.style.pointerEvents = 'auto'; // Bắt buộc để nhận diện chuột
	// 	char.style.display = 'inline-block';
	// 	// Hover vào zoom to xong văng đi nhiều hướng
	// 	char.addEventListener('mouseenter', () => {
	// 		// NGẮT VÒNG LẶP NỔ TUNG KHI CÓ HOVER LẦN ĐẦU
	// 		if (!isHovered) {
	// 			isHovered = true;
	// 			jumpScareTl.kill(); // Hủy timeline lặp

	// 			// Khôi phục tất cả các chữ khác (ngoại trừ chữ đang bị hover) về vị trí chuẩn
	// 			const otherChars = Array.from(sc.chars).filter((c) => c !== char);
	// 			gsap.to(otherChars, {
	// 				x: 0,
	// 				y: 0,
	// 				scale: 1,
	// 				rotation: 0,
	// 				opacity: 1,
	// 				clearProps: 'color',
	// 				duration: 0.5,
	// 				ease: 'power2.out',
	// 			});
	// 		}

	// 		gsap.killTweensOf(char); // LƯU Ý: Cái này sẽ cắt đứt timeline của chữ đó nếu user chọc vào
	// 		const hoverTl = gsap.timeline();
	// 		hoverTl
	// 			.to(char, {
	// 				scale: 3,
	// 				color: () => `hsl(${gsap.utils.random(0, 360)}, 100%, 50%)`,
	// 				duration: 0.2,
	// 				ease: 'power2.out',
	// 			})
	// 			.to(char, {
	// 				x: () => gsap.utils.random(-500, 500),
	// 				y: () => gsap.utils.random(-500, 500),
	// 				rotation: () => gsap.utils.random(-720, 720),
	// 				scale: () => gsap.utils.random(0.3, 1.5),
	// 				duration: 0.5,
	// 				ease: 'power3.out',
	// 			});
	// 	});

	// 	// Khuyến mãi: Bấm trúng (rất khó) thì rụng luôn xuống đáy
	// 	char.addEventListener('mousedown', () => {
	// 		gsap.killTweensOf(char);
	// 		gsap.to(char, {
	// 			y: window.innerHeight,
	// 			rotation: 1080,
	// 			scale: 0,
	// 			opacity: 0,
	// 			duration: 1,
	// 			ease: 'power1.in',
	// 		});
	// 	});
	// });
	// },

	'split-chars-3d': (el, tl, startTime, opts) => {
		const sc3d = new SplitText(el, { type: 'chars, words', charsClass: 'char' });
		el._gsapSplitText = sc3d;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.02 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.from(
			sc3d.chars,
			{
				opacity: 0,
				scale: 0,
				y: 80,
				rotationX: 180,
				transformOrigin: '0% 50% -50',
				stagger: stagger,
				duration: duration,
				ease: ease,
			},
			startTime
		);
	},

	'split-words': (el, tl, startTime, opts) => {
		const sw = new SplitText(el, { type: 'words' });
		el._gsapSplitText = sw;
		tl.from(
			sw.words,
			{
				opacity: 0,
				y: 20,
				stagger: opts.stagger * 2,
				duration: opts.duration,
				ease: opts.ease,
			},
			startTime
		);
	},

	'text-typing': (el, tl, startTime, opts) => {
		const sc = new SplitText(el, { type: 'chars' });
		el._gsapSplitText = sc;
		tl.from(
			sc.chars,
			{
				opacity: 0,
				stagger: opts.stagger || 0.05,
				duration: opts.duration || 0.1,
				ease: 'none',
			},
			startTime
		);
	},

	'text-reveal': (el, tl, startTime, opts) => {
		new SplitText(el, { type: 'lines', linesClass: 'overflow-hidden' });
		const sr = new SplitText(el, { type: 'lines' });
		el._gsapSplitText = sr;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.05 : opts.stagger * 3;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.from(
			sr.lines,
			{
				yPercent: 100,
				stagger: stagger,
				duration: duration,
				ease: ease,
			},
			startTime
		);
	},

	'text-ripple': (el, tl, startTime, opts) => {
		const sc = new SplitText(el, { type: 'chars' });
		el._gsapSplitText = sc;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.02 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			sc.chars,
			{ yPercent: 100, opacity: 0, scale: 0.3 },
			{
				yPercent: 0,
				opacity: 1,
				scale: 1,
				stagger: stagger,
				duration: duration,
				ease: ease,
			},
			startTime
		);
	},

	'blur-reveal': (el, tl, startTime, opts) => {
		const sw = new SplitText(el, { type: 'words' });
		el._gsapSplitText = sw;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.08 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.5 : opts.duration;
		tl.fromTo(
			sw.words,
			{ opacity: 0, y: 30, scale: 1.1, filter: 'blur(12px)' },
			{
				opacity: 1,
				y: 0,
				scale: 1,
				filter: 'blur(0px)',
				stagger: stagger,
				duration: duration,
				ease: 'power3.out',
			},
			startTime
		);
	},

	'elastic-drop': (el, tl, startTime, opts) => {
		const sc = new SplitText(el, { type: 'chars' });
		el._gsapSplitText = sc;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.04 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.5 : opts.duration;
		tl.fromTo(
			sc.chars,
			{ opacity: 0, y: -60, scale: 0.5, rotation: -20 },
			{
				opacity: 1,
				y: 0,
				scale: 1,
				rotation: 0,
				stagger: stagger,
				duration: duration,
				ease: 'elastic.out(1, 0.4)',
			},
			startTime
		);
	},

	'skew-up': (el, tl, startTime, opts) => {
		const sw = new SplitText(el, { type: 'words, lines', linesClass: 'overflow-hidden' });
		el._gsapSplitText = sw;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.05 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		tl.fromTo(
			sw.words,
			{ opacity: 0, y: 80, skewY: 10, rotation: 5 },
			{
				opacity: 1,
				y: 0,
				skewY: 0,
				rotation: 0,
				stagger: stagger,
				duration: duration,
				ease: 'power4.out',
			},
			startTime
		);
	},

	'flip-chars': (el, tl, startTime, opts) => {
		const sc = new SplitText(el, { type: 'chars' });
		el._gsapSplitText = sc;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.03 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		tl.fromTo(
			sc.chars,
			{ opacity: 0, rotationX: -90, y: 20, transformOrigin: '50% 50% -20px' },
			{
				opacity: 1,
				rotationX: 0,
				y: 0,
				stagger: stagger,
				duration: duration,
				ease: 'back.out(2)',
			},
			startTime
		);
	},

	'squeeze-in': (el, tl, startTime, opts) => {
		const sc = new SplitText(el, { type: 'chars' });
		el._gsapSplitText = sc;
		const stagger = opts.stagger === 0.05 || opts.stagger === 0 ? 0.03 : opts.stagger;
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.5 : opts.duration;
		tl.fromTo(
			sc.chars,
			{ opacity: 0, scale: 2.5, filter: 'blur(10px)' },
			{
				opacity: 1,
				scale: 1,
				filter: 'blur(0px)',
				stagger: { each: stagger, from: 'edges' },
				duration: duration,
				ease: 'expo.out',
			},
			startTime
		);
	},

	// ============================================================================
	// GROUP 2: STANDARD FADE & ZOOM ANIMATIONS
	// ============================================================================

	'fade-up': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(el, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: duration, ease: ease }, startTime);
	},

	'fade-down': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, y: -40 },
			{ opacity: 1, y: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'fade-left': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(el, { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: duration, ease: ease }, startTime);
	},

	'fade-right': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, x: -40 },
			{ opacity: 1, x: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'fade-up-left': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, x: -40, y: 40 },
			{ opacity: 1, x: 0, y: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'fade-up-right': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, x: 40, y: 40 },
			{ opacity: 1, x: 0, y: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'fade-down-left': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, x: -40, y: -40 },
			{ opacity: 1, x: 0, y: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'fade-down-right': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, x: 40, y: -40 },
			{ opacity: 1, x: 0, y: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'zoom-in': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'back.out(1.7)' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, ease: ease, duration: duration }, startTime);
	},
	'zoom-in-up': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'back.out(1.7)' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 0.8, y: 40 }, { opacity: 1, scale: 1, y: 0, ease: ease, duration: duration }, startTime);
	},
	'zoom-in-down': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'back.out(1.7)' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 0.8, y: -40 }, { opacity: 1, scale: 1, y: 0, ease: ease, duration: duration }, startTime);
	},
	'zoom-in-left': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'back.out(1.7)' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 0.8, x: -40 }, { opacity: 1, scale: 1, x: 0, ease: ease, duration: duration }, startTime);
	},
	'zoom-in-right': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'back.out(1.7)' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 0.8, x: 40 }, { opacity: 1, scale: 1, x: 0, ease: ease, duration: duration }, startTime);
	},

	'zoom-out': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 1.2 }, { opacity: 1, scale: 1, duration: duration, ease: ease }, startTime);
	},
	'zoom-out-up': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 1.2, y: 40 }, { opacity: 1, scale: 1, y: 0, duration: duration, ease: ease }, startTime);
	},
	'zoom-out-down': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 1.2, y: -40 }, { opacity: 1, scale: 1, y: 0, duration: duration, ease: ease }, startTime);
	},
	'zoom-out-left': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 1.2, x: -40 }, { opacity: 1, scale: 1, x: 0, duration: duration, ease: ease }, startTime);
	},
	'zoom-out-right': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(el, { opacity: 0, scale: 1.2, x: 40 }, { opacity: 1, scale: 1, x: 0, duration: duration, ease: ease }, startTime);
	},

	// ============================================================================
	// GROUP 2.5: FLIP ANIMATIONS
	// ============================================================================

	'flip-up': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		tl.fromTo(el, { opacity: 0, rotationX: -90 }, { opacity: 1, rotationX: 0, duration: duration, ease: 'back.out(1.5)' }, startTime);
	},
	'flip-down': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		tl.fromTo(el, { opacity: 0, rotationX: 90 }, { opacity: 1, rotationX: 0, duration: duration, ease: 'back.out(1.5)' }, startTime);
	},
	'flip-left': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		tl.fromTo(el, { opacity: 0, rotationY: -90 }, { opacity: 1, rotationY: 0, duration: duration, ease: 'back.out(1.5)' }, startTime);
	},
	'flip-right': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		tl.fromTo(el, { opacity: 0, rotationY: 90 }, { opacity: 1, rotationY: 0, duration: duration, ease: 'back.out(1.5)' }, startTime);
	},

	// ============================================================================
	// GROUP 3: SLIDE ANIMATIONS
	// ============================================================================

	'slide-up': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, yPercent: 100 },
			{ opacity: 1, yPercent: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'slide-down': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, yPercent: -100 },
			{ opacity: 1, yPercent: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'slide-left': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, xPercent: 100 },
			{ opacity: 1, xPercent: 0, duration: duration, ease: ease },
			startTime
		);
	},

	'slide-right': (el, tl, startTime, opts) => {
		const duration = opts.duration === 1 || opts.duration === 0 ? 1.2 : opts.duration;
		const ease = opts.ease === 'power2.out' ? 'power3.out' : opts.ease;
		tl.fromTo(
			el,
			{ opacity: 0, xPercent: -100 },
			{ opacity: 1, xPercent: 0, duration: duration, ease: ease },
			startTime
		);
	},

	// ============================================================================
	// GROUP 4: PARALLAX & IMAGE ANIMATIONS (Pure GPU translate3d + scale(1.125) Architecture)
	// ============================================================================

	'img-parallax': (el, tl, startTime, opts = {}) => {
		const img =
			opts.box === true
				? null
				: el.tagName === 'IMG'
					? el
					: el.querySelector('img') || el.querySelector('[data-parallax-img]');

		// LOGIC XUẤT HIỆN LẦN LƯỢT (Nếu nằm trong Layout cha)
		if (tl) {
			tl.fromTo(
				el,
				{ opacity: 0, y: 30 },
				{
					opacity: 1,
					y: 0,
					duration: opts.duration || 0.8,
					delay: opts.delay || 0,
					ease: 'power2.out',
				},
				startTime
			);
		}

		// 1. CHUẨN PARALLAX ẢNH GPU (transform-origin: 50% 50% + translate3d(0, Ypx, 0) scale(1.125, 1.125))
		// Giữ nguyên width: 100%, height: 100%, không dùng top: -15% / height: 130% gây vỡ nét & repaint
		if (img && opts.inner !== false) {
			const container = img === el ? el.parentElement || el : el;
			const rawY = opts.yPercent || Number(el.getAttribute('data-parallax-y')) || 0;
			const baseScale = Number(opts.scale) || 1.125;
			// Tự động đồng bộ scale nếu truyền yPercent lớn hơn biên độ mặc định (6.25%) để không bao giờ lộ viền
			const finalScale =
				rawY > 0
					? Math.max(baseScale, +(1 + (Math.abs(rawY) * 2) / 100 + 0.015).toFixed(3))
					: baseScale;

			gsap.set(container, { overflow: 'hidden', position: 'relative' });
			gsap.set(img, {
				top: 0,
				left: 0,
				width: '100%',
				height: '100%',
				objectFit: 'cover',
				transition: 'none',
				transformOrigin: '50% 50%',
				willChange: 'transform',
				scale: finalScale,
				force3D: true,
			});

			// Quãng đường trượt tính bằng px khớp chính xác với phần dư của scale(1.125) -> 6.25% mỗi đầu
			const getTravelPx = () => {
				const h = container.offsetHeight || img.offsetHeight || 320;
				const bleedRatio = (finalScale - 1) / 2;
				return +(h * bleedRatio * 0.96).toFixed(2);
			};

			// Nếu bật sequence / full: kết hợp trượt nhẹ khung ngoài + trượt ảnh GPU bên trong đồng thời (mượt liên tục)
			if (opts.sequence) {
				const boxMove = Number(opts.move) || 24;
				gsap.set(container, { willChange: 'transform', force3D: true });
				gsap.fromTo(
					container,
					{ y: boxMove },
					{
						y: -boxMove,
						ease: 'none',
						force3D: true,
						scrollTrigger: {
							trigger: container,
							start: 'top bottom',
							end: 'bottom top',
							scrub: opts.scrub !== undefined ? opts.scrub : true,
							invalidateOnRefresh: true,
						},
					}
				);
			}

			gsap.fromTo(
				img,
				{
					y: () => -getTravelPx(),
					scale: finalScale,
				},
				{
					y: () => getTravelPx(),
					scale: finalScale,
					ease: 'none',
					force3D: true,
					scrollTrigger: {
						trigger: container,
						start: 'top bottom',
						end: 'bottom top',
						scrub: opts.scrub !== undefined ? opts.scrub : true,
						invalidateOnRefresh: true,
					},
				}
			);
			return;
		}

		// 2. PARALLAX KHUNG HỘP (Khi gắn lên khối không chứa ảnh hoặc opts.box = true)
		const move = opts.move || 20;
		const align = opts.align || 'center';
		const getMoveValue = () => (Array.isArray(move) && move.length === 2 ? getVw(move[0], move[1]) : move);
		const m = Math.abs(getMoveValue());

		if (opts.padHeight) {
			const applyPadding = () => {
				gsap.set(el, { marginTop: 0, marginBottom: 0 });
				const padPx = el.offsetHeight * (m / 100);
				gsap.set(el, { marginTop: padPx, marginBottom: padPx });
			};
			applyPadding();
			ScrollTrigger.addEventListener('refreshInit', applyPadding);
		}

		gsap.set(el, { willChange: 'transform', force3D: true });

		const getStartValue = () => {
			const val = getMoveValue();
			if (align === 'center') return val;
			if (align === 'end') return val * 2;
			return 0;
		};

		const getEndValue = () => {
			const val = getMoveValue();
			if (align === 'center') return -val;
			if (align === 'end') return 0;
			return -(val * 2);
		};

		gsap.fromTo(
			el,
			{ yPercent: () => getStartValue() },
			{
				yPercent: () => getEndValue(),
				ease: 'none',
				force3D: true,
				scrollTrigger: {
					trigger: el.parentElement || el,
					start: 'top bottom',
					end: 'bottom top',
					scrub: opts.scrub !== undefined ? opts.scrub : true,
					invalidateOnRefresh: true,
				},
			}
		);
	},

	// ---- PRESET PARALLAX (gọi ra là dùng, không cần JSON): data-gsap="img-parallax-deep" ----
	// Có thể ghi đè từng giá trị bằng data-gsap-options khi cần (vd: {"scale": 1.2}).
	// img-parallax        : ảnh GPU scale 1.125 (chuẩn, nhẹ, phù hợp đa số ảnh) - hoặc chỉ cần class .img-parallax
	// img-parallax-deep   : scale 1.25, trượt sâu và rõ hơn
	// img-parallax-box    : giữ nguyên kích thước ảnh (không scale), trượt cả khung lệch nhịp
	// img-parallax-full   : trượt khung + trượt ảnh GPU đồng thời (Cinema)
	// img-parallax-percent: alias của img-parallax
	'img-parallax-percent': (el, tl, startTime, opts = {}) => {
		GSAP_ANIMATIONS['img-parallax'](el, tl, startTime, { inner: true, ...opts });
	},

	'img-parallax-deep': (el, tl, startTime, opts = {}) => {
		GSAP_ANIMATIONS['img-parallax'](el, tl, startTime, { inner: true, scale: 1.25, ...opts });
	},

	'img-parallax-box': (el, tl, startTime, opts = {}) => {
		GSAP_ANIMATIONS['img-parallax'](el, tl, startTime, { box: true, move: 10, ...opts });
	},

	'img-parallax-full': (el, tl, startTime, opts = {}) => {
		GSAP_ANIMATIONS['img-parallax'](el, tl, startTime, { inner: true, sequence: true, ...opts });
	},

	// ============================================================================
	// GROUP 5: LAYOUT & STRUCTURAL ANIMATIONS (Pinning, Stacking, etc.)
	// ============================================================================

	'stacking-overlay': (el, tl, startTime, opts) => {
		// target: Selector của phần tử con muốn ghim (vd: ".img", ".box-left")
		// Nếu không có target, sẽ ghim chính nó (el)
		const pinTarget = opts.target ? el.querySelector(opts.target) : el;

		// H: Cho phép set chiều cao nhanh cho phần tử được ghim
		if (opts.h) {
			gsap.set(pinTarget, { height: opts.h });
		}

		// Pinning: Giữ phần tử lại khi chạm đỉnh
		ScrollTrigger.create({
			trigger: el,
			start: opts.start || 'top top',
			end: opts.end || 'bottom top',
			pin: pinTarget,
			pinSpacing: opts.pinSpacing !== undefined ? opts.pinSpacing : false, // False để khối sau đè lên
			anticipatePin: 1,
		});

		// Animation: Hiệu ứng xuất hiện cho toàn khối (nếu cần)
		if (opts.animate !== false) {
			gsap.fromTo(
				el,
				{ opacity: 0, y: 100 },
				{
					opacity: 1,
					y: 0,
					ease: 'none',
					scrollTrigger: {
						trigger: el,
						start: 'top bottom',
						end: 'top top',
						scrub: true,
					},
				}
			);
		}
	},
};
