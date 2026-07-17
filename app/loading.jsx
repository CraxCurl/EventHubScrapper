export default function Loading() {
  return <main className="app-loading-screen" aria-label="Loading VITC Event Radar">
    <div className="loading-symbol">◈</div>
    <p className="eyebrow">// VITC EVENT RADAR</p>
    <h1>FINDING WHAT'S<br/><i>HAPPENING.</i></h1>
    <div className="loading-track"><span/></div>
    <p className="loading-copy">CONNECTING TO EVENTHUB</p>
  </main>;
}
