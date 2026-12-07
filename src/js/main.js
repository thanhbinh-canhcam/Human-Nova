import {
	setBackgroundElement,
	menuSpy,
	stickElementToEdge,
	clickScrollToDiv,
	syncTabsletHoverContent,
	disabledInpClass,
	ToggleItem,
	buttonToTop,
	setOffsetToParent,
	setHeightEl,
	setWidthEl,
	countUpInit,
	calcHoverHeight,
	alignMathGrid,
} from './helper';
import { header } from './header';
import { initPopup, initDropFilter, initSidebar } from './component-ui';
import { form, toast, lazyload, wrapHtml, homeNetwork, homeServices, homeWhyChoose, homeTeam } from './modules';

/* Khởi tạo các thư viện, plugin từ file tổng hợp */
import pluginsInit from './plugins-init';
// Chặn nháy frame đầu của animation trước khi các thư viện init xong
document.documentElement.classList.add('js-init-loading');

/*==================== Khởi tạo Plugins (Bên ngoài DOMContentLoaded) ====================*/
// Lazyload (lozad) & Fancybox
pluginsInit.initLazyLoadAndFancybox();

$(document).ready(function () {
	/*==================== Khởi tạo Third-party & Slider ====================*/
	pluginsInit.initExternalPlugins();

	/*==================== Khởi tạo Core UI (Component) ====================*/
	wrapHtml();
	buttonToTop();
	calcHoverHeight();
	setOffsetToParent();
	ToggleItem();
	initPopup();
	initDropFilter();
	initSidebar();
	setHeightEl();
	setWidthEl();
	setBackgroundElement();
	stickElementToEdge();
	menuSpy();
	alignMathGrid();
	header.init();
	disabledInpClass();
	syncTabsletHoverContent();
	countUpInit();
	homeNetwork.init();
	homeServices.init();
	homeWhyChoose.init();
	homeTeam.init();
	form.init();
	toast.init();
	lazyload.init();
	window.toast = toast;
	clickScrollToDiv('.item-scroll', () => {
		return document.querySelector('header')?.offsetHeight || 0;
	});
});

// console.log('Đã kết nối đc FTP');
