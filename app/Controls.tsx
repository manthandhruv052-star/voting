import { useState } from "react";
import { api } from "./client";
import { names, visible, type State } from "./model";
import { Results } from "./Results";
export function Controls({
  beep,
  s,
  run,
  refresh,
  busy,
}: {
  beep: (long?: boolean) => void;
  s: State;
  run: (fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  busy: boolean;
}) {
  const [totals, show] = useState<Record<string, number>>(),
    [issues, list] = useState<string[]>([]),
    [typed, input] = useState("");
  const [mode, open] = useState<"sheet" | "setup" | null>(() =>
    sessionStorage.getItem("assembly") ? "setup" : null,
  );
  if (mode && s.phase === "Closed" && s.role === "teacher" && !s.erased)
    return (
      <Results
        initial={mode}
        s={s}
        beep={beep}
        back={() => {
          open(null);
          void run(refresh);
        }}
      />
    );
  const act = (op: string, params: Record<string, unknown> = {}) =>
    run(async () => {
      const args = { version: s.version, ...params };
      let res = await api(op, args);
      if (res.warning) {
        if (
          !confirm(
            "Students are still voting. Close now and cancel all unfinished ballots?",
          )
        )
          return;
        res = await api(op, { ...args, ack: true });
      }
      show(res.totals);
      list(res.issues || []);
      input("");
      await refresh();
    });
  const confirmAction = (word: string) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void act(word.toLowerCase(), { confirm: typed });
      }}
    >
      <label>
        Type {word} to confirm
        <input
          autoComplete="off"
          value={typed}
          onChange={(e) => input(e.target.value)}
        />
      </label>
      <button className="primary" disabled={typed !== word}>
        {word === "DELETE"
          ? "Delete this election"
          : word === "OPEN"
            ? "Open voting"
            : "Close voting"}
      </button>
    </form>
  );
  return (
    <section className="panel manage">
      <div className="between">
        <h2>Election controls · {s.phase}</h2>
        <button className="link" disabled={busy} onClick={() => run(refresh)}>
          Refresh
        </button>
      </div>
      <fieldset disabled={busy}>
        {s.stations?.map((d) => (
          <div key={d.id} className="row">
            <strong>{names[d.id]}</strong>
            {d.busy ? "Ballot open" : d.active ? "Assigned" : "Unassigned"}
            <span>
              {d.ballots} recorded · {d.cancelled} cancelled
            </span>
          </div>
        ))}
        {s.pending?.map((email) => (
          <button
            className="link"
            key={email}
            onClick={() => act("approve", { email })}
          >
            Approve {email}
          </button>
        ))}
        {s.erased ? (
          <>
            <h3>Election deleted</h3>
            <button className="link" onClick={() => act("purge")}>
              Retry photo cleanup
            </button>
          </>
        ) : (
          <>
            {s.phase === "Practice" && !s.frozen && (
              <button
                className="primary"
                onClick={() => {
                  if (
                    confirm(
                      "Check setup and clear all practice votes and ballots if ready?",
                    )
                  )
                    void act("zero");
                }}
              >
                Prepare to open voting
              </button>
            )}
            {issues.map((issue, i) => (
              <p key={i}>{issue}</p>
            ))}
            {s.frozen && (
              <>
                <button className="link" onClick={() => act("resume")}>
                  Resume practice
                </button>
                {!totals && (
                  <button className="primary" onClick={() => act("zeros")}>
                    Zero check
                  </button>
                )}
              </>
            )}
            {s.phase === "Open" && (
              <>
                <p>Closing cancels all unfinished ballots.</p>
                {confirmAction("CLOSE")}
              </>
            )}
            {s.phase === "Closed" && (
              <>
                {!s.seen && (
                  <button className="link" onClick={() => act("reopen")}>
                    Reopen voting
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() => {
                    if (
                      s.seen ||
                      confirm(
                        "Opening results permanently prevents reopening. Continue?",
                      )
                    )
                      open("sheet");
                  }}
                >
                  Open results
                </button>
                <button className="primary" onClick={() => open("setup")}>
                  Assembly reveal
                </button>
              </>
            )}
            {totals && s.frozen && (
              <>
                <h2>Zero check</h2>
                {s.config!.stations.map((st, i) => (
                  <article key={i}>
                    <h3>{names[i]}</h3>
                    {visible(st).map((p, j) => (
                      <div key={j}>
                        <h4>
                          {p.name}
                          {p.candidates.length === 1 ? " · Unopposed" : ""}
                        </h4>
                        {p.candidates.map((c) => (
                          <div key={c.id} className="row">
                            {c.name}
                            <b>{totals[c.id]}</b>
                          </div>
                        ))}
                        {s.config?.nota && p.candidates.length > 1 && (
                          <div className="row">
                            None of these
                            <b>
                              {totals[
                                i +
                                  "/" +
                                  visible(st)
                                    .slice(0, j + 1)
                                    .filter((x) => x.candidates.length > 1)
                                    .length
                              ] || 0}
                            </b>
                          </div>
                        )}
                      </div>
                    ))}
                  </article>
                ))}
                {confirmAction("OPEN")}
              </>
            )}
            {s.phase === "Closed" && (
              <>
                <p>
                  Deletion permanently removes candidate names, photos and
                  votes.
                </p>
                {confirmAction("DELETE")}
              </>
            )}
          </>
        )}
        <h3>Action history</h3>
        {s.history?.map((h, i) => (
          <div className="row" key={i}>
            {h.action} · {h.actor}
            <span>
              {new Date(h.occurred).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
            </span>
          </div>
        ))}
      </fieldset>
    </section>
  );
}
