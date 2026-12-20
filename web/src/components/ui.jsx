import { useEffect } from "react";
import { useCountUp, useInView } from "../lib/hooks.js";
import { fmt } from "../lib/algo.js";

export function Chapter({ id, n, stage, kicker, title, lede, children }) {
  return (
    <section className="chapter" id={id}>
      <div className="kicker">
        {n != null && <>Chapter {n} · </>}{kicker}{stage && <span className="stage"> · {stage}</span>}
      </div>
      <h2>{title}</h2>
      {lede && <p className="lede">{lede}</p>}
      {children}
    </section>
  );
}

export function Reveal({ children, className = "", as: Tag = "div", ...rest }) {
  const [ref, seen] = useInView(0.15);
  return <Tag ref={ref} className={`reveal ${seen ? "in" : ""} ${className}`} {...rest}>{children}</Tag>;
}

export function Figure({ n, title, children, caption, source, right }) {
  return (
    <Reveal as="figure" className="figure" style={{ margin: "28px 0" }}>
      {(title || right) && (
        <div className="fig-h">
          <div>{n && <span className="fig-n">Figure {n}</span>}<span className="fig-t">{title}</span></div>
          {right}
        </div>
      )}
      {children}
      {caption && <figcaption>{caption}</figcaption>}
      {source && <div className="source">Source: {[].concat(source).map((s, i) => <code key={i} style={{ marginRight: 6 }}>{s}</code>)}</div>}
    </Reveal>
  );
}

export function Stat({ value, label, color, decimals = 0, suffix = "", run }) {
  const [ref, seen] = useInView(0.3);
  const v = useCountUp(value, run ?? seen);
  return (
    <div className="stat" ref={ref}>
      <div className="v" style={color ? { color } : undefined}>{fmt(v, decimals)}{suffix}</div>
      <div className="l">{label}</div>
    </div>
  );
}

export const Badge = ({ split, children }) => (
  <span className={`badge b-${split}`}>{children ?? String(split).toUpperCase()}</span>
);

export const Status = ({ done, children }) => (
  <span className={`status ${done ? "done" : "plan"}`}>{done ? "● implemented" : "○ planned"}{children ? ` · ${children}` : ""}</span>
);

export const Callout = ({ kind = "", children }) => <div className={`callout ${kind}`}>{children}</div>;

export function Proof({ title, children, open = false }) {
  return (
    <details className="proof" open={open}>
      <summary>{title}</summary>
      <div className="body">{children}</div>
    </details>
  );
}

/** Algorithm card: what problem, the idea, pseudocode, complexity, guarantee, where in the code. */
export function AlgoCard({ name, tags = [], done = true, problem, idea, pseudo, time, space, guarantee, file, children }) {
  return (
    <Reveal className="algo">
      <div className="algo-h">
        <span className="name">{name}</span>
        <span className="tags">{tags.map((t) => <span className="tag" key={t}>{t}</span>)}</span>
        <span style={{ flex: 1 }} />
        <Status done={done} />
      </div>
      <div className="algo-b">
        <div>
          <dl>
            {problem && <><dt>Problem</dt><dd>{problem}</dd></>}
            {idea && <><dt>Idea</dt><dd>{idea}</dd></>}
            {time && <><dt>Time</dt><dd>{time}</dd></>}
            {space && <><dt>Space</dt><dd>{space}</dd></>}
            {guarantee && <><dt>Guarantee</dt><dd>{guarantee}</dd></>}
          </dl>
          {children}
        </div>
        <div>
          {pseudo && <pre>{pseudo}</pre>}
          {file && <div className="file">Implementation: <code>{file}</code></div>}
        </div>
      </div>
    </Reveal>
  );
}

export function BitGrid({ bits, other, size = 18, highlight = true, dimFrom = 64 }) {
  return (
    <div className="bits" style={{ "--b": `${size}px` }}>
      {Array.from({ length: 64 }, (_, i) => {
        const b = bits?.[i];
        const cls = i >= dimFrom || b == null ? "blank" : b ? "one" : "zero";
        const diff = highlight && other && b != null && other[i] != null && other[i] !== b;
        return <div key={i} className={`bit ${cls} ${diff ? "diff" : ""}`} />;
      })}
    </div>
  );
}

export function Modal({ onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

export function Scan({ src, size = 120, style, className = "", alt = "" }) {
  return <img src={src} alt={alt} className={`scan ${className}`} style={{ width: size, height: size, ...style }} />;
}
