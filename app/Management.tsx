"use client";
import { useState } from "react";
import { ArrowUp, ArrowDown, Eye, EyeOff, Plus, RefreshCw } from "lucide-react";
import { api, photoUrl } from "./client";
import { names, visible, type State, type Config } from "./model";

type Props = {
  s: State;
  busy: boolean;
  refresh: () => Promise<void>;
  run: (fn: () => Promise<void>) => Promise<void>;
};
export function Management({ s, busy, refresh, run }: Props) {
  const teacher = s.role === "teacher",
    practice = s.phase === "Practice";
  const [config, set] = useState(s.config!),
    [id, pick] = useState(0),
    [email, address] = useState("");
  const [proof, zero] = useState<string[]>([]),
    [saved, message] = useState("");
  const posts = config.stations[id];
  function update(fn: (copy: Config) => void) {
    const copy = structuredClone(config);
    fn(copy);
    set(copy);
    message("");
  }
  function edit(fn: () => void) {
    fn();
    set(structuredClone(config));
    message("");
  }
  function controls<T extends { hidden: boolean }>(list: T[], index: number) {
    const item = list[index];
    const move = (to: number) =>
      edit(() => {
        list.splice(index, 1);
        list.splice(to, 0, item);
      });
    return (
      <div className="controls">
        <button
          title="Move up"
          aria-label="Move up"
          disabled={!index}
          onClick={() => move(index - 1)}
        >
          <ArrowUp />
        </button>
        <button
          title="Move down"
          aria-label="Move down"
          disabled={index === list.length - 1}
          onClick={() => move(index + 1)}
        >
          <ArrowDown />
        </button>
        <button onClick={() => edit(() => (item.hidden = !item.hidden))}>
          {item.hidden ? (
            <>
              <EyeOff />
              Show
            </>
          ) : (
            <>
              <Eye />
              Hide
            </>
          )}
        </button>
      </div>
    );
  }
  function upload(file: string, onSave: (file: string) => void) {
    return (
      <label className="upload">
        {file ? <img src={photoUrl(file)} alt="Change photo" /> : "Photo +"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const image = e.target.files?.[0];
            if (!image) return;
            void run(async () => {
              if (image.size > 4000000)
                throw Error("Choose a photo under 4 MB.");
              const result = await api("upload", {}, image);
              edit(() => onSave(result.file));
            });
          }}
        />
      </label>
    );
  }
  function action(op: string, data: Record<string, unknown> = {}) {
    void run(async () => {
      await api(op, data);
      address("");
      await refresh();
    });
  }
  const pending = s.pending || [];
  return (
    <section className="panel manage">
      <div className="between">
        <h2>{teacher ? "Election management" : "Moderator"}</h2>
        {teacher && (
          <button className="link" disabled={busy} onClick={() => run(refresh)}>
            <RefreshCw />
            Refresh
          </button>
        )}
      </div>
      <p>
        {s.school} · {s.phase}
      </p>
      <fieldset disabled={busy}>
        {teacher ? (
          <>
            {s.phase !== "Closed" ? (
              <>
                <h3>Assigned stations</h3>
                {names.map((n, i) => (
                  <div key={n} className="row">
                    <b>{n}</b>
                    {s.active?.includes(i) ? (
                      <button
                        className="link"
                        onClick={() => {
                          if (
                            confirm(
                              "Release this laptop and cancel its unfinished ballot?",
                            )
                          )
                            action("release", { station: i });
                        }}
                      >
                        Release laptop
                      </button>
                    ) : (
                      <span>Unassigned</span>
                    )}
                  </div>
                ))}
                {practice &&
                  pending.map((a) => (
                    <div className="row" key={a}>
                      {a}
                      <button
                        className="link"
                        onClick={() => action("approve", { email: a })}
                      >
                        Approve teacher
                      </button>
                    </div>
                  ))}
                <button
                  className="primary"
                  onClick={() => {
                    if (
                      confirm(
                        practice
                          ? "Delete practice votes, freeze the ballot and open voting?"
                          : "Close voting permanently? All unfinished ballots will be cancelled.",
                      )
                    )
                      void run(async () => {
                        const r = await api(practice ? "open" : "close", {
                          version: s.version,
                        });
                        if (practice) zero(r.zeros);
                        else zero([]);
                        await refresh();
                      });
                  }}
                >
                  {practice ? "Open voting" : "Close voting"}
                </button>
              </>
            ) : (
              <>
                <h3>Final results</h3>
                <button className="link" onClick={() => window.print()}>
                  Print results
                </button>
              </>
            )}
            {proof.length > 0 && (
              <>
                <h3>Opening record · Starting totals</h3>
                <p>These are the zeros confirmed at opening.</p>
              </>
            )}
            {(s.totals || proof.length > 0) &&
              s.config!.stations.map((st, i) => (
                <article key={i}>
                  <h3>{names[i]}</h3>
                  {visible(st).map((p, j) => {
                    const max = Math.max(
                      ...p.candidates.map((c) => s.totals?.[c.id] || 0),
                    );
                    const winners = p.candidates.filter(
                      (c) => s.totals?.[c.id] === max,
                    );
                    return (
                      <section key={j}>
                        <h4>{p.name}</h4>
                        {p.candidates.map((c) => (
                          <div className="row" key={c.id}>
                            {c.name}
                            <b>
                              {proof.includes(c.id)
                                ? "0"
                                : p.candidates.length === 1
                                  ? "Unopposed"
                                  : s.totals?.[c.id]}
                            </b>
                          </div>
                        ))}
                        {s.totals && p.candidates.length > 1 && (
                          <b>
                            {!max
                              ? "No votes"
                              : (winners.length === 1
                                  ? "Winner · "
                                  : "Tie · ") +
                                winners.map((c) => c.name).join(", ")}
                          </b>
                        )}
                      </section>
                    );
                  })}
                </article>
              ))}
          </>
        ) : !practice ? (
          <p>Editing is locked once voting opens.</p>
        ) : (
          <>
            <div className="settings">
              <div>
                Logo{upload(config.logo, (file) => (config.logo = file))}
              </div>
              <label>
                School name
                <input
                  value={config.school}
                  onChange={(e) => update((c) => (c.school = e.target.value))}
                />
              </label>
              <label>
                Election title
                <input
                  value={config.title}
                  onChange={(e) => update((c) => (c.title = e.target.value))}
                />
              </label>
            </div>
            <div className="tabs">
              {names.map((n, i) => (
                <button key={n} aria-pressed={i === id} onClick={() => pick(i)}>
                  {n}
                </button>
              ))}
            </div>
            {posts.map((p, j) => (
              <article key={j}>
                <div className="editor">
                  <input
                    aria-label="Post name"
                    value={p.name}
                    onChange={(e) => edit(() => (p.name = e.target.value))}
                  />
                  {controls(posts, j)}
                </div>
                {p.candidates.map((c, k) => (
                  <div key={c.id} className="editor">
                    {upload(c.photo, (file) => (c.photo = file))}
                    <input
                      aria-label="Candidate name"
                      placeholder="Candidate name"
                      value={c.name}
                      onChange={(e) => edit(() => (c.name = e.target.value))}
                    />
                    {controls(p.candidates, k)}
                  </div>
                ))}
                {p.candidates.length < 8 && (
                  <button
                    className="link"
                    onClick={() =>
                      edit(() =>
                        p.candidates.push({
                          id: crypto.randomUUID(),
                          name: "",
                          hidden: false,
                          photo: "",
                        }),
                      )
                    }
                  >
                    <Plus />
                    Add candidate
                  </button>
                )}
              </article>
            ))}
            <button
              className="link"
              onClick={() =>
                edit(() =>
                  posts.push({ name: "", hidden: false, candidates: [] }),
                )
              }
            >
              <Plus />
              Add post
            </button>
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  await api("save", { version: s.version, config });
                  message("Changes saved");
                  await refresh();
                })
              }
            >
              Save all changes
            </button>
            <p role="status">
              {saved || "Saving configuration resets practice totals."}
            </p>
            <h3>Registered teachers</h3>
            {s.teachers?.map((a) => (
              <div className="row" key={a}>
                {a}
                {pending.includes(a) && " · Pending approval"}
                <button
                  className="link"
                  onClick={() => {
                    if (confirm("Remove teacher access?"))
                      action("remove", { email: a });
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
            <div className="editor">
              <input
                type="email"
                placeholder="Teacher email"
                value={email}
                onChange={(e) => address(e.target.value)}
              />
              <button
                className="link"
                onClick={() => action("invite", { email })}
              >
                Add teacher
              </button>
            </div>
          </>
        )}
      </fieldset>
    </section>
  );
}
