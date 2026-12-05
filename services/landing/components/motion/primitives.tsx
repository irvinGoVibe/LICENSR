/*
 * Optional React sugar over the data-attribute API. Everything here renders plain markup;
 * the behaviour lives in MotionObserver + styles/motion.css.
 */
import type {ReactNode} from "react";

type Dir = "right" | "left" | "down" | "up" | "center";

/** M3: wraps a connector, arrow glyph or SVG route; drawn once by clip-path when its section is 40% in view. */
export function LineDraw({children, dir = "right", className}: {children: ReactNode; dir?: Dir; className?: string}) {
  return (
    <span className={className} data-motion="line" data-motion-dir={dir === "right" ? undefined : dir} aria-hidden="true" style={{display: "inline-block"}}>
      {children}
    </span>
  );
}

/** M3: groups several LineDraw segments into one 600ms route (segments draw in DOM order). */
export function MotionGroup({children, className, as: Tag = "div"}: {children: ReactNode; className?: string; as?: "div" | "section" | "ol" | "ul"}) {
  return (
    <Tag className={className} data-motion-group="">
      {children}
    </Tag>
  );
}

/** M4: the status word inside the certificate plate's stamp cell. Once per page. */
export function Stamp({children, repeat = false}: {children: ReactNode; repeat?: boolean}) {
  return (
    <span data-motion="stamp" data-motion-repeat={repeat ? "" : undefined}>
      {children}
    </span>
  );
}
