import { PageHeader, Section } from "@/components/PageHeader";
import { PlanTable } from "@/components/PlanTable";
import { TaskBoard } from "@/components/TaskBoard";
import { resolveAsOf } from "@/lib/as-of";
import { getDb } from "@/lib/db";
import { day, int } from "@/lib/format";
import { metrics } from "@/lib/metrics";
import { planStore } from "@/lib/plans";
import { overdueDays, taskStore } from "@/lib/tasks";

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const asOf = resolveAsOf((await searchParams).asOf);
  const db = await getDb();
  const [tasks, plans, targets] = await Promise.all([taskStore(db).list(), planStore(db).list(), metrics(db).targets(asOf)]);
  const open = tasks.filter((t) => t.status !== "done");
  const overdue = open.filter((t) => overdueDays(t, asOf) > 0);
  const unowned = open.filter((t) => !t.owner);

  const text = !tasks.length
    ? "No tasks yet. Create them from an alert on the Overview, from the copilot, or with + Add task."
    : `${int(open.length)} open task${open.length === 1 ? "" : "s"}, ${int(overdue.length)} overdue as of ${day(asOf)}${unowned.length ? ` and ${int(unowned.length)} without an owner` : ""}.`;

  return (
    <>
      <PageHeader question="Who is doing what, and is anything late?" takeaway={{ text, basedOn: `list_tasks, with overdue counted against ${day(asOf)}` }} />
      <Section title="Task board" shows={`Every action item with its owner, due date, linked campaign and where it came from. Overdue means past due on ${day(asOf)}, the as-of date.`}>
        <TaskBoard tasks={tasks} asOf={asOf} campaigns={plans.map((p) => ({ id: p.campaign_id, name: p.name }))} />
      </Section>
      <Section title="Campaigns and 2026 plan" shows="Edit any cell and it saves when you leave it. The Planner starts from these budgets. Bets take a team-entered metric that drives their decision rule.">
        <PlanTable plans={plans} budget={targets?.marketing_budget_inr ?? null} />
      </Section>
    </>
  );
}
