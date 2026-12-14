import {
  applyTemplatePlaceholders,
  ChecklistTemplateConfig,
} from '../config/checklistTemplate';
import { BuiltTopology } from './graphBuilder';
import { isLockedOnEc2, isOnEks } from './wavePlanner';
import { MigrationStatus, ServiceNode } from '../types/graph';

export type ChecklistCategory = 'callers' | 'dependencies' | 'platform' | 'shared-dbs';

export interface GeneratedChecklistItem {
  id: string;
  category: ChecklistCategory;
  where: string;
  title: string;
  detail: string;
  relatedNodeId?: string;
  severity?: 'info' | 'warning';
}

export interface GeneratedImpactChecklist {
  serviceId: string;
  replicas: number;
  kind: ServiceNode['kind'];
  sections: {
    id: ChecklistCategory;
    label: string;
    subtitle: string;
    items: GeneratedChecklistItem[];
  }[];
  allItems: GeneratedChecklistItem[];
  callerIds: string[];
  dependencyIds: string[];
  sharedDbPeerIds: string[];
}

/**
 * Generates a concrete migration impact & change checklist for the selected service,
 * derived directly from the dependency graph and configurable template.
 */
export function generateServiceImpactChecklist(
  node: ServiceNode,
  topology: BuiltTopology,
  template: ChecklistTemplateConfig,
  statusLookup: Record<string, MigrationStatus>
): GeneratedImpactChecklist {
  const inNeighbors = topology.graph.hasNode(node.id)
    ? topology.graph.inNeighbors(node.id).sort()
    : [];
  const outNeighbors = topology.graph.hasNode(node.id)
    ? topology.graph.outNeighbors(node.id).sort()
    : [];

  // 1. Callers (inbound services)
  const callerItems: GeneratedChecklistItem[] = inNeighbors.map((callerId) => {
    const caller = topology.nodeMap[callerId];
    const callerStatus = statusLookup[callerId] ?? caller?.status ?? 'ec2';
    const staysOnEc2 = caller ? isLockedOnEc2({ status: callerStatus, staysOnEc2: caller.staysOnEc2 }) : false;
    const onEks = isOnEks(callerStatus);
    const crossEnvHint = staysOnEc2
      ? ' (caller STAYS ON EC2 — configure permanent EC2 → EKS NLB/Ingress or PrivateLink path & SG ingress)'
      : !onEks
        ? ' (caller is still on EC2 — temporary cross-env route via Ingress/ALB required until caller migrates)'
        : ' (caller already on EKS — use in-cluster Kubernetes DNS)';

    return {
      id: `caller-${callerId}`,
      category: 'callers',
      where: `In caller "${callerId}" (${callerStatus})`,
      title: `Update ${callerId} → ${node.id} endpoint, config & timeouts`,
      detail: applyTemplatePlaceholders(template.callerTemplate, {
        service: node.id,
        caller: callerId,
        crossEnvHint,
      }),
      relatedNodeId: callerId,
      severity: staysOnEc2 ? 'warning' : 'info',
    };
  });

  // 2. Dependencies (outbound services & databases)
  const depItems: GeneratedChecklistItem[] = outNeighbors.map((targetId) => {
    const target = topology.nodeMap[targetId];
    const targetStatus = statusLookup[targetId] ?? target?.status ?? 'ec2';
    const isDb = target?.kind === 'database';
    const dbHint = isDb
      ? ` Allow EKS pod/NAT CIDRs in "${targetId}" DB firewall/Security Group and verify connection pool sizing for ${node.nodeCount} pods.`
      : isOnEks(targetStatus)
        ? ` Switch connection URL to in-cluster Kubernetes Service DNS for "${targetId}".`
        : ` Target "${targetId}" remains on EC2 (${targetStatus}) — verify EKS → EC2 VPC routing and Security Groups.`;

    return {
      id: `dep-${targetId}`,
      category: 'dependencies',
      where: isDb
        ? `Database "${targetId}" & EKS NetworkPolicy`
        : `Outbound to "${targetId}" (${targetStatus})`,
      title: isDb
        ? `Allow EKS egress & DB CIDRs/secrets for ${targetId}`
        : `EKS egress, secrets & routing to ${targetId}`,
      detail: applyTemplatePlaceholders(template.dependencyTemplate, {
        service: node.id,
        target: targetId,
        dbHint,
      }),
      relatedNodeId: targetId,
      severity: isDb || !isOnEks(targetStatus) ? 'warning' : 'info',
    };
  });

  // 3. Platform items (for the service itself)
  const platformItems: GeneratedChecklistItem[] = template.platformItems
    .filter((item) => item.enabled)
    .map((item) => ({
      id: `plat-${item.id}`,
      category: 'platform',
      where: `EKS Workload (${node.id}) · replicas=${node.nodeCount}`,
      title: applyTemplatePlaceholders(item.label, {
        service: node.id,
        replicas: node.nodeCount,
      }),
      detail: applyTemplatePlaceholders(item.detail, {
        service: node.id,
        replicas: node.nodeCount,
      }),
      severity: 'info',
    }));

  // 4. Shared Databases (outbound DBs used by >= 2 callers, or if node itself is a shared DB)
  const sharedDbItems: GeneratedChecklistItem[] = [];
  const sharedDbPeerSet = new Set<string>();

  const inspectDbId = (dbId: string) => {
    const dbNode = topology.nodeMap[dbId];
    if (!dbNode || dbNode.kind !== 'database') return;
    const callers = topology.graph.hasNode(dbId) ? topology.graph.inNeighbors(dbId).sort() : [];
    if (callers.length < 2) return;
    const others = callers.filter((id) => id !== node.id);
    for (const o of others) sharedDbPeerSet.add(o);
    sharedDbItems.push({
      id: `shared-db-${dbId}`,
      category: 'shared-dbs',
      where: `Shared DB "${dbId}" (${callers.length} services)`,
      title: `Coordinate shared DB ${dbId} across ${callers.length} services`,
      detail: applyTemplatePlaceholders(template.sharedDbTemplate, {
        db: dbId,
        count: callers.length,
        peers: others.length > 0 ? others.join(', ') : callers.join(', '),
      }),
      relatedNodeId: dbId,
      severity: 'warning',
    });
  };

  if (node.kind === 'database') {
    inspectDbId(node.id);
  } else {
    for (const targetId of outNeighbors) {
      inspectDbId(targetId);
    }
  }

  const sections: GeneratedImpactChecklist['sections'] = [
    {
      id: 'callers',
      label: `1. Callers / Inbound (${callerItems.length})`,
      subtitle: 'Endpoints, env vars, timeouts, and EC2 → EKS routing changes in caller services',
      items: callerItems,
    },
    {
      id: 'dependencies',
      label: `2. Dependencies / Outbound (${depItems.length})`,
      subtitle: 'EKS pod egress, Security Groups, DB CIDRs, and Secrets Manager configuration',
      items: depItems,
    },
    {
      id: 'platform',
      label: `3. Platform & Cutover (${platformItems.length})`,
      subtitle: `Containerization, Kubernetes manifests (replicas=${node.nodeCount}), IRSA, probes & rollback`,
      items: platformItems,
    },
    {
      id: 'shared-dbs',
      label: `4. Shared Databases (${sharedDbItems.length})`,
      subtitle: 'Cross-team DB schema/connection-pool coordination warnings',
      items: sharedDbItems,
    },
  ];

  const allItems = [...callerItems, ...depItems, ...platformItems, ...sharedDbItems];

  return {
    serviceId: node.id,
    replicas: node.nodeCount,
    kind: node.kind,
    sections,
    allItems,
    callerIds: inNeighbors,
    dependencyIds: outNeighbors,
    sharedDbPeerIds: [...sharedDbPeerSet],
  };
}

export function formatChecklistMarkdown(
  checklist: GeneratedImpactChecklist,
  checkedIds: string[]
): string {
  const checked = new Set(checkedIds);
  const doneCount = checklist.allItems.filter((i) => checked.has(i.id)).length;
  const lines: string[] = [
    `# Migration Impact & Change Checklist: ${checklist.serviceId}`,
    '',
    `> Generated guidance from dependency graph (current nodes/replicas = \`${checklist.replicas}\`, progress: ${doneCount}/${checklist.allItems.length}). Verify against your environment runbook before cutover.`,
    '',
  ];

  for (const sec of checklist.sections) {
    lines.push(`## ${sec.label}`);
    lines.push(`*${sec.subtitle}*`);
    lines.push('');
    if (sec.items.length === 0) {
      lines.push('- _None detected from current dependency graph._');
      lines.push('');
      continue;
    }
    for (const item of sec.items) {
      const box = checked.has(item.id) ? '[x]' : '[ ]';
      lines.push(`- ${box} **${item.title}** *(Where: ${item.where})*`);
      lines.push(`  - ${item.detail}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function downloadChecklistMarkdown(
  checklist: GeneratedImpactChecklist,
  checkedIds: string[]
) {
  const md = formatChecklistMarkdown(checklist, checkedIds);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${checklist.serviceId}-migration-checklist.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
