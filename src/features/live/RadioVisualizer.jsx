import { useEffect, useRef, useState } from "react";
import StatusBadge from "../../components/ui/StatusBadge";
import { useRadioPlayer } from "./useRadioPlayer";
import { selectBarLevels, smoothLevels } from "./visualizerBars";
import "./radio-visualizer.css";

let sharedGraph = null;

function ensureGraph(audio) {
  if (!audio) return null;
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

function RadioVisualizer({ artworkUrl, badgeLabel, badgeStatus = "live", subtitle, title }) {
  const { audioRef, isPlaying } = useRadioPlayer();
  const canvasRef = useRef(null);
  const levelsRef = useRef([]);
  const isPlayingRef = useRef(false);
  const [hasGraph, setHasGraph] = useState(false);
  const [failedArtworkUrl, setFailedArtworkUrl] = useState(null);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const resume = () => {
      sharedGraph?.context.resume?.().catch(() => {});
    };
    window.addEventListener("pointerdown", resume);
    return () => window.removeEventListener("pointerdown", resume);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const drawing = canvas.getContext("2d");
    if (!drawing) return undefined;

    let cancelled = false;
    let rafId = null;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function barCount() {
      return Math.max(24, Math.min(64, Math.round(canvas.clientWidth / 14) || 32));
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(rect.width * scale));
      canvas.height = Math.max(1, Math.round(rect.height * scale));
    }

    function drawFrame(levels, waveData) {
      const width = canvas.width;
      const height = canvas.height;
      if (!width || !height) return;
      const scale = width / Math.max(1, canvas.clientWidth);
      const baseline = Math.round(height * 0.68);
      const maxBarHeight = height * 0.56;
      const count = Math.max(1, levels.length);
      const gap = Math.max(2 * scale, width * 0.006);
      const barWidth = Math.max(1, (width - gap * (count + 1)) / count);

      drawing.clearRect(0, 0, width, height);

      const gradient = drawing.createLinearGradient(0, baseline, 0, baseline - maxBarHeight);
      gradient.addColorStop(0, "#8f0f24");
      gradient.addColorStop(0.55, "#c8102e");
      gradient.addColorStop(1, "#ff5468");
      const reflectionGradient = drawing.createLinearGradient(0, baseline, 0, height);
      reflectionGradient.addColorStop(0, "rgba(200, 16, 46, 0.35)");
      reflectionGradient.addColorStop(1, "rgba(200, 16, 46, 0)");

      for (let index = 0; index < count; index += 1) {
        const level = Math.min(1, Math.max(0, levels[index] || 0));
        const barHeight = Math.max(height * 0.014, level * maxBarHeight);
        const x = gap + index * (barWidth + gap);

        drawing.fillStyle = gradient;
        drawing.fillRect(x, baseline - barHeight, barWidth, barHeight);

        drawing.fillStyle = "rgba(255, 140, 150, 0.85)";
        drawing.fillRect(x, baseline - barHeight, barWidth, Math.max(1.5 * scale, height * 0.008));

        drawing.fillStyle = reflectionGradient;
        drawing.fillRect(x, baseline + 2 * scale, barWidth, barHeight * 0.42);
      }

      drawing.fillStyle = "rgba(255, 255, 255, 0.16)";
      drawing.fillRect(0, baseline, width, Math.max(1, scale));

      if (waveData && waveData.length > 1) {
        drawing.beginPath();
        drawing.strokeStyle = "rgba(255, 255, 255, 0.38)";
        drawing.lineWidth = Math.max(1, 1.1 * scale);
        for (let index = 0; index < waveData.length; index += 1) {
          const x = (index / (waveData.length - 1)) * width;
          const y = baseline + ((waveData[index] - 128) / 128) * maxBarHeight * 0.32;
          if (index === 0) drawing.moveTo(x, y);
          else drawing.lineTo(x, y);
        }
        drawing.stroke();
      }
    }

    function drawIdle() {
      const count = barCount();
      levelsRef.current = new Array(count).fill(0.03);
      drawFrame(levelsRef.current, null);
    }

    function step() {
      rafId = null;
      if (cancelled) return;
      const graph = sharedGraph;
      if (!graph) return;

      graph.analyser.getByteFrequencyData(graph.frequencyData);
      const targets = selectBarLevels(graph.frequencyData, barCount());
      levelsRef.current = smoothLevels(levelsRef.current, targets);
      graph.analyser.getByteTimeDomainData(graph.timeDomainData);
      drawFrame(levelsRef.current, graph.timeDomainData);

      const peak = levelsRef.current.reduce((max, level) => Math.max(max, level), 0);
      if (!reducedMotion && (isPlayingRef.current || peak > 0.015)) {
        rafId = requestAnimationFrame(step);
      } else if (!isPlayingRef.current) {
        drawIdle();
      }
    }

    function startLoop() {
      if (rafId !== null || cancelled) return;
      if (reducedMotion) {
        step();
        return;
      }
      rafId = requestAnimationFrame(step);
    }

    resize();
    drawIdle();

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (!sharedGraph) drawIdle();
    });
    resizeObserver.observe(canvas);

    if (isPlaying && audioRef.current) {
      try {
        const graph = ensureGraph(audioRef.current);
        if (graph) {
          graph.context.resume?.().catch(() => {});
          setHasGraph(true);
          startLoop();
        }
      } catch {
        setHasGraph(false);
      }
    } else if (sharedGraph && !reducedMotion) {
      startLoop();
    }

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [audioRef, isPlaying]);

  const failedArtwork = Boolean(artworkUrl) && failedArtworkUrl === artworkUrl;

  return (
    <section aria-label="Live audio visualizer" className="radio-visualizer">
      <div className="radio-visualizer__top">
        <div className="radio-visualizer__identity">
          <div className="radio-visualizer__artwork">
            {artworkUrl && !failedArtwork ? (
              <img
                alt={`${title || "Track"} artwork`}
                onError={() => setFailedArtworkUrl(artworkUrl)}
                src={artworkUrl}
              />
            ) : (
              <img alt="" className="radio-visualizer__logo-fallback" src="/logo.png" />
            )}
          </div>
          <div className="radio-visualizer__meta">
            <span className="radio-visualizer__eyebrow">BLACQVIBES RADIO · LIVE VISUALIZER</span>
            <h2 className="radio-visualizer__title">{title || "BlacqVibes Radio"}</h2>
            {subtitle && <p className="radio-visualizer__subtitle">{subtitle}</p>}
          </div>
        </div>
        <div className="radio-visualizer__brand">
          <img alt="BlacqVibes Radio" className="radio-visualizer__logo" src="/logo.png" />
          {badgeLabel && <StatusBadge status={badgeStatus}>{badgeLabel}</StatusBadge>}
        </div>
      </div>

      <div className="radio-visualizer__stage">
        <canvas aria-hidden="true" className="radio-visualizer__canvas" ref={canvasRef} />
        {!hasGraph && (
          <p className="radio-visualizer__hint">
            {isPlaying ? "Starting visualizer" : "Press play — the visualizer reacts to the live audio"}
          </p>
        )}
      </div>
    </section>
  );
}

export default RadioVisualizer;
