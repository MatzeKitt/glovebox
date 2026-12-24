export type OverviewPeriod = 'month' | 'year';

const KEY = 'glovebox.overview';

class OverviewState {
	/** What the costs and the distance on the overview cover. */
	period = $state<OverviewPeriod>(localStorage.getItem(KEY) === 'year' ? 'year' : 'month');

	set(period: OverviewPeriod) {
		this.period = period;
		if (period === 'month') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, period);
	}
}

export const overview = new OverviewState();
