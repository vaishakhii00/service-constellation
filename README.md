# Service Constellation

An interactive WebGL topology & migration planning observatory for migrating microservices and databases from **AWS EC2** to **EKS / Kubernetes**. Built to keep real migration state safe by default while letting engineers explore topologies, test "what-if" scenarios, plan migration waves, and generate per-service cutover checklists.

## Key Workflows & Features

- **Calm Default Workspace:** Single WebGL constellation canvas, slim top bar (search `Cmd/Ctrl+K`, active data source pill, 4 views `1`–`4`, prominent `Simulation` toggle, Warnings badge, Advanced menu, `?` Help/Tour/Shortcuts, Panel toggle), and one collapsible right dock featuring prominent **Details**, **Simulate**, and **Plan** tabs.
- **Rich Canvas Interactions:**
  - Hover any service to light up its 1-hop callers/dependencies and view a peek card; hover or click any edge to inspect `"caller calls callee"`, cross-zone status, and Network/Security Group/DNS guidance.
  - Drag a service within a zone to reposition and pin it (`Reset layout` clears pins); double-click a service to focus, double-click empty space to `Fit all`, or double-click a cluster in Bubbles view to expand/collapse node instances.
  - Click a community label to select the group (`Only this group` or `Simulate moving group`), `Trace path` to pick two services for shortest path, or **`Shift+drag` / `Ctrl/Cmd+Click`** to multi-select services for batch simulation.
- **4 Morphing Views (`1`–`4`):**
  1. **Constellation:** Force-directed star systems split cleanly into **AWS EC2 (left)** and **EKS / Kubernetes (right)** zones. Cross-zone calls render as solid amber-to-cyan gradient lines with an outer glow and midpoint marker; same-zone edges render in a single subdued zone color.
  2. **Flow:** Callers on the left (orange) and dependencies on the right (cyan) for the selected service.
  3. **Hierarchy:** Tiered architectural layers separated by **AWS EC2** vs **EKS / Kubernetes**.
  4. **Bubbles:** Community dot-cluster bubbles grouped by zone (`EC2` left, `EKS` right) connected by thick weighted ribbons blending the colors of both ends.
- **Statuses & Stays-on-EC2 Locks:** Supports `EC2`, `In Progress`, `EKS`, and `Stays on EC2` (permanent EC2 workloads shown with a padlock glyph, excluded from migration waves & suggestions while still analyzed for cross-environment calls). Circular dependencies (`SCC`) show a derived red warning ring.
- **Direction Convention (`Standard` vs `Flipped`):** Switchable inside Data Import with a plain-English edge example (`"svc1 calls svc5"`) so blast radius, waves, Flow view, and checklists always match your data's edge convention.
- **Suggested Plan & Strategy Toggle:** Computes recommended order live from real or simulated state under **Dependencies first** (default) or **Callers first**, keeps circular groups together, excludes databases by default (per-database **Include in plan** toggle), highlights shared DB risks, and surfaces **Next Best Service** with a visual-only **Play plan** wave stepper.
- **Custom Waves ("My Plan"):** Switch between **Suggested Plan** and **My Plan**, add/rename/reorder waves, drag services between waves, inspect real-time validation warnings (dependency contradictions, `Stays on EC2` or DB assignments, unassigned services), and export a copy back to `.xlsx` or `.csv`.
- **Migration Impact & Changes Checklist:** Select any service and open **Impact & Changes** for an interactive checklist split by **Callers (inbound)**, **Dependencies (outbound & DB firewalls)**, **Platform (Dockerfile, Deployment with `replicas=<nodeCount>`, IRSA, probes, rollback)**, and **Shared Databases**, with editable template items, graph impact preview markers, **Copy as Markdown**, and `.md` export.

---

## Excel Template Structure (Source of Truth)

Download a starter file directly via **Advanced → Download Excel Template** or [`public/sample-migration-template.xlsx`](./public/sample-migration-template.xlsx).

1. **`Services` sheet**
   - Columns: `service | type (service/db) | nodes | status (EC2/In Progress/EKS) | stays_on_ec2 (Y/N) | owner | notes`
2. **`Dependencies` sheet**
   - Explicit columns: `caller | callee` (`caller` depends on `callee`, one edge per row — zero directional ambiguity).
3. **`Waves` sheet** *(optional custom plan)*
   - Columns: `wave | order | service | planned_date | notes`
4. **`Change Log` sheet** *(audit trail appended on Record Actual Migration)*
   - Columns: `timestamp | service | old_status | new_status | note`

A hardened loader tolerates sheet/column name variants, extra whitespace, blank rows, mixed-case references, duplicate services, and unknown `Dependencies` endpoints — logging each quirk with its exact sheet name and row number in **Data Warnings**. Right after loading any workbook, CSV, or raw text (`part 1` `[inbound:{...}, outbound:{...}]` + `part 2` `N nodes`), **Verify My Data** shows counts of services, databases, edges, and `Stays on EC2` workloads alongside plain-word example edges per direction convention.

---

## Safe Migration Workflow & Simulation Mode

The app is **Read-Only by default**: dragging nodes or clicking around the canvas **never** edits your Excel file or changes real migration state.

1. **Open Source of Truth:** Click **Open** in the top bar to load your `.xlsx` / `.csv` workbook (remembers the last handle via the File System Access API where supported, with manual **Reload** and optional **Auto-reload** in Advanced).
2. **Explore in the Simulate Workspace (`Simulate` tab or top-bar `Simulation` toggle):**
   - Switch **Simulation ON** (`s` shortcut or top-bar button) — real state remains untouched.
   - Drag services across the EC2 ↔ EKS divider, click **Simulate this service**, batch-move multi-selected services (`Shift+drag` lasso or `Ctrl/Cmd+Click`), or apply whole waves / full plans with step playback. `Stays on EC2` services refuse simulated moves cleanly.
   - Flip **`Real | Simulated`** anytime to compare before/after positions and cross-environment impact, reorder/remove moves in the Simulate queue, save/load/export JSON **Scenarios**, or **Undo / Redo / Reset**.
3. **Record Actual Migration (Explicit & Non-Destructive):**
   - Select a service and click **Record Actual Migration...**.
   - Choose the new status, add an optional Change Log note, and **type the exact service name** to confirm.
   - Produces an updated **copy** of the Excel workbook (with the new status and appended `Change Log` row) plus a **backup copy** — the original file is never silently overwritten.

---

## Development, Tests & Build

```bash
npm install
npm run dev
```

Run TypeScript check, Vitest unit tests, and production bundle:

```bash
npx tsc --noEmit
npm test
npm run build
```

## Docker & Kubernetes Deployment

```bash
docker build -t service-constellation:latest .
docker run -p 8080:80 service-constellation:latest
```

Deploy to Kubernetes:

```bash
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/service.yaml
```
