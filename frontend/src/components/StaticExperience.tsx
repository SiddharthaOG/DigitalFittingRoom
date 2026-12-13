type Props = { onPlay: () => void };
const moments = [
  ["01 / THE PROBLEM", "A beautiful guess is still a guess."],
  ["02 / THE SEARCH", "Give the garment a place to become."],
  ["03 / THE SOLUTION", "The experience should never wait on the machine."],
  ["04 / THE USER", "Find your fit. Make it yours."],
];
export function StaticExperience({ onPlay }: Props) {
  return <div className="static-experience">
    <div className="static-intro"><p className="act-kicker">A MORE PERSONAL WAY TO TRY</p><h1>Your fitting room<span>.</span></h1>
      <p>Explore the four acts without motion. Opt in to 3D whenever you like.</p>
      <button className="primary-control" onClick={onPlay}>Play 3D experience <span>↗</span></button>
    </div>
    <div className="static-moments">{moments.map(([label, title]) => <article key={label}><span>{label}</span><h2>{title}</h2></article>)}</div>
  </div>;
}
