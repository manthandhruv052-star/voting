// Disposable, browser-only rehearsal adapter. Never accepts or verifies live credentials.
import { names } from "./model";
export { names };
export const school = "Vidya Valley School";
export const colours = ["#1D2433", "#A8141A", "#153F94", "#0C5F36", "#F2B705"];
export const phases = [
  "Practice",
  "Not open",
  "Closed",
  "No candidates",
] as const;
export type Mode = (typeof phases)[number];
export type Person = {
  name: string;
  grade: string;
  serial: number;
  none?: boolean;
};
export type Race = { title: string; people: Person[] };
const namesPool = [
  "Aarav Sharma",
  "Rohan Deshmukh",
  "Vihaan Nair",
  "Aditya Venkatesh Subramanian Krishnamurthy",
  "Kabir Singh",
  "Ishaan Verma",
  "Neil Joshi",
  "Dhruv Patel",
  "Meera Iyer",
  "Ananya Lakshmi Venkataraman Narayanaswamy",
  "Dev Shah",
  "Zoya Khan",
  "Arjun Rao",
  "Tara Kapoor",
  "Nisha Reddy",
  "Reyansh Jain",
  "Ira Banerjee",
  "Kavya Menon",
  "Sahil Das",
  "Riya Bhat",
  "Yash Malhotra",
  "Diya Kulkarni",
  "Aditi Sen",
  "Anish Roy",
  "Avni Gupta",
  "Sia Thomas",
  "Kiran Mehta",
  "Ravi Pillai",
  "Pari Bose",
  "Akash Kumar",
  "Riddhi Bansal",
  "Om Saxena",
  "Naina Ali",
  "Varun Kaur",
  "Maya Dutta",
];
const sizes = [
  [4, 3],
  [8, 2],
  [3, 4],
  [2, 1],
  [4, 8],
];
export function races(i: number, nota: boolean): Race[] {
  const offset = sizes
    .slice(0, i)
    .flat()
    .reduce((a, b) => a + b, 0);
  return sizes[i]
    .map((size, j) => {
      const people: Person[] = Array.from({ length: size }, (_, k) => ({
        serial: k + 1,
        name: namesPool[(offset + j * sizes[i][0] + k) % namesPool.length],
        grade: "Class " + (j ? 9 : 10) + " " + ["A", "B", "C"][k % 3],
      }));
      if (size > 1 && nota)
        people.push({
          name: "None of these",
          grade: "",
          serial: size + 1,
          none: true,
        });
      return {
        title: i
          ? names[i] + (j ? " Deputy Head" : " Head")
          : j
            ? "Deputy Head Boy"
            : "Head Boy",
        people,
      };
    })
    .filter((p) => p.people.length > 1);
}
const key = "school-rehearsal-v2";
export const day = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
type Station = {
  day: string;
  id: number;
  mode: Mode;
  nota: boolean;
  count: number;
  grant?: string;
  last?: string;
};
export const data = {
  registered(email: string) {
    return email.trim().toLowerCase() === "teacher@example.org";
  },
  code() {
    return String(100000 + Math.floor(Math.random() * 900000));
  },
  accepts(value: string) {
    return value === "practice";
  },
  read(): Station | null {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const record = JSON.parse(raw);
    return record.day === day() ? record : null;
  },
  save(state: Station) {
    localStorage.setItem(key, JSON.stringify(state));
    return state;
  },
  setup(id: number, mode: Mode, nota: boolean) {
    return this.save({
      id,
      mode,
      nota,
      count: Number(localStorage.getItem(key + day() + id) || 0),
      day: day(),
    });
  },
  reset() {
    localStorage.removeItem(key);
  },
  unlock() {
    const s = this.read();
    if (!s || s.mode !== "Practice" || s.grant) throw Error();
    return this.save({ ...s, grant: crypto.randomUUID() });
  },
  cancel() {
    const s = this.read();
    if (s) this.save({ ...s, grant: undefined });
  },
  async cast(id: string, answers: number[]) {
    return navigator.locks.request(key, async () => {
      const s = this.read();
      if (!s || s.mode !== "Practice") throw Error();
      if (s.last === id) return s;
      const posts = races(s.id, s.nota);
      if (
        s.grant !== id ||
        posts.length !== answers.length ||
        posts.some((p, i) => !p.people[answers[i]])
      )
        throw Error();
      const result = this.save({
        ...s,
        grant: undefined,
        last: id,
        count: s.count + 1,
      });
      localStorage.setItem(key + day() + s.id, String(result.count));
      return result;
    });
  },
};
