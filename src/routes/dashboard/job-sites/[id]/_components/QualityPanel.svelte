<!--
	QualityPanel: the job's Quality tab answer. Is the mat in spec, and where is
	it not? Built from loads logged with the station the paver reached (each one
	gives a real spread rate for its stretch), checked against GDOT Table 12.
-->
<script lang="ts">
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import {
		formatStationFt,
		qualityHeadline,
		stretchesFrom,
		type StationedLoad,
		type Stretch
	} from '$lib/load-stations';

	let { jobSiteId }: { jobSiteId: string } = $props();

	let stretches = $state<Stretch[]>([]);
	let target = $state<number | null>(null);
	let loading = $state(true);
	let failed = $state(false);

	$effect(() => {
		const id = jobSiteId;
		loading = true;
		failed = false;
		void (async () => {
			try {
				const [loadsRes, cfgRes] = await Promise.all([
					fetch(`/api/job-sites/${id}/loads?limit=2000`, { credentials: 'include' }),
					fetch(`/api/job-sites/${id}/config`, { credentials: 'include' })
				]);
				if (!loadsRes.ok) throw new Error('loads');
				const loads = ((await loadsRes.json()) as { loads: StationedLoad[] }).loads ?? [];
				const cfg = cfgRes.ok
					? ((await cfgRes.json()) as { config?: { lane_width_ft?: number | null; target_spread_rate?: number | null } }).config
					: undefined;
				target = cfg?.target_spread_rate ?? null;
				stretches = stretchesFrom(loads, target, null, cfg?.lane_width_ft ?? null);
			} catch {
				failed = true;
			} finally {
				loading = false;
			}
		})();
	});

	const off = $derived(stretches.filter((s) => s.status !== 'good'));
	const avg = $derived(
		stretches.length ? stretches.reduce((sum, s) => sum + s.rateLbsSy, 0) / stretches.length : null
	);
	const dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
</script>

<Card padding="md">
	<div class="quality">
		{#if loading}
			<p class="muted">Checking spread rate…</p>
		{:else if failed}
			<p class="muted">Spread rate could not be loaded. Try again in a moment.</p>
		{:else}
			<h3 class="headline">{qualityHeadline(stretches)}</h3>
			{#if stretches.length}
				<p class="muted">
					Average {Math.round(avg ?? 0)} lbs/SY{#if target} against a {target} lbs/SY target{/if}, over
					{formatStationFt(stretches[0].startFt)} to {formatStationFt(stretches[stretches.length - 1].endFt)}.
				</p>
			{:else}
				<p class="muted">
					When a load is added with the station the paver reached, it gets a real spread rate for that
					stretch. Those stretches show here and on the map's Quality lens.
				</p>
			{/if}

			{#if off.length}
				<ul class="rows">
					{#each off as st (st.id)}
						<li data-status={st.status}>
							<span class="dot" aria-hidden="true"></span>
							<span class="where">Sta {formatStationFt(st.startFt)} to {formatStationFt(st.endFt)}</span>
							<span class="rate">{Math.round(st.rateLbsSy)} lbs/SY</span>
							<span class="label">{st.label} · {dayFmt.format(new Date(st.timestamp * 1000))}</span>
						</li>
					{/each}
				</ul>
			{/if}

			<div class="actions">
				<Button size="sm" href="/dashboard/map?lens=quality&job={jobSiteId}">See it on the map</Button>
				<Button size="sm" variant="ghost" href="/dashboard/job-sites/{jobSiteId}/log">Density and today's log</Button>
			</div>
		{/if}
	</div>
</Card>

<style>
	.quality {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3, 12px);
	}
	.headline {
		margin: 0;
		font-size: var(--fs-lg, 1.25rem);
		font-weight: var(--fw-semibold, 600);
	}
	.muted {
		margin: 0;
		color: var(--text-muted);
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-md, 10px);
	}
	.rows li {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 2px var(--sp-3, 12px);
		align-items: center;
		padding: var(--sp-3, 12px);
		border-top: 1px solid var(--border);
	}
	.rows li:first-child {
		border-top: 0;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--warn);
		grid-row: span 2;
	}
	li[data-status='bad'] .dot {
		background: var(--bad);
	}
	.where {
		font-weight: var(--fw-medium, 500);
	}
	.rate {
		font-variant-numeric: tabular-nums;
		font-weight: var(--fw-medium, 500);
	}
	.label {
		grid-column: 2 / 4;
		color: var(--text-muted);
		font-size: var(--fs-sm, 0.875rem);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2, 8px);
	}
</style>
