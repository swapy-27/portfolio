import { useId, useState } from "react";

interface CalcState {
  params: number; // billions of parameters
  bytesPerWeight: number;
  bandwidth: number; // GB/s
  tflops: number; // peak compute, TFLOPS
}

const PRESETS: { id: string; label: string; state: CalcState }[] = [
  {
    id: "m4-qwen",
    label: "Qwen2.5-1.5B Q4_K_M · M4",
    state: { params: 1.544, bytesPerWeight: 0.635, bandwidth: 120, tflops: 4.3 },
  },
  {
    id: "m4-llama8b",
    label: "Llama 3.1 8B BF16 · M4",
    state: { params: 8.03, bytesPerWeight: 2, bandwidth: 120, tflops: 4.3 },
  },
  {
    id: "h100-llama8b",
    label: "Llama 3.1 8B BF16 · H100",
    state: { params: 8.03, bytesPerWeight: 2, bandwidth: 3350, tflops: 989 },
  },
];

// Slider ranges (params, bandwidth and compute use a log scale so small laptops and big GPUs both fit)
const PARAMS_MIN = 0.5;
const PARAMS_MAX = 70;
const BW_MIN = 32;
const BW_MAX = 4096;
const TF_MIN = 1;
const TF_MAX = 1024;

const toSlider = (v: number, min: number, max: number) =>
  Math.min(100, Math.max(0, (Math.log(v / min) / Math.log(max / min)) * 100));
const fromSlider = (t: number, min: number, max: number) =>
  min * Math.pow(max / min, t / 100);

const fmt = (v: number, digits = 2) => v.toFixed(digits);
const trim = (v: number) => Number(v.toPrecision(4)).toLocaleString("en-US");

const RooflineCalculator = () => {
  const [state, setState] = useState<CalcState>(PRESETS[0].state);
  const uid = useId();
  const { params, bytesPerWeight, bandwidth, tflops } = state;

  const set = (patch: Partial<CalcState>) => setState((prev) => ({ ...prev, ...patch }));

  // The roofline math — identical to the formulas in the post.
  const weightGB = params * bytesPerWeight; // B params × bytes/weight = GB (decimal)
  const readMs = (weightGB / bandwidth) * 1000; // GB ÷ GB/s = seconds → ms
  const mathMs = (2 * params) / tflops; // params in B → GFLOP; TFLOPS = GFLOP/ms → ms
  const passMs = Math.max(readMs, mathMs);
  const ceiling = 1000 / passMs; // tokens / second, one token per pass
  const ridge = (tflops * 1000) / bandwidth; // FLOPs per byte at the ridge
  const intensity = 2 / bytesPerWeight; // 2 FLOPs per weight read
  const crossover = ridge / intensity; // tokens per pass where math overtakes reads
  const memoryBound = readMs >= mathMs;

  const activePreset = PRESETS.find(
    (p) =>
      p.state.params === params &&
      p.state.bytesPerWeight === bytesPerWeight &&
      p.state.bandwidth === bandwidth &&
      p.state.tflops === tflops
  )?.id;

  const crossoverLabel =
    crossover < 10 ? fmt(crossover, 1) : Math.round(crossover).toLocaleString("en-US");

  return (
    <section className="calc" aria-labelledby={`${uid}-title`}>
      <div className="calc-eyebrow">Try the formula</div>
      <h3 id={`${uid}-title`} className="calc-title">
        Roofline calculator
      </h3>
      <p className="calc-sub">
        Change the machine or the model. Weight size, decode floor, single-stream ceiling and the
        crossover update live.
      </p>

      <div className="calc-presets" role="group" aria-label="Presets">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`calc-preset${activePreset === p.id ? " is-active" : ""}`}
            aria-pressed={activePreset === p.id}
            onClick={() => setState(p.state)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="calc-body">
        <div className="calc-controls">
          <div className="calc-control">
            <div className="calc-control-top">
              <label htmlFor={`${uid}-bw`}>Memory bandwidth</label>
              <output htmlFor={`${uid}-bw`} className="calc-output">
                {bandwidth.toLocaleString("en-US")} GB/s
              </output>
            </div>
            <input
              id={`${uid}-bw`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={toSlider(bandwidth, BW_MIN, BW_MAX)}
              onChange={(e) =>
                set({ bandwidth: Math.round(fromSlider(Number(e.target.value), BW_MIN, BW_MAX)) })
              }
            />
            <div className="calc-hint">Apple M4 ≈ 120 · H100 ≈ 3,350 GB/s</div>
          </div>

          <div className="calc-control">
            <div className="calc-control-top">
              <label htmlFor={`${uid}-params`}>Parameters</label>
              <output htmlFor={`${uid}-params`} className="calc-output">
                {trim(params)} B
              </output>
            </div>
            <input
              id={`${uid}-params`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={toSlider(params, PARAMS_MIN, PARAMS_MAX)}
              onChange={(e) =>
                set({
                  params: Number(fromSlider(Number(e.target.value), PARAMS_MIN, PARAMS_MAX).toPrecision(3)),
                })
              }
            />
            <div className="calc-hint">Qwen2.5-1.5B = 1.544 B · Llama 3.1 8B = 8.03 B</div>
          </div>

          <div className="calc-control">
            <div className="calc-control-top">
              <label htmlFor={`${uid}-bytes`}>Bytes per weight</label>
              <output htmlFor={`${uid}-bytes`} className="calc-output">
                {fmt(bytesPerWeight, 3)} B · {fmt(bytesPerWeight * 8, 1)} bits
              </output>
            </div>
            <input
              id={`${uid}-bytes`}
              type="range"
              min={0.5}
              max={4}
              step={0.025}
              value={bytesPerWeight}
              onChange={(e) => set({ bytesPerWeight: Number(e.target.value) })}
            />
            <div className="calc-hint">Q4_K_M ≈ 0.635 · Q8_0 ≈ 1.06 · BF16 = 2 · FP32 = 4</div>
          </div>

          <div className="calc-control">
            <div className="calc-control-top">
              <label htmlFor={`${uid}-tf`}>Peak compute</label>
              <output htmlFor={`${uid}-tf`} className="calc-output">
                {Number(tflops.toPrecision(3)).toLocaleString("en-US")} TFLOPS
              </output>
            </div>
            <input
              id={`${uid}-tf`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={toSlider(tflops, TF_MIN, TF_MAX)}
              onChange={(e) =>
                set({
                  tflops: Number(fromSlider(Number(e.target.value), TF_MIN, TF_MAX).toPrecision(3)),
                })
              }
            />
            <div className="calc-hint">M4 GPU ≈ 4.3 · H100 ≈ 989 TFLOPS (FP32 / BF16 dense)</div>
          </div>
        </div>

        <div className="calc-results">
          <div className="calc-tiles">
            <div className="calc-tile">
              <div className="calc-tile-value">
                {fmt(weightGB)} <small>GB</small>
              </div>
              <div className="calc-tile-label">weights read per pass</div>
            </div>
            <div className="calc-tile">
              <div className="calc-tile-value">
                {fmt(passMs)} <small>ms</small>
              </div>
              <div className="calc-tile-label">decode floor per token</div>
            </div>
            <div className="calc-tile calc-tile-accent">
              <div className="calc-tile-value">
                {Math.round(ceiling).toLocaleString("en-US")} <small>tok/s</small>
              </div>
              <div className="calc-tile-label">single-stream ceiling</div>
            </div>
          </div>

          <dl className="calc-facts">
            <div>
              <dt>Read vs math</dt>
              <dd>
                {fmt(readMs)} / {fmt(mathMs)} ms
              </dd>
            </div>
            <div>
              <dt>Ridge point</dt>
              <dd>{fmt(ridge, 1)} FLOP/B</dd>
            </div>
            <div>
              <dt>Decode intensity</dt>
              <dd>{fmt(intensity)} FLOP/B</dd>
            </div>
            <div>
              <dt>Crossover</dt>
              <dd>≈ {crossoverLabel} tokens / pass</dd>
            </div>
          </dl>

          <p className="calc-verdict" aria-live="polite">
            {memoryBound
              ? `Memory-bound: one token needs ${fmt(readMs)} ms of reads against ${fmt(mathMs)} ms of math. A pass with more than ~${Math.ceil(crossover)} tokens flips to compute-bound.`
              : `Compute-bound even for a single token: ${fmt(mathMs)} ms of math against ${fmt(readMs)} ms of reads (crossover ≈ ${crossoverLabel} tokens per pass).`}
          </p>
          <p className="calc-hint">Floors assume 100% of peak; real kernels land at 60–80%.</p>
        </div>
      </div>
    </section>
  );
};

export default RooflineCalculator;
