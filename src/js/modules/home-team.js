const homeTeam = {
	init() {
		const listEl = document.querySelector('.team-list');
		if (!listEl) return;

		const rows = Array.from(listEl.querySelectorAll('[data-team-row]'));
		if (!rows.length) return;

		const activateRow = (target) => {
			rows.forEach((row) => row.classList.remove('is-active'));
			target.classList.add('is-active');
		};

		rows.forEach((row) => {
			row.addEventListener('mouseenter', () => activateRow(row));
			row.addEventListener('focusin', () => activateRow(row));
			row.addEventListener('click', () => activateRow(row));
		});
	},
};

export default homeTeam;
