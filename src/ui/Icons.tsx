const paths = {
  trend: 'M3 4v16h18 M6 14l5-6 4 4 6-7',
  target: 'M20.8 10a9 9 0 1 1-6.8-6.8M16.96 11.4a5 5 0 1 1-4.36-4.36M12 12l6-6m-1 1V4l3-3v3h3l-3 3z',
  table: 'M3 4h18v16H3z M8 9h8v6H8z M3 4l5 5m13-5-5 5M3 20l5-5m13 5-5-5',
  history: 'M3 11a9 9 0 1 1 2 7 M3 4v7h6 M12 7v5l4 2',
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6',
  set: 'M4 6h3m4 0h9 M4 12h9m4 0h3 M4 18h3m4 0h9 M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M13 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M7 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M6 18 18 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  export: 'M5 15v5h14v-5M12 3v12m-5-5 5 5 5-5',
  chart: 'M5 20v-6m7 6V4m7 16V9',
  eye: 'M2 12q10-16 20 0-10 16-20 0 M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  info: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5m0-9v.6',
  star: 'M12 2Q11 11 2 12q9 1 10 10 1-9 10-10Q13 11 12 2z M19 2v5m-2.5-2.5h5',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
};
export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Logo() {
  return (
    <svg width="38" height="38" viewBox="0 0 40 40" fill="none">
      <rect x="5" y="2" width="30" height="36" rx="7" fill="#b27b42" />
      <rect x="5" y="2" width="30" height="32" rx="6" fill="#ffe2a4" />
      <path fill="#16423e" d="m9 11 10 4 5-7 7-1-5 4-2 8 7 6-9-2-7 6 2-8z" />
      <path fill="#c04430" d="m23 9 1-3 5 1-4 2z" />
    </svg>
  );
}
