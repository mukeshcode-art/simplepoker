export const eyes = (y, w = 5, c = '#241018') => `<circle cx="36" cy="${y}" r="${w}" fill="${c}"/><circle cx="64" cy="${y}" r="${w}" fill="${c}"/><circle cx="38" cy="${y - 2}" r="1.6" fill="#fff"/><circle cx="66" cy="${y - 2}" r="1.6" fill="#fff"/>`;

export const ART = {
  fox: `<rect width="100" height="100" fill="#f3d9a4"/><path d="M18 100q32-34 64 0z" fill="#234a6b"/><path d="M16 12l24 20h20l24-20q6 42-34 72Q10 54 16 12z" fill="#e2662a"/><path d="M50 84Q22 64 20 48q20 0 30 16 10-16 30-16-2 16-30 36z" fill="#fff3e2"/><path d="M22 22l12 10-10 8zM78 22l-12 10 10 8z" fill="#5a1f1a"/>${eyes(48)}<ellipse cx="50" cy="78" rx="6" ry="5" fill="#241018"/>`,
  owl: `<rect width="100" height="100" fill="#b9d3d8"/><path d="M14 100V44Q14 24 22 10q12 10 28 10t28-10q8 14 8 34v56z" fill="#7b5237"/><path d="M30 100q0-26 20-26t20 26z" fill="#d9b48a"/><circle cx="34" cy="46" r="18" fill="#f5e3c4"/><circle cx="66" cy="46" r="18" fill="#f5e3c4"/>${eyes(46, 8)}<path d="M43 56h14l-7 15z" fill="#f0a02c"/><g fill="none" stroke="#d6283b" stroke-width="3"><circle cx="34" cy="46" r="18"/><circle cx="66" cy="46" r="18"/></g>`,
  bear: `<rect width="100" height="100" fill="#e9a9a0"/><path d="M8 100q42-36 84 0z" fill="#2f6b57"/><circle cx="22" cy="24" r="14" fill="#5b3424"/><circle cx="78" cy="24" r="14" fill="#5b3424"/><circle cx="22" cy="24" r="7" fill="#b9805f"/><circle cx="78" cy="24" r="7" fill="#b9805f"/><circle cx="50" cy="50" r="37" fill="#6f422d"/><ellipse cx="50" cy="64" rx="19" ry="15" fill="#d9ab84"/>${eyes(43, 4.5)}<ellipse cx="50" cy="57" rx="7" ry="5" fill="#241018"/><path d="M42 68q8 7 16 0" fill="none" stroke="#241018" stroke-width="3" stroke-linecap="round"/>`,
  cat: `<rect width="100" height="100" fill="#8c3a5c"/><path d="M18 8l22 16h20L82 8q8 26 4 46Q80 88 50 88T14 54Q10 34 18 8z" fill="#f0e2d0"/><path d="M60 24L82 8q8 26 4 46-6 6-16 2-14-12-10-32z" fill="#d98a3c"/><path d="M22 18l10 9-10 9zM78 18l-10 9 10 9z" fill="#e58f94"/><ellipse cx="35" cy="50" rx="8" ry="6" fill="#58b368"/><ellipse cx="65" cy="50" rx="8" ry="6" fill="#58b368"/><ellipse cx="35" cy="50" rx="2.4" ry="6" fill="#241018"/><ellipse cx="65" cy="50" rx="2.4" ry="6" fill="#241018"/><path d="M45 63h10l-5 6z" fill="#c4485a"/><path d="M50 69q-5 8-11 4m11-4q5 8 11 4" fill="none" stroke="#241018" stroke-width="2.5"/>`,
  frog: `<rect width="100" height="100" fill="#f7cf6b"/><path d="M14 100q36-30 72 0z" fill="#d6283b"/><circle cx="28" cy="28" r="17" fill="#5fa03a"/><circle cx="72" cy="28" r="17" fill="#5fa03a"/><ellipse cx="50" cy="57" rx="42" ry="30" fill="#6fb544"/><circle cx="28" cy="28" r="11" fill="#fff"/><circle cx="72" cy="28" r="11" fill="#fff"/><circle cx="30" cy="29" r="5.5" fill="#241018"/><circle cx="70" cy="29" r="5.5" fill="#241018"/><path d="M20 58q30 26 60 0" fill="none" stroke="#2f5a1e" stroke-width="4" stroke-linecap="round"/><circle cx="45" cy="49" r="2" fill="#2f5a1e"/><circle cx="55" cy="49" r="2" fill="#2f5a1e"/>`
};

export const POS = {
  1: [[50, 13]],
  2: [[22, 18], [78, 18]],
  3: [[14, 65], [50, 13], [86, 65]],
  4: [[14, 65], [22, 18], [78, 18], [86, 65]],
  5: [[14, 65], [14, 21], [50, 11], [86, 21], [86, 65]]
};

export const rankRows = [['Royal flush', [48, 44, 40, 36, 32]], ['Straight flush', [29, 25, 21, 17, 13]], ['Four of a kind', [44, 45, 46, 47, 8]], ['Full house', [40, 41, 42, 16, 17]], ['Flush', [50, 38, 26, 14, 6]], ['Straight', [32, 29, 26, 23, 16]], ['Three of a kind', [36, 37, 38, 20, 3]], ['Two pair', [48, 49, 28, 31, 12]], ['Pair', [44, 45, 34, 19, 4]], ['High card', [48, 41, 26, 15, 4]]];
