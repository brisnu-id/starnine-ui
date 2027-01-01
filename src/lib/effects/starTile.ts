const PHI = (1 + Math.sqrt(5)) / 2;
const COS18 = Math.cos(Math.PI / 10);
const SIN18 = Math.sin(Math.PI / 10);
const TAN18 = SIN18 / COS18;
export const COS36 = Math.cos(Math.PI / 5);
export const SIN36 = Math.sin(Math.PI / 5);
// BRISNU star lattice, normalized to the distance between ten-point stars.
const STAR_R5 = 1 / (2 * COS18);
const STAR_R5_OUT = STAR_R5 * SIN18;
const STAR_R5_IN = STAR_R5_OUT / (PHI * PHI);
const STAR_R_OUTER = STAR_R5 - STAR_R5_OUT;
const STAR_R_TIP = STAR_R_OUTER / (2 * COS18);
const STAR_R_VAL = STAR_R_TIP / PHI;
const BOWTIE_TIP = SIN36 - STAR_R_OUTER;
const BOWTIE_DX5 = STAR_R5 * SIN36 - STAR_R5_OUT * COS18;
const BOWTIE_DY5 = SIN36 - STAR_R5 * COS36 - STAR_R5_OUT * SIN18;
const BOWTIE_MX = BOWTIE_TIP * TAN18;

const STAR10_SEGMENTS: [number, number, number, number][] = [];
export const STAR10_POLY: [number, number][] = [];
for (let k = 0; k < 10; k++) {
	const aTip = (k * Math.PI) / 5;
	const aVal0 = ((k * 2 - 1) * Math.PI) / 10;
	const aVal1 = ((k * 2 + 1) * Math.PI) / 10;
	STAR10_POLY.push([STAR_R_TIP * Math.cos(aTip), STAR_R_TIP * Math.sin(aTip)]);
	STAR10_POLY.push([STAR_R_VAL * Math.cos(aVal1), STAR_R_VAL * Math.sin(aVal1)]);
	STAR10_SEGMENTS.push(
		[
			STAR_R_VAL * Math.cos(aVal0),
			STAR_R_VAL * Math.sin(aVal0),
			STAR_R_OUTER * Math.cos(aVal1),
			STAR_R_OUTER * Math.sin(aVal1)
		],
		[
			STAR_R_VAL * Math.cos(aVal1),
			STAR_R_VAL * Math.sin(aVal1),
			STAR_R_OUTER * Math.cos(aVal0),
			STAR_R_OUTER * Math.sin(aVal0)
		]
	);
}

// Each cell owns the four five-point stars on its right to avoid drawing shared edges twice.
const STAR5_OWNED: [number, number][][] = (
	[
		[18, 198],
		[54, 234],
		[306, 126],
		[342, 162]
	] as const
).map(([angDeg, baseDeg]) => {
	const ang = (angDeg * Math.PI) / 180;
	const ox = STAR_R5 * Math.cos(ang);
	const oy = STAR_R5 * Math.sin(ang);
	const pts: [number, number][] = [];
	for (let m = 0; m < 10; m++) {
		const a = ((baseDeg + m * 36) * Math.PI) / 180;
		const r = m % 2 === 0 ? STAR_R5_OUT : STAR_R5_IN;
		pts.push([ox + r * Math.cos(a), oy + r * Math.sin(a)]);
	}
	return pts;
});

export const traceStarTile = (
	ctx: CanvasRenderingContext2D,
	size: number,
	x: number,
	y: number
) => {
	for (let k = 0; k < STAR10_SEGMENTS.length; k++) {
		const [x1, y1, x2, y2] = STAR10_SEGMENTS[k];
		ctx.moveTo(x + x1 * size, y + y1 * size);
		ctx.lineTo(x + x2 * size, y + y2 * size);
	}
	for (let s = 0; s < STAR5_OWNED.length; s++) {
		const pts = STAR5_OWNED[s];
		ctx.moveTo(x + pts[0][0] * size, y + pts[0][1] * size);
		for (let m = 1; m < pts.length; m++) {
			ctx.lineTo(x + pts[m][0] * size, y + pts[m][1] * size);
		}
		ctx.closePath();
	}
	const by = y + SIN36 * size;
	const dx5 = BOWTIE_DX5 * size;
	const dy5 = BOWTIE_DY5 * size;
	const dyTip = BOWTIE_TIP * size;
	const mx = BOWTIE_MX * size;
	ctx.moveTo(x - dx5, by - dy5);
	ctx.lineTo(x + dx5, by - dy5);
	ctx.moveTo(x - dx5, by + dy5);
	ctx.lineTo(x + dx5, by + dy5);
	ctx.moveTo(x, by - dyTip);
	ctx.lineTo(x + mx, by);
	ctx.lineTo(x, by + dyTip);
	ctx.lineTo(x - mx, by);
	ctx.closePath();
};
