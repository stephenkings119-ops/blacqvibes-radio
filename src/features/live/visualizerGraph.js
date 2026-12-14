let sharedGraph = null;

export function getSharedGraph() {
  return sharedGraph;
}

export function ensureSharedGraph(audio) {
  if (!audio || typeof window === "undefined") return null;
  if (sharedGraph) {
    return sharedGraph.element === audio ? sharedGraph : null;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  const context = new AudioContextClass();
  const source = context.createMediaElementSource(audio);
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.82;
  source.connect(analyser);
  analyser.connect(context.destination);

  sharedGraph = {
    analyser,
    context,
    element: audio,
    frequencyData: new Uint8Array(analyser.frequencyBinCount),
    source,
    timeDomainData: new Uint8Array(analyser.fftSize),
  };
  return sharedGraph;
}
