import { useCallback, useEffect, useRef, useState, type DragEvent, type ChangeEvent, type ReactNode } from "react";
import {
  Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, BadgeCheck, Binary, Check, ChevronDown,
  CircleHelp, Code2, Cpu, Download, FileImage, Gauge, ImagePlus, Layers3, LockKeyhole,
  Menu, MoveHorizontal, ScanLine, ShieldCheck, SlidersHorizontal, Sparkles, Upload, X,
  Zap, LoaderCircle, AlertCircle, Github, ExternalLink, RefreshCw,
} from "lucide-react";
import { API_BASE, getUsage, type ProcessingSettings } from "./api";

type Page = "home" | "studio" | "developers" | "usage";

function pageFromPath(path: string): Page {
  if (path.startsWith("/studio")) return "studio";
  if (path.startsWith("/developers")) return "developers";
  if (path.startsWith("/api-usage")) return "usage";
  return "home";
}

function useNavigation() {
  const [page, setPage] = useState<Page>(() => pageFromPath(window.location.pathname));
  useEffect(() => {
    const onPop = () => setPage(pageFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const navigate = useCallback((next: Page) => {
    const path = next === "home" ? "/" : next === "studio" ? "/studio" : next === "developers" ? "/developers" : "/api-usage";
    window.history.pushState({}, "", path);
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  return { page, navigate };
}

const initialSettings: ProcessingSettings = {
  scale: 2,
  denoise: 0.12,
  edgeStrength: 0.82,
  detailStrength: 0.12,
  sharpen: 0.22,
  contrast: 0.03,
  saturation: 0.02,
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function Brand({ onClick }: { onClick: () => void }) {
  return <button className="brand" onClick={onClick} aria-label="ACTR home"><span className="brand-mark"><ScanLine size={19} /></span><span>ACTR</span><span className="brand-version">0.1</span></button>;
}

function Header({ page, navigate }: { page: Page; navigate: (page: Page) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const links: { label: string; page: Page }[] = [
    { label: "Workspace", page: "studio" },
    { label: "How it works", page: "home" },
    { label: "Developers", page: "developers" },
    { label: "API usage", page: "usage" },
  ];
  const go = (target: Page) => { navigate(target); setMenuOpen(false); };
  return <header className="site-header"><div className="header-inner">
    <Brand onClick={() => go("home")} />
    <nav className={`nav-links ${menuOpen ? "nav-open" : ""}`}>
      {links.map((link) => <button key={link.label} className={`nav-link ${page === link.page && link.page !== "home" ? "active" : ""}`} onClick={() => go(link.page)}>{link.label}</button>)}
    </nav>
    <div className="header-actions"><span className="api-status"><span className="status-dot" /> Public API</span><button className="button button-primary button-small" onClick={() => go("studio")}>Open workspace <ArrowUpRight size={15} /></button></div>
    <button className="mobile-menu" onClick={() => setMenuOpen((v) => !v)} aria-label="Toggle navigation">{menuOpen ? <X /> : <Menu />}</button>
  </div></header>;
}

function UploadZone({ onFile, compact = false }: { onFile: (file: File) => void; compact?: boolean }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const receive = (file?: File) => { if (file) onFile(file); };
  const onDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); receive(event.dataTransfer.files[0]); };
  return <div className={`upload-zone ${dragging ? "dragging" : ""} ${compact ? "upload-compact" : ""}`} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop} onClick={() => inputRef.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}>
    <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => receive(e.target.files?.[0])} />
    <div className="upload-icon"><ImagePlus size={compact ? 21 : 25} /></div>
    <div className="upload-copy"><strong>{compact ? "Drop another image" : "Drop an image to reconstruct"}</strong><span>or <em>browse files</em></span></div>
    <span className="upload-formats">PNG · JPG · WEBP · AVIF <b>·</b> up to 10 MB</span>
  </div>;
}

function Home({ navigate, onFile }: { navigate: (page: Page) => void; onFile: (file: File) => void }) {
  return <main>
    <section className="hero section-wrap">
      <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line" /> COMPUTATIONAL IMAGE RECONSTRUCTION</div>
        <h1>More detail.<br /><span>Less guesswork.</span></h1>
        <p className="hero-lede">Reconstruct sharper images with mathematics, not machine learning. ACTR combines edge-aware resampling, image self-similarity and adaptive signal processing.</p>
        <div className="hero-buttons"><button className="button button-primary button-large" onClick={() => navigate("studio")}>Open image workspace <ArrowRight size={17} /></button><button className="button button-ghost button-large" onClick={() => navigate("developers")}>Explore the API <Code2 size={16} /></button></div>
        <div className="hero-proof"><span><Check size={14} /> No AI models</span><span><Check size={14} /> No account required</span><span><Check size={14} /> Public API</span></div>
      </div>
      <div className="hero-visual">
        <div className="visual-topline"><span>RECONSTRUCTION PREVIEW</span><span className="live-pill"><span className="status-dot" /> ENGINE READY</span></div>
        <div className="visual-image">
          <div className="visual-grid" />
          <div className="abstract-subject"><div className="subject-ring ring-one"/><div className="subject-ring ring-two"/><div className="subject-core"/><div className="subject-glint"/></div>
          <div className="visual-label before-label">SOURCE SIGNAL</div><div className="visual-label after-label">RECONSTRUCTED</div>
          <div className="visual-divider"><span><MoveHorizontal size={14}/></span></div>
        </div>
        <div className="visual-metrics"><div><span>METHOD</span><strong>Adaptive reconstruction</strong></div><div><span>MODEL</span><strong>None · deterministic</strong></div><div><span>UPSCALE</span><strong>Up to 4×</strong></div></div>
      </div>
    </section>

    <section className="quick-start section-wrap"><div className="quick-card"><div className="quick-text"><span className="eyebrow">TRY ACTR</span><h2>Start with an image.</h2><p>Upload an image and let the reconstruction pipeline do the rest.</p></div><div className="quick-upload"><UploadZone onFile={onFile} compact /></div></div></section>

    <section className="section-wrap methods-section" id="methods"><div className="section-heading"><div><div className="eyebrow">THE PIPELINE</div><h2>Signal processing, <span>adapted per pixel.</span></h2></div><p>ACTR analyses local image structure before choosing how to reconstruct each region. Smooth gradients, sharp boundaries and repeated textures are handled differently.</p></div>
      <div className="method-grid">
        <MethodCard icon={<Layers3 />} number="01" title="Multi-scale analysis" text="Measure luminance gradients, local structure and texture at multiple spatial scales." />
        <MethodCard icon={<ScanLine />} number="02" title="Edge-guided sampling" text="Use structure-tensor coherence to avoid blending across strong edges." />
        <MethodCard icon={<Binary />} number="03" title="Self-similarity" text="Find recurring patches and transfer conservative high-frequency residuals." />
        <MethodCard icon={<Activity />} number="04" title="Iterative refinement" text="Denoise, resample and sharpen with tunable controls and bounded output." />
      </div>
    </section>

    <section className="section-wrap principles-section"><div className="principles-card"><div className="principles-copy"><div className="eyebrow">A DIFFERENT APPROACH</div><h2>Reconstruction is not invention.</h2><p>ACTR works with information present in the source image. Self-similarity can provide plausible texture where patterns repeat, but no mathematical method can guarantee recovery of details that were never captured.</p><button className="text-link" onClick={() => navigate("developers")}>Read the engineering notes <ArrowUpRight size={15}/></button></div><div className="principle-stats"><div><strong>0</strong><span>AI models</span></div><div><strong>4×</strong><span>Maximum scale</span></div><div><strong>10</strong><span>API requests / sec / IP</span></div></div></div></section>
    <section className="section-wrap final-cta"><div><div className="eyebrow">READY WHEN YOU ARE</div><h2>Put the pixels to work.</h2><p>Open the workspace or integrate ACTR into your own pipeline.</p></div><div className="hero-buttons"><button className="button button-primary" onClick={() => navigate("studio")}>Open workspace <ArrowRight size={16}/></button><button className="button button-ghost" onClick={() => navigate("developers")}>API documentation <Code2 size={16}/></button></div></section>
  </main>;
}

function MethodCard({ icon, number, title, text }: { icon: ReactNode; number: string; title: string; text: string }) {
  return <article className="method-card"><div className="method-top"><span className="method-icon">{icon}</span><span>{number}</span></div><h3>{title}</h3><p>{text}</p></article>;
}

function Studio({ initialFile }: { initialFile: File | null }) {
  const [file, setFile] = useState<File | null>(initialFile);
  const [pngFile, setPngFile] = useState<Blob | null>(null);
  const [originalUrl, setOriginalUrl] = useState("");
  const [enhancedUrl, setEnhancedUrl] = useState("");
  const [dims, setDims] = useState({ width: 0, height: 0 });
  const [resultDims, setResultDims] = useState({ width: 0, height: 0 });
  const [processingMs, setProcessingMs] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [compare, setCompare] = useState(52);
  const [settings, setSettings] = useState<ProcessingSettings>(initialSettings);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const prepare = useCallback(async (nextFile: File) => {
    setError(""); setEnhancedUrl(""); setDownloadUrl("");
    if (!nextFile.type.startsWith("image/")) { setError("Choose a supported image file."); return; }
    if (nextFile.size > 10 * 1024 * 1024) { setError("The maximum source file size is 10 MB."); return; }
    try {
      const bitmap = await createImageBitmap(nextFile);
      if (bitmap.width * bitmap.height > 2_000_000) { bitmap.close(); setError("The browser workspace is limited to 2 megapixels so a 2× output stays within the 8-megapixel processing cap."); return; }
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) { bitmap.close(); setError("This browser could not create an image canvas."); return; }
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const converted = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not convert this image to PNG.")), "image/png"));
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      if (enhancedUrl) URL.revokeObjectURL(enhancedUrl);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      setFile(nextFile); setPngFile(converted); setOriginalUrl(URL.createObjectURL(nextFile)); setDims({ width: canvas.width, height: canvas.height });
      setEnhancedUrl(""); setDownloadUrl("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not read this image."); }
  }, [originalUrl, enhancedUrl, downloadUrl]);

  const initialProcessed = useRef<File | null>(null);
  useEffect(() => {
    if (initialFile && initialProcessed.current !== initialFile) {
      initialProcessed.current = initialFile;
      void prepare(initialFile);
    }
  }, [initialFile, prepare]);
  useEffect(() => () => { [originalUrl, enhancedUrl, downloadUrl].forEach((url) => { if (url) URL.revokeObjectURL(url); }); }, [originalUrl, enhancedUrl, downloadUrl]);

  const setOption = <K extends keyof ProcessingSettings>(key: K, value: ProcessingSettings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  const run = async () => {
    if (!pngFile) return;
    setProcessing(true); setError("");
    let worker: Worker | null = null;
    try {
      const bitmap = await createImageBitmap(pngFile);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Could not create a pixel processing canvas.");
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
      const result = await new Promise<{ width: number; height: number; data: ArrayBuffer; durationMs: number }>((resolve, reject) => {
        const activeWorker = worker;
        if (!activeWorker) { reject(new Error("Could not start the reconstruction worker.")); return; }
        activeWorker.onmessage = (event: MessageEvent<{ width?: number; height?: number; data?: ArrayBuffer; durationMs?: number; error?: string }>) => {
          const payload = event.data;
          if (payload.error) reject(new Error(payload.error));
          else if (payload.width && payload.height && payload.data) resolve({ width: payload.width, height: payload.height, data: payload.data, durationMs: payload.durationMs ?? 0 });
          else reject(new Error("The reconstruction worker returned an invalid result."));
        };
        activeWorker.onerror = () => reject(new Error("The reconstruction worker stopped unexpectedly."));
        activeWorker.postMessage({ width: pixels.width, height: pixels.height, data: pixels.data.buffer, settings }, [pixels.data.buffer]);
      });
      const outputCanvas = document.createElement("canvas");
      outputCanvas.width = result.width; outputCanvas.height = result.height;
      const outputContext = outputCanvas.getContext("2d");
      if (!outputContext) throw new Error("Could not create an output canvas.");
      outputContext.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) => outputCanvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not encode the reconstructed PNG.")), "image/png"));
      if (enhancedUrl) URL.revokeObjectURL(enhancedUrl);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      const url = URL.createObjectURL(blob);
      setEnhancedUrl(url); setDownloadUrl(url); setResultDims({ width: result.width, height: result.height }); setProcessingMs(result.durationMs); setCompare(52);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Image enhancement failed."); }
    finally { worker?.terminate(); setProcessing(false); }
  };

  const outputReady = Boolean(enhancedUrl);
  const outputFits = dims.width * dims.height * settings.scale * settings.scale <= 8_000_000;
  return <main className="studio-page section-wrap">
    <div className="page-heading"><div><div className="eyebrow">ACTR WORKSPACE</div><h1>Image reconstruction</h1><p>Upload a source, tune the reconstruction and compare the result.</p></div><div className="workspace-badge"><span className="status-dot"/> Local engine active</div></div>
    {!file ? <div className="studio-empty"><div className="empty-glyph"><ImagePlus size={28}/></div><h2>Choose an image to begin</h2><p>Images are converted to PNG and reconstructed locally in your browser. They are not uploaded.</p><UploadZone onFile={(selected) => void prepare(selected)} /></div> : <div className="studio-grid">
      <aside className="settings-panel">
        <div className="panel-heading"><span><SlidersHorizontal size={16}/> Reconstruction settings</span><button className="icon-button" onClick={() => setSettings(initialSettings)} aria-label="Reset settings"><RefreshCw size={15}/></button></div>
        <div className="file-pill"><FileImage size={17}/><div><strong>{file.name}</strong><span>{dims.width} × {dims.height} · {formatBytes(file.size)}</span></div><button className="icon-button" onClick={() => { setFile(null); setPngFile(null); setEnhancedUrl(""); setDownloadUrl(""); setOriginalUrl(""); }} aria-label="Remove image"><X size={15}/></button></div>
        <div className="setting-group"><label>Upscale factor</label><div className="scale-options">{([2, 3, 4] as const).map((scale) => <button key={scale} disabled={dims.width * dims.height * scale * scale > 8_000_000} className={settings.scale === scale ? "selected" : ""} onClick={() => setOption("scale", scale)}>{scale}×</button>)}</div><span className="setting-hint">{outputFits ? `Output: ${dims.width * settings.scale} × ${dims.height * settings.scale}` : "This scale exceeds the 8-megapixel output limit."}</span></div>
        <RangeSetting label="Edge reconstruction" value={settings.edgeStrength} min={0} max={1} step={0.01} onChange={(v) => setOption("edgeStrength", v)} />
        <RangeSetting label="Texture reconstruction" value={settings.detailStrength} min={0} max={0.65} step={0.01} onChange={(v) => setOption("detailStrength", v)} />
        <RangeSetting label="Noise reduction" value={settings.denoise} min={0} max={0.8} step={0.01} onChange={(v) => setOption("denoise", v)} />
        <RangeSetting label="Sharpening" value={settings.sharpen} min={0} max={1.2} step={0.01} onChange={(v) => setOption("sharpen", v)} />
        <RangeSetting label="Contrast" value={settings.contrast} min={0} max={0.5} step={0.01} onChange={(v) => setOption("contrast", v)} />
        <RangeSetting label="Saturation" value={settings.saturation} min={0} max={0.5} step={0.01} onChange={(v) => setOption("saturation", v)} />
        <button className="button button-primary run-button" onClick={() => void run()} disabled={processing || !pngFile || !outputFits}>{processing ? <><LoaderCircle className="spin" size={17}/> Processing image…</> : <><Sparkles size={16}/> Reconstruct image</>}</button>
        <p className="panel-footnote"><ShieldCheck size={14}/> No account. No stored uploads. The public API is limited to 10 requests/sec/IP.</p>
      </aside>
      <section className="preview-panel">
        <div className="preview-head"><div><span className="eyebrow">OUTPUT PREVIEW</span><h2>{outputReady ? "Reconstruction complete" : "Ready for reconstruction"}</h2></div>{outputReady && <span className="complete-pill"><Check size={13}/> Complete</span>}</div>
        {error && <div className="error-banner"><AlertCircle size={16}/><span>{error}</span></div>}
        {outputReady ? <>
          <div className="compare-stage">
            <img src={originalUrl} alt="Original image" className="compare-image" />
            <div className="compare-after" style={{ clipPath: `inset(0 0 0 ${compare}%)` }}><img src={enhancedUrl} alt="Enhanced image" className="compare-image" /></div>
            <div className="compare-line" style={{ left: `${compare}%` }}><span><MoveHorizontal size={15}/></span></div>
            <span className="compare-tag compare-original">ORIGINAL</span><span className="compare-tag compare-enhanced">ACTR</span>
          </div>
          <div className="compare-control"><span>Original</span><input type="range" min="0" max="100" value={compare} onChange={(e) => setCompare(Number(e.target.value))} aria-label="Before and after comparison"/><span>Reconstructed</span></div>
          <div className="result-info"><div><span>OUTPUT SIZE</span><strong>{resultDims.width} × {resultDims.height}</strong></div><div><span>PROCESSING</span><strong>{processingMs ? `${processingMs} ms` : "—"}</strong></div><div><span>FORMAT</span><strong>PNG · lossless</strong></div></div>
          <a className="button button-primary download-button" href={downloadUrl} download="actr-enhanced.png"><Download size={16}/> Download enhanced image</a>
        </> : <div className="preview-placeholder"><div className="placeholder-frame"><div className="placeholder-crosshair"><span/><span/></div><ScanLine size={35}/><strong>{processing ? "Processing source pixels" : "Your comparison appears here"}</strong><span>{processing ? "Adaptive reconstruction is running in a dedicated browser worker." : "Adjust the controls, then start reconstruction."}</span>{processing && <div className="progress-track"><div className="progress-indeterminate"/></div>}</div></div>}
        <div className="preview-note"><CircleHelp size={14}/> Reconstructed texture is inferred from repeated patterns in the source. It is not guaranteed recovery of unseen scene detail.</div>
      </section>
    </div>}
  </main>;
}

function RangeSetting({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  return <div className="range-setting"><div><label>{label}</label><output>{Math.round(value * 100)}%</output></div><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}/></div>;
}

function Developers() {
  const [copied, setCopied] = useState("");
  const copy = async (text: string, key: string) => { await navigator.clipboard.writeText(text); setCopied(key); window.setTimeout(() => setCopied(""), 1600); };
  const jsExample = `const form = new FormData();\nform.append("image", pngFile, "source.png");\nform.append("settings", JSON.stringify({\n  scale: 2, denoise: 0.12, edgeStrength: 0.82,\n  detailStrength: 0.12, sharpen: 0.22,\n  contrast: 0.03, saturation: 0.02\n}));\n\nconst response = await fetch("${API_BASE}/enhance", {\n  method: "POST", body: form\n});\nif (!response.ok) throw new Error(await response.text());\nconst enhancedPng = await response.blob();`;
  const pythonExample = `import requests\nimport json\n\nwith open("source.png", "rb") as image:\n    response = requests.post(\n        "${API_BASE}/enhance",\n        files={"image": ("source.png", image, "image/png")},\n        data={"settings": json.dumps({"scale": 2, "sharpen": 0.22})},\n        timeout=60,\n    )\nresponse.raise_for_status()\nwith open("enhanced.png", "wb") as output:\n    output.write(response.content)`;
  return <main className="docs-page section-wrap"><div className="page-heading"><div><div className="eyebrow">DEVELOPER DOCUMENTATION</div><h1>Build with ACTR.</h1><p>A public, unauthenticated API for deterministic image reconstruction.</p></div><span className="docs-version">API v1 · Engine 0.1.0</span></div>
    <div className="docs-layout"><aside className="docs-toc"><span>ON THIS PAGE</span><a href="#quickstart">Quick start</a><a href="#enhance">Enhance endpoint</a><a href="#settings">Settings</a><a href="#limits">Rate limits</a><a href="#formats">Formats & limits</a><a href="#errors">Errors</a></aside>
      <div className="docs-content">
        <section id="quickstart" className="docs-section"><div className="eyebrow">01 / QUICK START</div><h2>No keys. No accounts. Just HTTP.</h2><p>ACTR is a public API. Send an 8-bit RGB/RGBA non-interlaced PNG as multipart form data. The response is an enhanced PNG file.</p><div className="endpoint-row"><span className="method-post">POST</span><code>{API_BASE}/enhance</code><button className="icon-button" onClick={() => void copy(`${API_BASE}/enhance`, "url")}><Code2 size={15}/></button></div><CodeSample label="JavaScript" code={jsExample} onCopy={() => void copy(jsExample, "js")} copied={copied === "js"}/></section>
        <section id="enhance" className="docs-section"><div className="eyebrow">02 / ENDPOINT</div><h2>POST /enhance</h2><p>Accepts either <code>multipart/form-data</code> with an <code>image</code> file and optional <code>settings</code> JSON field, or a raw PNG body. Raw PNG requests use default settings.</p><div className="param-table"><div><strong>image</strong><span>PNG file, required for multipart uploads</span><em>File</em></div><div><strong>settings</strong><span>JSON processing configuration</span><em>Optional</em></div></div><div className="response-note"><Check size={16}/><div><strong>Success response: 200 image/png</strong><span>Output dimensions, processing duration and rate-limit status are returned in response headers.</span></div></div></section>
        <section id="settings" className="docs-section"><div className="eyebrow">03 / CONFIGURATION</div><h2>Processing settings</h2><div className="param-table"><div><strong>scale</strong><span>Upscaling factor: 2, 3 or 4</span><em>2</em></div><div><strong>denoise</strong><span>Bilateral denoising amount, 0–0.8</span><em>0.12</em></div><div><strong>edgeStrength</strong><span>Structure-guided interpolation, 0–1</span><em>0.82</em></div><div><strong>detailStrength</strong><span>Self-similarity residual transfer, 0–0.65</span><em>0.12</em></div><div><strong>sharpen</strong><span>Adaptive unsharp masking, 0–1.2</span><em>0.22</em></div><div><strong>contrast / saturation</strong><span>Positive adjustment amount, 0–0.5</span><em>0.03 / 0.02</em></div></div><p className="docs-caution">Texture reconstruction is conservative patch-based synthesis. It may create plausible repeated detail, but cannot establish the true appearance of information absent from the source.</p></section>
        <section id="limits" className="docs-section"><div className="eyebrow">04 / RATE LIMITS</div><h2>10 requests per second, per IP.</h2><p>All API endpoints are rate-limited by client IP through a Durable Object-backed sliding window. Requests are capped at 10 within any rolling second, with additional minute and daily ceilings.</p><div className="limit-cards"><div><strong>10</strong><span>Requests / second</span></div><div><strong>300</strong><span>Requests / minute</span></div><div><strong>5,000</strong><span>Requests / UTC day</span></div></div><p>Rate-limit headers: <code>X-RateLimit-Limit</code>, <code>X-RateLimit-Remaining</code>, <code>X-RateLimit-Reset</code> and <code>Retry-After</code>.</p></section>
        <section id="formats" className="docs-section"><div className="eyebrow">05 / FORMATS & LIMITS</div><h2>Input constraints</h2><div className="param-table"><div><strong>API input</strong><span>8-bit RGB or RGBA, non-interlaced PNG</span><em>PNG</em></div><div><strong>Website input</strong><span>PNG, JPEG, WebP and AVIF (browser-converted to PNG, maximum 2 MP)</span><em>Browser</em></div><div><strong>Upload size</strong><span>Maximum request payload</span><em>10 MB</em></div><div><strong>Source pixels</strong><span>Maximum decoded source dimensions</span><em>4 MP</em></div><div><strong>Output pixels</strong><span>Maximum reconstructed image size</span><em>8 MP</em></div></div></section>
        <section id="errors" className="docs-section"><div className="eyebrow">06 / ERRORS</div><h2>Predictable responses</h2><div className="error-list"><div><code>400</code><span>Missing or invalid image input</span></div><div><code>413</code><span>Upload or output dimensions too large</span></div><div><code>415</code><span>Unsupported media format</span></div><div><code>422</code><span>Image decode or reconstruction failed</span></div><div><code>429</code><span>Rate limit exceeded</span></div><div><code>503</code><span>Rate limiter unavailable; request failed closed</span></div></div></section>
      </div>
    </div>
  </main>;
}

function CodeSample({ label, code, onCopy, copied }: { label: string; code: string; onCopy: () => void; copied: boolean }) {
  return <div className="code-sample"><div className="code-head"><span>{label}</span><button onClick={onCopy}>{copied ? <Check size={14}/> : <Code2 size={14}/>} {copied ? "Copied" : "Copy"}</button></div><pre><code>{code}</code></pre></div>;
}

function Usage() {
  const [stats, setStats] = useState<Awaited<ReturnType<typeof getUsage>> | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const refresh = async () => { setLoading(true); setError(""); try { setStats(await getUsage()); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to read usage."); } finally { setLoading(false); } };
  useEffect(() => { void refresh(); }, []);
  const rows = stats ? [
    { label: "Rolling second", remaining: stats.requestsPerSecond.remaining, limit: stats.requestsPerSecond.limit, suffix: "requests" },
    { label: "Rolling minute", remaining: stats.requestsPerMinute.remaining, limit: stats.requestsPerMinute.limit, suffix: "requests" },
    { label: "UTC day", remaining: stats.requestsPerDay.remaining, limit: stats.requestsPerDay.limit, suffix: "requests" },
  ] : [];
  return <main className="usage-page section-wrap"><div className="page-heading"><div><div className="eyebrow">PUBLIC API TRANSPARENCY</div><h1>API usage & limits</h1><p>View the remaining request allowance for your current IP address.</p></div><button className="button button-secondary" onClick={() => void refresh()} disabled={loading}>{loading ? <LoaderCircle className="spin" size={15}/> : <RefreshCw size={15}/>} Refresh usage</button></div>
    {error && <div className="error-banner usage-error"><AlertCircle size={16}/><span>{error}</span></div>}
    {stats && <div className="usage-grid">{rows.map((row) => <div className="usage-card" key={row.label}><span>{row.label}</span><strong>{row.remaining.toLocaleString()}<small> / {row.limit.toLocaleString()}</small></strong><div className="usage-track"><div style={{ width: `${Math.max(0, Math.min(100, row.remaining / row.limit * 100))}%` }}/></div><em>{row.suffix} remaining</em></div>)}</div>}
    <div className="usage-info"><div className="usage-info-icon"><Gauge size={20}/></div><div><h3>How the limit works</h3><p>ACTR allows up to 10 requests within any rolling one-second window per IP. Additional ceilings are 300 requests per rolling minute and 5,000 requests per UTC day. The limits apply to API requests across endpoints.</p><p>Usage is tracked by the network IP address seen by Cloudflare. Users behind the same public network share the same allowance.</p></div></div>
    <div className="limit-cards usage-limit-cards"><div><strong>10</strong><span>RPS per IP</span></div><div><strong>300</strong><span>Requests / minute</span></div><div><strong>5,000</strong><span>Requests / UTC day</span></div></div>
  </main>;
}

function Footer({ navigate }: { navigate: (page: Page) => void }) {
  return <footer className="site-footer"><div className="section-wrap footer-inner"><div><Brand onClick={() => navigate("home")}/><p>Deterministic image reconstruction.<br/>No AI models. No accounts.</p></div><div className="footer-links"><button onClick={() => navigate("studio")}>Workspace</button><button onClick={() => navigate("developers")}>API documentation</button><button onClick={() => navigate("usage")}>API usage</button><a href="https://github.com/kRxZykRxZy/actr" target="_blank" rel="noreferrer">GitHub <ExternalLink size={13}/></a></div><span className="footer-copy">© 2026 ACTR · Open source engine</span></div></footer>;
}

export default function App() {
  const { page, navigate } = useNavigation();
  const [initialFile, setInitialFile] = useState<File | null>(null);
  const goStudioWithFile = (file: File) => { setInitialFile(file); navigate("studio"); };
  return <div className="app-shell"><Header page={page} navigate={navigate}/>
    {page === "home" && <Home navigate={navigate} onFile={goStudioWithFile}/>}
    {page === "studio" && <Studio initialFile={initialFile}/>}
    {page === "developers" && <Developers/>}
    {page === "usage" && <Usage/>}
    <Footer navigate={navigate}/>
  </div>;
}
