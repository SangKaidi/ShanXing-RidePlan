import { meters } from "./model.ts";
import type { Point } from "./model.ts";
export const defaults = {
  minLength: 500,
  minGrade: 3,
  minGain: 30,
  dip: 120,
  levels: [8000, 16000, 32000, 64000],
};
export type Rules = typeof defaults;
export type Sample = {
  p: Point;
  x: number;
  height: number | null;
  grade: number | null;
  start: boolean;
  up: number;
};
export const palette = ["#1585aa", "#299866", "#d39215", "#e56727", "#c13b54"];
export type Climb = {
  a: number;
  b: number;
  len: number;
  gain: number;
  up: number;
  avg: number;
  max: number;
  level: number;
};
export const categories = ["4 级", "3 级", "2 级", "1 级", "HC"];
function median(a: number, b: number, c: number) {
  return a + b + c - Math.max(a, b, c) - Math.min(a, b, c);
}
export function profile(lines: Point[][], rules = defaults) {
  const samples: Sample[] = [],
    climbs: Climb[] = [];
  let length = 0,
    up = 0,
    down = 0,
    min = Infinity,
    max = -Infinity,
    missing = 0;
  const bins = [0, 0, 0, 0, 0];
  for (const line of lines) {
    // Remove isolated outliers first, so they cannot leak into neighbouring averages.
    const cleaned = line.map(({ ele }, i) => {
      const a = line[i - 1],
        b = line[i + 1];
      if (
        ele == null ||
        a?.ele == null ||
        b?.ele == null ||
        meters(a, line[i]) > 45 ||
        meters(b, line[i]) > 45
      )
        return ele;
      const mid = median(a.ele, ele, b.ele);
      return Math.abs(mid - ele) > 12 ? mid : ele;
    });
    let begin = samples.length,
      base = begin,
      peak = begin,
      left = begin;
    let mark: number | undefined;
    function finish() {
      const a = samples[base],
        b = samples[peak];
      if (!a || !b || a.height == null || b.height == null) return;
      const len = b.x - a.x,
        gain = b.height - a.height,
        avg = (gain * 100) / len;
      if (
        len >= rules.minLength &&
        avg >= rules.minGrade &&
        gain >= rules.minGain
      ) {
        let max = 0;
        for (let k = base + 1; k <= peak; k++)
          max = Math.max(max, samples[k].grade ?? 0);
        climbs.push({
          a: base,
          b: peak,
          len,
          gain,
          up: b.up - a.up,
          avg,
          max,
          level: rules.levels.filter((v) => len * avg >= v).length,
        });
      }
    }
    for (let j = 0; j < line.length; j++) {
      const p = line[j],
        prev = line[j - 1],
        next = line[j + 1],
        d = j ? meters(prev, p) : 0;
      length += d;
      const i = samples.length;
      let h = cleaned[j] ?? null;
      const sample: Sample = {
        p,
        x: length,
        start: j === 0,
        height: h,
        grade: null,
        up,
      };
      samples.push(sample);
      if (h == null) {
        missing++;
        finish();
        base = peak = left = begin = i + 1;
        mark = undefined;
        continue;
      }
      // The same cleaned series drives both profile and summary statistics.
      const before = cleaned[j - 1],
        after = cleaned[j + 1];
      if (before != null && after != null && d <= 45 && meters(next, p) <= 45)
        h = (before + 2 * h + after) / 4;
      min = Math.min(min, h);
      max = Math.max(max, h);
      sample.height = h;
      if (i === begin) {
        mark = h;
        continue;
      }
      if (mark != null && Math.abs(h - mark) >= 2) {
        up += Math.max(0, h - mark);
        down += Math.max(0, mark - h);
        mark = h;
      }
      sample.up = up;
      while (left < i - 1 && length - samples[left + 1].x >= 50) left++;
      const span = length - samples[left].x;
      if (span > 0) {
        const grade = (sample.grade =
          ((h - samples[left].height!) * 100) / span);
        bins[
          grade < -3 ? 0 : grade < 3 ? 1 : grade < 6 ? 2 : grade < 9 ? 3 : 4
        ] += d;
      }
      if (h >= samples[peak].height!) {
        peak = i;
      } else if (
        h < samples[base].height! ||
        length - samples[peak].x > rules.dip
      ) {
        finish();
        let low = peak + 1;
        for (let k = low; k <= i; k++)
          if (samples[k].height! <= samples[low].height!) low = k;
        base = peak = low;
        if (h > samples[low].height!) peak = i;
      }
    }
    finish();
  }
  return {
    samples,
    length,
    up,
    down,
    min,
    max,
    missing,
    climbs,
    bins,
    complete: !!samples.length && !missing,
    has: min !== Infinity,
  };
}
export type Profile = ReturnType<typeof profile>;
export const km = (m: number) => (m / 1000).toFixed(2);
export function duration(seconds: number) {
  const m = Math.round(seconds / 60);
  return Math.floor(m / 60) + " 小时 " + (m % 60) + " 分";
}
