export interface BlogPost {
  slug: string;
  title: string;
  date: string;
  description: string;
  content: string;
  linkedinUrl?: string;
  tags: string[];
  series?: { id: string; part: number };
}

export interface BlogSeriesInfo {
  name: string;
  tagline: string;
  upcoming?: { part: number; title: string }[];
}

// Series metadata keyed by id. Posts join a series via `series: { id, part }`.
// Keep in sync with SERIES in scripts/generate-blog-static.js.
export const blogSeries: Record<string, BlogSeriesInfo> = {
  "inference-lab": {
    name: "Inference lab",
    tagline: "Learning LLM inference by measuring it on a Mac",
    upcoming: [{ part: 3, title: "My inference infrastructure setup" }],
  },
};

export const blogPosts: BlogPost[] = [
  {
    slug: "what-is-inference-engineering",
    title: "What Is Inference Engineering? Tracing One Request From Prompt to Stream",
    date: "2026-12-28",
    description: "Tracing 'What is the capital of India?' through Qwen2.5-1.5B on an Apple M4 — with measured token counts, bandwidth floors, KV cache math, and real latency numbers.",
    content: `
      <p>Ever wonder what happens when you ask ChatGPT a question? You type, hit Enter, and words start appearing. It feels simple. Behind the scenes, a lot has to go right: a model has to run, on a GPU, on a server, and the answer has to make its way back to you. Doing all of that well — <strong>fast and without wasting resources</strong> — is what inference engineering is about.</p>

      <div class="blog-callout">
        <span class="blog-callout-label">Definition</span>
        <p>Inference: using a trained model to generate output.</p>
      </div>

      <p>That definition is correct, but it hides all the interesting parts. Let's break it down, starting with one confusion that trips up almost everyone.</p>

      <h3>The model is not the system</h3>
      <p>People often say "the model" when they mean the whole thing. It helps to split it into two pieces:</p>
      <div class="compare-grid">
        <div class="compare-card">
          <div class="compare-tag">The model</div>
          <p>The math and the learned numbers, called <strong>weights</strong>. Numbers go in, and out come scores for every possible next piece of text.</p>
        </div>
        <div class="compare-card compare-accent">
          <div class="compare-tag">The serving system</div>
          <p>Everything around the model: taking requests, turning text into numbers, deciding which request runs on the GPU and when, remembering what each request has seen so far, sending results back piece by piece, and cleaning up.</p>
        </div>
      </div>
      <p>Inference engineering is mostly about that second part — but you can't do it well without understanding the first.</p>

      <h3>Two layers of inference engineering</h3>
      <p>Work in this field happens at two levels:</p>
      <figure class="blog-diagram">
        <div class="layer-diagram">
          <div class="layer-card layer-runtime">
            <div class="layer-tag">Runtime layer</div>
            <div class="layer-title">One model, one GPU-backed machine</div>
            <div class="layer-desc">Making a single model as fast as possible: how quickly it reads a prompt, how quickly it writes tokens, and how well it uses memory.</div>
          </div>
          <div class="layer-card layer-infra">
            <div class="layer-tag">Infrastructure layer</div>
            <div class="layer-title">Many machines, clusters, regions, clouds</div>
            <div class="layer-desc">Scaling without creating silos: routing requests, adding capacity, surviving failures, and staying up.</div>
          </div>
        </div>
        <figcaption>The two layers of inference engineering. The runtime makes one model fast on one machine; the infrastructure scales that across a fleet.</figcaption>
      </figure>
      <p>Most of this post is about the runtime layer. The infrastructure layer — routing, capacity, failover across clusters, regions, and clouds without creating silos — is a more standard engineering problem, and a very personal one for each company. I'll write about my own setup in another post.</p>

      <h3>Tracing a single request</h3>
      <p>Let's follow one real request. I asked a simple question — <em>"What is the capital of India?"</em> — and measured every step. Nothing here is a guess: I ran <strong>Qwen2.5-1.5B-Instruct</strong> (a 1.5-billion-parameter model, compressed to about 4 bits per weight in a format called <strong>Q4_K_M</strong>) with llama.cpp on a base Apple M4 — a 10-core GPU, 16 GB of unified memory, 120 GB/s of memory bandwidth, in a fanless MacBook Air. The model file is 986 MB.</p>

      <div class="stat-grid">
        <div class="stat-tile"><div class="stat-value">980 <small>MB</small></div><div class="stat-label">of weights the chip reads for every token it writes</div></div>
        <div class="stat-tile"><div class="stat-value">28 <small>KiB</small></div><div class="stat-label">of memory kept per token (the KV cache)</div></div>
        <div class="stat-tile"><div class="stat-value">86.5 <small>tok/s</small></div><div class="stat-label">writing speed here — 71% of the 122 tok/s top speed</div></div>
        <div class="stat-tile"><div class="stat-value">36 → 9</div><div class="stat-label">tokens in, tokens out — 196 ms in total</div></div>
      </div>

      <p>Here is the trip your question takes:</p>

      <figure class="blog-diagram">
        <div class="pipeline">
          <div class="pipe-group">
            <div class="pipe-phase">Prepare</div>
            <ol class="pipe-list">
              <li><span class="pipe-num">1</span><span class="pipe-node"><span class="pipe-name">Chat app</span><span class="pipe-val">your messages</span></span></li>
              <li><span class="pipe-num">2</span><span class="pipe-node"><span class="pipe-name">Chat template</span><span class="pipe-val">adds roles, one string</span></span></li>
              <li><span class="pipe-num">3</span><span class="pipe-node"><span class="pipe-name">Tokenizer</span><span class="pipe-val">36 token IDs</span></span></li>
            </ol>
          </div>
          <div class="pipe-group pipe-hot">
            <div class="pipe-phase">Generate · the model runs here</div>
            <ol class="pipe-list">
              <li><span class="pipe-num">4</span><span class="pipe-node"><span class="pipe-name">Prefill</span><span class="pipe-val">reads all 36 in one pass</span></span></li>
              <li><span class="pipe-num">5</span><span class="pipe-node"><span class="pipe-name">Decode loop</span><span class="pipe-val">8 more passes, one token each</span></span></li>
            </ol>
          </div>
          <div class="pipe-group">
            <div class="pipe-phase">Deliver</div>
            <ol class="pipe-list">
              <li><span class="pipe-num">6</span><span class="pipe-node"><span class="pipe-name">Detokenizer</span><span class="pipe-val">numbers back to text</span></span></li>
              <li><span class="pipe-num">7</span><span class="pipe-node"><span class="pipe-name">Stream</span><span class="pipe-val">sends one piece at a time</span></span></li>
              <li><span class="pipe-num">8</span><span class="pipe-node"><span class="pipe-name">Your screen</span><span class="pipe-val">shows text as it arrives</span></span></li>
            </ol>
          </div>
        </div>
        <figcaption>The path of one request, with the numbers measured on a MacBook Air M4 running Qwen2.5-1.5B-Instruct Q4_K_M. The model itself only runs in steps 4 and 5.</figcaption>
      </figure>

      <p>Eight steps, but the model only runs in two of them. Here is what each step does — and what it cost in this test.</p>

      <div class="step-list">

        <div class="step-card">
          <div class="step-aside"><h4>Chat app</h4></div>
          <div class="step-body">
            <p>Your app doesn't send your sentence. It sends a list of messages: a system prompt (instructions for the assistant), your message, and any earlier turns. Everything after this works on that list.</p>
            <div class="step-facts"><span class="fact">1 user message sent</span></div>
          </div>
        </div>

        <div class="step-card step-feature">
          <div class="step-aside"><h4>Chat template</h4></div>
          <div class="step-body">
            <p>The template turns that message list into one long string. It wraps each message in role markers — <code>&lt;|im_start|&gt;system</code>, <code>&lt;|im_start|&gt;user</code> — so the model knows who said what. If you don't send a system prompt, Qwen adds a default one. Use the wrong template and nothing crashes: the model just gets a conversation in a format it was never trained on, and its answers quietly get worse.</p>
            <figure class="shot">
              <a href="/images/blog/chat_template.png" target="_blank" rel="noopener" title="Open full size">
                <img src="/images/blog/chat_template.png" alt="Terminal output of a curl call to the apply-template endpoint, returning the JSON prompt field: an im_start system block with the default Qwen system prompt, the user question, and an open assistant header" width="1814" height="224" loading="lazy" />
              </a>
              <figcaption>Terminal: one request to <code>/apply-template</code> returns the finished prompt — default system message, both turns, and the open assistant header at the end.</figcaption>
            </figure>
            <div class="step-facts"><span class="fact">system 21</span><span class="fact">user 12</span><span class="fact">assistant header 3</span><span class="fact">= 36 tokens</span></div>
          </div>
        </div>

        <div class="step-card step-feature">
          <div class="step-aside"><h4>Tokenizer</h4></div>
          <div class="step-body">
            <p>Text can't go into a neural network, so the tokenizer chops the string into small pieces called <strong>tokens</strong> — a word, part of a word, or a punctuation mark — and replaces each with its number from a fixed vocabulary of 151,936 entries. The raw question is just <strong>7 tokens</strong>. Wrapped in the template, the prompt becomes <strong>36 numbers</strong>.</p>
            <figure class="shot">
              <a href="/images/blog/user_tokens.png" target="_blank" rel="noopener" title="Open full size">
                <img src="/images/blog/user_tokens.png" alt="Terminal output of llama-tokenize on the raw question, showing seven token IDs and pieces: 3838 What, 374 is, 279 the, 6722 capital, 315 of, 6747 India, 30 question mark" width="1814" height="356" loading="lazy" />
              </a>
              <figcaption>Terminal: <code>llama-tokenize</code> on the raw question — 7 tokens, each shown as its ID and its text.</figcaption>
            </figure>
            <div class="token-viz">
              <div class="token-row"><span class="token-row-label">System · 21</span><span class="tk tk-special">&lt;|im_start|&gt;</span><span class="tk">system</span><span class="tk tk-nl">↵</span><span class="tk">You</span><span class="tk"> are</span><span class="tk"> Q</span><span class="tk">wen</span><span class="tk">,</span><span class="tk"> created</span><span class="tk"> by</span><span class="tk"> Alibaba</span><span class="tk"> Cloud</span><span class="tk">.</span><span class="tk"> You</span><span class="tk"> are</span><span class="tk"> a</span><span class="tk"> helpful</span><span class="tk"> assistant</span><span class="tk">.</span><span class="tk tk-special">&lt;|im_end|&gt;</span><span class="tk tk-nl">↵</span></div>
              <div class="token-row"><span class="token-row-label">User · 12</span><span class="tk tk-special">&lt;|im_start|&gt;</span><span class="tk">user</span><span class="tk tk-nl">↵</span><span class="tk">What</span><span class="tk"> is</span><span class="tk"> the</span><span class="tk"> capital</span><span class="tk"> of</span><span class="tk"> India</span><span class="tk">?</span><span class="tk tk-special">&lt;|im_end|&gt;</span><span class="tk tk-nl">↵</span></div>
              <div class="token-row"><span class="token-row-label">Assistant · 3</span><span class="tk tk-special">&lt;|im_start|&gt;</span><span class="tk">assistant</span><span class="tk tk-nl">↵</span></div>
              <div class="token-sum">7 question tokens + 16 system-prompt tokens + 13 tokens for roles, markers and newlines = <strong>36 tokens</strong> (↵ is a newline). From here on, the model only sees numbers.</div>
            </div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-aside"><h4>Prefill</h4></div>
          <div class="step-body">
            <p>Prefill reads all 36 tokens in one parallel pass. Along the way it saves what the model learned about each token in a memory area called the <strong>KV cache</strong> — 28 KiB per token, so about 1 MiB here. The output at the last position picks the very first word: <code>The</code>. This step is the wait before anything appears on screen.</p>
            <div class="step-facts"><span class="fact">math floor 26 ms</span><span class="fact">measured ~72 ms</span><span class="fact">~500 tokens/s</span></div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-aside"><h4>Decode loop</h4></div>
          <div class="step-body">
            <p>Now the model writes, one token at a time. Each pass takes the token it just wrote, looks back at everything in the KV cache, and predicts the next token. Repeat. The answer — <em>"The capital of India is New Delhi."</em> — is 8 text tokens plus a special end token (<code>&lt;|im_end|&gt;</code>), so there are <strong>8 more passes</strong>. The catch: every pass has to re-read all 980 MB of weights from memory. Reading takes 8.2 ms; the math takes only 0.7 ms.</p>
            <div class="step-facts"><span class="fact">memory floor 8.2 ms/token</span><span class="fact">measured 11.6 ms</span><span class="fact">86.5 tokens/s</span></div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-aside"><h4>Detokenizer</h4></div>
          <div class="step-body">
            <p>The model outputs numbers, not text. The detokenizer turns each token ID back into its piece of text. Some pieces have a leading space, some are half a word, some are one byte of an emoji — so it holds back anything unfinished and releases text only once it is valid:</p>
            <div class="piece-row"><span class="tk">The</span><span class="tk"> capital</span><span class="tk"> of</span><span class="tk"> India</span><span class="tk"> is</span><span class="tk"> New</span><span class="tk"> Delhi</span><span class="tk">.</span></div>
            <div class="step-facts"><span class="fact">8 pieces</span><span class="fact">+1 end-of-turn token, no text</span></div>
          </div>
        </div>

        <div class="step-card step-feature">
          <div class="step-aside"><h4>Stream</h4></div>
          <div class="step-body">
            <p>Your screen doesn't wait for the whole answer. As soon as one piece is ready, the server sends it — one small event per piece. That is why the first word appears almost immediately and the rest arrives gradually. A server may bundle a few tokens into one event to cut overhead; either way, the idea is the same.</p>
            <figure class="shot">
              <a href="/images/blog/output_chunks.png" target="_blank" rel="noopener" title="Open full size">
                <img src="/images/blog/output_chunks.png" alt="Terminal showing a streaming chat request returning one server-sent event per piece of the answer: The, capital, of, India, is, New, Delhi, period, then a final stop event with timings and DONE" width="2238" height="1000" loading="lazy" />
              </a>
              <figcaption>Terminal: a streaming request to llama-server sends one event per piece — "The", " capital", … "." — then a final "stop" event with timings and <code>[DONE]</code>. Click to open full size.</figcaption>
            </figure>
            <div class="step-facts"><span class="fact">one event per piece</span><span class="fact">TTFT 75.8 ms</span><span class="fact">ITL 14.4 ms</span><span class="fact">total 196 ms</span></div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-aside"><h4>Your screen</h4></div>
          <div class="step-body">
            <p>Your browser receives each event and adds the text to the page. Nothing about the answer changed on the way — only how it was delivered.</p>
            <div class="step-facts"><span class="fact">text shows up as it arrives</span></div>
          </div>
        </div>

      </div>

      <h3>The math behind those numbers</h3>
      <p>All of this comes from one simple idea. A pass over the model has two jobs — <strong>read the weights from memory</strong> and <strong>do the math</strong> — and the two happen at the same time. So a pass takes as long as the slower job:</p>

      <div class="formula-grid">
        <div class="formula-card">
          <div class="formula-label">The one rule</div>
          <div class="formula-eq">t<sub>pass</sub> = max( t<sub>read</sub> , t<sub>math</sub> )<br />t<sub>read</sub> = bytes ÷ bandwidth<br />t<sub>math</sub> = 2 × params × tokens ÷ peak FLOPs</div>
          <div class="formula-note">Bytes are the weights plus whatever the KV cache reads. Bandwidth is how fast memory can deliver them. FLOPs are simple math operations.</div>
        </div>
        <div class="formula-card">
          <div class="formula-label">Decode floor — one token</div>
          <div class="formula-eq">read: 980.1 MB ÷ 120 GB/s = <strong>8.17 ms</strong><br />math: 3.09 GFLOP ÷ 4.3 TFLOPS = 0.72 ms</div>
          <div class="formula-result">8.17 ms → 122 tokens/s at best</div>
          <div class="formula-note">Measured: 86.5 tokens/s (11.6 ms) = 84.8 GB/s, or 71% of top speed.</div>
        </div>
        <div class="formula-card">
          <div class="formula-label">KV cache per token</div>
          <div class="formula-eq">2 × 28 layers × 2 KV heads<br />× 128 dim × 2 bytes</div>
          <div class="formula-result">= 28 KiB per token</div>
          <div class="formula-note">896 MiB at a 32k-token context — exactly what llama.cpp reports.</div>
        </div>
        <div class="formula-card">
          <div class="formula-label">Waiting on memory or on math?</div>
          <div class="formula-eq">intensity: 2 FLOPs ÷ 0.635 B = 3.15 FLOP/B<br />ridge: 4.3 TFLOPS ÷ 120 GB/s = 35.8 FLOP/B</div>
          <div class="formula-result">≈ 11 tokens per pass is the turning point</div>
          <div class="formula-note">Under 11 tokens per pass, the GPU waits on memory. Above 11, it waits on math. On an H100 with 16-bit weights, the turning point is ~295 tokens.</div>
        </div>
      </div>

      <!--ROOFLINE_CALC-->

      <h5>Where the numbers come from</h5>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Quantity</th><th>Value</th><th>How we know</th></tr>
          </thead>
          <tbody>
            <tr><td>Parameters</td><td>1.544 B</td><td>all 338 tensors in the model file (the embedding table is reused, so it counts once)</td></tr>
            <tr><td>Weight bytes</td><td>980.1 MB</td><td>168 tensors stored at ~4.5 bits and 29 at ~6.6 bits → 5.08 bits per weight on average (file size: 986 MB)</td></tr>
            <tr><td>Math per token</td><td>3.09 GFLOP</td><td>2 × 1.544 B; about 15% of it is the final step that scores 151,936 possible next tokens</td></tr>
            <tr><td>Peak compute</td><td>~4.3 TFLOPS</td><td>our estimate for the M4 GPU's FP32 math: 10 cores × 128 lanes × 2 × ~1.6 GHz</td></tr>
            <tr><td>Memory bandwidth</td><td>120 GB/s</td><td>Apple's published number for the base M4</td></tr>
            <tr><td>KV cache per token</td><td>28 KiB</td><td>2 × 28 layers × 2 KV heads × 128 numbers per head × 2 bytes (llama.cpp reports 896.00 MiB at 32k)</td></tr>
          </tbody>
        </table>
      </div>

      <h5>Best possible vs. what we measured</h5>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Workload</th><th>Best possible on this M4</th><th>Measured</th><th>How close</th></tr>
          </thead>
          <tbody>
            <tr><td>Writing 1 token (tg128)</td><td>8.2 ms → 122 tokens/s</td><td>11.6 ms → 86.5 tokens/s</td><td>71% of top speed</td></tr>
            <tr><td>Reading 512 tokens (pp512)</td><td>368 ms → 1,392 tokens/s</td><td>504 ms → 1,015 tokens/s</td><td>73% of top speed</td></tr>
            <tr><td>Our example request</td><td>91 ms (26 ms + 8 × 8.2 ms)</td><td>196 ms end to end</td><td>47%</td></tr>
          </tbody>
        </table>
      </div>
      <p>The gap is real work the estimates leave out: unpacking weights, reading the cache, sampling, kernel launch overhead, HTTP, turning numbers back into text. A floor is the best case, not a promise — real programs usually reach 60–80% of it, and that is about what we see.</p>

      <h5>Prefill: longer prompts are limited by math, not memory</h5>
      <p>llama-bench <code>-p N -n 0</code> measures how long one prefill pass takes for N tokens (pass time = N ÷ tokens per second):</p>
      <figure class="viz-card">
        <div class="viz-head">
          <div class="viz-title">How efficiently prefill uses the GPU</div>
          <div class="viz-sub">Math per second during prefill — 2 × 1.544 B parameters × tokens ÷ measured pass time — compared with the ~4.3 TFLOPS peak estimate. Hover or tap a bar for its numbers.</div>
        </div>
        <div class="viz-scroll">
        <svg class="viz-svg" viewBox="0 0 720 240" role="img" aria-labelledby="prefill-chart-title prefill-chart-desc" xmlns="http://www.w3.org/2000/svg">
      <title id="prefill-chart-title">Prefill efficiency by prompt length</title>
      <desc id="prefill-chart-desc">Column chart of effective TFLOPS during prefill. It rises from 0.27 at 1 token to about 3.1 at 128 to 512 tokens (73 percent of the 4.3 TFLOPS peak), dips to 1.66 at 36 tokens, and eases to 2.73 at 4,096 tokens.</desc>
      <line x1="40" y1="194" x2="704" y2="194" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="32" y="198" text-anchor="end">0</text>
      <line x1="40" y1="160.4" x2="704" y2="160.4" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="32" y="164.4" text-anchor="end">1</text>
      <line x1="40" y1="126.8" x2="704" y2="126.8" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="32" y="130.8" text-anchor="end">2</text>
      <line x1="40" y1="93.2" x2="704" y2="93.2" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="32" y="97.2" text-anchor="end">3</text>
      <line x1="40" y1="59.6" x2="704" y2="59.6" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="32" y="63.6" text-anchor="end">4</text>
      <line x1="40" y1="26" x2="704" y2="26" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="32" y="30" text-anchor="end">5</text>
      <g class="viz-hit" tabindex="0">
      <title>1 tokens per pass&#10;Measured: 0.27 TFLOPS (6% of 4.3 peak)&#10;Pass time: 11.6 ms (floor 8.2 ms)</title>
      <rect class="hit-area" x="40" y="26" width="83" height="168" />
      <path class="viz-bar" d="M70.5,194 L70.5,188.93 Q70.5,184.93 74.5,184.93 L88.5,184.93 Q92.5,184.93 92.5,188.93 L92.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="81.5" y="212" text-anchor="middle">1</text>
      <g class="viz-hit" tabindex="0">
      <title>16 tokens per pass&#10;Measured: 1.76 TFLOPS (41% of 4.3 peak)&#10;Pass time: 28.1 ms (floor 11.5 ms)</title>
      <rect class="hit-area" x="123" y="26" width="83" height="168" />
      <path class="viz-bar" d="M153.5,194 L153.5,138.86 Q153.5,134.86 157.5,134.86 L171.5,134.86 Q175.5,134.86 175.5,138.86 L175.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="164.5" y="212" text-anchor="middle">16</text>
      <g class="viz-hit" tabindex="0">
      <title>36 tokens per pass&#10;Measured: 1.66 TFLOPS (39% of 4.3 peak)&#10;Pass time: 66.9 ms (floor 25.8 ms)</title>
      <rect class="hit-area" x="206" y="26" width="83" height="168" />
      <path class="viz-bar" d="M236.5,194 L236.5,142.22 Q236.5,138.22 240.5,138.22 L254.5,138.22 Q258.5,138.22 258.5,142.22 L258.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="247.5" y="212" text-anchor="middle">36</text>
      <g class="viz-hit" tabindex="0">
      <title>64 tokens per pass&#10;Measured: 2.94 TFLOPS (68% of 4.3 peak)&#10;Pass time: 67.1 ms (floor 46.0 ms)</title>
      <rect class="hit-area" x="289" y="26" width="83" height="168" />
      <path class="viz-bar" d="M319.5,194 L319.5,99.22 Q319.5,95.22 323.5,95.22 L337.5,95.22 Q341.5,95.22 341.5,99.22 L341.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="330.5" y="212" text-anchor="middle">64</text>
      <g class="viz-hit" tabindex="0">
      <title>128 tokens per pass&#10;Measured: 3.13 TFLOPS (73% of 4.3 peak)&#10;Pass time: 126.4 ms (floor 91.9 ms)</title>
      <rect class="hit-area" x="372" y="26" width="83" height="168" />
      <path class="viz-bar" d="M402.5,194 L402.5,92.83 Q402.5,88.83 406.5,88.83 L420.5,88.83 Q424.5,88.83 424.5,92.83 L424.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="413.5" y="212" text-anchor="middle">128</text>
      <g class="viz-hit" tabindex="0">
      <title>512 tokens per pass&#10;Measured: 3.13 TFLOPS (73% of 4.3 peak)&#10;Pass time: 504.3 ms (floor 367.6 ms)</title>
      <rect class="hit-area" x="455" y="26" width="83" height="168" />
      <path class="viz-bar" d="M485.5,194 L485.5,92.83 Q485.5,88.83 489.5,88.83 L503.5,88.83 Q507.5,88.83 507.5,92.83 L507.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="496.5" y="212" text-anchor="middle">512</text>
      <g class="viz-hit" tabindex="0">
      <title>2,048 tokens per pass&#10;Measured: 2.96 TFLOPS (69% of 4.3 peak)&#10;Pass time: 2139.2 ms (floor 1470.5 ms)</title>
      <rect class="hit-area" x="538" y="26" width="83" height="168" />
      <path class="viz-bar" d="M568.5,194 L568.5,98.54 Q568.5,94.54 572.5,94.54 L586.5,94.54 Q590.5,94.54 590.5,98.54 L590.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="579.5" y="212" text-anchor="middle">2,048</text>
      <g class="viz-hit" tabindex="0">
      <title>4,096 tokens per pass&#10;Measured: 2.73 TFLOPS (63% of 4.3 peak)&#10;Pass time: 4639.8 ms (floor 2941.0 ms)</title>
      <rect class="hit-area" x="621" y="26" width="83" height="168" />
      <path class="viz-bar" d="M651.5,194 L651.5,106.27 Q651.5,102.27 655.5,102.27 L669.5,102.27 Q673.5,102.27 673.5,106.27 L673.5,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="662.5" y="212" text-anchor="middle">4,096</text>
      <text class="viz-tick" x="372" y="232" text-anchor="middle">tokens in the prefill pass</text>
      <line x1="40" y1="49.52" x2="704" y2="49.52" stroke="#9a9088" stroke-width="1.5" stroke-dasharray="6 4" />
      <text class="viz-tick" x="704" y="43.52" text-anchor="end">4.3 TFLOPS peak estimate</text>
      <text class="viz-val" x="247.5" y="132.22" text-anchor="middle">1.66</text>
      <text class="viz-val" x="496.5" y="82.83" text-anchor="middle">3.13</text>
      </svg>
        </div>
        <figcaption>Prefill reaches ~3.1 TFLOPS (73% of the estimate) from 128 tokens up. At 36 tokens — our prompt — it gets only 1.66 TFLOPS. Same values in the table below.</figcaption>
      </figure>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Tokens in pass</th><th>Best possible</th><th>Measured</th><th>Effective compute</th></tr>
          </thead>
          <tbody>
            <tr><td>1</td><td>8.2 ms</td><td>11.6 ms</td><td>0.27 TFLOPS (limited by memory)</td></tr>
            <tr><td>16</td><td>11.5 ms</td><td>28.1 ms</td><td>1.76 TFLOPS (41%)</td></tr>
            <tr><td>36</td><td>25.8 ms</td><td>66.9 ms</td><td>1.66 TFLOPS (39%)</td></tr>
            <tr><td>64</td><td>46.0 ms</td><td>67.1 ms</td><td>2.94 TFLOPS (68%)</td></tr>
            <tr><td>128</td><td>91.9 ms</td><td>126.4 ms</td><td>3.13 TFLOPS (73%)</td></tr>
            <tr><td>512</td><td>367.6 ms</td><td>504.3 ms</td><td>3.13 TFLOPS (73%)</td></tr>
            <tr><td>2,048</td><td>1,470 ms</td><td>2,139 ms</td><td>2.96 TFLOPS (69%)</td></tr>
            <tr><td>4,096</td><td>2,941 ms</td><td>4,640 ms</td><td>2.73 TFLOPS (63%)</td></tr>
          </tbody>
        </table>
      </div>
      <p>From 128 tokens up, prefill runs at a steady ~3.1 TFLOPS — about 73% of our 4.3 TFLOPS estimate. Below that, the simple model is too generous: short prefills don't fit neatly into the GPU's matrix-multiply tiles, and fixed costs dominate. So 36 tokens ran at ~535 tokens/s (67 ms), slower per token than both 32 tokens (786 tokens/s) and 64 tokens (954 tokens/s). My prompt happened to hit the unlucky size. At the other end, 4,096 tokens is slower per token than 512 (2.73 vs 3.13 TFLOPS), because attention over a long context adds work our simple 2-FLOPs-per-parameter formula ignores. And a fanless MacBook Air runs 5–10% slower as it warms up, so treat every number here as ±10%.</p>

      <h5>Why long conversations get slower</h5>
      <p>The formula says 28 KiB per token, and llama.cpp's own log agrees to the byte: with a 32,768-token context it reports a KV buffer of 896.00 MiB (448 MiB of keys + 448 MiB of values), and 224.00 MiB at 8,192 tokens.</p>
      <figure class="shot">
        <a href="/images/blog/kv_buffer_size.png" target="_blank" rel="noopener" title="Open full size">
          <img src="/images/blog/kv_buffer_size.png" alt="Terminal output of llama-cli showing MTL0 KV buffer size = 896.00 MiB for a 32,768-token context" width="2238" height="208" loading="lazy" />
        </a>
        <figcaption>Terminal: llama.cpp reports the KV buffer for a 32,768-token context — 896.00 MiB, which is exactly 32,768 × 28 KiB.</figcaption>
      </figure>
      <p>The cache costs memory — but it also costs time. Every decode pass reads the whole cache along with the weights. At a cached depth of D tokens, one pass reads 980.1 MB + D × 28 KiB. Using our measured bandwidth of 84.8 GB/s, depth alone predicts how much slower decoding gets:</p>
      <figure class="viz-card">
        <div class="viz-head">
          <div class="viz-title">Decode speed vs cached context</div>
          <div class="viz-sub">Tokens per second as the KV cache fills. Blue line: what our model predicts using 84.8 GB/s and 28 KiB per cached token. Copper dots: what llama-bench measured at each depth. Hover or tap a point for both values.</div>
        </div>
        <div class="viz-legend">
          <span class="viz-key"><span class="viz-key-line"></span>Predicted — 84.8 GB/s + 28 KiB/token</span>
          <span class="viz-key"><span class="viz-key-dot"></span>Measured — llama-bench tg128 @ depth</span>
        </div>
        <div class="viz-scroll">
        <svg class="viz-svg" viewBox="0 0 720 300" role="img" aria-labelledby="kv-chart-title kv-chart-desc" xmlns="http://www.w3.org/2000/svg">
      <title id="kv-chart-title">Decode speed vs cached context depth</title>
      <desc id="kv-chart-desc">Line chart: predicted and measured decode speed in tokens per second fall from about 86 at zero cached tokens to about 40-44 at 32,768 cached tokens. The prediction tracks the measurement closely until 16k.</desc>
      <line x1="44" y1="256" x2="664" y2="256" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="36" y="260" text-anchor="end">0</text>
      <line x1="44" y1="195.5" x2="664" y2="195.5" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="36" y="199.5" text-anchor="end">25</text>
      <line x1="44" y1="135" x2="664" y2="135" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="36" y="139" text-anchor="end">50</text>
      <line x1="44" y1="74.5" x2="664" y2="74.5" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="36" y="78.5" text-anchor="end">75</text>
      <line x1="44" y1="14" x2="664" y2="14" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="36" y="18" text-anchor="end">100</text>
      <line x1="44" y1="256" x2="44" y2="260" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="44" y="274" text-anchor="middle">0</text>
      <line x1="199" y1="256" x2="199" y2="260" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="199" y="274" text-anchor="middle">8k</text>
      <line x1="354" y1="256" x2="354" y2="260" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="354" y="274" text-anchor="middle">16k</text>
      <line x1="509" y1="256" x2="509" y2="260" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="509" y="274" text-anchor="middle">24k</text>
      <line x1="664" y1="256" x2="664" y2="260" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="664" y="274" text-anchor="middle">32k</text>
      <text class="viz-tick" x="354" y="292" text-anchor="middle">cached tokens in the KV cache</text>
      <polyline points="44,46.67 82.75,58.53 121.5,69.18 199,87.08 354,114.43 664,149.04" fill="none" stroke="#338ced" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <g class="viz-hit" tabindex="0">
      <title>0 cached tokens&#10;Measured: 86.0 tok/s&#10;Predicted: 86.5 tok/s</title>
      <rect class="hit-area" x="44" y="14" width="19.38" height="242" />
      <circle class="viz-dot" cx="44" cy="47.88" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>2,048 cached tokens&#10;Measured: 79.8 tok/s&#10;Predicted: 81.6 tok/s</title>
      <rect class="hit-area" x="63.38" y="14" width="38.75" height="242" />
      <circle class="viz-dot" cx="82.75" cy="62.88" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>4,096 cached tokens&#10;Measured: 77.4 tok/s&#10;Predicted: 77.2 tok/s</title>
      <rect class="hit-area" x="102.12" y="14" width="58.12" height="242" />
      <circle class="viz-dot" cx="121.5" cy="68.69" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>8,192 cached tokens&#10;Measured: 67.9 tok/s&#10;Predicted: 69.8 tok/s</title>
      <rect class="hit-area" x="160.25" y="14" width="116.25" height="242" />
      <circle class="viz-dot" cx="199" cy="91.68" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>16,384 cached tokens&#10;Measured: 56.2 tok/s&#10;Predicted: 58.5 tok/s</title>
      <rect class="hit-area" x="276.5" y="14" width="232.5" height="242" />
      <circle class="viz-dot" cx="354" cy="120" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>32,768 cached tokens&#10;Measured: 39.8 tok/s&#10;Predicted: 44.2 tok/s</title>
      <rect class="hit-area" x="509" y="14" width="155" height="242" />
      <circle class="viz-dot" cx="664" cy="159.68" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <text class="viz-val" x="656" y="141.04" text-anchor="end">44.2</text>
      <text class="viz-val" x="672" y="163.68" text-anchor="start">39.8</text>
      </svg>
        </div>
        <figcaption>Decode falls from 86.0 to 39.8 tokens/s as 32k cached tokens add their reads to every pass; the prediction stays within 4% up to 16k. Same values in the table below.</figcaption>
      </figure>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Cached tokens</th><th>KV cache size</th><th>Read per pass</th><th>Predicted</th><th>Measured</th></tr>
          </thead>
          <tbody>
            <tr><td>0</td><td>0</td><td>0.98 GB</td><td>86.5 tokens/s</td><td>86.0 tokens/s</td></tr>
            <tr><td>2,048</td><td>56 MiB</td><td>1.04 GB</td><td>81.6 tokens/s</td><td>79.8 tokens/s</td></tr>
            <tr><td>4,096</td><td>112 MiB</td><td>1.10 GB</td><td>77.2 tokens/s</td><td>77.4 tokens/s</td></tr>
            <tr><td>8,192</td><td>224 MiB</td><td>1.22 GB</td><td>69.8 tokens/s</td><td>67.9 tokens/s</td></tr>
            <tr><td>16,384</td><td>448 MiB</td><td>1.45 GB</td><td>58.5 tokens/s</td><td>56.2 tokens/s</td></tr>
            <tr><td>32,768</td><td>896 MiB</td><td>1.92 GB</td><td>44.2 tokens/s</td><td>39.8 tokens/s</td></tr>
          </tbody>
        </table>
      </div>
      <p>The prediction is within a few percent up to 16k, and about 10% optimistic at 32k. This is the whole reason long chats slow down: at 32,768 tokens the cache read (939.5 MB) is almost as big as the weights (980 MB), so decoding runs at half speed. It also explains why compressing the KV cache is tempting — storing keys and values in 8 bits shrank the buffer at 32k from 896 MiB to 476 MiB. The memory saving is real, but the speed-up didn't appear in my test: at 16k depth, with the same attention kernel, 8-bit KV ran at 54.3 tokens/s vs 54.2 for 16-bit. The saved traffic was eaten by the cost of unpacking it.</p>

      <h5>Batching: slower for each user, faster overall</h5>
      <p>Serving one request at a time wastes about 30% of the M4's bandwidth: 86 tokens/s out of a 122 tokens/s ceiling, while every other request waits its turn. Batching lets one read of the weights serve several requests at once. Best case for B requests running together, each keeping 1,000 tokens in its cache and writing one new token per step:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Requests at once</th><th>Best step time</th><th>Total tokens/s</th><th>Tokens/s per user</th></tr>
          </thead>
          <tbody>
            <tr><td>1</td><td>8.41 ms</td><td>119</td><td>119</td></tr>
            <tr><td>2</td><td>8.65 ms</td><td>231</td><td>116</td></tr>
            <tr><td>4</td><td>9.12 ms</td><td>438</td><td>110</td></tr>
            <tr><td>8</td><td>10.08 ms</td><td>794</td><td>99</td></tr>
            <tr><td>16</td><td>11.99 ms</td><td>1,334</td><td>83</td></tr>
            <tr><td>32</td><td>22.98 ms</td><td>1,393</td><td>44</td></tr>
          </tbody>
        </table>
      </div>
      <p>Beyond about 17 requests at once, the M4 runs out of math capacity, and adding more stops helping. To see how a real server does, I sent 1, 2 and 4 simultaneous streaming requests to llama-server (36-token prompt, 64 output tokens each):</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Requests at once</th><th>Time per token, per user</th><th>Total tokens/s</th><th>Wait for first token</th></tr>
          </thead>
          <tbody>
            <tr><td>1</td><td>12.0 ms</td><td>80</td><td>72–77 ms</td></tr>
            <tr><td>2</td><td>16.4 ms</td><td>120</td><td>108–170 ms</td></tr>
            <tr><td>4</td><td>18.5 ms</td><td>207</td><td>173–192 ms</td></tr>
          </tbody>
        </table>
      </div>
      <p>With 4 requests at once, each user's text came about 54% slower (12.0 → 18.5 ms per token), while the server produced 2.6× more tokens per second (80 → 207). Even the wait for the first token grew, because prompts queue behind each other. And the measurements fall well short of the best case: batch four predicts a 9.1 ms step and 438 tokens/s; the real kernel took 18.5 ms and reached 207 tokens/s. Small batches are where these compressed Metal kernels are least efficient.</p>

      <h5>The three delays users notice</h5>
      <div class="stat-grid stat-grid-3">
        <div class="stat-tile"><div class="stat-value">75.8 <small>ms</small></div><div class="stat-label"><strong>TTFT</strong> — how long until the first character appears. Cold cache, median of 5 runs (70–113 ms); ~22 ms when the prompt is cached.</div></div>
        <div class="stat-tile"><div class="stat-value">14.4 <small>ms</small></div><div class="stat-label"><strong>ITL</strong> — time between tokens, set by how fast decode can run.</div></div>
        <div class="stat-tile"><div class="stat-value">196 <small>ms</small></div><div class="stat-label"><strong>E2E</strong> — total time from Enter to the last character ≈ TTFT + 8 × ITL (76 + 115 ms).</div></div>
      </div>
      <p>Dashboards talk about tokens per second, but these three are what users feel. Server-side timings tell the same story: 71.8 ms for prefill, then 120 ms for the eight decode passes (15 ms each) — about 192 ms in total, against a 91 ms best case. Streaming doesn't reduce the work; it just lets you see the start while the rest is still being computed.</p>

      <h3>What inference engineers tune</h3>
      <p>Look back at the trace. The model is the same everywhere. What changes the experience — how fast the first word appears, how many users one GPU can serve — is everything around it:</p>
      <div class="lever-grid">
        <div class="lever-card">
          <div class="lever-name">Scheduling</div>
          <p>Deciding which requests use the GPU and when. Continuous batching lets a finished request leave and a waiting one join, instead of making everyone wait for the slowest.</p>
          <div class="lever-fact">4 requests at once → 207 tokens/s total vs 80 alone</div>
        </div>
        <div class="lever-card">
          <div class="lever-name">Memory</div>
          <p>Each request needs its own KV cache, and that is the real limit on capacity. Paging it, sharing repeated prompt prefixes, and compressing it decide how many users and how long a conversation can be.</p>
          <div class="lever-fact">28 KiB per token · 896 MiB at 32k</div>
        </div>
        <div class="lever-card">
          <div class="lever-name">Prefill vs decode</div>
          <p>Prefill is limited by math, decode by memory, and running them together slows both. Many systems now run them on separate machines.</p>
          <div class="lever-fact">turning point ≈ 11 tokens per pass</div>
        </div>
        <div class="lever-card">
          <div class="lever-name">Templates &amp; tokenizers</div>
          <p>They must match the model exactly. Most silent quality bugs start here, not in the weights.</p>
          <div class="lever-fact">7 raw tokens → 36 templated tokens</div>
        </div>
        <div class="lever-card">
          <div class="lever-name">Streaming &amp; cleanup</div>
          <p>Send small events to the client, and free memory, cache and slots the moment a request ends — even if a user closes the tab mid-answer.</p>
          <div class="lever-fact">8 text events + 1 stop token</div>
        </div>
      </div>
      <p>Put all of this inside the infrastructure layer — routing to healthy machines, autoscaling, failing over across regions, keeping uptime high without silos — and you have the whole of inference engineering.</p>

      <h3>The takeaway</h3>
      <p>The model gets the credit. The serving system gets the experience.</p>
      <p>When you ask a chatbot anything, the weights decide what the next token should be. Everything else — the template, the 36 tokens, the prefill, the eight sequential passes, the stream — decides whether that answer reaches you fast, cheaply, and reliably. Inference engineering is mostly that second part, done with a real understanding of the first.</p>

      <div class="try-card">
        <h3>Try it yourself</h3>
        <p>Everything here can be reproduced on a laptop with llama.cpp and a 986 MB model. Start a server, then ask it what the template and tokenizer did:</p>
        <ol class="try-steps">
          <li>Start <code>llama-server -m models/Qwen2.5-1.5B-Instruct-Q4_K_M.gguf -c 4096 -ngl 99 --port 8080</code></li>
          <li>Call <code>/apply-template</code> with one user message — see the finished prompt (screenshot above)</li>
          <li>Send that prompt to <code>/tokenize</code> — count the 36 IDs, then <code>/detokenize</code> to turn them back into text</li>
        </ol>
        <a class="try-link" href="https://github.com/swapy-27/inference_on_mac" target="_blank" rel="noopener noreferrer">Lab repo &amp; full walkthrough on GitHub →</a>
      </div>
    `,
    linkedinUrl: undefined,
    tags: ["inference", "LLM serving", "llama.cpp", "Apple Silicon", "KV cache"],
    series: { id: "inference-lab", part: 2 },
  },
  {
    slug: "first-weeks-as-inference-engineer",
    title: "What I Learned in My First Weeks as an Inference Engineer",
    date: "2026-10-25",
    description: "I built a local llama.cpp lab on my Mac to learn LLM inference from first principles. My first benchmark matched the theory and showed why token speed is a memory-bandwidth problem.",
    content: `
      <p>I recently moved into an inference engineering role. Before this, I was mostly on the consuming side of LLMs: send a prompt, get tokens back, move on. Then I had to explain why one setup generates 20 tokens per second and another generates 200, and I realized I did not have a real mental model for what happens inside the inference loop.</p>
      <p>So I did what I usually do when a topic feels fuzzy: I built a small lab and started measuring. I wrote a six-phase plan for myself — setup, first benchmarks, quantization and KV cache, sampling, serving latency, and speculative decoding — and started at the beginning. This is the first post in a series about what I am learning.</p>
      <p>The setup is intentionally simple: an Apple M4 with 16 GB of unified memory, llama.cpp built with Metal, and a few small GGUF models.</p>

      <h3>The one equation that explains almost everything</h3>
      <p>The idea that made the rest click: during token generation, the model is not doing a fixed amount of work per token. For every token it emits, it has to read the entire model — every weight — out of memory once. That makes decoding a <strong>memory-bandwidth problem</strong>, not a compute problem.</p>
      <pre>max tokens/sec ≈ memory bandwidth ÷ model size in bytes</pre>
      <p>A base M4 has about 120 GB/s of unified memory bandwidth. Qwen2.5-1.5B at Q4_K_M is roughly 0.98 GB on disk, so the ceiling is about 122 tokens per second. That is before scheduling overhead, sampling, memory stalls, or anything else.</p>
      <p>I wrote predictions down before running anything. A prediction you cannot miss is not a prediction:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Model (Q4_K_M)</th><th>Weights</th><th>Predicted ceiling</th><th>Realistic guess</th></tr>
          </thead>
          <tbody>
            <tr><td>0.5B</td><td>~0.4 GB</td><td>~300 tok/s</td><td>100–180</td></tr>
            <tr><td>1.7B</td><td>~1.1 GB</td><td>~110 tok/s</td><td>50–80</td></tr>
            <tr><td>4B</td><td>~2.5 GB</td><td>~48 tok/s</td><td>25–35</td></tr>
            <tr><td>8B</td><td>~4.9 GB</td><td>~24 tok/s</td><td>12–18</td></tr>
          </tbody>
        </table>
      </div>
      <p>The 1.5B model I actually benchmarked sits between the 0.5B and 1.7B rows. The same math gives it a ceiling of about 122 tokens per second.</p>

      <h3>First measurement</h3>
      <p>I benchmarked Qwen2.5-1.5B-Instruct at Q4_K_M with llama-bench. It reports prefill (pp512 — processing a 512-token prompt) and decode (tg128 — generating 128 tokens) separately:</p>
      <pre>llama-bench -m models/Qwen2.5-1.5B-Instruct-Q4_K_M.gguf -p 512 -n 128 -r 3 -ngl 99</pre>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Test</th><th>Result</th></tr>
          </thead>
          <tbody>
            <tr><td>Prefill pp512</td><td>1,053.5 ± 2.4 tok/s</td></tr>
            <tr><td>Decode tg128</td><td>86.8 ± 0.4 tok/s</td></tr>
          </tbody>
        </table>
      </div>
      <p>The result validated the model and humbled the guess. The measured decode speed — <strong>86.8 tokens per second</strong> — is about 71% of the theoretical bandwidth ceiling. I had predicted 50–80 as realistic, so the hardware beat my estimate; the ceiling still held.</p>
      <p>The more interesting number was prefill: <strong>1,053 tokens per second</strong>, more than 12× faster than decode. Prefill processes hundreds of tokens at once, so the same weights are reused across the batch. That is compute-bound work, and the GPU is good at it. For a single request, decode processes one token at a time, so it cannot amortize the weight reads. Every token pays the full memory bill again.</p>

      <h3>Why Metal only gave 1.35× on decode</h3>
      <p>I also ran the same model with the GPU disabled to see what Metal actually buys:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Backend</th><th>Prefill pp512</th><th>Decode tg128</th></tr>
          </thead>
          <tbody>
            <tr><td>Metal (<code>-ngl 99</code>)</td><td>1,053.5 ± 2.4 tok/s</td><td>86.8 ± 0.4 tok/s</td></tr>
            <tr><td>CPU, GPU disabled (<code>-dev none</code>)</td><td>270.4 ± 1.2 tok/s</td><td>64.5 ± 2.1 tok/s</td></tr>
            <tr><td>Metal speedup</td><td>3.9×</td><td>1.35×</td></tr>
          </tbody>
        </table>
      </div>
      <p>Prefill got a 3.9× speedup. Decode got 1.35×. At first that is counterintuitive — the GPU is supposed to be the fast thing.</p>
      <p>It makes sense once you remember the bottleneck. Prefill is compute-heavy, so a GPU with thousands of execution units wins. Decode is memory-bound, and on Apple Silicon the CPU and GPU draw from the same unified memory pool. Moving work to the GPU does not create more bandwidth; it changes who is waiting on the same pipe. The GPU helps, but it cannot break the wall.</p>

      <h3>Long context is a RAM problem</h3>
      <p>The other piece is the KV cache. Every token already processed has to be remembered — keys and values for every layer and attention head — so the model can attend to it while generating the next token. Per token, the size is:</p>
      <pre>2 × layers × kv_heads × head_dim × bytes_per_element</pre>
      <p>For Llama-3.2-1B, that is roughly 32 KiB per token. At an 8k context window, that is 256 MiB of KV cache before the weights, activations, and runtime overhead. Double the context and it doubles again. This is why long-context inference is often a memory-capacity problem first and a compute problem second.</p>
      <p>Grouped-query attention exists partly to shrink that number: fewer key/value heads means less cache per token. Quantizing the KV cache — storing those values in 8 bits instead of 16 — is another lever. Same idea, applied to memory traffic instead of the weights.</p>

      <h3>What I am taking into the job</h3>
      <p>The useful shift is seeing every inference optimization as a way to reduce memory traffic:</p>
      <ul>
        <li><strong>Quantization</strong> shrinks the weights, so every decode step reads fewer bytes.</li>
        <li><strong>KV-cache quantization</strong> shrinks the per-token memory footprint, which buys context length.</li>
        <li><strong>Batching</strong> reuses one weight read across several requests, improving throughput at the cost of latency.</li>
        <li><strong>Speculative decoding</strong> uses a tiny draft model to propose tokens, then verifies several at once with the target model — turning several sequential memory-bound steps into one.</li>
      </ul>
      <p>None of these are magic. They trade memory traffic, compute, and latency against each other, and the equation tells you which side of the trade you are on.</p>

      <h3>What is next</h3>
      <p>The plan from here is to measure the rest instead of only reasoning about it: a quantization sweep from Q8 down to Q2, a context-length and KV-cache sweep, a concurrency test measuring time to first token and time per output token, and speculative decoding with a 0.5B draft model against the 1.5B target.</p>
      <p>I will write each one up the same way: what I predicted, what I measured, and why they differed. That loop is the actual skill I am trying to build.</p>
      <p>If you are also new to inference engineering — or you have been doing this for years and see something I got wrong — I would like to hear it.</p>
    `,
    linkedinUrl: undefined,
    tags: ["inference", "llama.cpp", "Apple Silicon", "LLM", "performance"],
    series: { id: "inference-lab", part: 1 },
  },
];

export function getBlogPostBySlug(slug: string): BlogPost | undefined {
  return blogPosts.find((post) => post.slug === slug);
}

export function getSeriesPosts(seriesId: string): BlogPost[] {
  return blogPosts
    .filter((post) => post.series?.id === seriesId)
    .sort((a, b) => (a.series?.part ?? 0) - (b.series?.part ?? 0));
}

export function getAllBlogPosts(): BlogPost[] {
  return [...blogPosts].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}
