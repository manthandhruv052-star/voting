import { useEffect, useRef, useState } from "react";
import { type State, names, visible } from "./model";
import { type Report, standings, colours } from "./report";
import { photoUrl } from "./client";
import "./stage.css";
const order = [1, 2, 3, 4, 0];
const mock = [
  "Nila Sen",
  "Ravi Das",
  "Ira Bose",
  "Mira Ali",
  "Neel Rao",
  "Dev Shah",
  "Asha Jain",
  "Ari Raj",
  "Tara Roy",
  "Sam Paul",
];
type Card = {
  station: number;
  post: string;
  name: string;
  photo: string;
  ballots: number;
  solo: boolean;
  counts: string[];
  vacant: boolean;
};
type Show = {
  cards: Card[];
  year: string;
  crest: string;
  practice: boolean;
  counts: boolean;
};
type Memory = {
  version: string;
  step: number;
  practice: boolean;
  counts: boolean;
};
function read(s: State) {
  try {
    const data = JSON.parse(sessionStorage.getItem("assembly") || "null");
    if (
      data?.version === s.version &&
      Number.isInteger(data.step) &&
      data.step >= 0
    )
      return data as Memory;
  } catch {}
}
function Shield() {
  return (
    <svg aria-hidden viewBox="0 0 80 90">
      <path fill="currentColor" d="M40 3 75 14V43Q75 70 40 87Q5 70 5 43V14Z" />
    </svg>
  );
}
function Face({ c }: { c: Card }) {
  return c.photo ? (
    <img src={c.photo} alt="" />
  ) : (
    <div className="initials">
      {c.vacant
        ? "—"
        : c.name
            .split(" ")
            .map((x) => x[0])
            .slice(0, 2)
            .join("")}
    </div>
  );
}
function Count({
  total,
  beep,
}: {
  total: number;
  beep: (long?: boolean) => void;
}) {
  const [n, set] = useState(0);
  useEffect(() => {
    let frame = 0,
      start = performance.now(),
      tick = -1;
    function update(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / 2200));
      set(Math.floor(total * t));
      if (total > 0 && t < 0.94 && Math.floor(t * 11) > tick) {
        beep();
        tick = Math.floor(t * 11);
      }
      if (t < 1) frame = requestAnimationFrame(update);
    }
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className="countRig">
      <div className="tally">
        <strong>{n}</strong> ballots
      </div>
      <div className="chute">
        <div className="slot" />
        {Array.from({ length: Math.min(11, total) }, (_, i) => (
          <span
            key={i}
            style={{
              animationDelay: i * 0.15 + "s",
              left: 29 + (i % 4) * 7 + "%",
              transform: "rotate(" + (i % 2 ? 8 : -6) + "deg)",
              bottom: 5 + i * 1.6 + "%",
            }}
          />
        ))}
      </div>
      <div className="plinth">Sealed ballot box</div>
    </div>
  );
}
function Poster({ show, school }: { show: Show; school: string }) {
  const groups = order.map((i) =>
    show.cards.filter((c) => c.station === i && !c.vacant).reverse(),
  );
  const max = Math.max(...groups.map((g) => g.length));
  return (
    <div className="poster" data-large={max > 2}>
      <div className="councilTop">
        {show.crest ? <img alt="" src={show.crest} /> : <Shield />}
        <div>
          <strong>{school}</strong>
          <h1>Your Student Council</h1>
        </div>
        <b>{show.year}</b>
      </div>
      <div className="lanes">
        {groups.map((group, j) => (
          <div
            className="lane"
            key={j}
            style={{
              background: colours[order[j]],
              color: order[j] === 4 ? "#201806" : "white",
            }}
          >
            <h2>{names[order[j]]}</h2>
            <div
              className="delegates"
              style={{
                gridTemplateRows:
                  "repeat(" + Math.max(1, group.length) + ",minmax(0,1fr))",
              }}
            >
              {group.map((c, k) => (
                <div key={k} className="delegate">
                  <Face c={c} />
                  <div>
                    <b data-long={c.name.length > 21}>{c.name}</b>
                    <span>{c.post.replace(names[c.station] + " ", "")}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
export function Reveal({
  s,
  load,
  beep,
  back,
  err,
}: {
  s: State;
  load: () => Promise<Report | undefined>;
  beep: (long?: boolean) => void;
  back: () => void;
  err: string;
}) {
  const [memory, resume] = useState(() => read(s)),
    [counts, choose] = useState(false),
    [show, set] = useState<Show>(),
    [step, go] = useState(0),
    [busy, wait] = useState(false),
    [problem, warn] = useState(""),
    [tested, test] = useState(false);
  const urls = useRef<string[]>([]);
  function release() {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
  }
  useEffect(() => release, []);
  function stop() {
    sessionStorage.removeItem("assembly");
    resume(undefined);
    set(undefined);
    release();
    if (document.fullscreenElement) void document.exitFullscreen();
  }
  useEffect(() => {
    if (!show) return;
    sessionStorage.setItem(
      "assembly",
      JSON.stringify({
        version: s.version,
        practice: show.practice,
        counts: show.counts,
        step,
      }),
    );
    const soundTimer =
      step % 3 === 2 ? setTimeout(() => beep(true), 320) : undefined;
    function key(e: KeyboardEvent) {
      if (
        ![
          " ",
          "ArrowRight",
          "PageDown",
          "ArrowLeft",
          "PageUp",
          "Escape",
        ].includes(e.key)
      )
        return;
      e.preventDefault();
      if (e.repeat) return;
      if (e.key === "Escape") {
        stop();
        return;
      }
      const delta = ["ArrowLeft", "PageUp"].includes(e.key) ? -1 : 1;
      go((i) => Math.max(0, Math.min(show!.cards.length * 3, i + delta)));
    }
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(soundTimer);
      window.removeEventListener("keydown", key);
    };
  }, [show, step]);
  async function start(practice: boolean, previous?: Memory) {
    if (
      !practice &&
      !previous &&
      !s.seen &&
      !confirm(
        "Opening real results permanently prevents reopening voting. Continue?",
      )
    )
      return;
    warn("");
    wait(true);
    release();
    try {
      const include = previous?.counts ?? counts;
      let cards: Card[] = [],
        date =
          s.history?.find((h) => h.action === "close")?.occurred ||
          new Date().toISOString();
      if (practice) {
        for (const i of order)
          for (const p of visible(s.config!.stations[i]).reverse()) {
            const solo = p.candidates.length === 1;
            cards.push({
              station: i,
              name: mock[cards.length % mock.length],
              post: p.name,
              photo: "",
              ballots: 520,
              counts: include && !solo ? ["320 votes", "200 votes"] : [],
              solo,
              vacant: false,
            });
          }
      } else {
        const r = await load();
        if (!r) return;
        date = r.closed;
        const groups = standings(s, r);
        const issues = groups
          .flat()
          .flatMap((p) =>
            !p.winner
              ? [
                  (p.name.startsWith(names[p.station])
                    ? p.name
                    : names[p.station] + " · " + p.name) +
                    " — Tie: the school decides",
                ]
              : p.issue
                ? [p.issue]
                : [],
          );
        if (issues.length) {
          warn(issues.join("\n"));
          return;
        }
        for (const i of order)
          for (const p of groups[i].reverse()) {
            const c = p.winner!;
            cards.push({
              station: i,
              name: c.none ? "Post vacant" : c.name,
              photo: c.photo,
              post: p.name,
              ballots: p.ballots,
              solo: p.solo,
              vacant: !!c.none,
              counts:
                include && !p.solo
                  ? p.rows.map((c) => c.name + " · " + c.votes)
                  : [],
            });
          }
      }
      const files = [
        ...new Set(
          [...cards.map((c) => c.photo), s.logo || ""].filter(Boolean),
        ),
      ];
      const cache = new Map<string, string>();
      for (let i = 0; i < files.length; i += 5)
        await Promise.all(
          files.slice(i, i + 5).map(async (file) => {
            const res = await fetch(photoUrl(file), { cache: "no-store" });
            if (!res.ok) throw Error();
            const src = URL.createObjectURL(await res.blob());
            urls.current.push(src);
            const img = new Image();
            img.src = src;
            await img.decode();
            cache.set(file, src);
          }),
        );
      for (const c of cards) c.photo = cache.get(c.photo) || "";
      go(Math.min(cards.length * 3, previous?.step ?? 0));
      set({
        cards,
        counts: include,
        practice,
        crest: cache.get(s.logo || "") || "",
        year: new Date(date).toLocaleDateString("en-IN", {
          year: "numeric",
          timeZone: "Asia/Kolkata",
        }),
      });
      if (document.fullscreenEnabled)
        void document.documentElement.requestFullscreen().catch(() => {});
    } catch {
      warn("Could not load every photo. Check your connection and try again.");
    } finally {
      wait(false);
    }
  }
  if (!show)
    return (
      <section className="panel manage setupShow">
        <button
          className="link"
          disabled={busy}
          onClick={() => {
            stop();
            back();
          }}
        >
          ← Controls
        </button>
        <h2>Assembly reveal</h2>
        <p>
          Space, → or Page Down advances one step. Use ← to go back and Esc to
          finish.
        </p>
        <fieldset disabled={busy}>
          {memory && (
            <button
              className="primary"
              onClick={() => start(memory.practice, memory)}
            >
              Continue {memory.practice ? "rehearsal" : "reveal"} · Step{" "}
              {memory.step + 1}
            </button>
          )}
          {["Winners only", "Show vote counts"].map((text, i) => (
            <label key={i}>
              <input
                type="radio"
                name="audience"
                checked={counts === !!i}
                onChange={() => choose(!!i)}
              />
              {text}
            </label>
          ))}
          <button
            onClick={() => {
              beep(true);
              test(true);
            }}
          >
            {tested ? "Test sound again" : "Test sound"}
          </button>
          <button onClick={() => start(true)}>Rehearse</button>
          <p>Rehearsal uses made-up names and totals.</p>
          <button className="primary" onClick={() => start(false)}>
            Start the reveal
          </button>
        </fieldset>
        {busy && <p role="status">Preparing the screen and loading photos…</p>}
        {(problem || err) && <p role="alert">{problem || err}</p>}
      </section>
    );
  const card = show.cards[Math.floor(step / 3)];
  return (
    <div
      className="stage"
      key={step}
      style={{
        background: card ? colours[card.station] : "#101625",
        color: card?.station === 4 ? "#17160d" : "white",
      }}
    >
      {show.practice && <small>Rehearsal</small>}
      {!card ? (
        <Poster show={show} school={s.school} />
      ) : step % 3 === 0 ? (
        <h1 className="announce" data-long={card.post.length > 27}>
          {card.post}
        </h1>
      ) : step % 3 === 1 ? (
        <Count total={card.ballots} beep={beep} />
      ) : (
        <div className="podium">
          <div className="postLabel">{card.post}</div>
          <div className="winnerPanel">
            <div className="largeFace">
              <Face c={card} />
            </div>
            <div className="winnerCopy">
              <div className="winnerLabel">
                <i className="lamp" />
                {card.solo
                  ? "Unopposed"
                  : card.vacant
                    ? "None of these"
                    : "Winner"}
              </div>
              <strong
                data-long={card.name.length > 20}
                data-huge={card.name.length > 45}
              >
                {card.name}
              </strong>
            </div>
          </div>
          <div className="baseRail" />
          {card.counts.length > 0 && (
            <div className="stageCounts" data-many={card.counts.length > 4}>
              {card.counts.map((line, i) => (
                <span key={i}>{line}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
