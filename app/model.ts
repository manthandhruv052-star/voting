export const names = [
  "School",
  "Red House",
  "Blue House",
  "Green House",
  "Yellow House",
];
export const tones = ["#5045c9", "#c63844", "#1865c8", "#088462", "#a76a02"];
export type Candidate = {
  grade?: string;
  none?: boolean;
  id: string;
  name: string;
  photo: string;
  hidden: boolean;
};
export type Post = { name: string; hidden: boolean; candidates: Candidate[] };
export type Config = {
  nota?: boolean;
  school: string;
  title: string;
  logo: string;
  stations: Post[][];
};
export type State = {
  corrections?: Array<{ id: string; occurred: string; description: string }>;
  phase: "Practice" | "Open" | "Closed";
  role?: "station" | "teacher" | "moderator" | "gate" | "setup";
  frozen?: boolean;
  seen?: boolean;
  erased?: boolean;
  empty?: boolean;
  count?: number;
  stations?: Array<{
    id: number;
    active: boolean;
    busy: boolean;
    ballots: number;
    cancelled: number;
  }>;
  history?: Array<{ actor: string; action: string; occurred: string }>;
  school: string;
  title: string;
  logo?: string;
  station?: number;
  posts?: Post[];
  grant?: string;
  lock?: string;
  config?: Config;
  teachers?: string[];
  active?: number[];
  totals?: Record<string, number>;
  zeros?: string[];
  version?: string;
  pending?: string[];
};
export const initial: State = {
  school: "Your School",
  title: "Student Council Election",
  phase: "Practice",
};
export function visible(posts: Post[]) {
  return posts
    .filter((p) => !p.hidden)
    .map((p) => ({ ...p, candidates: p.candidates.filter((c) => !c.hidden) }));
}
export function sample(station: number): Post[] {
  return (
    station === 0
      ? ["Head Boy", "Deputy Head Boy"]
      : [names[station] + " Head", names[station] + " Deputy Head"]
  ).map((name, n) => ({
    name,
    hidden: false,
    candidates: (station === 0
      ? ["Aarav", "Kabir", "Rohan", "Arjun", "Dev", "Vihaan"]
      : ["Isha", "Kabir", "Anaya", "Arjun", "Diya", "Vihaan"]
    )
      .slice(n * 3, n * 3 + 3)
      .map((name, i) => ({
        id: String(n * 3 + i),
        name,
        photo: "",
        hidden: false,
      })),
  }));
}
