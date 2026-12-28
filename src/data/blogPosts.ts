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
      <p>Most of this post is about the runtime layer. The infrastructure layer — spreading work across machines and regions, managing GPU capacity, routing requests, handling failures, staying available — brings its own hard problems. It overlaps a lot with distributed systems engineering, plus challenges that are specific to large AI workloads. I'll write about my own setup in another post.</p>

      <h3>Tracing a single request</h3>
      <p>Let's follow one real request. I asked a simple question — <em>"What is the capital of India?"</em> — and measured every step. Nothing here is a guess: I ran <strong>Qwen2.5-1.5B-Instruct</strong> (a 1.5-billion-parameter model stored in a compressed format called <strong>Q4_K_M</strong> — mostly 4-bit weights, with a few tensors kept at higher precision, for an average of 5.08 bits per weight) with llama.cpp (build 11868, Metal) on a base Apple M4 — a 10-core GPU, 16 GB of unified memory, 120 GB/s of memory bandwidth, in a fanless MacBook Air. The model file is 986 MB.</p>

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
            <div class="step-facts"><span class="fact">36 tokens in one pass</span><span class="fact">measured ~72 ms</span><span class="fact">~500 tokens/s</span></div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-aside"><h4>Decode loop</h4></div>
          <div class="step-body">
            <p>Now the model writes, one token at a time. Each pass takes the token it just wrote, looks back at everything in the KV cache, and predicts the next token. Repeat. The answer — <em>"The capital of India is New Delhi."</em> — is 8 text tokens plus a special end token (<code>&lt;|im_end|&gt;</code>), so there are <strong>8 more passes</strong>. The catch: every pass has to re-read all 980 MB of weights from memory — at 120 GB/s that takes at least 8.2 ms. We measured 11.6 ms per token.</p>
            <div class="step-facts"><span class="fact">measured 11.6 ms/token</span><span class="fact">86.5 tokens/s</span><span class="fact">speed limit 122 tokens/s</span></div>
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
      <p>Two simple pieces of math explain most of what we measured: how fast the M4's memory can hand over the weights, and how much memory the model needs to remember the conversation so far.</p>

      <div class="formula-grid">
        <div class="formula-card">
          <div class="formula-label">The speed limit for one token</div>
          <div class="formula-eq">weights: 980.1 MB<br />memory bandwidth: 120 GB/s<br />980.1 MB ÷ 120 GB/s = <strong>8.17 ms</strong></div>
          <div class="formula-result">8.17 ms per token → 122 tokens/s at best</div>
          <div class="formula-note">Every new token has to re-read all the weights from memory. This is an idealised limit: it assumes each weight is read once and ignores cache effects and kernel overhead. We measured 86.5 tokens/s — 11.6 ms per token, or 71% of the bandwidth.</div>
        </div>
        <div class="formula-card">
          <div class="formula-label">KV cache per token</div>
          <div class="formula-eq">2 × 28 layers × 2 KV heads<br />× 128 dim × 2 bytes</div>
          <div class="formula-result">= 28 KiB per token</div>
          <div class="formula-note">At a 32k-token context that is 896 MiB — exactly what llama.cpp reports. Every decode pass reads this cache too, so long conversations get slower.</div>
        </div>
      </div>

      <h5>Where the numbers come from</h5>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Quantity</th><th>Value</th><th>How we know</th></tr>
          </thead>
          <tbody>
            <tr><td>Parameters</td><td>1.544 B</td><td>all 338 tensors in the model file (the embedding table is reused, so it counts once)</td></tr>
            <tr><td>Weight bytes</td><td>980.1 MB</td><td>168 tensors stored at ~4.5 bits and 29 at ~6.6 bits → 5.08 bits per weight on average (file size: 986 MB)</td></tr>
            <tr><td>Memory bandwidth</td><td>120 GB/s</td><td>Apple's published number for the base M4</td></tr>
            <tr><td>KV cache per token</td><td>28 KiB</td><td>2 × 28 layers × 2 KV heads × 128 numbers per head × 2 bytes (llama.cpp reports 896.00 MiB at 32k)</td></tr>
          </tbody>
        </table>
      </div>

      <h5>What we measured: prefill</h5>
      <p>Prefill is the model reading your prompt in one pass. llama-bench <code>-p N -n 0</code> runs prefills of N tokens and reports the speed (pass time = N ÷ tokens per second):</p>
      <figure class="viz-card">
        <div class="viz-head">
          <div class="viz-title">Prefill speed by prompt length — measured</div>
          <div class="viz-sub">Tokens per second llama-bench reported for prefill passes from 1 to 4,096 tokens. Hover or tap a bar for the pass time.</div>
        </div>
        <div class="viz-scroll">
        <svg class="viz-svg" viewBox="0 0 720 240" role="img" aria-labelledby="prefill-chart-title prefill-chart-desc" xmlns="http://www.w3.org/2000/svg">
      <title id="prefill-chart-title">Prefill speed by prompt length (measured)</title>
      <desc id="prefill-chart-desc">Column chart of measured prefill speed: 86 tokens per second at 1 token, 569 at 16, 538 at 36, 954 at 64, 1,013 at 128, 1,017 at 256, 1,015 at 512, 957 at 2,048 and 883 at 4,096 tokens per pass.</desc>
      <line x1="48" y1="194" x2="704" y2="194" stroke="#474747" stroke-width="1" />
      <text class="viz-tick" x="40" y="198" text-anchor="end">0</text>
      <line x1="48" y1="152" x2="704" y2="152" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="40" y="156" text-anchor="end">300</text>
      <line x1="48" y1="110" x2="704" y2="110" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="40" y="114" text-anchor="end">600</text>
      <line x1="48" y1="68" x2="704" y2="68" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="40" y="72" text-anchor="end">900</text>
      <line x1="48" y1="26" x2="704" y2="26" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
      <text class="viz-tick" x="40" y="30" text-anchor="end">1,200</text>
      <g class="viz-hit" tabindex="0">
      <title>1 tokens per pass&#10;Speed: 86 tokens/s&#10;Pass time: 11.6 ms</title>
      <rect class="hit-area" x="48" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M73.44,194 L73.44,185.96 Q73.44,181.96 77.44,181.96 L91.44,181.96 Q95.44,181.96 95.44,185.96 L95.44,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="84.44" y="212" text-anchor="middle">1</text>
      <g class="viz-hit" tabindex="0">
      <title>16 tokens per pass&#10;Speed: 569 tokens/s&#10;Pass time: 28.1 ms</title>
      <rect class="hit-area" x="120.89" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M146.33,194 L146.33,118.34 Q146.33,114.34 150.33,114.34 L164.33,114.34 Q168.33,114.34 168.33,118.34 L168.33,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="157.33" y="212" text-anchor="middle">16</text>
      <g class="viz-hit" tabindex="0">
      <title>36 tokens per pass&#10;Speed: 538 tokens/s&#10;Pass time: 66.9 ms</title>
      <rect class="hit-area" x="193.78" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M219.22,194 L219.22,122.68 Q219.22,118.68 223.22,118.68 L237.22,118.68 Q241.22,118.68 241.22,122.68 L241.22,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="230.22" y="212" text-anchor="middle">36</text>
      <g class="viz-hit" tabindex="0">
      <title>64 tokens per pass&#10;Speed: 954 tokens/s&#10;Pass time: 67.1 ms</title>
      <rect class="hit-area" x="266.67" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M292.11,194 L292.11,64.44 Q292.11,60.44 296.11,60.44 L310.11,60.44 Q314.11,60.44 314.11,64.44 L314.11,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="303.11" y="212" text-anchor="middle">64</text>
      <g class="viz-hit" tabindex="0">
      <title>128 tokens per pass&#10;Speed: 1,013 tokens/s&#10;Pass time: 126.4 ms</title>
      <rect class="hit-area" x="339.56" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M365,194 L365,56.18 Q365,52.18 369,52.18 L383,52.18 Q387,52.18 387,56.18 L387,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="376" y="212" text-anchor="middle">128</text>
      <g class="viz-hit" tabindex="0">
      <title>256 tokens per pass&#10;Speed: 1,017 tokens/s&#10;Pass time: 251.7 ms</title>
      <rect class="hit-area" x="412.44" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M437.89,194 L437.89,55.62 Q437.89,51.62 441.89,51.62 L455.89,51.62 Q459.89,51.62 459.89,55.62 L459.89,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="448.89" y="212" text-anchor="middle">256</text>
      <g class="viz-hit" tabindex="0">
      <title>512 tokens per pass&#10;Speed: 1,015 tokens/s&#10;Pass time: 504.3 ms</title>
      <rect class="hit-area" x="485.33" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M510.78,194 L510.78,55.9 Q510.78,51.9 514.78,51.9 L528.78,51.9 Q532.78,51.9 532.78,55.9 L532.78,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="521.78" y="212" text-anchor="middle">512</text>
      <g class="viz-hit" tabindex="0">
      <title>2,048 tokens per pass&#10;Speed: 957 tokens/s&#10;Pass time: 2139.2 ms</title>
      <rect class="hit-area" x="558.22" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M583.67,194 L583.67,64.02 Q583.67,60.02 587.67,60.02 L601.67,60.02 Q605.67,60.02 605.67,64.02 L605.67,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="594.67" y="212" text-anchor="middle">2,048</text>
      <g class="viz-hit" tabindex="0">
      <title>4,096 tokens per pass&#10;Speed: 883 tokens/s&#10;Pass time: 4639.8 ms</title>
      <rect class="hit-area" x="631.11" y="26" width="72.89" height="168" />
      <path class="viz-bar" d="M656.56,194 L656.56,74.38 Q656.56,70.38 660.56,70.38 L674.56,70.38 Q678.56,70.38 678.56,74.38 L678.56,194 Z" fill="#d98040" />
      </g>
      <text class="viz-tick" x="667.56" y="212" text-anchor="middle">4,096</text>
      <text class="viz-tick" x="376" y="232" text-anchor="middle">tokens in the prefill pass</text>
      <text class="viz-val" x="230.22" y="112.68" text-anchor="middle">538</text>
      <text class="viz-val" x="448.89" y="45.62" text-anchor="middle">1,017</text>
      </svg>
        </div>
        <figcaption>Prefill peaked at ~1,017 tokens/s (256 tokens per pass). Our 36-token prompt ran at 538 tokens/s — 66.9 ms for the pass. Values in the table below.</figcaption>
      </figure>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Tokens in pass</th><th>Time for the pass</th><th>Speed</th></tr>
          </thead>
          <tbody>
            <tr><td>1</td><td>11.6 ms</td><td>86 tokens/s</td></tr>
            <tr><td>16</td><td>28.1 ms</td><td>569 tokens/s</td></tr>
            <tr><td>36</td><td>66.9 ms</td><td>538 tokens/s</td></tr>
            <tr><td>64</td><td>67.1 ms</td><td>954 tokens/s</td></tr>
            <tr><td>128</td><td>126.4 ms</td><td>1,013 tokens/s</td></tr>
            <tr><td>256</td><td>251.7 ms</td><td>1,017 tokens/s</td></tr>
            <tr><td>512</td><td>504.3 ms</td><td>1,015 tokens/s</td></tr>
            <tr><td>2,048</td><td>2,139 ms</td><td>957 tokens/s</td></tr>
            <tr><td>4,096</td><td>4,640 ms</td><td>883 tokens/s</td></tr>
          </tbody>
        </table>
      </div>
      <p>Prefill speed depends on how big each pass is. One token is basically a decode step (86 tokens/s). Between 128 and 512 tokens the GPU is fully busy and peaks at about 1,017 tokens/s. Our 36-token prompt is too small to keep it busy, so it runs at 538 tokens/s — the live server measured 71.8 ms for the same prompt (a different code path from llama-bench, which is why the two numbers differ slightly). Very long prompts slow down again (4,096 tokens ran at 883 tokens/s) because attention adds work that grows with the prompt. A fanless MacBook Air also drifts 5–10% between runs as it warms up, so treat these numbers as ±10%.</p>

      <h5>What we measured: decode</h5>
      <p>Decode writes the answer, one token at a time. With llama-bench <code>-n 128</code>, this M4 averaged <strong>86.5 tokens/s</strong> — 11.6 ms per token. That is 71% of the 122 tokens/s speed limit above. The live server test agreed: one piece of text every 14.4 ms, and the 9-token reply finished in 196 ms (median of 5 runs with a cold prompt cache, after one warm-up request; ~122 ms when the prompt is cached).</p>
      <p>Decode also slows down as the conversation grows, because of the KV cache. The formula says 28 KiB per token, and llama.cpp's own log agrees to the byte: with a 32,768-token context it reports a KV buffer of 896.00 MiB (448 MiB of keys + 448 MiB of values), and 224.00 MiB at 8,192 tokens.</p>
      <figure class="shot">
        <a href="/images/blog/kv_buffer_size.png" target="_blank" rel="noopener" title="Open full size">
          <img src="/images/blog/kv_buffer_size.png" alt="Terminal output of llama-cli showing MTL0 KV buffer size = 896.00 MiB for a 32,768-token context" width="2238" height="208" loading="lazy" />
        </a>
        <figcaption>Terminal: llama.cpp reports the KV buffer for a 32,768-token context — 896.00 MiB, which is exactly 32,768 × 28 KiB.</figcaption>
      </figure>
      <p>Each new token looks back at earlier tokens through the KV cache, so every decode pass reads the whole cache along with the weights. Here is what we measured as the cached context grew (llama-bench <code>-d</code>):</p>
      <figure class="viz-card">
        <div class="viz-head">
          <div class="viz-title">Decode speed vs cached context — measured</div>
          <div class="viz-sub">Tokens per second from llama-bench as more of the conversation sits in the KV cache. Hover or tap a point for its value.</div>
        </div>
        <div class="viz-scroll">
        <svg class="viz-svg" viewBox="0 0 720 300" role="img" aria-labelledby="kv-chart-title kv-chart-desc" xmlns="http://www.w3.org/2000/svg">
      <title id="kv-chart-title">Decode speed vs cached context (measured)</title>
      <desc id="kv-chart-desc">Line chart of measured decode speed in tokens per second at increasing cached context: 86.0 at zero tokens, 79.8 at 2,048, 77.4 at 4,096, 67.9 at 8,192, 56.2 at 16,384 and 39.8 at 32,768 cached tokens.</desc>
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
      <polyline points="44,47.88 82.75,62.88 121.5,68.69 199,91.68 354,120 664,159.68" fill="none" stroke="#d98040" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <g class="viz-hit" tabindex="0">
      <title>0 cached tokens&#10;Decode speed: 86.0 tokens/s</title>
      <rect class="hit-area" x="44" y="14" width="19.38" height="242" />
      <circle class="viz-dot" cx="44" cy="47.88" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>2,048 cached tokens&#10;Decode speed: 79.8 tokens/s</title>
      <rect class="hit-area" x="63.38" y="14" width="38.75" height="242" />
      <circle class="viz-dot" cx="82.75" cy="62.88" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>4,096 cached tokens&#10;Decode speed: 77.4 tokens/s</title>
      <rect class="hit-area" x="102.12" y="14" width="58.12" height="242" />
      <circle class="viz-dot" cx="121.5" cy="68.69" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>8,192 cached tokens&#10;Decode speed: 67.9 tokens/s</title>
      <rect class="hit-area" x="160.25" y="14" width="116.25" height="242" />
      <circle class="viz-dot" cx="199" cy="91.68" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>16,384 cached tokens&#10;Decode speed: 56.2 tokens/s</title>
      <rect class="hit-area" x="276.5" y="14" width="232.5" height="242" />
      <circle class="viz-dot" cx="354" cy="120" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <g class="viz-hit" tabindex="0">
      <title>32,768 cached tokens&#10;Decode speed: 39.8 tokens/s</title>
      <rect class="hit-area" x="509" y="14" width="155" height="242" />
      <circle class="viz-dot" cx="664" cy="159.68" r="5" fill="#d98040" stroke="#0f0d0c" stroke-width="2" />
      </g>
      <text class="viz-val" x="54" y="37.88" text-anchor="start">86.0</text>
      <text class="viz-val" x="673" y="163.68" text-anchor="start">39.8</text>
      </svg>
        </div>
        <figcaption>Decode fell from 86.0 tokens/s with an empty cache to 39.8 tokens/s at 32,768 cached tokens — less than half speed. Values in the table below.</figcaption>
      </figure>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Cached tokens</th><th>KV cache size</th><th>Decode speed</th></tr>
          </thead>
          <tbody>
            <tr><td>0</td><td>0</td><td>86.0 tokens/s</td></tr>
            <tr><td>2,048</td><td>56 MiB</td><td>79.8 tokens/s</td></tr>
            <tr><td>4,096</td><td>112 MiB</td><td>77.4 tokens/s</td></tr>
            <tr><td>8,192</td><td>224 MiB</td><td>67.9 tokens/s</td></tr>
            <tr><td>16,384</td><td>448 MiB</td><td>56.2 tokens/s</td></tr>
            <tr><td>32,768</td><td>896 MiB</td><td>39.8 tokens/s</td></tr>
          </tbody>
        </table>
      </div>
      <p>At 32,768 tokens the cache is 896 MiB, and reading it costs almost as much memory traffic as reading the 980 MB of weights. That is why long chats slow down here. Storing the cache in 8 bits cut its memory at 32k from 896 MiB to 476 MiB, but in my test it did not speed up decode at 16k depth (54.3 tokens/s vs 54.2).</p>

      <h5>What we measured: batching</h5>
      <p>What if several people send requests at once? One read of the weights can serve all of them together. I sent 1, 2 and 4 simultaneous streaming requests to llama-server (36-token prompt, 64 output tokens each):</p>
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
      <p>In this test, 4 requests at once made each user's text about 54% slower (12.0 → 18.5 ms per token), while the server produced 2.6× more tokens per second in total (80 → 207). Even the wait for the first token grew, because the prompts queue behind each other. So batching raised total throughput without making any one user faster — and how big that trade-off is depends on request sizes, scheduling, and the server.</p>

      <h5>The three delays users notice</h5>
      <div class="stat-grid stat-grid-3">
        <div class="stat-tile"><div class="stat-value">75.8 <small>ms</small></div><div class="stat-label"><strong>TTFT</strong> — how long until the first character appears. Cold prompt cache, median of 5 runs (70–113 ms); ~22 ms when the server can reuse an earlier request's cached prompt.</div></div>
        <div class="stat-tile"><div class="stat-value">14.4 <small>ms</small></div><div class="stat-label"><strong>ITL</strong> — time between tokens, set by how fast decode can run.</div></div>
        <div class="stat-tile"><div class="stat-value">196 <small>ms</small></div><div class="stat-label"><strong>E2E</strong> — Enter to the last character: 196 ms measured (median of 5 runs, cold prompt cache, after one warm-up request; ~122 ms with a warm prompt cache). The estimate TTFT + 8 × ITL gives 191 ms; the last few ms are delivery overhead.</div></div>
      </div>
      <p>Dashboards talk about tokens per second, but these three are what users feel. Server-side timings tell the same story: 71.8 ms for prefill, then 120 ms for the eight decode passes (15 ms each) — about 192 ms in total for our example request. Streaming doesn't reduce the work; it just lets you see the start while the rest is still being computed.</p>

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
          <p>Prefill reads the whole prompt in one pass; decode writes one token per pass and is limited by memory bandwidth. Many systems now run them on separate machines.</p>
          <div class="lever-fact">prefill ≈ 1,000 tokens/s · decode 86.5 tokens/s</div>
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
