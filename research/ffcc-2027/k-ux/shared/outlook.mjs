// Which plan for a team, and how far can anybody see? The two-line rule of f-seasons/REPORT.md section 9, in words. It did as well as a simulation made
// for one team, so nothing is simulated here. On purpose there is no title chance for a later season: only one year ahead was ever checked on real leagues.
const NEXT = { // REAL, 275 leagues, 2019 to 2020 (f-seasons/REPORT.md section 2): where teams end one year later
  top: 'Of 100 teams that finish in the top four, 46 are there again next year. 23 fall to the bottom four.',
  middle: 'A team in the middle ends next year in the top, the middle or the bottom third equally often.',
  bottom: 'Of 100 teams that finish in the bottom four, 45 stay there next year. 37 reach the play-offs.',
};
export function sampleOutlook(league) {
  const { strengthRank: rank, of, playoffPct, titlePct } = league, band = rank <= 4 ? 'top' : rank > of - 4 ? 'bottom' : 'middle', title = titlePct < 1 ? 'under 1%' : titlePct < 5 ? 'under 5%' : titlePct < 10 ? 'about 5 to 10%' : titlePct <= 20 ? '10 to 20%' : 'over 20%';
  const up = { name: 'Go up', do: 'Turn depth into one elite player, or buy producers with picks.', why: 'Over three seasons one of these two led from every start: strong, middling or weak.', cost: 'Later seasons pay for it. After five years about half of the assets are gone.' };
  const sell = { name: 'Sell, then buy', do: 'Sell older producers for youth and picks, for one year, two at most. Then buy.', why: 'Over five seasons this was best, or level with the best, for middling and weak teams.', cost: 'The seasons in which you sell are lost. If you never start buying, nothing is gained.' };
  const stay = { name: 'Go on', do: 'Keep going for it. Turn depth into elite players.', why: 'A strong team loses more by selling than it wins back.', cost: up.cost };
  return {
    league: league.id, rank, of, question: 'How many seasons count for you?',
    choices: [{ seasons: 3, ...up }, { seasons: 5, ...(band === 'top' ? stay : sell) }],
    sight: [
      { when: '2027', how: 'calculated', text: `Play-offs ${playoffPct}%, title ${title}.` },
      { when: '2028', how: 'measured once', text: NEXT[band] },
      { when: '2029 on', how: 'a guess', text: 'Nobody has measured it. No number here.' },
    ],
    coin: 'Going for it and turning depth into elites differ too little to tell apart: a coin flip.', note: 'The plans were compared in a simulated league, not in real ones. Decide again every May.', source: 'f-seasons/REPORT.md, sections 2, 3 and 9',
  };
}
