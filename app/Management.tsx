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
  const [backup, issue] = useState(""),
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
        <button
          className="link"
          onClick={() => run(async () => issue((await api("issue")).code))}
        >
          Generate one-time backup code
        </button>
        {backup && <p>Station setup only · {backup} · expires in 10 minutes</p>}
        {!practice || s.frozen ? (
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
            <label>
              <input
                style={{ width: "auto" }}
                type="checkbox"
                checked={!!config.nota}
                onChange={(e) => update((c) => (c.nota = e.target.checked))}
              />{" "}
              Include None of these
            </label>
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
                    <input
                      aria-label="Class"
                      placeholder="Class (optional)"
                      value={c.grade || ""}
                      onChange={(e) => edit(() => (c.grade = e.target.value))}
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
