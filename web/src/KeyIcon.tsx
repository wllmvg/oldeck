import { useEffect, useState } from "react";

type Nodes = ["path", { d: string; fill?: string }][];

// the solid set loads once, in its own chunk, so the first paint is not held up by it
let solid: Record<string, Nodes> | null = null;
const loading = import("@tabler/icons/tabler-nodes-filled.json").then((m) => (solid = m.default as unknown as Record<string, Nodes>));

/** A key's icon: the solid version when Tabler has one, else the outline font glyph. */
export function KeyIcon({ name }: { name: string }) {
  const [, ready] = useState(solid !== null);
  useEffect(() => {
    if (!solid) loading.then(() => ready(true));
  }, []);
  const nodes = solid?.[name];
  if (!nodes) return <i className={`ti ti-${name}`} aria-hidden="true" />;
  return (
    <svg className="kicon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {nodes.map(([, a], i) => (
        <path key={i} d={a.d} fill={a.fill} />
      ))}
    </svg>
  );
}
