<!--
	AddLoadSheet — the one Add load form, opened from Today, the map or a job.
	Ticket tons (required) and ticket number, plus a hint of how far the load
	should go at the job's width and rate. The station the paver reached is
	optional: with it the load gets a real spread rate for that stretch, which
	feeds the map's Quality lens and the job's Quality tab.
	Posts to /api/job-sites/:id/loads.
-->
<script lang="ts">
	import { toastStore } from '$lib/stores/toast.svelte';
	import NumberField from '$lib/components/NumberField.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { tonsPerFoot } from '$lib/today-answer';
	import { spreadSpecCheck } from '$lib/config';
	import {
		formatStationFt,
		nextStartFt,
		parseStationFt,
		placedRateLbsSy,
		type StationedLoad
	} from '$lib/load-stations';

	let {
		open = $bindable(false),
		jobSiteId,
		jobName,
		nextLoadNumber,
		laneWidthFt = null,
		targetRateLbsSy = null,
		onsaved
	}: {
		open?: boolean;
		jobSiteId: string;
		jobName: string;
		nextLoadNumber: number;
		laneWidthFt?: number | null;
		targetRateLbsSy?: number | null;
		onsaved?: () => void;
	} = $props();

	let tons = $state<number | null>(null);
	let ticketNumber = $state('');
	let startText = $state('');
	let endText = $state('');
	// Width, rate and course come from props when the caller has them, else from /config.
	let cfgWidth = $state<number | null>(null);
	let cfgRate = $state<number | null>(null);
	let cfgCourse = $state<string | null>(null);
	const width = $derived(laneWidthFt ?? cfgWidth);
	const rate = $derived(targetRateLbsSy ?? cfgRate);

	const startFt = $derived(parseStationFt(startText));
	const endFt = $derived(parseStationFt(endText));
	const placedRate = $derived(
		tons && startFt != null && endFt != null && endFt > startFt && width
			? placedRateLbsSy(tons, endFt - startFt, width)
			: null
	);
	const placedCheck = $derived(placedRate != null ? spreadSpecCheck(placedRate, rate, cfgCourse) : null);
	const estimateEnd = $derived(
		tons && tons > 0 && startFt != null && width && rate ? startFt + tons / tonsPerFoot(width, rate) : null
	);

	/** On open: start where the last stationed load ended, and fill job width and rate. */
	async function prime() {
		try {
			const today = new Date();
			const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
			const [loadsRes, cfgRes] = await Promise.all([
				fetch(`/api/job-sites/${jobSiteId}/loads?start_date=${ymd}&end_date=${ymd}&limit=500`, { credentials: 'include' }),
				fetch(`/api/job-sites/${jobSiteId}/config`, { credentials: 'include' })
			]);
			if (loadsRes.ok) {
				const { loads } = (await loadsRes.json()) as { loads: StationedLoad[] };
				const next = nextStartFt(loads ?? []);
				if (next != null && !startText) startText = formatStationFt(next);
			}
			if (cfgRes.ok) {
				const body = (await cfgRes.json()) as {
					config?: { lane_width_ft?: number | null; target_spread_rate?: number | null; course_type?: string | null };
				};
				cfgWidth = body.config?.lane_width_ft ?? null;
				cfgRate = body.config?.target_spread_rate ?? null;
				cfgCourse = body.config?.course_type ?? null;
			}
		} catch {
			// Stations stay optional; the form still saves tons.
		}
	}
	let saving = $state(false);
	let dialogEl = $state<HTMLDialogElement | null>(null);

	const reachFt = $derived(
		tons && tons > 0 && laneWidthFt && targetRateLbsSy
			? Math.round(tons / tonsPerFoot(laneWidthFt, targetRateLbsSy))
			: null
	);

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			dialogEl.showModal();
			void prime();
		}
		if (!open && dialogEl.open) dialogEl.close();
	});

	async function save() {
		if (tons == null || !(tons > 0)) {
			toastStore.error('Enter the tons on the ticket');
			return;
		}
		saving = true;
		try {
			const payload: {
				tons: number;
				timestamp: number;
				ticket_number?: string;
				station_start_ft?: number;
				station_end_ft?: number;
				spread_rate?: number;
			} = {
				tons,
				timestamp: Math.floor(Date.now() / 1000)
			};
			if (ticketNumber.trim()) payload.ticket_number = ticketNumber.trim();
			if (endText.trim()) {
				if (startFt == null || endFt == null || endFt <= startFt) {
					toastStore.error('The end station has to be past the start, like 33+10');
					saving = false;
					return;
				}
				payload.station_start_ft = startFt;
				payload.station_end_ft = endFt;
				if (placedRate != null) payload.spread_rate = Math.round(placedRate * 10) / 10;
			}
			const res = await fetch(`/api/job-sites/${jobSiteId}/loads`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				credentials: 'include',
				body: JSON.stringify(payload)
			});
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
				throw new Error(body.error || body.message || 'Could not save the load');
			}
			toastStore.success(`Load #${nextLoadNumber} saved: ${tons} t`);
			tons = null;
			ticketNumber = '';
			// The next load starts where this one ended.
			if (endFt != null && payload.station_end_ft != null) startText = formatStationFt(endFt);
			endText = '';
			open = false;
			onsaved?.();
		} catch (err) {
			toastStore.error(err instanceof Error ? err.message : 'Could not save the load');
		} finally {
			saving = false;
		}
	}
</script>

<dialog
	bind:this={dialogEl}
	class="sheet"
	aria-labelledby="add-load-title"
	onclose={() => (open = false)}
>
	<form
		method="dialog"
		class="sheet__body"
		onsubmit={(e) => {
			e.preventDefault();
			save();
		}}
	>
		<div class="sheet__head">
			<div>
				<h2 id="add-load-title">Add load #{nextLoadNumber}</h2>
				<p class="sheet__job">{jobName}</p>
			</div>
			<Button variant="ghost" type="button" onclick={() => (open = false)}>Cancel</Button>
		</div>
		<NumberField label="Tons on the ticket" unit="t" bind:value={tons} min={0} />
		<label class="ticket">
			<span>Ticket number (optional)</span>
			<input type="text" inputmode="numeric" autocomplete="off" bind:value={ticketNumber} />
		</label>
		{#if reachFt}
			<p class="sheet__hint">Should cover about {reachFt.toLocaleString()} ft at {rate} lbs/SY.</p>
		{/if}
		<fieldset class="stations">
			<legend>Where did it go down? (optional)</legend>
			<label class="ticket">
				<span>From station</span>
				<input type="text" inputmode="decimal" autocomplete="off" placeholder="12+00" bind:value={startText} />
			</label>
			<label class="ticket">
				<span>To station</span>
				<input
					type="text"
					inputmode="decimal"
					autocomplete="off"
					placeholder={estimateEnd != null ? `about ${formatStationFt(estimateEnd)}` : '14+00'}
					bind:value={endText}
				/>
			</label>
		</fieldset>
		{#if placedRate != null}
			<p class="sheet__rate" data-status={placedCheck?.status ?? 'good'}>
				Laid {Math.round(placedRate)} lbs/SY{#if placedCheck}. {placedCheck.label}{/if}
			</p>
		{:else}
			<p class="sheet__hint">Add the station the paver reached and this load gets a real spread rate on the Quality map.</p>
		{/if}
		<Button type="submit" block disabled={saving}>{saving ? 'Saving…' : 'Save load'}</Button>
	</form>
</dialog>

<style>
	.stations {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-3, 12px);
	}
	.stations legend {
		font-size: var(--fs-sm, 0.875rem);
		color: var(--text-muted);
		margin-bottom: var(--sp-2, 8px);
		padding: 0;
	}
	.sheet__rate {
		margin: 0;
		font-weight: var(--fw-medium, 500);
		color: var(--good);
	}
	.sheet__rate[data-status='warn'] {
		color: var(--warn);
	}
	.sheet__rate[data-status='bad'] {
		color: var(--bad);
	}
	.sheet {
		border: 1px solid var(--border);
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		padding: 0;
		width: min(100%, 520px);
		max-width: 100%;
		margin: auto auto 0;
		background: var(--surface);
		color: var(--text);
	}
	@media (min-width: 640px) {
		.sheet {
			margin: auto;
			border-radius: var(--radius-lg);
		}
	}
	.sheet::backdrop {
		background: rgba(20, 22, 25, 0.45);
	}
	.sheet__body {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
		padding: var(--sp-5) var(--sp-4) calc(var(--sp-5) + env(safe-area-inset-bottom));
	}
	.sheet__head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--sp-3);
	}
	.sheet__head h2 {
		margin: 0;
		font-size: var(--fs-xl);
		font-weight: var(--fw-semibold);
	}
	.sheet__job {
		margin: 2px 0 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.ticket {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
		color: var(--text-muted);
	}
	.ticket input {
		min-height: 48px;
		padding: 0 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--fs-md);
	}
	.sheet__hint {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
</style>
