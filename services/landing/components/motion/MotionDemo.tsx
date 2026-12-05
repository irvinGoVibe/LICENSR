/*
 * /motion: QA page for every motion primitive, light and dark side by side.
 * Uses the real certificate and the real sandbox log from content/proof.ts.
 * Demo copies carry data-motion-repeat so both theme panels play (production keeps one stamp per page).
 */
import {certificate, certificateStatusAt, assessmentLogPass} from "@/content/proof";
import {LogoIntroMark} from "./LogoIntroMark";
import {Replay} from "./Replay";
import s from "./demo.module.css";

const TOKENS: [string, string, string][] = [
  ["--dur-press", "120ms", "Button press, translateY(1px)"],
  ["--dur-ui", "160ms", "Hover arrow, ink fill"],
  ["--dur-start", "240ms", "Entry delay before the stamp"],
  ["--dur-line", "600ms", "Whole route, linear"],
  ["--dur-stamp", "960ms", "Stamp, scale 1.04 to 1 + opacity"],
  ["--dur-route-*", "160 / 240ms", "Route crossfade, 300ms total"],
  ["--dur-logo", "1500ms", "Logo intro, once per session"],
  ["--ease-out", "cubic-bezier(0.23,1,0.32,1)", "Everything except lines"],
];

// Same words as certificateStampAt() on the site: never a bare "VALID".
const STAMP_LABEL = {valid: "Valid when checked", expired: "Expired", revoked: "Revoked"} as const;

const STEPS = ["Methodology", "Assessment", "Certificate", "Access decision"];

function Panel({theme}: {theme: "light" | "dark"}) {
  const status = certificateStatusAt(certificate);
  const plate = certificate.plate.filter(f => f.key !== "status");
  const log = assessmentLogPass;
  return (
    <div className={s.panel} data-theme={theme}>
      <h2>
        {theme === "light" ? "Light" : "Dark"}
        <span className="period">.</span>
      </h2>

      <div className={s.card}>
        <h3>Press and hover</h3>
        <p className={s.meta}>.button / .m-press: 1px press, 120ms. Arrow shifts 3px on hover (fine pointer only). Secondary: ink fill rises, 160ms.</p>
        <div className={s.row}>
          <a className="button" href="#motion-buttons">
            Primary<span aria-hidden="true">↗</span>
          </a>
          <a className="button secondary" href="#motion-buttons">
            Secondary<span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <div className={s.card} data-replay-scope="">
        <h3>Line draw</h3>
        <p className={s.meta}>data-motion=&quot;line&quot; on each arrow. One route per section, 600ms split across segments, linear clip-path.</p>
        <div className={`steps ${s.chain}`} data-motion-group="">
          {STEPS.map((t, i) => (
            <div className="step" key={t}>
              <div className="step-top">
                <span className="step-number">{i + 1}</span>
                {i < STEPS.length - 1 && (
                  <span className="step-arrow" aria-hidden="true" data-motion="line">
                    ⟶
                  </span>
                )}
              </div>
              <h3>{t}</h3>
            </div>
          ))}
        </div>
        <div className={s.frameBox} data-motion-group="">
          <svg className="frame" viewBox="0 0 600 240" preserveAspectRatio="none" aria-hidden="true" data-motion="line" data-motion-dir="center">
            <path d="M0 70V0h240 M360 0h240v70 M600 170v70H360 M240 240H0v-70" fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          <span>Frame connector, data-motion-dir=&quot;center&quot;</span>
        </div>
        <div className={s.replay}>
          <Replay />
        </div>
      </div>

      <div className={s.card} data-replay-scope="">
        <h3>Certificate stamp</h3>
        <p className={s.meta}>data-motion=&quot;stamp&quot; on the status word. Plays once per page when the cell is fully in view: 240ms delay, 960ms scale 1.04 to 1 + opacity. Status from certificateStatusAt(), label as on the site.</p>
        <div className={`certificate ${s.plate}`}>
          <div className="plate-title">
            <span>Agent certificate</span>
            <span className="chip">{certificate.note}</span>
          </div>
          <div className="plate-grid">
            {plate.map(f => (
              <div className="plate-cell" key={f.key}>
                <span className="label">{f.label}</span>
                <div className={f.mono ? "data" : undefined}>{f.display ?? f.value}</div>
              </div>
            ))}
            <div className={`plate-cell stamp ${status} ${s.stampCell}`} style={{gridColumn: "1 / -1"}}>
              <span data-motion="stamp" data-motion-repeat="">
                {STAMP_LABEL[status]}
              </span>
            </div>
          </div>
        </div>
        <Replay />
      </div>

      <div className={s.card} data-replay-scope="">
        <h3>Assessment log</h3>
        <p className={s.meta}>
          data-motion=&quot;assessment-log&quot; on the &lt;ol&gt;. {log.steps.length} lines, 320ms each with steps(), {(log.steps.length * 0.32).toFixed(2)}s total. Click or press any key to jump to the end. {log.caption}
        </p>
        <ol className="assessment" data-motion="assessment-log" data-motion-repeat="">
          {log.steps.map(x => (
            <li key={`${x.line}-${x.step}`}>
              <span className="data">{x.time}</span>
              <span>{x.step}</span>
              <span>{x.result}</span>
            </li>
          ))}
        </ol>
        <Replay />
      </div>

      <div className={s.card} data-replay-scope="" data-m-intro="play">
        <h3>Logo intro</h3>
        <p className={s.meta}>Overlay over the real lockup img: frame wipes, asterisk opens, seal stamps. 1.5s, wordmark visible throughout. On the site: full load of / only, once per session.</p>
        <span className={s.lockup} data-motion="logo-intro">
          {/* Variant chosen by the panel's theme, not the page's (global .brand-* rules follow <html>). */}
          <img src={`/brand/licensr-by-evallens-color-${theme}.svg`} alt="Licensr by EvalLens" />
          <LogoIntroMark />
        </span>
        <Replay />
      </div>
    </div>
  );
}

export function MotionDemo() {
  return (
    <section className="section" id="motion-buttons">
      <h1>
        Motion<span className="period">.</span>
      </h1>
      <p className="lead">Every motion primitive of the Licensr site in both themes, for timing checks. Reduced motion shows the final states only.</p>

      <div className={s.card}>
        <h3>Tokens</h3>
        <div className="table-wrap">
          <table className={s.tokens}>
            <thead>
              <tr>
                <th>Token</th>
                <th>Value</th>
                <th>Use</th>
              </tr>
            </thead>
            <tbody>
              {TOKENS.map(([k, v, u]) => (
                <tr key={k}>
                  <td className="data">{k}</td>
                  <td className="data">{v}</td>
                  <td>{u}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={s.meta}>
          Route transition: follow any header link. Content crossfades in 300ms, the header stays put. Theme switch: nothing transitions colour, so the swap is instant.
        </p>
      </div>

      <div className={s.themes}>
        <Panel theme="light" />
        <Panel theme="dark" />
      </div>
    </section>
  );
}
