---
name: gsap-patterns
description: Professional GSAP animation patterns, the native initGsapTabs system, and CONFIG object architecture for the Suocer-Pug codebase.
---

# GSAP Animation Patterns & Architecture

## 1. Core Rules & Responsive (`gsap.matchMedia` / `getVw`)

- **Compositor Only**: Animate `x`, `y`, `scale`, `autoAlpha` (`force3D: true` / `will-change: transform`); never animate `top/left/width/height/margin`.
- **Responsive**: Use `gsap.matchMedia()` (`(min-width: 1024px)` vs `(max-width: 1023px)`), `gsap.quickTo()` for mouse followers, and `import { getVw } from '../animations'` (`getVw(minPx, maxPx)`) for `768 -> 1920` dynamic JS offsets.
- **Declarative GSAP (`gsap-init.js` & `animations.js`)**: Add `data-gsap-layout` on container, `data-gsap="split-chars"` / `split-words` on headings, `data-gsap="fade-up"` (`data-gsap-delay="0.1"`) on text/buttons, `data-gsap-stagger="0.1"` on card grids. **NEVER** attach entrance GSAP to images/media (`+PugImg`) or write ad-hoc `gsap.to()`.

## 2. Mandatory GSAP Tabs (`initGsapTabs` in `src/js/LibrayJS/gsap-init.js`)

> 🔴 **MANDATORY**: Only use the 2 standard structures from `Header.pug:L7-L34`. Never use jQuery SmartTab or custom wrappers. Put shared tab/filter CSS in `src/components/tailwind/styles-components.sass` (`L56-L82`), never local `.{section}-tab-btn`. Options: `data-gsap-tabs-options="{'effect': 'fade-up', 'event': 'hover', 'mobileEvent': 'click', 'triggerScale': 1}"` (`effect`: `'fade' | 'fade-up' | 'fade-left' | 'scale'`, `scrollToTop: true`).

### Structure 1: Horizontal Scroll Tabs (`gsap-tabs-scroll`)
```pug
.gsap-tabs-wrapper(data-gsap-tabs-options="{'effect': 'fade-up', 'event': 'hover', 'mobileEvent': 'click', 'triggerScale': 1}")
	ul.tab-triggers
		li(data-tab-trigger="0").active
			a.nav-link(href="javascript:void(0)") Tab 1
		li(data-tab-trigger="1")
			a.nav-link(href="javascript:void(0)") Tab 2
	.tab-contents.relative
		.tab-pane(data-tab-content="0").w-full
			p Nội dung Tab 1
		.tab-pane(data-tab-content="1").w-full
			p Nội dung Tab 2
```

### Structure 2: Mobile Dropdown Filter Tabs (`gsap-tabs-filter`)
```pug
.gsap-tabs-wrapper(data-gsap-tabs-options="{'effect': 'fade-up', 'event': 'hover', 'mobileEvent': 'click', 'triggerScale': 1}")
	.filter-dropdown.gsap-tabs-filter
		.filter-toggle
			span.selected-text Tab 1
			i.fa-regular.fa-chevron-down
		ul.tab-triggers.filter-menu
			li(data-tab-trigger="0").active
				a.nav-link(href="javascript:void(0)"): span Tab 1
			li(data-tab-trigger="1")
				a.nav-link(href="javascript:void(0)"): span Tab 2
	.tab-contents.relative
		.tab-pane(data-tab-content="0").w-full
			p Nội dung Tab 1
		.tab-pane(data-tab-content="1").w-full
			p Nội dung Tab 2
```

## 3. Complex Animations: Centralized `CONFIG` Pattern

Never scatter magic numbers in tweens. Put all geometry (1920 base) and timing in a top-level `CONFIG` object:
```javascript
const CONFIG = { radiusX: 620, radiusY: 180, scaleIdle: 0.72, moveDur: 0.9, ease: 'power3.inOut' };
function animateSlot(el, angle) {
	return gsap.to(el, {
		x: Math.cos(angle) * CONFIG.radiusX,
		y: Math.sin(angle) * CONFIG.radiusY,
		scale: CONFIG.scaleIdle,
		duration: CONFIG.moveDur,
		ease: CONFIG.ease,
	});
}
```

## 4. Image Parallax Presets (`src/js/animations.js`)

| Pug Attribute / Class | Effect |
| :--- | :--- |
| `.sub-item-thumb.img-parallax(class="img-ratio ratio:pt-[H_W]")` | Default GPU parallax, `scale(1.125)` |
| `data-gsap="img-parallax-deep"` | Deeper scroll travel, `scale(1.25)` |
| `data-gsap="img-parallax-box"` | Container shift without inner image scale |
| `data-gsap="img-parallax-full"` | Cinema container + inner GPU image shift |
| `data-gsap-options='{"scale": 1.2, "move": 20}'` | Optional override for custom tuning |
