import { Suspense } from "react";
import { Copilot } from "@/components/Copilot";
import { PageHeader } from "@/components/PageHeader";
import { functionDeclarations } from "@/lib/copilot/tools";

export default function CopilotPage() {
  return (
    <>
      <PageHeader
        question="What do you want to know about the data?"
        takeaway={{
          text: `The copilot answers only from ${functionDeclarations.length} data tools over this app's database, shows which ones it used, and drafts tasks you confirm before anything is saved.`,
          basedOn: "the copilot's tool list",
        }}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-float">
          <Suspense><Copilot variant="page" /></Suspense>
        </div>
        <aside className="text-sm text-ink-2">
          <h2 className="text-sm font-semibold text-ink">How it works</h2>
          <ol className="mt-3 space-y-3">
            <li><span className="font-medium text-ink">Tools, not memory.</span> Gemini picks tools; all maths runs in SQL and code. It never sees the database directly.</li>
            <li><span className="font-medium text-ink">Every number checked.</span> Numbers in an answer are matched against tool results. Anything unmatched is sent back once for correction, then flagged.</li>
            <li><span className="font-medium text-ink">Evidence vs assumption.</span> Model inputs and explanations are labelled as assumptions.</li>
            <li><span className="font-medium text-ink">Nothing changes without you.</span> Tasks appear as drafts with Confirm / Cancel.</li>
            <li><span className="font-medium text-ink">Honest gaps.</span> No age, gender, college, price, revenue or data outside 15 Jan–20 Apr 2025, and it says so.</li>
          </ol>
          <p className="mt-5 text-xs text-ink-3">Tools: {functionDeclarations.map((f) => f.name).join(", ")}.</p>
        </aside>
      </div>
    </>
  );
}
