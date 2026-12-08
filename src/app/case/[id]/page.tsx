import { notFound } from "next/navigation";
import Workspace from "../../Workspace";
import { getCase } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) notFound();
  const related = c.report.related;
  if (related?.length) {
    const kept = await Promise.all(related.map((r) => getCase(r.id).then((x) => x !== null, () => false)));
    c.report.related = related.map((r, i) => ({ ...r, stored: kept[i] }));
  }
  return <Workspace initial={c.report} />;
}
