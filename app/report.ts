import { visible, names, type State } from "./model";
export type Report = {
  closed: string;
  counts: Record<string, Record<string, number>>;
  ballots: Record<string, number>;
  decisions: Record<string, { id: string; reason: string }>;
};
export const colours = ["#1d2433", "#a8141a", "#153f94", "#0c5f36", "#f2b705"];
export const noneId = "00000000-0000-0000-0000-000000000000";
export const dateOf = (date: string) =>
  new Date(date).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
export function standings(s: State, r: Report) {
  return s.config!.stations.map((st, i) => {
    let n = 0;
    return visible(st).map((post, j) => {
      const solo = post.candidates.length === 1,
        key = i + "/" + (solo ? "solo" + j : ++n),
        votes = r.counts[key] || {},
        count = Object.values(votes).reduce((x, y) => x + y, 0);
      const people = [...post.candidates];
      if (!solo && s.config!.nota)
        people.push({
          name: "None of these",
          id: noneId,
          none: true,
          photo: "",
          hidden: false,
        });
      const rows = people
        .map((c) => ({
          ...c,
          votes: votes[c.id] || 0,
          share: count
            ? (((votes[c.id] || 0) * 100) / count).toFixed(1) + "%"
            : "—",
        }))
        .sort((a, b) => b.votes - a.votes);
      const leaders = rows.filter((c) => c.votes === rows[0].votes),
        tie = leaders.length > 1,
        decision = r.decisions[key];
      const winner = tie ? leaders.find((c) => c.id === decision?.id) : rows[0];
      const ballots = r.ballots[i],
        unknown = count - rows.reduce((sum, c) => sum + c.votes, 0);
      const issue = solo
        ? ""
        : count !== ballots || unknown
          ? post.name +
            " — " +
            ballots +
            " ballots, " +
            count +
            " votes stored" +
            (unknown ? ", " + unknown + " unknown choices" : "")
          : "";
      return {
        station: i,
        key,
        name: post.name,
        rows,
        solo,
        decision,
        winner,
        tie,
        leaders,
        ballots,
        issue,
        count,
      };
    });
  });
}
export type Result = ReturnType<typeof standings>[number][number];
export function label(p: Result, id: string) {
  if (p.solo) return "Unopposed";
  if (p.winner?.id === id) return id === noneId ? "Vacant" : "Winner";
  return !p.winner && p.leaders.some((c) => c.id === id) ? "Tied" : "";
}
export function csv(s: State, r: Report) {
  const rows: (string | number)[][] = [
    [
      "School",
      "Date (IST)",
      "Station",
      "Post",
      "Ballots",
      "Stored votes",
      "Candidate",
      "Votes",
      "Share",
      "Result",
      "Decision reason",
      "Count check",
    ],
  ];
  for (const p of standings(s, r).flat())
    for (const c of p.rows)
      rows.push([
        s.school,
        dateOf(r.closed),
        names[p.station],
        p.name,
        p.ballots,
        p.count,
        c.name,
        c.votes,
        c.share,
        label(p, c.id),
        p.decision?.reason || "",
        p.solo ? "Unopposed" : p.issue || "Counts match",
      ]);
  const data = rows
    .map((row) =>
      row
        .map((cell) => {
          let v = String(cell);
          if (/^\s*[=+@-]/.test(v)) v = "'" + v;
          return '"' + v.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF", data], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "election-results.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
