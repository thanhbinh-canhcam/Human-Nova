const plugin = require('tailwindcss/plugin');
const warnedSetVw = new Set();
const isProdBuild =
	process.env.NODE_ENV === 'production' ||
	process.argv.includes('build') ||
	process.argv.includes('deploy') ||
	process.argv.includes('--quiet');

function warnOnce(key, message) {
	if (isProdBuild || warnedSetVw.has(key)) return;
	warnedSetVw.add(key);
	console.warn(message);
}

function parseVwParams(min, max, minBp = 768, maxBp = 1920, context = '') {
	const solve = (str) => {
		if (typeof str === 'number') return str;
		if (typeof str !== 'string' || !str.trim()) return NaN;
		try {
			return new Function(`return ${str}`)();
		} catch {
			return parseFloat(str);
		}
	};

	min = solve(min);
	max = solve(max);
	minBp = isNaN(solve(minBp)) ? 768 : solve(minBp);
	maxBp = isNaN(solve(maxBp)) ? 1920 : solve(maxBp);

	if (isNaN(max)) {
		if (isNaN(min)) return { minVal: 0, maxVal: 0, maxValStr: '0px', vw: 0, intercept: 0, min, max, minBp, maxBp };
		// Nếu chỉ truyền 1 số, tự động tính min theo ratio
		const px = min;
		const ratio = px < 24 ? 0.8 : 0.7;
		max = +(px * 1).toFixed(2);
		min = +(px * ratio).toFixed(2);
	}

	// Log cảnh báo khi ở chế độ phát triển theo đúng chuẩn cấu trúc Suocer-Pug
	if (!isProdBuild) {
		const ctxLabel = context ? `[${context}]` : '';
		const nonNegativeProps = [
			'padding',
			'width',
			'height',
			'fontSize',
			'font-size',
			'gap',
			'columnGap',
			'rowGap',
			'borderRadius',
			'border-radius',
		];
		const isNonNegative = context && nonNegativeProps.some((p) => context.includes(p));

		if (isNonNegative && (min < 0 || max < 0)) {
			warnOnce(
				`neg:${context}:${min}:${max}`,
				`[setVw] ❌ Lỗi ${ctxLabel}: Thuộc tính không được phép âm (min: ${min}px, max: ${max}px). Chỉ margin và top/bottom/left/right mới được dùng số âm.`
			);
		}
		if (min > max) {
			warnOnce(
				`order:${context}:${min}:${max}`,
				`[setVw] ⚠️ Sai thứ tự [min/max] ${ctxLabel}: min (${min}px) > max (${max}px). Chuẩn Suocer-Pug: viết số nhỏ (Mobile 768px) trước, số lớn (Desktop 1920px) sau -> [${max}/${min}].`
			);
		}
		if (minBp >= maxBp) {
			warnOnce(
				`bp:${context}:${minBp}:${maxBp}`,
				`[setVw] ⚠️ Sai Breakpoint ${ctxLabel}: minBp (${minBp}px) >= maxBp (${maxBp}px). Mặc định chuẩn là 768px -> 1920px.`
			);
		}
	}

	const minVal = Math.min(min, max);
	const maxVal = Math.max(min, max);

	const maxValStr = maxBp >= 1200 ? `calc(${+(maxVal / 19.2).toFixed(5)} * var(--vw, 1vw))` : `${maxVal}px`;

	const slope = (max - min) / (maxBp - minBp);
	const vw = +(slope * 100).toFixed(4);
	const intercept = +(min - slope * minBp).toFixed(4);

	return { minVal, maxVal, maxValStr, vw, intercept, min, max, minBp, maxBp };
}

function setVw(min, max, minBp = 768, maxBp = 1920, context = '') {
	const params = parseVwParams(min, max, minBp, maxBp, context);
	if (params.minVal === 0 && params.maxValStr === '0px') return '0px';

	if (params.minBp === params.maxBp) {
		return `clamp(${params.minVal}px, ${params.maxValStr}, ${params.maxValStr})`;
	}
	return `clamp(${params.minVal}px, ${params.vw}vw + ${params.intercept}px, ${params.maxValStr})`;
}

// Hàm mới: Trả về Object có chứa media query để fix lỗi 2K/4K
function setVwObj(min, max, properties = 'font-size', minBp = 768, maxBp = 1920, context = '') {
	const params = parseVwParams(min, max, minBp, maxBp, context);
	const propsArray = Array.isArray(properties) ? properties : [properties];

	const result = {};

	if (params.minVal === 0 && params.maxValStr === '0px') {
		propsArray.forEach((p) => (result[p] = '0px'));
		return result;
	}

	const clampStr =
		params.minBp === params.maxBp
			? `clamp(${params.minVal}px, ${params.maxVal}px, ${params.maxVal}px)`
			: `clamp(${params.minVal}px, ${params.vw}vw + ${params.intercept}px, ${params.maxVal}px)`;

	// 1. Mặc định render giá trị REM trước (dành cho Desktop / màn hình lớn)
	propsArray.forEach((p) => (result[p] = params.maxValStr));

	// 2. Màn hình dưới 1200px (max-width: 1199.98px) thì áp dụng clamp() co giãn
	const mqBp = maxBp >= 1200 ? '1199.98px' : `${maxBp}px`;
	const mqObj = {};
	propsArray.forEach((p) => (mqObj[p] = clampStr));
	result[`@media (max-width: ${mqBp})`] = mqObj;

	return result;
}

function r(value) {
	return `calc(${+(value / 19.2).toFixed(5)} * var(--vw, 1vw))`;
}

function s(px) {
	return r(px);
}
module.exports = {
	content: ['./src/dist/**/*.{html,js}', './src/pages/**/*.{html,pug}', './src/components/**/*.{html,pug,sass,js}'],
	theme: {
		aspectRatio: {
			auto: 'auto',
			square: '1 / 1',
			video: '16 / 9',
			...Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, `${i + 1}`])),
		},
		screens: {
			xs: '320px',
			sm: '576px',
			md: '768px',
			lg: '1024px',
			xl: '1200px',
			'2xl': '1440px',
			'-xs': {
				max: '409.98px',
			},
			'-sm': {
				max: '575.98px',
			},
			'-md': {
				max: '767.98px',
			},
			'-lg': {
				max: '1023.98px',
			},
			'-xl': {
				max: '1199.98px',
			},
		},
		borderWidth: {
			...(() => {
				const bMap = { DEFAULT: '1px', 0: '0px' };
				for (let i = 1; i <= 10; i++) {
					bMap[i] = s(i);
				}
				return bMap;
			})(),
		},
		fontFamily: {
			primary: ['Montserrat', 'sans-serif'],
			secondary: ['Montserrat', 'sans-serif'],
			goldman: ['TikTok Sans', 'sans-serif'],
			awesome: ['"Font Awesome 6 Pro"'],
			awesomeSharp: ['"Font Awesome 6 Sharp"'],
			IconGoogle: ['"Material Symbols Outlined"'],
			IconGoogleRounded: ['"Material Symbols Rounded"'],
			IconGoogleSharp: ['"Material Symbols Sharp"'],
		},
		fontSize: {
			...(() => {
				const fontSizes = {
					0: { min: 0, max: 0, lh: '0' },
					xs: { min: 10, max: 12, lh: '1.2' },
					sm: { min: 14, max: 14, lh: '1.2' },
					base: { min: 14, max: 16, lh: '1.2' },
					lg: { min: 16, max: 18, lh: '1.2' },
					xl: { min: 18, max: 20, lh: '1.2' },
					'2xl': { max: 24, lh: '1.3' },
					'3xl': { max: 30, lh: '1.3' },
					'4xl': { max: 36, lh: '1.2' },
					'5xl': { max: 40, lh: '1.2' },
					'6xl': { max: 48, lh: '1.2' },
					'7xl': { max: 72, lh: '1.2' },
					'8xl': { max: 84, lh: '1.1' },
					'9xl': { max: 96, lh: '1.1' },
				};
				// Cấu hình các size theo pixel
				const pixels = [28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 64, 80, 96, 128, 144, 160];
				pixels.forEach((px) => {
					fontSizes[px] = { max: px };
				});
				return fontSizes;
			})(),
		},
		spacing: {
			...(() => {
				const sMap = {
					0: '0px',
					full: '100%',
					screen: '100vw',
					'2full': '200%',
					mobile: '20px',
					md: '28px',
					lg: s(40),
				};
				// Tạo tự động spacing từ 1px đến 240px (tương đương class 0.25 đến 60)
				for (let i = 1; i <= 240; i++) {
					sMap[i / 4] = s(i);
				}
				return sMap;
			})(),
		},
		scale: {
			...(() => {
				const sMap = {};
				[0, 50, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 150, 200].forEach((v) => {
					sMap[v] = (v / 100).toString();
				});
				return sMap;
			})(),
		},
		opacity: {
			...(() => {
				const oMap = {};
				for (let i = 0; i <= 100; i += 5) {
					oMap[i] = (i / 100).toString();
				}
				return oMap;
			})(),
		},
		outlineOffset: {
			0: '0px',
			1: '1px',
			...Object.fromEntries([2, 3, 4, 5, 8].map((v) => [v, s(v)])),
		},
		extend: {
			colors: {
				transparent: 'transparent',
				primary: {
					1: '#5f9f67',
					2: '#a7cf86',
					3: '#5f8c42',
					4: '#4f4f4f',
					5: '#f7941d',
					muted: '#626364',
				},
				region: {
					north: '#e2cb02',
					'north-central': '#7dbb55',
					central: '#708b34',
					highlands: '#57a15c',
					hcm: '#aaa237',
					mekong: '#5f7331',
				},
				secondary: {
					1: '#131d44',
					2: '#ea0d19',
					5: '#f7f6f9',
				},
				utility: {
					white: '#ffffff',
					text: '#032707',
					border: '#eaeaea',
					50: '#f6f6f6',
					100: '#efefef',
					200: '#dcdcdc',
					300: '#bdbdbd',
					400: '#989898',
					500: '#818181',
					600: '#656565',
					700: '#525252',
					800: '#464646',
					900: '#3d3d3d',
					950: '#292929',
					black: '#000000',
					Error: '#e30e00',
					Correct: '#0079d5',
				},
			},
			animation: {
				'spin-circle': 'rotateCircle 20s linear infinite',
				'fade-in': 'fadeIn 2s linear infinite',
				spin: 'spin 2s linear infinite',
				'ring-pulse': 'ring-pulse 1.5s infinite',
				'phone-ring': 'phone-ring 2s ease-in-out infinite',
				moveSwipeGesture: 'moveSwipeGesture 2s ease-in-out infinite',
			},
			backgroundImage: ({ theme }) => ({
				'linear-home-banner': `linear-gradient(180deg, rgba(0, 0, 0, 0.00) 47.44%, rgba(0, 0, 0, 0.60) 100%)`,
				'linear-1': `linear-gradient(86deg, #F27405 6.08%, #F2CD5C 49.51%, #F28705 91.6%)`,
				'linear-2': `linear-gradient(135deg, rgba(242, 116, 5, 0.80) 17.34%, rgba(242, 160, 49, 0.79) 39.58%, rgba(242, 205, 92, 0.56) 69.48%, rgba(242, 135, 5, 0.40) 90.9%)`,
			}),
			backgroundPosition: {
				'pos-100-0': '100% 0%',
			},
			backgroundSize: {
				'0-100': '0 100%',
				'100-100': '100% 100%',
				'200-100': '200% 100%',
			},
			blur: {
				DEFAULT: '12.5px',
			},
			borderRadius: {
				...(() => {
					const rMap = { 0: '0', circle: '50%', full: '9999px' };
					for (let i = 1; i <= 20; i++) {
						rMap[i] = s(i * 4);
					}
					return rMap;
				})(),
			},
			typography: ({ theme }) => {
				const spaceY = (px) => ({
					css: {
						'p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, figure, table, > *': {
							marginTop: 0,
							marginBottom: s(px),
						},
						'> *:last-child, li > *:last-child, blockquote > *:last-child': {
							marginBottom: '0 !important',
						},
					},
				});
				return {
					DEFAULT: {
						css: {
							...spaceY(20).css,
							'--tw-prose-headings': theme('colors.primary.1'),
							'--tw-prose-body': 'inherit',
							'--tw-prose-links': theme('colors.primary.2'),
							'--tw-prose-bold': 'inherit',
							'--tw-prose-counters': theme('colors.primary.1'),
							'--tw-prose-bullets': theme('colors.utility.950'),
							'--tw-prose-quotes': '#ffffff',
							'h1,h2,h3,h4,h5,h6': {
								fontWeight: '700',
								lineHeight: '1.3',
								color: theme('colors.primary.1'),
							},
							strong: { color: 'inherit', fontWeight: '700' },
							blockquote: {
								color: '#ffffff',
								borderInlineStartColor: theme('colors.primary.1'),
								backgroundColor: theme('colors.secondary.1'),
								padding: `${s(12)} ${s(16)}`,
								fontStyle: 'normal',
							},
							img: {
								display: 'block',
								marginLeft: 'auto',
								marginRight: 'auto',
								objectFit: 'cover',
								maxWidth: '100%',
								maxHeight: '100%',
							},
							figcaption: { marginTop: 0, textAlign: 'center', fontSize: r(18), fontStyle: 'italic' },
							'p, span, strong, a, li': { fontSize: 'inherit' },
							a: {
								color: theme('colors.primary.2'),
								textDecoration: 'underline',
								'&:hover': { color: theme('colors.primary.1') },
							},
							'ul, ol': {
								paddingLeft: r(24),
								li: {
									paddingLeft: 0,
									marginTop: 0,
									marginBottom: r(10),
									'& > *': { marginBottom: 0 },
								},
							},
							'ul li::marker': { color: theme('colors.utility.950') },
							'ol li::marker': { color: theme('colors.primary.1') },
							table: {
								width: '100%',
								borderCollapse: 'collapse',
								'th, td': { border: '1px solid #e8e8e8', padding: `${s(8)} ${s(12)}` },
							},
							maxWidth: 'unset',
							fontSize: 'inherit',
							lineHeight: 'inherit',
						},
					},
					'white-marker': { css: { 'ul li::marker, ol li::marker': { color: '#ffffff' } } },
					'no-space': spaceY(0),
					...Object.fromEntries(
						Array.from({ length: 10 }, (_, i) => [`space-y-${i + 1}`, spaceY((i + 1) * 4)])
					),
				};
			},
			boxShadow: {
				primary: '0px 4px 4px 0px rgba(31,34,39,0.08)',
				secondary: '0px 4px 8px 0px rgba(31,34,39,0.08)',
				tertiary: '0px 8px 16px 0px rgba(31,34,39,0.08)',
				quaternary: '0px 8px 24px 0px rgba(31,34,39,0.06)',
			},
			lineClamp: {
				...(() => {
					const cMap = {};
					for (let i = 1; i <= 10; i++) cMap[i] = i.toString();
					return cMap;
				})(),
			},
			lineHeight: {
				...(() => {
					const lhMap = {};
					for (let i = 10; i <= 20; i++) {
						const v = i / 10;
						lhMap[v] = v.toString();
					}
					[1.125, 1.25, 1.33, 1.35, 1.44, 1.75].forEach((v) => {
						lhMap[v] = v.toString();
					});
					return lhMap;
				})(),
			},
			keyframes: {
				'ring-pulse': {
					'0%': { transform: 'scale(1)', opacity: '1' },
					'100%': { transform: 'scale(1.5)', opacity: '0' },
				},
				'phone-ring': {
					'0%': { transform: 'rotate(0) scale(1) skew(1deg)' },
					'10%': { transform: 'rotate(-25deg) scale(1) skew(1deg)' },
					'20%': { transform: 'rotate(25deg) scale(1) skew(1deg)' },
					'30%': { transform: 'rotate(-25deg) scale(1) skew(1deg)' },
					'40%': { transform: 'rotate(25deg) scale(1) skew(1deg)' },
					'50%': { transform: 'rotate(0) scale(1) skew(1deg)' },
					'100%': { transform: 'rotate(0) scale(1) skew(1deg)' },
				},
				bgGradient: {
					'0%': { backgroundPosition: '0% 50%' },
					'50%': { backgroundPosition: '100% 50%' },
					'100%': { backgroundPosition: '0% 50%' },
				},
				fadeIn: {
					'0%': { opacity: '0' },
					'50%': { opacity: '1' },
					'100%': { opacity: '0' },
				},
				rotateCircle: {
					'0%': { transform: 'translate(-50%, -50%) rotate(0)' },
					'100%': {
						transform: 'translate(-50%, -50%) rotate(360deg)',
					},
				},
				spin: {
					'0%': { transform: 'rotate(0deg)' },
					'100%': { transform: 'rotate(360deg)' },
				},
				moveSwipeGesture: {
					'0%': { transform: 'translateX(-8px)' },
					'50%': { transform: 'translateX(8px)' },
					'100%': { transform: 'translateX(-8px)' },
				},
			},
			zIndex: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 100, 999, 1000].map((v) => [v, `${v}`])),
		},
	},
	corePlugins: {
		aspectRatio: true,
		fontSize: false,
		padding: false,
		margin: false,
		gap: false,
		inset: false,
		width: false,
		height: false,
	},
	plugins: [
		plugin(function ({ addBase, addComponents, addVariant, matchUtilities, addUtilities, theme }) {
			addBase({
				':root': {
					'--vw': '1vw',
					'@media (max-width: 1199.98px)': {
						'--vw': '16px',
					},
				},
			});
			addComponents({
				...(() => {
					const utils = {};

					// 1. Helper phân giải font từ theme('fontFamily') hoặc chuỗi font trực tiếp
					const getFont = (name) => {
						if (!name) return null;
						const val = theme('fontFamily.' + name) || name;
						return Array.isArray(val) ? val.join(', ') : val;
					};

					// 2. Tự động nhận diện font (hỗ trợ dự án 1 font, 2 font hoặc nhiều font)
					const fontFamilies = theme('fontFamily') || {};
					const textFontKeys = Object.keys(fontFamilies).filter(
						(k) => !['awesome', 'awesomeSharp'].includes(k)
					);
					const primaryKey = fontFamilies.primary ? 'primary' : textFontKeys[0] || null;
					const secondaryKey = fontFamilies.secondary ? 'secondary' : primaryKey;

					// 3. Cấu hình font mặc định cho các nhóm (tự chỉnh sửa tại đây, để {} hoặc null nếu không gán font-family)
					const defaultFonts = {
						'.heading': primaryKey,
						'.body': secondaryKey,
					};

					// 4. Bảng Typography (trực tiếp chỉnh sửa kích thước min/max, lh, fw, ls, font tại đây)
					const typography = {
						'.heading-72': { max: 72, lh: '1.2', fw: '700' },
						'.heading-60': { max: 60, lh: '1.2', fw: '700' },
						'.heading-1': { max: 48, lh: '1.2', fw: '700' },
						'.heading-2': { max: 40, lh: '1.25', fw: '700' },
						'.heading-3': { max: 32, lh: '1.3', fw: '700' },
						'.heading-4': { max: 24, lh: '1.35', fw: '700' },
						'.heading-5': { max: 20, lh: '1.4', fw: '700' },
						'.heading-6': { max: 18, lh: '1.4', fw: '700' },
						'.heading-7': { min: 14, max: 16, lh: '1.4', fw: '700' },
						'.body-0': { min: 18, max: 20, lh: '1.4', fw: '400' },
						'.body-1': { min: 14, max: 16, lh: '1.4', fw: '400' },
						'.body-2': { min: 14, max: 16, lh: '1.4', fw: '400' },
						'.body-3': { min: 14, max: 14, lh: '1.4', fw: '400' },
						'.body-4': { min: 14, max: 14, lh: '1.4', fw: '400' },
						'.body-5': { min: 12, max: 12, lh: '1.4', fw: '700' },
						'.title-64': { min: 50, max: 64 },
						'.title-48': { min: 40, max: 48 },
						'.title-40': { min: 32, max: 40 },
						'.title-32': { min: 28, max: 32 },
						'.title-28': { min: 25, max: 28 },
						'.title-24': { min: 20, max: 24 },
						'.title-20': { min: 18, max: 20 },
						'.title-18': { min: 16, max: 18 },
						'.title-16': { min: 16, max: 16 },
						'.title-14': { min: 14, max: 14 },
					};

					const buildTypoRule = ({ min, max, lh, fw, ls }, selectedFont = null, fallbackRatio = 0.75) => {
						const finalMax = max;
						const finalMin = min !== undefined ? min : Math.round(max * fallbackRatio);
						const rule = {
							...setVwObj(finalMin, finalMax, 'fontSize'),
							'--font-size': `${finalMax}px`,
							...(selectedFont ? { fontFamily: selectedFont } : {}),
						};
						if (lh) rule.lineHeight = lh;
						if (fw) rule.fontWeight = fw;
						if (ls) {
							let finalLs = ls;
							if (typeof ls === 'string' && ls.endsWith('%')) {
								const val = parseFloat(ls);
								if (!isNaN(val)) finalLs = `${val / 100}em`;
							}
							rule.letterSpacing = finalLs;
							rule['--letter-spacing'] = finalLs;
						}
						return rule;
					};

					Object.entries(typography).forEach(([cls, cfg]) => {
						const matchedGroupKey = Object.keys(defaultFonts).find((prefix) => cls.startsWith(prefix));
						const targetFontKey = cfg.font || (matchedGroupKey ? defaultFonts[matchedGroupKey] : null);
						utils[cls] = buildTypoRule(cfg, getFont(targetFontKey), 0.75);
					});

					// 4b. Tự động sinh các class font-size .text-* từ theme('fontSize') sử dụng setVwObj
					const fontSizes = theme('fontSize') || {};
					Object.entries(fontSizes).forEach(([k, config]) => {
						if (!config || typeof config !== 'object') return;
						utils[`.text-${k}`] = buildTypoRule(config, null, config.max < 24 ? 0.8 : 0.75);
					});

					return utils;
				})(),
				...(() => {
					const absMap = {
						'y-center': { top: '50%', transform: 'translateY(-50%)' },
						'x-center': { left: '50%', transform: 'translateX(-50%)' },
						center: { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' },
						full: { top: '0', left: '0', width: '100%', height: '100%' },
					};
					const utils = {};
					Object.entries(absMap).forEach(([k, v]) => {
						utils[`.absolute-${k}`] = { position: 'absolute', ...v };
					});
					return utils;
				})(),
				...(() => {
					const utils = {};
					const config = {
						p: { prop: 'padding', dirs: ['', 'y', 'x', 't', 'b', 'l', 'r'] },
						m: { prop: 'margin', dirs: ['', 'y', 'x', 't', 'b', 'l', 'r'] },
						gap: { prop: 'gap', dirs: ['', 'y', 'x'] },
						top: { prop: 'top', dirs: [''] },
						bottom: { prop: 'bottom', dirs: [''] },
						left: { prop: 'left', dirs: [''] },
						right: { prop: 'right', dirs: [''] },
					};
					const directions = {
						'': [],
						y: ['Top', 'Bottom'],
						x: ['Left', 'Right'],
						t: ['Top'],
						b: ['Bottom'],
						l: ['Left'],
						r: ['Right'],
					};
					const breakpoints = ['md', 'lg'];
					Object.entries(config).forEach(([key, { prop, dirs }]) => {
						dirs.forEach((dir) => {
							const className = dir
								? key === 'gap'
									? `.${key}-${dir}-base`
									: `.${key}${dir}-base`
								: `.${key}-base`;
							const sides = directions[dir];
							const styles = {};
							let props;
							if (key === 'gap') {
								if (dir === 'y') props = ['rowGap'];
								else if (dir === 'x') props = ['columnGap'];
								else props = ['gap'];
							} else {
								props = sides.length ? sides.map((s) => prop + s) : [prop];
							}
							// Style mặc định cho Mobile
							props.forEach((p) => (styles[p] = theme('spacing.mobile')));
							// Style cho các Breakpoints (md, lg)
							breakpoints.forEach((bp) => {
								const mediaQuery = `@media (min-width: ${theme(`screens.${bp}`)})`;
								styles[mediaQuery] = {};
								props.forEach((p) => (styles[mediaQuery][p] = theme(`spacing.${bp}`)));
							});
							utils[className] = styles;
						});
					});
					return utils;
				})(),
				...(() => {
					const sections = [
						{ name: '100', lg: 80, twoXl: 100 },
						{ name: '80', lg: 80 },
						{ name: '60', lg: 60 },
					];
					const utils = {};
					const directions = {
						'': [''],
						y: ['Top', 'Bottom'],
						x: ['Left', 'Right'],
						t: ['Top'],
						b: ['Bottom'],
						l: ['Left'],
						r: ['Right'],
					};
					sections.forEach((section) => {
						['p', 'm'].forEach((type) => {
							const propPrefix = type === 'p' ? 'padding' : 'margin';
							Object.entries(directions).forEach(([dirKey, sides]) => {
								const className = `.section-${type}${dirKey}-${section.name}`;
								const styles = {};
								sides.forEach((side) => {
									const isYAxis =
										side === 'Top' ||
										side === 'Bottom' ||
										dirKey === 'y' ||
										dirKey === 't' ||
										dirKey === 'b';
									styles[`${propPrefix}${side}`] = isYAxis ? s(28) : theme('spacing.mobile');
								});
								const mdBp = `@media (min-width: ${theme('screens.md')})`;
								styles[mdBp] = {};
								sides.forEach((side) => {
									styles[mdBp][`${propPrefix}${side}`] = theme('spacing.md');
								});
								const lgBp = `@media (min-width: ${theme('screens.lg')})`;
								styles[lgBp] = {};
								sides.forEach((side) => {
									styles[lgBp][`${propPrefix}${side}`] = s(section.lg);
								});
								if (section.twoXl) {
									const twoXlBp = `@media (min-width: ${theme('screens.2xl')})`;
									styles[twoXlBp] = {};
									sides.forEach((side) => {
										styles[twoXlBp][`${propPrefix}${side}`] = s(section.twoXl);
									});
								}
								utils[className] = styles;
							});
						});
					});
					return utils;
				})(),
				// Transitions
				...(() => {
					const beziers = {
						'in-quad': '.55, .085, .68, .53',
						'in-cubic': '.550, .055, .675, .19',
						'in-quart': '.895, .03, .685, .22',
						'out-quad': '.25, .46, .45, .94',
						'out-cubic': '.215, .61, .355, 1',
						'out-quart': '.165, .84, .44, 1',
						'in-out-quad': '.455, .03, .515, .955',
						'in-out-cubic': '.645, .045, .355, 1',
						'in-out-quart': '.77, 0, .175, 1',
						smooth: '0.4, 0.0, 0.2, 1',
						snappy: '0.075, 0.82, 0.165, 1',
						'back-out': '0.175, 0.885, 0.32, 1.275',
						'elastic-out': '0.68, -0.6, 0.32, 1.6',
						'back-in': '0.6, -0.28, 0.735, 0.045',
					};
					const trans = {};
					for (let i = 100; i <= 1000; i += 100) {
						trans[`.linear-${i}`] = { transition: `all ${i}ms linear` };
						trans[`.ease-in-out-${i}`] = { transition: `all ${i}ms ease-in-out` };
						trans[`.ease-${i}`] = { transition: `all ${i}ms ease` };
					}
					Object.entries(beziers).forEach(([name, bez]) => {
						trans[`.transition-${name}`] = { transition: `all 300ms cubic-bezier(${bez})` };
					});
					return trans;
				})(),
				// Flexbox Helpers
				...(() => {
					const flexUtils = {
						'.flex-x-center': { justifyContent: 'center' },
						'.flex-y-center': { alignItems: 'center' },
						'.flex-center': { alignItems: 'center', justifyContent: 'center' },
						'.flex-column': { flexDirection: 'column' },
						'.flex-column-center': {
							flexDirection: 'column',
							justifyContent: 'center',
							alignItems: 'center',
						},
						'.flex-column-y-center': { flexDirection: 'column', justifyContent: 'center' },
						'.flex-between-row': { justifyContent: 'space-between', flexDirection: 'row' },
						'.flex-between-column': { justifyContent: 'space-between', flexDirection: 'column' },
						'.flex-between-center-row': {
							alignItems: 'center',
							justifyContent: 'space-between',
							flexDirection: 'row',
						},
						'.flex-between-center-column': {
							alignItems: 'center',
							justifyContent: 'space-between',
							flexDirection: 'column',
						},
						'.flex-wrap-center': {
							flexWrap: 'wrap',
							justifyContent: 'center',
						},
						'.flex-column-wrap-center': {
							flexDirection: 'column',
							flexWrap: 'wrap',
							justifyContent: 'center',
							alignItems: 'center',
						},
					};
					const result = {};
					Object.entries(flexUtils).forEach(([cls, styles]) => {
						result[cls] = { display: 'flex', ...styles };
					});
					return result;
				})(),
				'.overflow-overlay': { overflowY: 'overlay' },
				'.filter-white': { filter: 'brightness(0) invert(1)', transition: 'all .3s ease' },
			});
			const pxCache = new Map();
			const getPx = (value) => {
				if (!value || typeof value !== 'string') return null;
				if (pxCache.has(value)) return pxCache.get(value);
				const match = value.match(
					/calc\((?:([\d.]+)\s*\*\s*var\(--vw,\s*1vw\)|var\(--vw,\s*1vw\)\s*\*\s*([\d.]+))\)/
				);
				const res = match
					? `${Math.round(parseFloat(match[1] || match[2]) * 19.2)}px`
					: value.endsWith('px')
						? value
						: null;
				pxCache.set(value, res);
				return res;
			};
			const withPxVar = (varName, propObj) => (v) => {
				const px = getPx(v);
				return px ? { [varName]: px, ...propObj(v) } : propObj(v);
			};

			matchUtilities(
				{
					sq: withPxVar('--size', (v) => ({ height: v, width: v })),
				},
				{ values: theme('spacing') }
			);

			// Padding (hỗ trợ hover hiển thị biến phụ --padding/--padding-top/...)
			matchUtilities(
				{
					p: withPxVar('--padding', (v) => ({ padding: v })),
					pt: withPxVar('--padding-top', (v) => ({ paddingTop: v })),
					pb: withPxVar('--padding-bottom', (v) => ({ paddingBottom: v })),
					pl: withPxVar('--padding-left', (v) => ({ paddingLeft: v })),
					pr: withPxVar('--padding-right', (v) => ({ paddingRight: v })),
					px: withPxVar('--padding-x', (v) => ({ paddingLeft: v, paddingRight: v })),
					py: withPxVar('--padding-y', (v) => ({ paddingTop: v, paddingBottom: v })),
				},
				{ values: theme('padding') || theme('spacing') }
			);
			// Margin (hỗ trợ margin âm và biến phụ --margin/--margin-top/...)
			matchUtilities(
				{
					m: withPxVar('--margin', (v) => ({ margin: v })),
					mt: withPxVar('--margin-top', (v) => ({ marginTop: v })),
					mb: withPxVar('--margin-bottom', (v) => ({ marginBottom: v })),
					ml: withPxVar('--margin-left', (v) => ({ marginLeft: v })),
					mr: withPxVar('--margin-right', (v) => ({ marginRight: v })),
					mx: withPxVar('--margin-x', (v) => ({ marginLeft: v, marginRight: v })),
					my: withPxVar('--margin-y', (v) => ({ marginTop: v, marginBottom: v })),
				},
				{ values: theme('margin') || theme('spacing'), supportsNegativeValues: true }
			);
			// Gap
			matchUtilities(
				{
					gap: withPxVar('--gap', (v) => ({ gap: v })),
					'gap-x': withPxVar('--gap-x', (v) => ({ columnGap: v })),
					'gap-y': withPxVar('--gap-y', (v) => ({ rowGap: v })),
				},
				{ values: theme('gap') || theme('spacing') }
			);
			// Inset (top, bottom, left, right, inset)
			matchUtilities(
				{
					top: withPxVar('--top', (v) => ({ top: v })),
					bottom: withPxVar('--bottom', (v) => ({ bottom: v })),
					left: withPxVar('--left', (v) => ({ left: v })),
					right: withPxVar('--right', (v) => ({ right: v })),
					inset: withPxVar('--inset', (v) => ({ inset: v })),
					'inset-x': withPxVar('--inset-x', (v) => ({ left: v, right: v })),
					'inset-y': withPxVar('--inset-y', (v) => ({ top: v, bottom: v })),
				},
				{ values: theme('inset') || theme('spacing'), supportsNegativeValues: true }
			);
			// Width & Height (hỗ trợ hover hiển thị biến phụ --width/--height)
			matchUtilities(
				{
					w: withPxVar('--width', (v) => ({ width: v })),
				},
				{ values: theme('width') }
			);
			matchUtilities(
				{
					h: withPxVar('--height', (v) => ({ height: v })),
				},
				{ values: theme('height') }
			);
			matchUtilities(
				{
					size: withPxVar('--size', (v) => ({ width: v, height: v })),
				},
				{ values: theme('size') || theme('spacing') }
			);
			matchUtilities(
				{
					transition: (value) => ({
						transition: `all ${value} ease`,
					}),
					td: (value) => ({
						transitionDuration: value,
					}),
				},
				{
					values: Object.fromEntries(
						Array.from({ length: 10 }, (_, i) => [(i + 1) * 100, `${(i + 1) / 10}s`])
					),
				}
			);
			const newUtilities = {
				'.horizontal-tb': {
					writingMode: 'horizontal-tb',
				},
				'.vertical-rl': {
					writingMode: 'vertical-rl',
				},
				'.vertical-lr': {
					writingMode: 'vertical-lr',
				},
			};
			addUtilities(newUtilities);
			addVariant('optional', '&:optional');
			addVariant('hocus', ['&:hover', '&:focus']);
			addVariant('supports-grid', '@supports (display: grid)');
		}),
		//==============================================Rem==============================================
		plugin(({ addVariant, e }) => {
			addVariant('rem', ({ container, separator }) => {
				container.walkRules((rule) => {
					rule.selector = `.${e(`rem${separator}`)}${rule.selector.slice(1)}`;
					rule.walkDecls((decl) => {
						// 1. Chuyển đổi các số có chữ 'px' (ví dụ: 800px -> calc(41.66667 * var(--vw, 1vw)))
						if (decl.value.includes('px')) {
							decl.value = decl.value.replace(
								/(-?\d*\.?\d+)px/g,
								(match, p1) => `calc(${+(parseFloat(p1) / 19.2).toFixed(5)} * var(--vw, 1vw))`
							);
						} else {
							// 2. Chỉ chuyển đổi các số đứng trơn khi chuỗi chưa chứa 'px' hoặc 'calc'
							decl.value = decl.value.replace(
								/(^|\s|,|\()(-?\d*\.?\d+)(?=$|\s|,|\))/g,
								(match, prefix, num) => {
									if (parseFloat(num) === 0) return `${prefix}0`;
									return `${prefix}calc(${+(parseFloat(num) / 19.2).toFixed(5)} * var(--vw, 1vw))`;
								}
							);
						}
					});
				});
			});
		}),
		//==============================================Ratio==============================================
		plugin(({ addVariant, e }) => {
			addVariant('ratio', ({ container, separator }) => {
				container.walkRules((rule) => {
					rule.selector = `.${e(`ratio${separator}`)}${rule.selector.slice(1)}`;
					rule.walkDecls((decl) => {
						const ratioValues = decl.value.split(' ');
						if (ratioValues.length === 2) {
							const num1 = parseInt(ratioValues[0]);
							const num2 = parseInt(ratioValues[1]);
							if (!isNaN(num1) && !isNaN(num2) && num2 !== 0) {
								const percentage = `${(num1 / num2) * 100}%`;
								decl.value = `${percentage}`;
							}
						}
					});
				});
			});
		}),
		//==============================================Grid==============================================
		plugin(function ({ addUtilities, theme }) {
			const breakpoints = ['sm', 'md', 'lg', 'xl'];
			const columns = 12;
			const columnUtilities = {};
			for (let i = 1; i <= columns; i++) {
				columnUtilities[`.col-${i}`] = {};
			}
			breakpoints.forEach((bp) => {
				for (let i = 1; i <= columns; i++) {
					columnUtilities[`.col-${bp}-${i}`] = {};
				}
				columnUtilities[`.col-${bp}-auto`] = {};
			});
			columnUtilities['.row'] = {};
			columnUtilities['.col-auto'] = {};
			addUtilities(columnUtilities);
		}),
		//==============================================Typography==============================================
		require('@tailwindcss/typography'),
		//==============================================SetVw==============================================
		plugin(({ addVariant, matchUtilities, e }) => {
			addVariant('setVw', ({ container, separator }) => {
				container.walkRules((rule) => {
					rule.selector = `.${e(`setVw${separator}`)}${rule.selector.slice(1)}`;
					rule.walkDecls((decl) => {
						const parts = decl.value.trim().split(/[/\s_~]+/);
						if (parts.length < 1) return;
						decl.value = setVw(...parts, undefined, undefined, decl.prop);
					});
				});
			});
			// Hàm trả về Object (CÓ chứa @media query 2K/4K) -> Fix triệt để lỗi 1 tham số bị lệch vị trí sang font-size
			const parseObj = (value, properties) => {
				const parts = value.trim().split(/[/\s_~]+/);
				const min = parts[0];
				const max = parts.length > 1 ? parts[1] : undefined;
				const minBp = parts.length > 2 ? parts[2] : undefined;
				const maxBp = parts.length > 3 ? parts[3] : undefined;
				return setVwObj(
					min,
					max,
					properties,
					minBp,
					maxBp,
					Array.isArray(properties) ? properties.join(',') : properties
				);
			};
			// --- Bộ Utility: setVw-* (Sử dụng parseObj để có cả clamp và @media 2K/4K) ---
			matchUtilities({
				// Text
				'setVw-text': (v) => parseObj(v, 'fontSize'),
				// Size
				'setVw-w': (v) => parseObj(v, 'width'),
				'setVw-h': (v) => parseObj(v, 'height'),
				'setVw-size': (v) => parseObj(v, ['width', 'height']),
				// Gap & Radius
				'setVw-gap': (v) => parseObj(v, 'gap'),
				'setVw-gap-x': (v) => parseObj(v, 'columnGap'),
				'setVw-gap-y': (v) => parseObj(v, 'rowGap'),
				'setVw-rounded': (v) => parseObj(v, 'borderRadius'),
				// Padding
				'setVw-p': (v) => parseObj(v, 'padding'),
				'setVw-px': (v) => parseObj(v, ['paddingLeft', 'paddingRight']),
				'setVw-py': (v) => parseObj(v, ['paddingTop', 'paddingBottom']),
				'setVw-pt': (v) => parseObj(v, 'paddingTop'),
				'setVw-pb': (v) => parseObj(v, 'paddingBottom'),
				'setVw-pl': (v) => parseObj(v, 'paddingLeft'),
				'setVw-pr': (v) => parseObj(v, 'paddingRight'),
				// Margin
				'setVw-m': (v) => parseObj(v, 'margin'),
				'setVw-mx': (v) => parseObj(v, ['marginLeft', 'marginRight']),
				'setVw-my': (v) => parseObj(v, ['marginTop', 'marginBottom']),
				'setVw-mt': (v) => parseObj(v, 'marginTop'),
				'setVw-mb': (v) => parseObj(v, 'marginBottom'),
				'setVw-ml': (v) => parseObj(v, 'marginLeft'),
				'setVw-mr': (v) => parseObj(v, 'marginRight'),
				// Position
				'setVw-top': (v) => parseObj(v, 'top'),
				'setVw-bottom': (v) => parseObj(v, 'bottom'),
				'setVw-left': (v) => parseObj(v, 'left'),
				'setVw-right': (v) => parseObj(v, 'right'),
			});
		}),

		//==============================================Em==============================================
		plugin(({ addVariant, e }) => {
			addVariant('em', ({ container, separator }) => {
				const rootFontSize = 19.2; // This is your HTML root font-size
				container.walkRules((rule) => {
					rule.selector = `.${e(`em${separator}`)}${rule.selector.slice(1)}`;
					rule.walkDecls((decl) => {
						if (decl.value.includes('px')) {
							// Convert the pixel number to em
							const value = decl.value.replace(
								/(\d*\.?\d+)px/g,
								(match, p1) => `${Number((parseFloat(p1) / rootFontSize).toFixed(5))}em`
							);
							decl.value = value;
						}
					});
				});
			});
		}),
	],
};
