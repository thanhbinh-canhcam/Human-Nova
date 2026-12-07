export default function wrapHtml() {
	$('.prose iframe').each(function () {
		if (!$(this).parent('.wrap-iframe').length) {
			$(this).wrap("<div class='wrap-iframe'></div>");
		}
	});
	$('.prose table').each(function () {
		if (!$(this).parent('.table-responsive').length) {
			$(this).wrap("<div class='table-responsive'></div>");
		}
	});
	$('.prose figure').removeAttr('style');
	$('.prose figure img').removeAttr('style');
}
