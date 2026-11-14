<script lang="ts">
	/**
	 * Field Today, for the screed operator and the crew. It answers two questions
	 * before anything else: what am I laying (rate, thickness, width), and how
	 * much is left today. Add load opens the shared sheet, which also takes the
	 * station the paver reached so each load gets a real spread rate.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import { toastStore } from '$lib/stores/toast.svelte';
	import { config, spreadSpecCheck } from '$lib/config';
	import { localIsoDate } from '$lib/schedule-dates';
	import ViewSwitcher from '$lib/components/ViewSwitcher.svelte';
	import AddLoadSheet from '$lib/components/AddLoadSheet.svelte';
	import { computeTodayAnswer, type TodayLoad } from '$lib/today-answer';
	import { formatStationFt } from '$lib/load-stations';

	interface JobSite {
		id: string;
		name: string;
		status: string;
	}

	interface LoadRow extends TodayLoad {
		id: string;
		ticket_number: string | null;
		station_start_ft?: number | null;
		station_end_ft?: number | null;
	}

	interface JobConfig {
		lane_width_ft?: number | null;
		target_spread_rate?: number | null;
		target_thickness_in?: number | null;
		mix_type?: string | null;
	}

	let sites = $state<JobSite[]>([]);
	let selectedSite = $state<JobSite | null>(null);
	let loadingData = $state(true);
	let loads = $state<LoadRow[]>([]);
	let jobConfig = $state<JobConfig | null>(null);
	let targetTons = $state<number | null>(null);
	let endTime = $state<string | null>(null);
	let loaded = $state(false);
	let addOpen = $state(false);
	let now = $state(new Date());

	onMount(() => {
		void (async () => {
			await authStore.fetch();
			const fieldRoles = ['laborer', 'operator', 'screed_man', 'foreman'];
			if (!authStore.loading && authStore.isAuthenticated && !fieldRoles.includes(authStore.org?.role || '')) {
				goto('/dashboard');
				return;
			}
			await fetchSites();
		})();
		const timer = setInterval(() => (now = new Date()), 60_000);
		return () => clearInterval(timer);
	});

	async function getJson<T>(url: string): Promise<T | null> {
		try {
			const res = await fetch(url, { credentials: 'include' });
			return res.ok ? ((await res.json()) as T) : null;
		} catch {
			return null;
		}
	}

	async function fetchSites() {
		try {
			const res = await fetch('/api/job-sites', { credentials: 'include' });
			if (!res.ok) throw new Error('Failed to fetch job sites');
			const data = (await res.json()) as { job_sites?: JobSite[]; sites?: JobSite[] } | JobSite[];
			const all = Array.isArray(data) ? data : data.job_sites || data.sites || [];
			sites = all.filter((s) => s.status !== 'archived' && s.status !== 'completed');
			if (sites.length === 1) await pick(sites[0]);
		} catch (err) {
			console.error('Error fetching sites:', err);
			toastStore.error('Could not load your jobs');
		} finally {
			loadingData = false;
		}
	}

	async function pick(site: JobSite) {
		selectedSite = site;
		loaded = false;
		await refresh();
	}

	async function refresh() {
		if (!selectedSite) return;
		const id = selectedSite.id;
		const today = localIsoDate();
		const [loadsBody, logsBody, configBody] = await Promise.all([
			getJson<{ loads: LoadRow[] }>(`/api/job-sites/${id}/loads?start_date=${today}&end_date=${today}`),
			getJson<{ logs: Array<{ log_date: string; target_tons: number | null; end_time: string | null }> }>(
				`/api/job-sites/${id}/logs?limit=1`
			),
			getJson<{ config: JobConfig | null }>(`/api/job-sites/${id}/config`)
		]);
		loads = loadsBody?.loads ?? [];
		const todayLog = logsBody?.logs?.find((l) => l.log_date === today) ?? null;
		targetTons = todayLog?.target_tons ?? null;
		endTime = todayLog?.end_time ?? null;
		jobConfig = configBody?.config ?? null;
		now = new Date();
		loaded = true;
	}

	const laneWidthFt = $derived(jobConfig?.lane_width_ft ?? null);
	const targetRate = $derived(jobConfig?.target_spread_rate ?? null);
	const answer = $derived(
		computeTodayAnswer({ loads, targetTons, laneWidthFt, targetRateLbsSy: targetRate, endTime, now })
	);
	const good = $derived(loads.filter((l) => !l.rejected));
	const recent = $derived([...good].sort((a, b) => b.timestamp - a.timestamp).slice(0, 4));
	const nextLoadNumber = $derived(good.length + 1);

	const layLine = $derived.by(() => {
		const parts: string[] = [];
		if (targetRate) parts.push(`${targetRate} lbs/SY`);
		if (jobConfig?.target_thickness_in) parts.push(`${jobConfig.target_thickness_in} in`);
		if (laneWidthFt) parts.push(`${laneWidthFt} ft wide`);
		return parts.join(' · ');
	});

	const fmt = (n: number | null, digits = 0) =>
		n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

	function tone(rate: number | null): string {
		return spreadSpecCheck(rate, targetRate, null)?.status ?? 'none';
	}
</script>

<svelte:head>
	<title>Today — {config.app.name}</title>
</svelte:head>

<div class="field">
	{#if loadingData}
		<p class="center muted">Loading…</p>
	{:else if selectedSite}
		<main class="body">
			<div class="job-row">
				<span class="job">{selectedSite.name}</span>
				{#if sites.length > 1}
					<button type="button" class="link" onclick={() => (selectedSite = null)}>Switch job</button>
				{/if}
			</div>

			<section class="card lay" aria-label="What to lay">
				<span class="label">Lay</span>
				<span class="lay-value">{layLine || 'No target set yet'}</span>
				{#if jobConfig?.mix_type}<span class="muted">{jobConfig.mix_type}</span>{/if}
				{#if !layLine}<span class="muted">The office or foreman sets width and rate on the job's Setup tab.</span>{/if}
			</section>

			<h1 class="headline headline--{answer.tone}">{loaded ? answer.headline : 'Loading today…'}</h1>

			<div class="stats">
				<div class="stat">
					<span class="label">Feet left</span>
					<span class="value">{answer.feetLeft != null ? fmt(answer.feetLeft) : '—'}</span>
				</div>
				<div class="stat">
					<span class="label">Tons placed</span>
					<span class="value">{fmt(answer.placedTons, 1)}</span>
				</div>
				<div class="stat">
					<span class="label">Loads</span>
					<span class="value">{answer.loadCount}</span>
				</div>
			</div>

			{#if answer.loadsLeft != null && answer.loadsLeft > 0 && answer.loadsLeft <= 5}
				<p class="call">About {answer.loadsLeft} load{answer.loadsLeft === 1 ? '' : 's'} left on the order. Tell the foreman.</p>
			{/if}

			<button type="button" class="add" onclick={() => (addOpen = true)}>Add load</button>

			{#if recent.length}
				<section class="card loads" aria-label="Last loads">
					<span class="label">Last loads</span>
					<ul>
						{#each recent as l (l.id)}
							<li>
								<span class="dot dot--{tone(l.spread_rate)}" aria-hidden="true"></span>
								<span class="tons">{fmt(l.tons, 1)} t</span>
								<span class="muted">
									{#if l.station_start_ft != null && l.station_end_ft != null}
										{formatStationFt(l.station_start_ft)} to {formatStationFt(l.station_end_ft)}
									{:else if l.ticket_number}
										Ticket {l.ticket_number}
									{/if}
								</span>
								<span class="rate">{l.spread_rate ? `${Math.round(l.spread_rate)} lbs/SY` : ''}</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</main>

		<ViewSwitcher currentView="field" />

		<AddLoadSheet
			bind:open={addOpen}
			jobSiteId={selectedSite.id}
			jobName={selectedSite.name}
			{nextLoadNumber}
			{laneWidthFt}
			targetRateLbsSy={targetRate}
			onsaved={refresh}
		/>
	{:else if sites.length === 0}
		<div class="center">
			<p>No job is assigned to your crew yet.</p>
			<p class="muted">An admin assigns a crew on the job, then it shows up here.</p>
		</div>
	{:else}
		<main class="body">
			<h1 class="headline">Which job are you on today?</h1>
			{#each sites as site (site.id)}
				<button type="button" class="card pick" onclick={() => pick(site)}>
					<span class="job">{site.name}</span>
					<span class="muted">{site.status}</span>
				</button>
			{/each}
		</main>
	{/if}
</div>

<style>
	.field {
		min-height: 100dvh;
		background: var(--bg);
		color: var(--text);
		display: flex;
		flex-direction: column;
	}
	.body {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: var(--sp-4, 16px);
		padding: var(--sp-4, 16px);
		max-width: 560px;
		width: 100%;
		margin: 0 auto;
		box-sizing: border-box;
	}
	.center {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--sp-3, 12px);
		padding: var(--sp-6, 24px);
		text-align: center;
	}
	.muted {
		color: var(--text-muted);
	}
	.job-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3, 12px);
	}
	.job {
		font-weight: var(--fw-medium, 500);
		font-size: var(--fs-lg, 1.125rem);
	}
	.link {
		background: none;
		border: 0;
		color: var(--text);
		text-decoration: underline;
		min-height: 48px;
		font: inherit;
		cursor: pointer;
	}
	.card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg, 14px);
		padding: var(--sp-4, 16px);
	}
	.label {
		font-size: var(--fs-sm, 0.875rem);
		color: var(--text-muted);
		font-weight: var(--fw-medium, 500);
	}
	.lay {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.lay-value {
		font-size: 1.75rem;
		font-weight: var(--fw-semibold, 600);
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.01em;
	}
	.headline {
		margin: 0;
		font-size: 1.75rem;
		line-height: 1.15;
		font-weight: var(--fw-semibold, 600);
		letter-spacing: -0.02em;
	}
	.headline--warn {
		color: var(--warn);
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--sp-2, 8px);
	}
	.stat {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-md, 10px);
		padding: var(--sp-3, 12px);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.value {
		font-size: 1.5rem;
		font-weight: var(--fw-semibold, 600);
		font-variant-numeric: tabular-nums;
	}
	.call {
		margin: 0;
		padding: var(--sp-3, 12px);
		border: 1px solid var(--warn);
		border-radius: var(--radius-md, 10px);
		color: var(--warn);
		font-weight: var(--fw-medium, 500);
	}
	.add {
		min-height: 64px;
		border-radius: var(--radius-lg, 14px);
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--accent-text);
		font: inherit;
		font-size: 1.25rem;
		font-weight: var(--fw-semibold, 600);
		cursor: pointer;
	}
	.loads ul {
		list-style: none;
		margin: var(--sp-2, 8px) 0 0;
		padding: 0;
	}
	.loads li {
		display: grid;
		grid-template-columns: auto auto 1fr auto;
		align-items: center;
		gap: var(--sp-3, 12px);
		min-height: 48px;
		border-top: 1px solid var(--border);
	}
	.loads li:first-child {
		border-top: 0;
	}
	.tons,
	.rate {
		font-variant-numeric: tabular-nums;
		font-weight: var(--fw-medium, 500);
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--border);
	}
	.dot--good {
		background: var(--good);
	}
	.dot--warn {
		background: var(--warn);
	}
	.dot--bad {
		background: var(--bad);
	}
	.pick {
		display: flex;
		justify-content: space-between;
		align-items: center;
		min-height: 64px;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
</style>
