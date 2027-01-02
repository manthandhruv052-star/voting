import { useState, useEffect } from "react";
import { api, photoUrl } from "./client";
import { names, type State } from "./model";
import {
  standings,
  dateOf,
  csv,
  label,
  colours,
  type Report,
  type Result,
} from "./report";
import { Reveal } from "./Reveal";
import "./results.css";
function Decision({
  p,
  save,
}: {
  p: Result;
  save: (choice: string, reason: string) => void;
}) {
  return (
    <form
      className="tieForm"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        if (confirm("Record this school decision permanently?"))
          save(String(d.get("id")), String(d.get("reason")));
      }}
    >
      <select required defaultValue="" aria-label="School decision" name="id">
        <option disabled value="">
          Choose a tied leader
        </option>
        {p.leaders.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input
        required
        name="reason"
        maxLength={180}
        placeholder="Short reason"
        aria-label="Short reason"
      />
      <button>Record decision</button>
    </form>
  );
}
export function Results({
  s,
  initial,
  back,
  beep,
}: {
  s: State;
  initial: "sheet" | "setup";
  back: () => void;
  beep: (long?: boolean) => void;
}) {
  const [mode, change] = useState(initial),
    [report, set] = useState<Report>(),
    [err, error] = useState(""),
    [busy, wait] = useState(false);
  async function load(extra?: Record<string, string>) {
    wait(true);
    error("");
    try {
      const r = await api(extra ? "decide" : "report", {
        version: s.version,
        ...extra,
      });
      set(r);
      return r as Report;
    } catch (e) {
      error((e as Error).message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (initial === "sheet") void load();
  }, []);
  const groups = report ? standings(s, report) : [];
  if (mode === "setup")
    return (
      <Reveal
        s={report ? { ...s, seen: true } : s}
        load={load}
        err={err}
        beep={beep}
        back={back}
      />
    );
  return (
    <div className="reports">
      <div className="reportTools">
        <button onClick={back}>← Controls</button>
        {report && (
          <>
            <button onClick={() => window.print()}>Print result sheet</button>
            <button onClick={() => csv(s, report)}>Download CSV</button>
            <button onClick={() => change("setup")}>Assembly reveal</button>
          </>
        )}
      </div>
      {err && (
        <div role="alert">
          {err} <button onClick={() => load()}>Try again</button>
        </div>
      )}
      {busy && <p className="working">Checking results…</p>}
      {report &&
        groups.map((group, i) => (
          <section className="sheet" key={i}>
            <div className="reportTitle">
              <strong>{s.school}</strong>
              <span>{dateOf(report.closed)} IST</span>
            </div>
            <div className="reportBand" style={{ borderColor: colours[i] }}>
              <h2>{names[i]}</h2>
              <b>{report.ballots[i]} ballots</b>
            </div>
            <div className="checkLine">
              {group.some((p) => p.issue)
                ? group
                    .filter((p) => p.issue)
                    .map((p) => (
                      <p key={p.key} role="alert">
                        {p.issue}
                      </p>
                    ))
                : "Counts match"}
            </div>
            {group.map((p) => (
              <section className="resultPost" key={p.key}>
                <h3>{p.name}</h3>
                <table>
                  <thead>
                    <tr>
                      <th>Candidate</th>
                      <th>Result</th>
                      <th>Votes</th>
                      <th>Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.rows.map((c) => (
                      <tr
                        key={c.id}
                        className={p.winner?.id === c.id ? "won" : ""}
                      >
                        <td>
                          <div>
                            {c.photo && <img src={photoUrl(c.photo)} alt="" />}
                            {c.name}
                          </div>
                        </td>
                        <td>
                          {p.winner?.id === c.id && !c.none && (
                            <i className="lamp" />
                          )}
                          {label(p, c.id)}
                        </td>
                        <td>{c.votes}</td>
                        <td>{c.share}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {p.tie &&
                  (!p.winner ? (
                    <>
                      <strong>Tie: the school decides</strong>
                      <fieldset disabled={busy}>
                        <Decision
                          p={p}
                          save={(choice, reason) =>
                            void load({ post: p.key, choice, reason })
                          }
                        />
                      </fieldset>
                    </>
                  ) : (
                    <p>School decision · {p.decision.reason}</p>
                  ))}
              </section>
            ))}
            <div className="signatures">
              <span>Election In-charge</span>
              <span>Principal</span>
            </div>
          </section>
        ))}
    </div>
  );
}
