<script lang="ts">
	/**
	 * QualityLayer: paints each stationed load's stretch of the focused job's road
	 * line green, amber or red by spread-rate tolerance (GDOT Table 12). Stretches
	 * are measured in feet from the start of the saved route, the same basis the
	 * GPS station service uses. Draws nothing when the job has no line.
	 */
	import { MapPolyline } from '$lib/components/map-v2';
	import { sliceRouteByStations } from '$lib/services/mapUtils';
	import { STRETCH_COLORS, type Stretch } from '$lib/load-stations';

	let {
		siteId,
		line,
		stretches
	}: {
		siteId: string;
		/** The job's road line as {lat,lng} points, start first. */
		line: { lat: number; lng: number }[];
		stretches: Stretch[];
	} = $props();

	const painted = $derived.by(() => {
		if (line.length < 2) return [];
		const out: { id: string; coords: [number, number][]; color: string }[] = [];
		for (const s of stretches) {
			const slice = sliceRouteByStations(line, s.startFt / 100, s.endFt / 100);
			if (!slice) continue;
			out.push({
				id: `quality-${siteId}-${s.id}`,
				coords: slice.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]),
				color: STRETCH_COLORS[s.status]
			});
		}
		return out;
	});
</script>

{#each painted as p (p.id)}
	<MapPolyline id={p.id} coordinates={p.coords} color={p.color} width={9} opacity={0.95} />
{/each}
