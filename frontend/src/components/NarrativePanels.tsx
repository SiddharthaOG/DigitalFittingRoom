type Props = { photoReady: boolean; photoName: string; onPhotoChange: (file?: File) => void };
const acts = [
  ["01", "The problem", "You find the piece. You picture the moment. But the image on the screen can never tell you how it will feel on you.", "A beautiful guess is still a guess."],
  ["02", "The search", "A garment is more than a product shot. Shape, proportion and presence are part of the decision.", "Give the garment a place to become."],
  ["03", "The solution", "The room prepares your look while the scene keeps moving. A new kind of fitting experience is taking form.", "The experience should never wait on the machine."],
  ["04", "The user", "The final frame belongs to you. A more personal way to see the possibilities before you decide.", "Find your fit. Make it yours."],
] as const;

export function NarrativePanels({ photoReady, photoName, onPhotoChange }: Props) {
  return (
    <div className="story-scroll">
      {acts.map(([number, title, copy, note], index) => (
        <section className={"story-panel story-panel-" + (index + 1)} key={number}>
          <div className="story-copy">
            <p className="act-kicker">ACT {number} <span>/</span> {title.toUpperCase()}</p>
            <h1>{title}<span>.</span></h1>
            <p className="story-description">{copy}</p>
            <p className="story-note">{note}</p>
            {index === 1 && (
              <div className="photo-picker">
                <label className="upload-control">
                  <span aria-hidden="true">+</span> ADD PHOTO
                  <input type="file" accept="image/*" onChange={(e) => onPhotoChange(e.currentTarget.files?.[0])} />
                </label>
                <button className="demo-control" onClick={() => onPhotoChange()}>Use demo model</button>
                <p className="photo-status" aria-live="polite">
                  <span className={photoReady ? "status-dot ready" : "status-dot"} />
                  {photoReady ? photoName : "Choose an image to continue"}
                </p>
                <p className="privacy-note">Phase 1 preview only. No photo is uploaded in this phase.</p>
              </div>
            )}
            {index === 3 && (
              <div className="result-preview">
                <span className="result-label">YOUR FITTING ROOM</span>
                <span className="result-line" />
                <span className="result-copy">A new perspective is waiting.</span>
              </div>
            )}
          </div>
          <span className="act-index">{number} / 04</span>
        </section>
      ))}
    </div>
  );
}
