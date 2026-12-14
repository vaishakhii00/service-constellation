export interface ChecklistTemplateItem {
  id: string;
  label: string;
  detail: string;
  enabled: boolean;
}

export interface ChecklistTemplateConfig {
  platformItems: ChecklistTemplateItem[];
  callerTemplate: string;
  dependencyTemplate: string;
  sharedDbTemplate: string;
}

export const DEFAULT_CHECKLIST_TEMPLATE: ChecklistTemplateConfig = {
  callerTemplate:
    'Update caller "{caller}" config/DNS/env vars to target Kubernetes Service/Ingress for "{service}"; verify timeouts and retries{crossEnvHint}.',
  dependencyTemplate:
    'Ensure EKS pod egress (Security Groups, VPC routing, NetworkPolicy) and credentials/secrets allow "{service}" to reach "{target}"{dbHint}.',
  sharedDbTemplate:
    'Coordinate migration & connection limits on shared database "{db}" used by {count} services ({peers}).',
  platformItems: [
    {
      id: 'plat-image',
      label: 'Container image & Dockerfile',
      detail: 'Containerize "{service}", pin base image, and push immutable tag to ECR.',
      enabled: true,
    },
    {
      id: 'plat-manifests',
      label: 'Kubernetes Deployment, Service & Ingress',
      detail:
        'Create Deployment for "{service}" starting with replicas={replicas} (matches current node count), ClusterIP Service, and Ingress/Gateway route.',
      enabled: true,
    },
    {
      id: 'plat-resources',
      label: 'CPU / memory requests & limits',
      detail: 'Right-size pod CPU/memory requests & limits based on EC2 telemetry.',
      enabled: true,
    },
    {
      id: 'plat-probes',
      label: 'Health, readiness & startup probes',
      detail: 'Configure HTTP/TCP liveness, readiness, and startup probes to avoid 502s during rollouts.',
      enabled: true,
    },
    {
      id: 'plat-config-secrets',
      label: 'ConfigMaps & Secrets',
      detail:
        'Move EC2 env files/user-data into Kubernetes ConfigMaps and Secrets / AWS Secrets Manager.',
      enabled: true,
    },
    {
      id: 'plat-irsa',
      label: 'IAM Roles for Service Accounts (IRSA)',
      detail:
        'Replace EC2 instance profile permissions with least-privilege IRSA mapped to the Kubernetes ServiceAccount.',
      enabled: true,
    },
    {
      id: 'plat-hpa-pdb',
      label: 'Autoscaling (HPA) & Disruption Budget (PDB)',
      detail:
        'Configure HPA min={replicas} and PodDisruptionBudget for zero-downtime node drains.',
      enabled: true,
    },
    {
      id: 'plat-storage',
      label: 'Persistent storage check',
      detail:
        'Verify whether "{service}" writes local disk state; provision PVC/EFS/EBS CSI or move state externally.',
      enabled: true,
    },
    {
      id: 'plat-observability',
      label: 'Logging, metrics & alerts',
      detail:
        'Ship structured stdout logs, Prometheus/OTel metrics, and update alert thresholds for EKS pods.',
      enabled: true,
    },
    {
      id: 'plat-cicd',
      label: 'CI/CD pipeline',
      detail: 'Update pipeline for container build, vulnerability scan, and Helm/Kustomize deploy to EKS.',
      enabled: true,
    },
    {
      id: 'plat-dns-cutover',
      label: 'Load balancer & DNS cutover',
      detail:
        'Prepare weighted Route 53 / ALB target group cutover from EC2 ASG to EKS Ingress.',
      enabled: true,
    },
    {
      id: 'plat-rollback',
      label: 'Rollback plan verified',
      detail:
        'Keep warm EC2 ASG capacity during cutover window and verify single-command DNS/traffic revert.',
      enabled: true,
    },
  ],
};

const STORAGE_KEY = 'service-constellation.checklist-template.v1';

export function loadSavedChecklistTemplate(): ChecklistTemplateConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_CHECKLIST_TEMPLATE;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CHECKLIST_TEMPLATE;
    const parsed = JSON.parse(raw) as Partial<ChecklistTemplateConfig>;
    if (!Array.isArray(parsed.platformItems)) return DEFAULT_CHECKLIST_TEMPLATE;
    return {
      callerTemplate: parsed.callerTemplate ?? DEFAULT_CHECKLIST_TEMPLATE.callerTemplate,
      dependencyTemplate: parsed.dependencyTemplate ?? DEFAULT_CHECKLIST_TEMPLATE.dependencyTemplate,
      sharedDbTemplate: parsed.sharedDbTemplate ?? DEFAULT_CHECKLIST_TEMPLATE.sharedDbTemplate,
      platformItems: parsed.platformItems,
    };
  } catch {
    return DEFAULT_CHECKLIST_TEMPLATE;
  }
}

export function saveChecklistTemplate(config: ChecklistTemplateConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function applyTemplatePlaceholders(
  tpl: string,
  vars: Record<string, string | number>
): string {
  return tpl.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) =>
    vars[key] !== undefined ? String(vars[key]) : `{${key}}`
  );
}
