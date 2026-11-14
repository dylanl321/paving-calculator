import { describe, it, expect } from 'vitest';
import {
	parseStationFt,
	formatStationFt,
	placedRateLbsSy,
	nextStartFt,
	stretchesFrom,
	qualityHeadline
} from '$lib/load-stations';

describe('load stations', () => {
	it('parses station text and plain feet', () => {
		expect(parseStationFt('33+10')).toBe(3310);
		expect(parseStationFt(' 3310 ')).toBe(3310);
		expect(parseStationFt('33+05.5')).toBe(3305.5);
		expect(parseStationFt('33+150')).toBeNull();
		expect(parseStationFt('abc')).toBeNull();
		expect(parseStationFt('')).toBeNull();
		expect(formatStationFt(3310)).toBe('33+10');
		expect(formatStationFt(5)).toBe('0+05');
	});

	it('computes placed rate: 22 t over 200 ft at 12 ft is 165 lbs/SY', () => {
		expect(placedRateLbsSy(22, 200, 12)).toBeCloseTo(165, 5);
		expect(placedRateLbsSy(22, 0, 12)).toBeNull();
	});

	it('starts the next load where the furthest one ended, skipping rejected', () => {
		expect(nextStartFt([])).toBeNull();
		expect(
			nextStartFt([
				{ id: 'a', tons: 20, timestamp: 1, station_start_ft: 0, station_end_ft: 200 },
				{ id: 'b', tons: 20, timestamp: 2, station_start_ft: 200, station_end_ft: 410, rejected: 1 },
				{ id: 'c', tons: 20, timestamp: 3, station_start_ft: 200, station_end_ft: 390 }
			])
		).toBe(390);
	});

	it('marks stretches by spec and names the first one off', () => {
		const s = stretchesFrom(
			[
				{ id: 'a', tons: 22, timestamp: 1, station_start_ft: 0, station_end_ft: 200 },
				{ id: 'b', tons: 26, timestamp: 2, station_start_ft: 200, station_end_ft: 400 },
				{ id: 'c', tons: 20, timestamp: 3 }
			],
			165,
			'wearing',
			12
		);
		expect(s).toHaveLength(2);
		expect(s[0].status).toBe('good');
		expect(s[1].status).not.toBe('good');
		expect(qualityHeadline(s)).toBe('1 of 2 out of tolerance, first at Sta 2+00');
		expect(qualityHeadline([])).toBe('No loads with a station yet');
		expect(qualityHeadline([s[0]])).toBe('The measured load is in tolerance');
	});
});
