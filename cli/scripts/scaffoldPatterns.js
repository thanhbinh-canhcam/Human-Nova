const fs = require('fs');
const path = require('path');

function toKebabCase(str) {
	return String(str || '')
		.trim()
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[\s_]+/g, '-')
		.replace(/[^a-zA-Z0-9-]/g, '')
		.replace(/-+/g, '-')
		.toLowerCase();
}

function toShortItemName(kebab) {
	const cleaned = String(kebab || '')
		.replace(/^(?:home|about|product|service|news|project|contact|page|section)-/, '')
		.replace(/-(?:card|cards|list|grid|slider|swiper|section|block|tabs|items?)$/, '');
	return cleaned || kebab || 'card';
}

function toEven(num, fallback = 240) {
	const n = Math.round(Number(num));
	if (!Number.isFinite(n) || n <= 0) return fallback;
	return n % 2 === 0 ? n : n + 1;
}

function normalizeRatio(ratio, fallback = '240_380') {
	if (!ratio) return fallback;
	const m = String(ratio).match(/(\d+)\s*[_x:/]\s*(\d+)/i);
	if (!m) return fallback;
	return `${toEven(m[1], 240)}_${toEven(m[2], 380)}`;
}

function parseCompactSpec(cacheDir) {
	const result = {
		images: [],
		ratios: [],
		headings: [],
		texts: [],
		hasSwiperTag: false,
		hasMarqueeTag: false,
		suggestedPattern: null,
	};
	if (!cacheDir) return result;
	const specPath = path.join(cacheDir, 'compact-spec.md');
	if (!fs.existsSync(specPath)) return result;

	const content = fs.readFileSync(specPath, 'utf8');
	let m;

	const imgRegex = /\+PugImg\("([^"]+)"\)/g;
	while ((m = imgRegex.exec(content)) !== null) {
		if (!result.images.includes(m[1])) result.images.push(m[1]);
	}

	const ratioRegex = /ratio:pt-\[(\d+)_(\d+)\]/g;
	while ((m = ratioRegex.exec(content)) !== null) {
		const normalized = `${toEven(m[1])}_${toEven(m[2])}`;
		if (!result.ratios.includes(normalized)) result.ratios.push(normalized);
	}

	const sizeRegex = /\b(\d{2,4})\s*[x×]\s*(\d{2,4})\b/g;
	while ((m = sizeRegex.exec(content)) !== null) {
		const w = toEven(m[1], 380);
		const h = toEven(m[2], 240);
		if (w >= 40 && h >= 40 && w <= 2400 && h <= 2400) {
			const r = `${h}_${w}`;
			if (!result.ratios.includes(r)) result.ratios.push(r);
		}
	}

	const textRegex = /"([^"\n]{3,120})"/g;
	while ((m = textRegex.exec(content)) !== null) {
		const txt = m[1].trim();
		if (!txt.includes('/') && !txt.startsWith('http') && !result.texts.includes(txt)) {
			result.texts.push(txt);
		}
	}

	const lower = content.toLowerCase();
	result.hasSwiperTag = lower.includes('@swiper') || lower.includes('swiper');
	result.hasMarqueeTag = lower.includes('@marquee');

	if (result.hasSwiperTag) result.suggestedPattern = 'swiper-section';
	else if (/\b(faq|accordion|collapse)\b/.test(lower)) result.suggestedPattern = 'accordion';
	else if (/\b(tab|tabs|filter)\b/.test(lower)) result.suggestedPattern = 'tabs';
	else if (/\b(banner|hero)\b/.test(lower)) result.suggestedPattern = 'hero';
	else result.suggestedPattern = 'card-grid';

	return result;
}

function imgArg(images, idx = 0, fallback = '1') {
	return images && images[idx] ? `"${images[idx]}"` : fallback;
}

const VALID_PATTERNS = [
	'hero',
	'card-grid',
	'split-content',
	'swiper-section',
	'tabs',
	'accordion',
];

function inferPattern(sectionName, specData, requestedPattern) {
	if (requestedPattern && requestedPattern !== 'auto' && VALID_PATTERNS.includes(requestedPattern)) {
		return requestedPattern;
	}
	const lower = String(sectionName || '').toLowerCase();
	if (/(banner|hero)/.test(lower)) return 'hero';
	if (/(faq|accordion)/.test(lower)) return 'accordion';
	if (/(tab|filter)/.test(lower)) return 'tabs';
	if (/(slide|slider|carousel|partner|gallery)/.test(lower)) return 'swiper-section';
	if (/(about|intro|story|overview|split)/.test(lower)) return 'split-content';
	if (specData && specData.suggestedPattern) return specData.suggestedPattern;
	return 'card-grid';
}

function buildPatternFiles(ctx) {
	const {
		sectionName,
		pattern,
		images = [],
		ratio,
		subtitle = 'Subtitle',
		title = sectionName,
		desc = `Mô tả ngắn cho section ${sectionName}`,
		ctaText = 'Xem thêm',
		cols = 3,
		items = [],
		cacheKey = 'local',
	} = ctx;

	const kebab = toKebabCase(sectionName) || 'custom';
	const safeRatio = normalizeRatio(ratio, pattern === 'hero' ? '760_1920' : '240_380');
	const assetComment = images.length
		? `\t//- Figma Assets (${cacheKey}): ${images.map((i) => `+PugImg("${i}")`).join(', ')}\n`
		: '';

	switch (pattern) {
		case 'hero':
			return buildHero(kebab, assetComment, images, safeRatio, subtitle, title, desc, ctaText);
		case 'split-content':
			return buildSplitContent(kebab, assetComment, images, normalizeRatio(ratio, '480_680'), subtitle, title, desc, ctaText);
		case 'swiper-section':
			return buildSwiperSection(kebab, assetComment, images, safeRatio, subtitle, title, desc, items);
		case 'tabs':
			return buildTabs(kebab, assetComment, images, safeRatio, subtitle, title, desc, items);
		case 'accordion':
			return buildAccordion(kebab, assetComment, subtitle, title, desc, items);
		case 'card-grid':
		default:
			return buildCardGrid(kebab, assetComment, images, safeRatio, subtitle, title, desc, cols, items);
	}
}

function buildHero(kebab, assetComment, images, ratio, subtitle, title, desc, ctaText) {
	const bgImg = imgArg(images, 0, '1');
	const pug = `section.section-${kebab}(data-gsap-layout)
${assetComment}\t.hero-media(class="img-ratio ratio:pt-[${ratio}]")
\t\t+PugImg(${bgImg})
\t.container
\t\t.block-header.is-light
\t\t\tspan.subtitle(data-gsap="fade-up") ${subtitle}
\t\t\th1.title-heading.title-lg(data-gsap="split-words") ${title}
\t\t\tp.desc(data-gsap="fade-up" data-gsap-delay="0.1") ${desc}
\t\t\t.hero-action(data-gsap="fade-up" data-gsap-delay="0.2")
\t\t\t\t+BtnOption({ text: "${ctaText}", option: "primary", icon: true })
`;
	const sass = `.section-${kebab}
\t@apply relative flex-y-center overflow-hidden
\t@apply setVw-min-h-[480/760] section-py-80
\t&::before
\t\tcontent: ""
\t\t@apply absolute-full pointer-events-none z-1
\t\t@apply bg-black/45
\t.hero-media
\t\t@apply absolute-full z-0
\t\tpadding-top: 0
\t\theight: 100%
\t.container
\t\t@apply relative z-2
\t.block-header
\t\t@apply mb-0 rem:max-w-[720px]
\t.hero-action
\t\t@apply mt-4
`;
	return { pug, sass };
}

function buildCardGrid(kebab, assetComment, images, ratio, subtitle, title, desc, cols, items) {
	const count = items.length > 0 ? items.length : 3;
	const lgCols = cols === 4 ? 'lg:grid-cols-4' : cols === 2 ? 'lg:grid-cols-2' : 'lg:grid-cols-3';
	const list = items.length > 0
		? items
		: Array.from({ length: count }, (_, idx) => ({
			title: `Tiêu đề hạng mục ${idx + 1}`,
			desc: 'Nội dung mô tả chi tiết cho hạng mục này.',
			img: images[idx] || images[0] || String(idx + 1),
		}));

	const itemsPug = list
		.map((it, idx) => {
			const iSrc = it.img && it.img !== String(idx + 1) ? `"${it.img}"` : imgArg(images, idx, String(idx + 1));
			return `\t\t\t\ta.item-${toShortItemName(kebab)}.group(href="#")
\t\t\t\t\t.sub-item-thumb.zoom-img(class="img-ratio ratio:pt-[${ratio}]")
\t\t\t\t\t\t+PugImg(${iSrc})
\t\t\t\t\t.sub-item-body
\t\t\t\t\t\th3.sub-item-title ${it.title || `Hạng mục ${idx + 1}`}
\t\t\t\t\t\tp.sub-item-desc ${it.desc || 'Nội dung mô tả chi tiết'}`;
		})
		.join('\n');

	const pug = `section.section-${kebab}(data-gsap-layout)
${assetComment}\t.container
\t\t.block-header
\t\t\tspan.subtitle(data-gsap="fade-up") ${subtitle}
\t\t\th2.title-heading(data-gsap="split-words") ${title}
\t\t\tp.desc(data-gsap="fade-up" data-gsap-delay="0.1") ${desc}
\t\t.block-content
\t\t\t.block-list(data-gsap-stagger="0.1")
${itemsPug}
`;
	const sass = `.section-${kebab}
\t@apply relative section-py-80 overflow-hidden
\t.block-content
\t\t@apply mt-base
\t.block-list
\t\t@apply grid grid-cols-1 gap-base
\t\t@apply md:grid-cols-2 ${lgCols}
\t.item-${toShortItemName(kebab)}
\t\t@apply relative flex-column gap-4
\t\t@apply transition-smooth
\t.sub-item-body
\t\t@apply flex-column gap-2 flex-1
\t.sub-item-title
\t\t@apply heading-4 font-semibold text-utility-900
\t\t@apply transition-smooth
\t\t.group:hover &, &:hover
\t\t\t@apply text-primary-1
\t.sub-item-desc
\t\t@apply body-2 text-utility-600 line-clamp-3
`;
	return { pug, sass };
}

function buildSplitContent(kebab, assetComment, images, ratio, subtitle, title, desc, ctaText) {
	const mediaImg = imgArg(images, 0, '1');
	const pug = `section.section-${kebab}(data-gsap-layout)
${assetComment}\t.container
\t\t.split-wrap
\t\t\t.split-media.zoom-img(class="img-ratio ratio:pt-[${ratio}]")
\t\t\t\t+PugImg(${mediaImg})
\t\t\t.split-body
\t\t\t\t.block-header
\t\t\t\t\tspan.subtitle(data-gsap="fade-up") ${subtitle}
\t\t\t\t\th2.title-heading(data-gsap="split-words") ${title}
\t\t\t\t.prose(data-gsap="fade-up" data-gsap-delay="0.1")
\t\t\t\t\tp ${desc}
\t\t\t\t.split-action(data-gsap="fade-up" data-gsap-delay="0.2")
\t\t\t\t\t+BtnOption({ text: "${ctaText}", option: "primary", icon: true })
`;
	const sass = `.section-${kebab}
\t@apply relative section-py-80 overflow-hidden
\t.split-wrap
\t\t@apply flex-column gap-base
\t.split-media
\t\t@apply w-full rounded-2
\t.split-body
\t\t@apply flex-1 flex-column gap-4
\t.block-header
\t\t@apply mb-0
\t.split-action
\t\t@apply mt-2
\t@screen xl
\t\t.split-wrap
\t\t\t@apply flex-row items-center gap-12
\t\t.split-media
\t\t\t@apply w-[calc(680/1440*100%)] shrink-0
`;
	return { pug, sass };
}

function buildSwiperSection(kebab, assetComment, images, ratio, subtitle, title, desc, items) {
	const count = items.length > 0 ? items.length : 4;
	const list = items.length > 0
		? items
		: Array.from({ length: count }, (_, idx) => ({
			title: `Hạng mục ${idx + 1}`,
			desc: 'Mô tả ngắn cho slide.',
			img: images[idx] || images[0] || String(idx + 1),
		}));

	const slidesPug = list
		.map((it, idx) => {
			const iSrc = it.img && it.img !== String(idx + 1) ? `"${it.img}"` : imgArg(images, idx, String(idx + 1));
			return `\t\t\t\t\t\t.swiper-slide
\t\t\t\t\t\t\ta.item-${toShortItemName(kebab)}.group(href="#")
\t\t\t\t\t\t\t\t.sub-item-thumb.zoom-img(class="img-ratio ratio:pt-[${ratio}]")
\t\t\t\t\t\t\t\t\t+PugImg(${iSrc})
\t\t\t\t\t\t\t\t.sub-item-body
\t\t\t\t\t\t\t\t\th3.sub-item-title ${it.title || `Hạng mục ${idx + 1}`}
\t\t\t\t\t\t\t\t\tp.sub-item-desc ${it.desc || 'Mô tả ngắn cho slide'}`;
		})
		.join('\n');

	const pug = `section.section-${kebab}(data-gsap-layout)
${assetComment}\t.container
\t\t.block-header
\t\t\tspan.subtitle(data-gsap="fade-up") ${subtitle}
\t\t\th2.title-heading(data-gsap="split-words") ${title}
\t\t\tp.desc(data-gsap="fade-up" data-gsap-delay="0.1") ${desc}
\t\t.block-content
\t\t\t.swiper-column-auto.swiper-loop(data-id-swiper="${kebab}")
\t\t\t\t.swiper
\t\t\t\t\t.swiper-wrapper
${slidesPug}
\t\t\t.swiper-nav
\t\t\t\t+BtnSwiper({ direction: "prev", variant: "outline", idSwiper: "${kebab}" })
\t\t\t\t+BtnSwiper({ direction: "next", variant: "outline", idSwiper: "${kebab}" })
`;
	const sass = `.section-${kebab}
\t@apply relative section-py-80 overflow-hidden
\t.block-content
\t\t@apply relative mt-base
\t.item-${toShortItemName(kebab)}
\t\t@apply flex-column gap-4 transition-smooth
\t.sub-item-body
\t\t@apply flex-column gap-2
\t.sub-item-title
\t\t@apply heading-5 font-semibold text-utility-900
\t\t@apply transition-smooth
\t\t.group:hover &, &:hover
\t\t\t@apply text-primary-1
\t.sub-item-desc
\t\t@apply body-3 text-utility-600 line-clamp-2
\t.swiper-nav
\t\t@apply static mt-base flex-center gap-3 w-full
\t@screen xl
\t\t.swiper-nav
\t\t\t@apply absolute-y-center left-0 right-0 justify-between
\t\t\t@apply mt-0 pointer-events-none z-10
\t\t\t.btn-swiper
\t\t\t\t@apply pointer-events-auto
`;
	return { pug, sass };
}

function buildTabs(kebab, assetComment, images, ratio, subtitle, title, desc, items) {
	const tabs = items.length > 0
		? items
		: [
			{ title: 'Tab 1', desc: 'Nội dung tab thứ nhất' },
			{ title: 'Tab 2', desc: 'Nội dung tab thứ hai' },
			{ title: 'Tab 3', desc: 'Nội dung tab thứ ba' },
		];

	const triggersPug = tabs
		.map((t, idx) => `\t\t\t\tli${idx === 0 ? '.active' : ''}(data-tab="tab-${idx + 1}")
\t\t\t\t\tbutton(type="button") ${t.title || `Tab ${idx + 1}`}`)
		.join('\n');

	const panelsPug = tabs
		.map((t, idx) => {
			const iSrc = imgArg(images, idx, String(idx + 1));
			return `\t\t\t\t.tab-panel${idx === 0 ? '.active' : ''}(id="tab-${idx + 1}")
\t\t\t\t\t.tab-panel-grid
\t\t\t\t\t\ta.item-${toShortItemName(kebab)}.group(href="#")
\t\t\t\t\t\t\t.sub-item-thumb.zoom-img(class="img-ratio ratio:pt-[${ratio}]")
\t\t\t\t\t\t\t\t+PugImg(${iSrc})
\t\t\t\t\t\t\t.sub-item-body
\t\t\t\t\t\t\t\th3.sub-item-title ${t.title || `Tab ${idx + 1}`}
\t\t\t\t\t\t\t\tp.sub-item-desc ${t.desc || 'Nội dung chi tiết'}`;
		})
		.join('\n');

	const pug = `section.section-${kebab}(data-gsap-layout)
${assetComment}\t.container
\t\t.block-header
\t\t\tspan.subtitle(data-gsap="fade-up") ${subtitle}
\t\t\th2.title-heading(data-gsap="split-words") ${title}
\t\t\tp.desc(data-gsap="fade-up" data-gsap-delay="0.1") ${desc}
\t\t.gsap-tabs-wrapper
\t\t\tul.tab-triggers.gsap-tabs-scroll
${triggersPug}
\t\t\t.tab-contents
${panelsPug}
`;
	const sass = `.section-${kebab}
\t@apply relative section-py-80 overflow-hidden
\t.gsap-tabs-wrapper
\t\t@apply mt-base
\t.tab-contents
\t\t@apply relative z-10 mt-base
\t.tab-panel-grid
\t\t@apply grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-base
\t.item-${toShortItemName(kebab)}
\t\t@apply flex-column gap-4 transition-smooth
\t.sub-item-body
\t\t@apply flex-column gap-2
\t.sub-item-title
\t\t@apply heading-5 font-semibold text-utility-900
\t\t@apply transition-smooth
\t\t.group:hover &, &:hover
\t\t\t@apply text-primary-1
\t.sub-item-desc
\t\t@apply body-3 text-utility-600
`;
	return { pug, sass };
}

function buildAccordion(kebab, assetComment, subtitle, title, desc, items) {
	const faqs = items.length > 0
		? items
		: [
			{ title: 'Câu hỏi thường gặp 1?', desc: 'Nội dung giải đáp chi tiết cho câu hỏi số 1.' },
			{ title: 'Câu hỏi thường gặp 2?', desc: 'Nội dung giải đáp chi tiết cho câu hỏi số 2.' },
			{ title: 'Câu hỏi thường gặp 3?', desc: 'Nội dung giải đáp chi tiết cho câu hỏi số 3.' },
		];

	const faqPug = faqs
		.map((f, idx) => `\t\t\t.item-toggle(data-toggle-layout class="${idx === 0 ? 'active' : ''}")
\t\t\t\tbutton.toggle-head(type="button")
\t\t\t\t\tspan.toggle-title ${f.title || `Câu hỏi ${idx + 1}`}
\t\t\t\t\t+MaterialIcon("expand_more")
\t\t\t\t.toggle-body
\t\t\t\t\t.prose
\t\t\t\t\t\tp ${f.desc || 'Nội dung trả lời'}`)
		.join('\n');

	const pug = `section.section-${kebab}(data-gsap-layout)
${assetComment}\t.container
\t\t.block-header
\t\t\tspan.subtitle(data-gsap="fade-up") ${subtitle}
\t\t\th2.title-heading(data-gsap="split-words") ${title}
\t\t\tp.desc(data-gsap="fade-up" data-gsap-delay="0.1") ${desc}
\t\t.wrap-item-toggle
${faqPug}
`;
	const sass = `.section-${kebab}
\t@apply relative section-py-80 overflow-hidden
\t.wrap-item-toggle
\t\t@apply mt-base flex-column
\t.item-toggle
\t\t@apply border-b border-utility-200 py-4
\t\t@apply transition-smooth
\t.toggle-head
\t\t@apply flex-between-center-row w-full text-left gap-4
\t\t@apply heading-5 font-semibold text-utility-900
\t\t@apply transition-snappy
\t.toggle-body
\t\t@apply pt-3
`;
	return { pug, sass };
}

module.exports = {
	VALID_PATTERNS,
	toKebabCase,
	toEven,
	normalizeRatio,
	parseCompactSpec,
	inferPattern,
	buildPatternFiles,
};
