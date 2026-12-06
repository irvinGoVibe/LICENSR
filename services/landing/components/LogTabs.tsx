"use client";

import { useId, useState, type KeyboardEvent } from "react";
import type { PublicAssessmentLog } from "@/content/certificate-status";
import { AssessmentLog } from "./index";

const outcomes = ["Passed", "Failed"];

export function LogTabs({ passedLog, failedLog }: { passedLog: PublicAssessmentLog; failedLog: PublicAssessmentLog }) {
  const id = useId();
  const [active, setActive] = useState(0);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (active + outcomes.length - 1) % outcomes.length; break;
      case "ArrowRight": next = (active + 1) % outcomes.length; break;
      case "Home": next = 0; break;
      case "End": next = outcomes.length - 1; break;
      default: return;
    }

    event.preventDefault();
    setActive(next);
    event.currentTarget.querySelectorAll("button")[next]?.focus();
  }

  return (
    <div>
      <div className="log-tabs tab-strip ink-band" role="tablist" aria-label="Assessment outcome" onKeyDown={moveFocus}>
        {outcomes.map((label, index) => (
          <button
            key={label}
            type="button"
            id={`${id}-tab-${index}`}
            role="tab"
            aria-selected={active === index}
            aria-controls={`${id}-panel`}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
          >
            {label}
          </button>
        ))}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`} tabIndex={0}>
        <AssessmentLog log={active === 0 ? passedLog : failedLog} />
      </div>
    </div>
  );
}
