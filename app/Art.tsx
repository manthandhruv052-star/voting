import { Sun } from "lucide-react";
const palettes = [
  ["#edebff", "#dcd9ff", "#c9c3fc", "#6558dc", "#373091"],
  ["#ffedeb", "#ffd9d6", "#ffc4c2", "#fa5c58", "#bb203b"],
  ["#e4f4ff", "#cce9ff", "#b2dcff", "#389aff", "#154fc3"],
  ["#e3f8ee", "#c9f2df", "#a4e7c9", "#21bd87", "#047653"],
  ["#fff6d8", "#ffecb0", "#ffde83", "#ffca36", "#eb8900"],
];
function Emblem({ index: i }: { index: number }) {
  if (i === 1)
    return (
      <path
        d="M33 7 43 0 47 9 59 13 57 19 74 29 69 40 52 37 48 44 63 43 61 51 48 53 55 67 37 57 32 74 20 55 9 64 13 43 1 46 12 27 1 27 20 10 14 6ZM44 18l9 5-8 1Z"
        fillRule="evenodd"
      />
    );
  if (i === 2)
    return (
      <path
        d="M6 2Q20 14 35 13L43 9 54 13 66 14Q77 16 76 28L68 24 58 30 51 53 59 50 38 72 18 58 28 56 7 46 21 43 1 32 17 32 0 17 19 20ZM41 18 52 20 47 24 43 23Z"
        fillRule="evenodd"
      />
    );
  if (i === 3)
    return (
      <g>
        <path d="M36 76V57L20 45Q6 43 5 32L19 34Q6 26 7 11L14 16 15 1 22 22Q30 29 28 7L34 15Q34 30 27 35L32 40 39 39 43 43 52 37 69 34 60 45 72 56 67 63 52 60 47 76Z" />
        <path d="M45 39Q61 32 58 8L53 16 50 4 48 21 40 15 42 25 49 29 39 36Z" />
      </g>
    );
  return <Sun size={76} strokeWidth={2.2} />;
}
function School() {
  return (
    <g strokeLinejoin="round">
      {[36, 156].map((x) => (
        <g key={x}>
          <rect x={x} y="99" width="48" height="53" fill="#8175ed" />
          <path d={`M${x - 4} 100h56l-9-14h-38z`} fill="#433891" />
          {[0, 1].map((a) =>
            [0, 1].map((b) => (
              <rect
                key={a + "," + b}
                x={x + 8 + a * 19}
                y={107 + 22 * b}
                width="11"
                height="15"
                rx="1"
                fill="#fff6d7"
              />
            )),
          )}
        </g>
      ))}
      <path d="M120 68V27" stroke="#3b348f" strokeWidth="3" />
      <path d="M121 27q11-6 25 1l-6 6 6 8q-13-5-25 0Z" fill="#ff8467" />
      <path d="M78 153V82l42-25 42 25v71Z" fill="#fdfaff" />
      <path
        d="M69 86 120 53 171 86"
        stroke="#5144b6"
        strokeWidth="8"
        fill="none"
      />
      <circle
        cx="120"
        cy="82"
        r="11"
        fill="#fff"
        stroke="#5b4ec4"
        strokeWidth="3"
      />
      <path d="M120 75v7l5 2" stroke="#423793" strokeWidth="2" fill="none" />
      <path d="M74 101h92M72 152h96" stroke="#5648bd" strokeWidth="6" />
      <path
        d="M87 105v44M99 105v44M141 105v44M153 105v44"
        stroke="#bbb2f8"
        strokeWidth="6"
      />
      <path fill="#483e9c" d="M108 149v-26a12 12 0 0 1 24 0v26Z" />
      <path d="M64 157h112" stroke="#8478ea" strokeWidth="5" />
      {[28, 212].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="121" rx="13" ry="26" fill="#7164d5" />
          <path d={`M${x} 117v38`} stroke="#473c99" strokeWidth="4" />
          <circle cx={x - 6} cy="148" r="10" fill="#9389ef" />
          <circle cx={x + 7} cy="150" r="7" fill="#8075dc" />
        </g>
      ))}
    </g>
  );
}
export function Art({ index: i }: { index: number }) {
  const [bg, mid, base, light, dark] = palettes[i];
  return (
    <svg
      viewBox="0 0 240 184"
      className="art"
      aria-hidden
      style={{ background: bg }}
    >
      <defs>
        <linearGradient id={"g" + i} x1="0" x2=".7" y2="1">
          <stop stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      <circle cx="120" cy="95" r="75" fill="white" opacity=".4" />
      <path
        d="M-5 71H58Q57 62 45 62Q35 36 14 61Q-2 58-5 71M180 56H248Q245 45 233 46Q221 26 207 45Q187 42 180 56"
        fill="white"
        opacity=".92"
      />
      <path d="M-4 121Q57 112 120 144Q179 109 244 105V190H-4Z" fill={mid} />
      <path d="M-4 134Q100 180 244 130V190H-4Z" fill={base} />
      <ellipse
        cx="120"
        cy="159"
        rx={i ? 55 : 99}
        ry="6"
        fill={dark}
        opacity=".12"
      />
      {i === 0 ? (
        <School />
      ) : (
        <>
          {[0, 1].map((s) => (
            <g
              key={s}
              transform={s ? "translate(240) scale(-1 1)" : ""}
              fill={dark}
              opacity=".65"
            >
              <path
                d="M85 149Q43 131 39 88"
                stroke={dark}
                strokeWidth="2"
                fill="none"
              />
              {[0, 1, 2, 3].map((j) => (
                <path
                  key={j}
                  transform={`translate(${41 + j * j * 2.2} ${99 + j * 14}) rotate(${-12 - j * 13})`}
                  d="M0 0Q-12-7-10-17Q0-12 0 0M1 1Q0-9 10-14Q11-5 1 1"
                />
              ))}
            </g>
          ))}
          <path
            d="M120 24Q143 40 181 42V81Q180 130 120 156Q60 130 59 81V42Q97 40 120 24Z"
            fill={dark}
          />
          <path
            d="M120 21Q143 37 181 39V78Q180 127 120 153Q60 127 59 78V39Q97 37 120 21Z"
            fill={`url(#g${i})`}
          />
          <path
            d="M120 30Q141 43 173 46V78Q173 121 120 145Q67 121 67 78V46Q99 43 120 30Z"
            stroke="white"
            strokeOpacity=".87"
            strokeWidth="2.6"
            fill="none"
          />
          <path
            d="M120 31Q100 43 69 47V77Q69 119 120 143Z"
            fill="white"
            opacity=".12"
          />
          <g fill="white" color="white" transform="translate(82 50)">
            <Emblem index={i} />
          </g>
        </>
      )}
    </svg>
  );
}
export function Portrait({ id }: { id: number }) {
  const hair = ["#302543", "#40232c", "#402336"][id % 3],
    skin = ["#ecae7a", "#ac674a", "#d99262"][id % 3];
  return (
    <svg aria-hidden viewBox="0 0 180 154">
      <rect width="180" height="154" fill={palettes[id % 5][0]} />
      <path d="M25 160Q28 114 90 114T155 160" fill={palettes[id % 5][3]} />
      <circle cx="90" cy="68" r="48" fill={hair} />
      <rect x="50" y="35" width="80" height="89" rx="39" fill={skin} />
      <path
        d={
          id % 2
            ? "M47 61Q39 17 91 18T133 67L112 42Q82 67 47 61"
            : "M44 74Q40 14 91 19Q138 12 135 62Q110 64 83 43Q68 67 44 74"
        }
        fill={hair}
      />
      <circle cx="74" cy="80" r="4" />
      <circle cx="106" cy="80" r="4" />
      <path
        d="M79 98q11 12 22 0"
        fill="none"
        stroke="#502c2d"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
