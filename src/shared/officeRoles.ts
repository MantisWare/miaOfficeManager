/**
 * Each Office character's job — the same in every business type, the way it was
 * in the show (owner's rule, 2026-09-23).
 *
 * A business type chooses WHICH characters are on its team and how each job
 * reads for that trade (a restaurant's Oscar watches food cost; a CPA's watches
 * retainers). It never changes WHAT the job is: Oscar is always finance, Dwight
 * always sales. `office-pack-fixtures.test.cjs` holds every shipped pack to this
 * map, so a pack can't quietly give a character a different job again.
 *
 * Mia is not here: he is the office manager on every team, not a pack role.
 */

export const OFFICE_ROLES = {
  oscar: { role: 'Finance', folder: 'Finance', desktop: false },
  dwight: { role: 'Sales Director', folder: 'Sales', desktop: true },
  kelly: { role: 'Customer Support', folder: 'Support', desktop: true },
  pam: { role: 'Executive Admin', folder: 'Admin', desktop: false },
  ryan: { role: 'Marketing', folder: 'Marketing', desktop: true },
  sadiq: { role: 'IT Security', folder: 'Security', desktop: false },
  toby: { role: 'HR Manager', folder: 'HR', desktop: false },
  nick: { role: 'IT Engineer', folder: 'IT', desktop: true },
  creed: { role: 'Quality Control', folder: 'Quality', desktop: false },
  meredith: { role: 'Supply Chain', folder: 'Supply Chain', desktop: false },
  darryl: { role: 'Inventory & Shipping', folder: 'Inventory', desktop: false },
  iris: { role: 'Legal', folder: 'Legal', desktop: false },
  noah: { role: 'Operations', folder: 'Operations', desktop: false },
  ruth: { role: 'Partnerships', folder: 'Partnerships', desktop: true },
  andre: { role: 'Customer Success', folder: 'Success', desktop: true },
  kenji: { role: 'Insights', folder: 'Insights', desktop: true },
  lila: { role: 'Product', folder: 'Product', desktop: true },
  nora: { role: 'Compliance', folder: 'Compliance', desktop: false }
} as const;

/** The departments the studio seats people in; `team` is the general pod. */
export type OfficeDepartment = 'front-desk' | 'support' | 'sales' | 'finance' | 'marketing' | 'people' | 'it' | 'operations' | 'team';

/** The fields a department is read from. */
export interface DepartmentSource { id: string; character?: string; description?: string; sourceCard?: string }

const KEYWORDS: [RegExp, OfficeDepartment][] = [
  [/\b(sales|business development|account exec|partner)/i, 'sales'],
  [/\b(admin|assistant|front desk|reception|executive|office coordinator)/i, 'front-desk'],
  [/\b(support|customer|service|success|help ?desk)/i, 'support'],
  [/\b(financ|accountan|accounting|bookkeep|billing|payroll|cfo|controller|insight|analyst)/i, 'finance'],
  [/\b(market|social|content|brand|seo|community|product)/i, 'marketing'],
  [/\b(hr\b|human resources|people|recruit|talent)/i, 'people'],
  // "IT" only in capitals: the word "it" in a role line is not a department.
  [/\bIT\b/, 'it'],
  [/\b(engineer|security|developer|devops|systems)/i, 'it'],
  [/\b(supply|inventory|shipping|logistic|quality|warehouse|procure|purchas|operations|legal|counsel|compliance)/i, 'operations']
];

const ROLES = OFFICE_ROLES as Record<string, { role: string }>;

function fromText(text?: string): OfficeDepartment | null {
  if (!text) return null;
  for (const [re, dept] of KEYWORDS) if (re.test(text)) return dept;
  return null;
}

/** The department a team member sits in, the same in the studio and in main
 *  (Company foundations reads a member's job from it). The job card they were
 *  hired with decides first (a hire can bring a job that is not the
 *  character's usual one); a pack member's id is its card's. Then the
 *  character's usual job, then the start of their role line, else the general
 *  team pod. */
export function departmentOf(a: DepartmentSource): OfficeDepartment {
  const card = a.sourceCard?.split('/').pop();
  return fromText(card ? ROLES[card]?.role : undefined)
    ?? (a.sourceCard ? null : fromText(ROLES[a.id]?.role))
    ?? (a.sourceCard ? null : fromText(a.character ? ROLES[a.character]?.role : undefined))
    ?? fromText(a.description?.slice(0, 60))
    ?? 'team';
}
