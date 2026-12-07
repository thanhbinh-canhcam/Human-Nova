/**
 * Checkout VN — Translate administrative prefixes in Select2/selectWoo (display only).
 * Values submitted to server remain Vietnamese.
 *
 * Chỉ monkey-patch select2/selectWoo (templateResult / templateSelection).
 * Không patch DOM, không listen updated_checkout — tránh loop update_order_review.
 *
 * Extend: CanhcamVNAddressTranslate.addPrefix('Thôn', 'Hamlet');
 */
(function ($, window) {
	'use strict';

	var ADMIN_PREFIX_MAP = [
		{ vi: 'Thị trấn', en: 'Town' },
		{ vi: 'Thành phố', en: 'City' },
		{ vi: 'Phường', en: 'Ward' },
		{ vi: 'Quận', en: 'District' },
		{ vi: 'Huyện', en: 'District' },
		{ vi: 'Xã', en: 'Commune' },
		{ vi: 'Tỉnh', en: 'Province' },
	];

	ADMIN_PREFIX_MAP.sort(function (a, b) {
		return b.vi.length - a.vi.length;
	});

	var CHECKOUT_SELECTORS =
		'#billing_state, #shipping_state, #calc_shipping_state, ' +
		'#billing_city, #shipping_city, #calc_shipping_city';

	var PLACEHOLDER_PATTERNS = [/^chọn\s/i, /^select\s/i, /^please\s/i];

	var manualOverride = null;

	function normalizeLangCode(lang) {
		if (!lang) return '';
		return String(lang).toLowerCase().split('-')[0];
	}

	function getPageLang() {
		var cfg =
			typeof canhcamCheckoutVNTranslate !== 'undefined'
				? canhcamCheckoutVNTranslate
				: null;

		if (cfg && cfg.lang) {
			return normalizeLangCode(cfg.lang);
		}

		var htmlLang = document.documentElement.getAttribute('lang') || '';
		if (htmlLang) {
			return normalizeLangCode(htmlLang);
		}

		var path = window.location.pathname || '';
		if (/\/vi(?:\/|$)/i.test(path)) {
			return 'vi';
		}

		return 'en';
	}

	function isTranslateEnabled() {
		if (manualOverride !== null) {
			return manualOverride;
		}

		if (
			typeof canhcamCheckoutVNTranslate !== 'undefined' &&
			canhcamCheckoutVNTranslate.enabled === false
		) {
			return false;
		}

		return getPageLang() === 'en';
	}

	function removeVietnameseDiacritics(str) {
		if (!str) return '';
		return String(str)
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '')
			.replace(/đ/g, 'd')
			.replace(/Đ/g, 'D')
			.replace(/\s+/g, ' ')
			.trim();
	}

	function isPlaceholder(text) {
		if (!text) return true;
		var t = String(text).trim();
		if (!t) return true;
		for (var i = 0; i < PLACEHOLDER_PATTERNS.length; i++) {
			if (PLACEHOLDER_PATTERNS[i].test(t)) return true;
		}
		return false;
	}

	function translateAdminText(text) {
		if (!isTranslateEnabled() || !text || typeof text !== 'string') return text;
		var trimmed = text.trim();
		if (isPlaceholder(trimmed)) return trimmed;

		for (var i = 0; i < ADMIN_PREFIX_MAP.length; i++) {
			var item = ADMIN_PREFIX_MAP[i];
			if (trimmed.indexOf(item.vi) === 0) {
				var rest = trimmed.slice(item.vi.length).trim();
				var restEn = removeVietnameseDiacritics(rest);
				return restEn ? item.en + ' ' + restEn : item.en;
			}
		}

		return removeVietnameseDiacritics(trimmed);
	}

	function isTargetSelect($el) {
		return $el && $el.length && $el.is(CHECKOUT_SELECTORS);
	}

	function enhanceSelectOptions(options, $el) {
		options = options || {};
		if (!isTargetSelect($el)) return options;

		var userTemplateResult = options.templateResult;
		var userTemplateSelection = options.templateSelection;

		options.templateResult = function (data) {
			if (!data || !data.id) {
				return userTemplateResult ? userTemplateResult(data) : data.text;
			}
			var translated = translateAdminText(data.text);
			var patched = $.extend({}, data, { text: translated });
			return userTemplateResult ? userTemplateResult(patched) : translated;
		};

		options.templateSelection = function (data) {
			if (!data || !data.id) {
				return userTemplateSelection ? userTemplateSelection(data) : data.text;
			}
			var translated = translateAdminText(data.text);
			var patched = $.extend({}, data, { text: translated });
			return userTemplateSelection ? userTemplateSelection(patched) : translated;
		};

		return options;
	}

	function wrapSelectPlugin(pluginName) {
		if (!$.fn[pluginName] || $.fn[pluginName]._canhcamVnTranslatePatched) return;

		var original = $.fn[pluginName];

		$.fn[pluginName] = function (first) {
			if (arguments.length > 0 && typeof first === 'string') {
				return original.apply(this, arguments);
			}

			var options = first === undefined || first === null ? {} : first;
			if (typeof options === 'object') {
				return original.call(this, enhanceSelectOptions(options, this));
			}

			return original.apply(this, arguments);
		};

		$.fn[pluginName]._canhcamVnTranslatePatched = true;
	}

	var CanhcamVNAddressTranslate = {
		map: ADMIN_PREFIX_MAP,
		getLang: getPageLang,
		isEnabled: isTranslateEnabled,
		setEnabled: function (enabled) {
			manualOverride = !!enabled;
		},
		addPrefix: function (vi, en) {
			if (!vi || !en) return;
			ADMIN_PREFIX_MAP.push({ vi: String(vi).trim(), en: String(en).trim() });
			ADMIN_PREFIX_MAP.sort(function (a, b) {
				return b.vi.length - a.vi.length;
			});
		},
		translate: translateAdminText,
	};

	window.CanhcamVNAddressTranslate = CanhcamVNAddressTranslate;

	wrapSelectPlugin('select2');
	wrapSelectPlugin('selectWoo');
})(jQuery, window);
