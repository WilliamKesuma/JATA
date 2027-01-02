import { runAiTask } from "@/lib/ai-gate";
import { labelRequest } from "@/lib/cv/label-request";

/** Labels the lines of a CV by number. Returns labels only, never CV text. */
export function POST(request: Request): Promise<Response> {
  return runAiTask(request, {
    action: "label",
    needsJob: false,
    prepare: ({ cvLines }) => labelRequest(cvLines),
  });
}
