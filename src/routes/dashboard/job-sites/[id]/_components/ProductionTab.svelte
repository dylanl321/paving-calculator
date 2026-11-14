<!--
	ProductionTab — the "Production" surface. Composes the existing DailyLogTab
	(per-day production history + progress) and CalculationsTab as sections, plus
	a quality-control pointer to the daily-log workspace where live spread-rate /
	nuclear-density QC is recorded. Reuses the underlying tab components as-is.

	Note on QC: the daily quality-control tooling (compliance gauge, nuclear gauge,
	spread-rate checks) lives inside the daily-log workspace, so Production links
	there rather than duplicating it. Imported-spec verification lives under
	Records.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import type { Calculation } from '../+page';
	import SectionHeader from '$lib/components/ui/SectionHeader.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import DailyLogTab from './DailyLogTab.svelte';
	import CalculationsTab from './CalculationsTab.svelte';
	import ProjectCalculatorPanel from './ProjectCalculatorPanel.svelte';
	import QualityPanel from './QualityPanel.svelte';

	let {
		jobSiteId,
		calculations,
		openCalculators = false,
		onCalculatorsOpened,
		section = 'progress'
	}: {
		/** Which job tab is showing: Progress (log, calculators) or Quality. */
		section?: 'progress' | 'quality';
		jobSiteId: string;
		calculations: Calculation[];
		/** One-shot from the project header. Parent clears it via onCalculatorsOpened. */
		openCalculators?: boolean;
		onCalculatorsOpened?: () => void;
	} = $props();

	let showCalculator = $state(false);
	let calculatorSection = $state<HTMLElement | null>(null);

	$effect(() => {
		if (!openCalculators) return;
		showCalculator = true;
		// Clear the one-shot after this flush so a later visit to the tab does
		// not reopen the panel, and so this effect does not write parent state
		// while it is still running.
		queueMicrotask(() => onCalculatorsOpened?.());
		void tick().then(() => {
			calculatorSection?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
		});
	});
</script>

<div class="production-tab">
{#if section === 'quality'}
	<section class="production-tab__group">
		<SectionHeader
			title="Quality"
			subtitle="Spread rate by station, checked against GDOT Table 12."
			as="h3"
		/>
		<QualityPanel {jobSiteId} />
	</section>

{:else}
	<section class="production-tab__group">
		<SectionHeader
			title="Daily log and progress"
			subtitle="Per-day production history, tonnage and station progress."
			as="h3"
		>
			{#snippet actions()}
				<Button variant="ghost" size="sm" href="/dashboard/job-sites/{jobSiteId}/log">
					Today's Log
				</Button>
			{/snippet}
		</SectionHeader>
		<DailyLogTab {jobSiteId} />
	</section>

	<section class="production-tab__group" id="project-calculators" bind:this={calculatorSection}>
		<SectionHeader
			title="Calculators"
			subtitle="Run project calculators pre-filled from this job."
			as="h3"
		>
			{#snippet actions()}
				<Button size="sm" variant={showCalculator ? 'ghost' : 'primary'} onclick={() => (showCalculator = !showCalculator)}>
					{showCalculator ? 'Hide calculators' : 'Open calculators'}
				</Button>
			{/snippet}
		</SectionHeader>
		{#if showCalculator}
			<ProjectCalculatorPanel />
		{/if}
	</section>

	<section class="production-tab__group">
		<SectionHeader
			title="Saved calculations"
			subtitle="Saved field calculations for this project."
			as="h3"
		/>
		<CalculationsTab {calculations} onNewCalculation={() => (showCalculator = true)} />
	</section>
{/if}
</div>

<style>
	.production-tab {
		display: flex;
		flex-direction: column;
		gap: var(--sp-8, 40px);
	}

	.production-tab__group {
		min-width: 0;
	}

</style>
