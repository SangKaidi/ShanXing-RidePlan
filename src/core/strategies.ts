import { lines, picked, type Section } from "./model.ts";
import { concern } from "./amap.ts";
import { profile, type Rules } from "./profile.ts";
import { inspect } from "./planner.ts";

// These are selections from the provider's actual paths, never additional official routes.
export function combinations(s: Section, rules: Rules) {
  const values = s.legs.map((l) =>
    l.paths.map((p) => {
      const d = profile([p.points], rules),
        steps = p.steps ?? [];
      return {
        distance: d.length,
        duration: p.duration,
        gain: d.complete ? d.up : undefined,
        changes:
          steps.length && steps.every((x) => x.road)
            ? steps.filter((x, j) => j > 0 && steps[j - 1].road !== x.road)
                .length
            : undefined,
        warnings:
          steps.length && steps.every((x) => x.type != null)
            ? steps.filter(concern).length
            : undefined,
      };
    }),
  );
  type Criterion = keyof (typeof values)[number][number];
  const criteria: Record<Criterion, string> = {
    distance: "各段距离短",
    duration: "各段耗时短",
    gain: "各段爬升少",
    changes: "各段换路少",
    warnings: "各段提示少",
  };
  const byChoice = new Map<string, { labels: string[]; s: Section }>();
  function add(choices: number[], name: string) {
    const key = choices.join("/");
    const existing = byChoice.get(key);
    if (existing) {
      existing.labels.push(name);
      return;
    }
    const route = {
      ...s,
      legs: s.legs.map((l, i) => ({ ...l, pick: choices[i] })),
    };
    if (lines(route).length > 1 && byChoice.size) return;
    byChoice.set(key, { labels: [name], s: route });
  }
  add(
    s.legs.map((l) => l.pick),
    "当前选择",
  );
  add(
    s.legs.map(() => 0),
    "各段首选",
  );
  for (const k of Object.keys(criteria) as Criterion[]) {
    if (values.some((row) => row.some((r) => r[k] == null))) continue;
    add(
      values.map((row) =>
        row.reduce((best, v, j) => (v[k]! < row[best][k]! ? j : best), 0),
      ),
      criteria[k],
    );
  }
  return [...byChoice.values()].map(({ labels, s }) => {
    const d = profile(lines(s), rules);
    const seconds = s.legs.every((l) => picked(l).duration != null)
      ? s.legs.reduce((t, l) => t + picked(l).duration!, 0)
      : null;
    return { labels, s, d, seconds, issues: inspect(s) };
  });
}
