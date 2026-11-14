// Where loads went down and what rate they laid. A load logged with the
// station the paver reached gives a real spread rate for that stretch:
// lbs/SY = tons × 2000 ÷ (feet × width ÷ 9). Pure so the sheet, the map's
// Quality lens and the job page's Quality tab share one rule.

import { spreadSpecCheck } from '$lib/config';

export type StretchStatus = 'good' | 'warn' | 'bad';

export interface StationedLoad {
	id: string;
	tons: number;
	timestamp: number;
	rejected?: number | null;
	station_start_ft?: number | null;
	station_end_ft?: number | null;
	spread_rate?: number | null;
}

export interface Stretch {
	id: string;
	startFt: number;
	endFt: number;
	rateLbsSy: number;
	status: StretchStatus;
	label: string;
	timestamp: number;
}

/** "33+10", "3310", "33+10.5" → feet. Blank or junk → null. */
export function parseStationFt(input: string | null | undefined): number | null {
	if (input == null) return null;
	const s = input.trim().replace(/\s+/g, '');
	if (!s) return null;
	const plus = /^(\d+)\+(\d{1,2}(?:\.\d+)?)$/.exec(s);
	if (plus) {
		const minor = Number(plus[2]);
		if (minor >= 100) return null;
		return Number(plus[1]) * 100 + minor;
	}
	if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
	return null;
}

/** 3310 → "33+10". */
export function formatStationFt(ft: number): string {
	const total = Math.round(ft);
	const major = Math.floor(total / 100);
	const minor = total % 100;
	return `${major}+${String(minor).padStart(2, '0')}`;
}

/** Placed rate for a load over a stretch of road. */
export function placedRateLbsSy(tons: number, feet: number, widthFt: number): number | null {
	if (!(tons > 0) || !(feet > 0) || !(widthFt > 0)) return null;
	return (tons * 2000) / ((feet * widthFt) / 9);
}

/** Where the next load starts: the furthest stationed end so far, else null. */
export function nextStartFt(loads: StationedLoad[]): number | null {
	let best: number | null = null;
	for (const l of loads) {
		if (l.rejected) continue;
		if (typeof l.station_end_ft === 'number' && (best == null || l.station_end_ft > best)) best = l.station_end_ft;
	}
	return best;
}

/** Stationed loads as stretches with a spec status, in road order. */
export function stretchesFrom(
	loads: StationedLoad[],
	targetLbsSy: number | null,
	courseId: string | null | undefined,
	widthFt: number | null
): Stretch[] {
	const out: Stretch[] = [];
	for (const l of loads) {
		if (l.rejected) continue;
		const a = l.station_start_ft;
		const b = l.station_end_ft;
		if (typeof a !== 'number' || typeof b !== 'number' || !(b > a)) continue;
		const rate = l.spread_rate ?? (widthFt ? placedRateLbsSy(l.tons, b - a, widthFt) : null);
		if (rate == null) continue;
		const check = spreadSpecCheck(rate, targetLbsSy, courseId);
		out.push({
			id: l.id,
			startFt: a,
			endFt: b,
			rateLbsSy: rate,
			status: (check?.status as StretchStatus | undefined) ?? 'good',
			label: check?.label ?? 'No target set',
			timestamp: l.timestamp
		});
	}
	return out.sort((x, y) => x.startFt - y.startFt);
}

/** One-line answer: is the mat in spec, and where is it not. */
export function qualityHeadline(stretches: Stretch[]): string {
	if (stretches.length === 0) return 'No loads with a station yet';
	const off = stretches.filter((s) => s.status !== 'good');
	if (off.length === 0)
		return stretches.length === 1 ? 'The measured load is in tolerance' : `All ${stretches.length} measured loads in tolerance`;
	const worst = off.find((s) => s.status === 'bad') ?? off[0];
	return `${off.length} of ${stretches.length} out of tolerance, first at Sta ${formatStationFt(worst.startFt)}`;
}

export const STRETCH_COLORS: Record<StretchStatus, string> = {
	good: '#2f855a',
	warn: '#d69e2e',
	bad: '#c53030'
};
