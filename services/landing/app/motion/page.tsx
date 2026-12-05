import type {Metadata} from "next";
import {MotionDemo} from "@/components/motion/MotionDemo";

export const metadata: Metadata = {title: "Motion", robots: {index: false, follow: false}};
// The stamp word comes from certificateStatusAt(): render per request so it flips to EXPIRED on time.
export const dynamic = "force-dynamic";

export default function Page() {
  return <MotionDemo />;
}
