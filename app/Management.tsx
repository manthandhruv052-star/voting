"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { api, photoUrl } from "./client";
import { Crop } from "./Crop";
import {
  names,
  visible,
  type State,
  type Config,
  type Candidate,
} from "./model";
import "./editor.css";
const colours = [
  "#1D2433",
  "#A8141A",
  "#153F94",
  "#0C5F36",
  "#F2B705",
  "#F5F6F8",
];
function Field({
  value,
  label,
  placeholder,
  save,
  disabled = false,
  optional = false,
}: {
  value: string;
  label: string;
  placeholder: string;
  save: (text: string) => void;
  disabled?: boolean;
  optional?: boolean;
}) {
  const [draft, type] = useState(value);
  useEffect(() => type(value), [value]);
  const escape = useRef(false);
  return (
    <textarea
      aria-label={label}
      rows={1}
      value={draft}
      maxLength={optional ? 30 : 90}
      placeholder={placeholder}
      readOnly={disabled}
      onFocus={(e) => {
        if (!disabled) e.target.select();
      }}
      onChange={(e) => type(e.target.value.replace(/[\n\r]/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          escape.current = true;
          e.currentTarget.blur();
        }
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const text = draft.trim();
        if (escape.current || (!text && !optional) || text === value) {
          escape.current = false;
          type(value);
          return;
        }
        type(value);
        save(text);
      }}
    />
  );
}
type Props = {
  s: State;
  signOut: () => Promise<void>;
  preview: (id: number, config: Config, exit: () => void) => ReactNode;
};
type Edit = {
  id: string;
  field: "photo" | "name";
  value: string;
  old: string;
  confirmed: boolean;
};
export function Management({ s, signOut, preview }: Props) {
  const [state, setState] = useState(s),
    [config, render] = useState(s.config!),
    [tab, select] = useState(0),
    [show, view] = useState(false);
  const [message, say] = useState(""),
    [email, address] = useState(""),
    [backup, issue] = useState(""),
    [error, warn] = useState("");
  const [crop, open] = useState<{ file: File; person?: Candidate } | null>(
    null,
  );
  const draft = useRef(config),
    version = useRef(s.version),
    queue = useRef<(() => Promise<void>)[]>([]),
    running = useRef(false),
    drag = useRef<[number, number] | null>(null);
  const settings = tab === 5,
    editable = state.phase === "Practice" && !state.frozen,
    live = state.phase === "Open",
    readonly = !editable && !live;
  const posts = config.stations[tab] || [],
    theme = colours[tab];
  useEffect(() => {
    let last = Date.now(),
      ping = 0;
    function active() {
      last = Date.now();
      if (last - ping < 15000) return;
      ping = last;
      void api("touch")
        .then((r) => {
          if (!r.ok) location.reload();
        })
        .catch(() => {});
    }
    const timer = setInterval(() => {
      if (Date.now() - last >= 1800000) {
        location.reload();
        return;
      }
      if (!navigator.onLine || running.current) return;
      void api("status")
        .then((r) => {
          if (r.role !== "moderator") {
            location.reload();
            return;
          }
          if (
            !running.current &&
            (r.phase !== state.phase || r.frozen !== state.frozen)
          ) {
            if (!queue.current.length) {
              version.current = r.version;
              draft.current = r.config;
              render(r.config);
            }
            setState(r);
            open(null);
            view(false);
            issue("");
          }
        })
        .catch(() => {});
    }, 10000);
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
    };
  }, [state.phase, state.frozen]);
  async function drain() {
    if (running.current) return;
    running.current = true;
    warn("");
    say("Saving…");
    try {
      while (queue.current.length) {
        await queue.current[0]();
        queue.current.shift();
      }
      say("Saved");
    } catch (e) {
      say("");
      warn(e instanceof Error ? e.message : "Could not save.");
    } finally {
      running.current = false;
    }
  }
  function enqueue(fn: () => Promise<void>) {
    queue.current.push(fn);
    if (!error) void drain();
  }
  function change(fn: (c: Config) => void, correction?: Edit) {
    if (!editable && !correction) return;
    const copy = structuredClone(draft.current);
    fn(copy);
    draft.current = copy;
    render(copy);
    if (correction) {
      enqueue(async () => {
        await api("correct", correction);
        const r = await api("status");
        setState(r);
      });
      return;
    }
    if (
      copy.stations.some((st) =>
        st.some((p) => !p.name || p.candidates.some((c) => !c.name)),
      )
    ) {
      say("Enter a name to save");
      return;
    }
    if (
      copy.stations
        .slice(1)
        .some((st) => visible(st).some((p) => /\bhead\s*boy\b/i.test(p.name)))
    ) {
      say("Head Boy posts belong at School only.");
      return;
    }
    enqueue(async () => {
      const r = await api("save", { config: copy, version: version.current });
      version.current = r.version;
    });
  }
  function candidate(
    person: Candidate,
    field: "name" | "grade" | "photo",
    value: string,
  ) {
    if (readonly || (live && field === "grade")) return;
    if (
      live &&
      !confirm(
        field === "photo"
          ? "Replace the photo for " + person.name + " during voting?"
          : "Correct “" + person.name + "” to “" + value + "” during voting?",
      )
    )
      return;
    change(
      (c) => {
        const target = c.stations
          .flat()
          .flatMap((p) => p.candidates)
          .find((t) => t.id === person.id)!;
        target[field] = value;
      },
      live && field !== "grade"
        ? { field, value, old: person[field], id: person.id, confirmed: true }
        : undefined,
    );
  }
  function reorder(j: number, from: number, to: number) {
    if (from === to) return;
    change((c) => {
      const a = c.stations[tab][j].candidates;
      a.splice(to, 0, a.splice(from, 1)[0]);
    });
  }
  function shiftPost(from: number, to: number) {
    change((c) => {
      const a = c.stations[tab];
      a.splice(to, 0, a.splice(from, 1)[0]);
    });
  }
  function photo(person?: Candidate, hidden = false) {
    const src = person ? person.photo : config.logo,
      disabled = person ? readonly || (live && hidden) : !editable;
    return (
      <label
        className="photoTarget"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          const file = e.dataTransfer.files[0];
          if (file) {
            e.preventDefault();
            e.stopPropagation();
            if (!disabled) open({ file, person });
          }
        }}
      >
        {src ? (
          <img draggable={false} alt="" src={photoUrl(src)} />
        ) : person ? (
          <span>+ Photo</span>
        ) : (
          <Shield />
        )}
        {!disabled && (
          <input
            aria-label={
              person
                ? "Photo for " + (person.name || "new candidate")
                : "School crest"
            }
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.heic,.heif"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) open({ file, person });
              e.target.value = "";
            }}
          />
        )}
      </label>
    );
  }
  function teachers(action: string, value: string) {
    enqueue(async () => {
      await api(action, { email: value });
      const r = await api("status");
      setState(r);
      address("");
    });
  }
  const contested = visible(posts).filter((p) => p.candidates.length > 1);
  if (show) return preview(tab, config, () => view(false));
  const blocked =
    config.stations
      .slice(1)
      .some((st) => visible(st).some((p) => /\bhead\s*boy\b/i.test(p.name))) ||
    queue.current.length > 0 ||
    config.stations
      .flat()
      .some((p) => !p.name || p.candidates.some((c) => !c.name));
  return (
    <div
      className={"machine editor " + (tab >= 4 ? "darkInk" : "")}
      style={{ backgroundColor: theme }}
    >
      <div className="editorBar">
        <div className="edrow">
          {config.logo ? (
            <img alt="" src={photoUrl(config.logo)} />
          ) : (
            <Shield />
          )}
          <strong>{config.school}</strong>
          <span>Moderator</span>
        </div>
        <div className="edrow">
          <span role="status">{message}</span>
          <button
            className="minor"
            onClick={() => {
              if (!blocked || confirm("Leave without saving pending changes?"))
                void signOut();
            }}
          >
            Sign out
          </button>
        </div>
      </div>
      <div className="desk">
        <nav aria-label="Ballot stations">
          {[...names, "Settings"].map((n, i) => (
            <button
              key={n}
              aria-pressed={i === tab}
              style={{
                background: colours[i],
                color: i >= 4 ? "#14181F" : "white",
              }}
              onClick={() => {
                select(i);
                issue("");
              }}
            >
              {n}
            </button>
          ))}
        </nav>
        {error && (
          <div className="saveError" role="alert">
            {error}{" "}
            <button className="minor" onClick={drain}>
              Try again
            </button>
          </div>
        )}
        {!editable && (
          <div className="lockNote">
            {live
              ? "Voting is open, so the ballot cannot change."
              : state.frozen
                ? "Zero check in progress. Editing is locked."
                : "Voting is closed. Editing is locked."}
          </div>
        )}
        <div className="deskHead">
          <h1>{settings ? "Settings" : names[tab]}</h1>
          {!settings && (
            <button
              className="minor"
              disabled={blocked || !contested.length}
              onClick={() => view(true)}
            >
              Preview ballot
            </button>
          )}
        </div>
        {settings ? (
          <section className="case preferences">
            <div className="edrow">
              {photo()}
              <div>
                <h3>School name</h3>
                <Field
                  label="School name"
                  value={config.school}
                  disabled={!editable}
                  placeholder="Your School"
                  save={(v) => change((c) => (c.school = v))}
                />
              </div>
            </div>
            <label className="option">
              <input
                type="checkbox"
                checked={!!config.nota}
                disabled={!editable}
                onChange={(e) => change((c) => (c.nota = e.target.checked))}
              />{" "}
              Include “None of these” on every contested post
            </label>
            <h3>Registered teachers</h3>
            {!state.teachers?.some((a) => !state.pending?.includes(a)) && (
              <p role="alert">
                No registered teacher. Laptops cannot start by email.
              </p>
            )}
            {state.teachers?.map((a) => (
              <div key={a} className="edrow">
                {a}
                {state.pending?.includes(a) && " · Pending teacher approval"}
                <button
                  className="minor"
                  disabled={!editable}
                  onClick={() => {
                    if (confirm("Remove " + a + "?")) teachers("remove", a);
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
            {editable && (
              <form
                className="edrow"
                onSubmit={(e) => {
                  e.preventDefault();
                  teachers("invite", email);
                }}
              >
                <input
                  type="email"
                  required
                  placeholder="Teacher email"
                  aria-label="Teacher email"
                  value={email}
                  onChange={(e) => address(e.target.value)}
                />
                <button className="key">Add teacher</button>
              </form>
            )}
            {!readonly && (
              <>
                <h3>One-time backup code</h3>
                <p>
                  Starts one station within 10 minutes. Issuing a new code
                  cancels the previous one.
                </p>
                <button
                  className="minor"
                  onClick={() =>
                    enqueue(async () => issue((await api("issue")).code))
                  }
                >
                  Generate backup code
                </button>{" "}
                {backup && <strong>{backup}</strong>}
              </>
            )}
            {!!state.corrections?.length && (
              <>
                <h3>Corrections during voting</h3>
                {state.corrections.map((r) => (
                  <p key={r.id}>
                    {new Date(r.occurred).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}{" "}
                    IST · {r.description}
                  </p>
                ))}
              </>
            )}
          </section>
        ) : (
          <>
            {posts.map((p, j) => (
              <section
                key={j}
                className={"case postEditor " + (p.hidden ? "hiddenPost" : "")}
              >
                <div className="postHeader">
                  <Field
                    label={"Post " + (j + 1)}
                    value={p.name}
                    placeholder="Post name"
                    disabled={!editable}
                    save={(v) => change((c) => (c.stations[tab][j].name = v))}
                  />
                  {p.hidden && <strong>Hidden</strong>}
                  {editable && (
                    <div className="edrow">
                      <button
                        className="minor"
                        disabled={!j}
                        onClick={() => shiftPost(j, j - 1)}
                      >
                        Move up
                      </button>
                      <button
                        className="minor"
                        disabled={j === posts.length - 1}
                        onClick={() => shiftPost(j, j + 1)}
                      >
                        Move down
                      </button>
                      <button
                        className="minor"
                        onClick={() =>
                          change((c) => (c.stations[tab][j].hidden = !p.hidden))
                        }
                      >
                        {p.hidden ? "Show post" : "Hide post"}
                      </button>
                    </div>
                  )}
                </div>
                {!!p.candidates.length && (
                  <div
                    className={
                      "people " + (p.candidates.length >= 5 ? "dense" : "wide")
                    }
                  >
                    {p.candidates.map((c, i) => (
                      <div
                        className="person"
                        key={c.id}
                        draggable={editable}
                        onDragStart={(e) => {
                          drag.current = [j, i];
                          e.dataTransfer.setData("text/plain", c.id);
                        }}
                        onDragEnd={() => (drag.current = null)}
                        onDragOver={(e) => {
                          if (drag.current?.[0] === j) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (drag.current?.[0] === j)
                            reorder(j, drag.current[1], i);
                          drag.current = null;
                        }}
                      >
                        <span className="serial">{i + 1}</span>
                        {photo(c, p.hidden || c.hidden)}
                        <div className="identity">
                          <Field
                            label={"Candidate " + (i + 1) + " name"}
                            value={c.name}
                            disabled={
                              readonly || c.hidden || (p.hidden && live)
                            }
                            placeholder="Candidate name"
                            save={(v) => candidate(c, "name", v)}
                          />
                          <Field
                            label={"Candidate " + (i + 1) + " class"}
                            value={c.grade || ""}
                            optional
                            disabled={!editable}
                            placeholder="Add class"
                            save={(v) => candidate(c, "grade", v)}
                          />
                        </div>
                        {editable && (
                          <div className="edrow tools">
                            <button
                              aria-label="Move left"
                              title="Move left"
                              className="minor"
                              disabled={!i}
                              onClick={() => reorder(j, i, i - 1)}
                            >
                              ←
                            </button>
                            <button
                              className="minor"
                              onClick={() => {
                                if (
                                  confirm(
                                    "Remove " +
                                      (c.name || "this candidate") +
                                      " from " +
                                      p.name +
                                      "?",
                                  )
                                )
                                  change((v) =>
                                    v.stations[tab][j].candidates.splice(i, 1),
                                  );
                              }}
                            >
                              Remove
                            </button>
                            <button
                              aria-label="Move right"
                              title="Move right"
                              className="minor"
                              disabled={i === p.candidates.length - 1}
                              onClick={() => reorder(j, i, i + 1)}
                            >
                              →
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <div className="edrow addrow">
                  {editable && p.candidates.length < 8 && (
                    <button
                      className="key"
                      onClick={() =>
                        change((c) =>
                          c.stations[tab][j].candidates.push({
                            id: crypto.randomUUID(),
                            name: "",
                            photo: "",
                            hidden: false,
                          }),
                        )
                      }
                    >
                      + Add candidate
                    </button>
                  )}
                  <span>
                    {p.candidates.length === 1
                      ? "Unopposed"
                      : p.candidates.length + " candidates"}
                  </span>
                </div>
              </section>
            ))}
            {editable && posts.length < 20 && (
              <button
                className="minor"
                onClick={() =>
                  change((c) =>
                    c.stations[tab].push({
                      name: "New post",
                      hidden: false,
                      candidates: [],
                    }),
                  )
                }
              >
                + Add post
              </button>
            )}
          </>
        )}
      </div>
      {crop && (
        <Crop
          file={crop.file}
          crest={!crop.person}
          close={() => open(null)}
          save={(value) => {
            open(null);
            if (crop.person) candidate(crop.person, "photo", value);
            else change((c) => (c.logo = value));
          }}
        />
      )}
    </div>
  );
}
function Shield() {
  return (
    <svg aria-hidden viewBox="0 0 80 90">
      <path fill="#1d2433" d="M40 3 75 14V43Q75 70 40 87Q5 70 5 43V14Z" />
    </svg>
  );
}
