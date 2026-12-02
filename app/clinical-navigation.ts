import type {Atlas, Concept, Part} from './anatomy';
import type {OrganClinical} from './bhms-pathology-data';

// BodyParts3D 4.0 organ context. An empty list deliberately opens the study
// content without a 3D target. See CLINICAL-MAPPINGS.md for evidence and gaps.
export const bodyParts3dTargets: Readonly<Record<string, readonly string[]>> = {
  Stomach: ['FMA7148'],
  Lungs: ['FMA7309', 'FMA7310'],
  Heart: ['FMA7088'],
  Liver: ['FMA7197'],
  Kidney: ['FMA7203'],
  Intestine: ['FMA7200', 'FMA7201'],
  Brain: ['FMA50801'],
  'Urinary Bladder': ['FMA15900'],
  Pancreas: ['FMA7198'],
  Uterus: [],
  Ovaries: [],
  Breast: [],
  Skin: ['FMA7163'],
  'Pharynx & Tonsils': [],
  Larynx: [],
  'Nose & Sinuses': [],
  Ear: [],
  Eye: ['FMA12514', 'FMA12515'],
  'Tongue & Mouth': ['FMA54640', 'FMA49184'],
  Esophagus: ['FMA7131'],
  Thyroid: [],
  'Adrenal Gland': ['FMA9604'],
  Spleen: ['FMA7196'],
  Gallbladder: ['FMA7202'],
  'Rectum & Anus': [],
  Prostate: ['FMA9600'],
  'Joints & Muscles': [],
  'Spine & Vertebrae': ['FMA13478'],
};

export interface Inspection {
  meshId?:string;
  name: string;
  conceptIds: string[];
  elements: string[];
  clinical?: OrganClinical;
  pathology?: string;
}

export function clinicalNavigation(atlas: Atlas | null, entries: OrganClinical[]) {
  const concepts = new Map(atlas?.concepts.map(c => [c.id, c]));
  const meshIds = new Set(atlas?.parts.map(p => p.id));
  const targets = new Map<string, Concept[]>();
  const organByConcept = new Map<string, OrganClinical>();
  if (atlas?.source === 'BodyParts3D' && atlas.version === 'BodyParts3D 4.0' && atlas.sex === 'male') {
    for (const entry of entries) {
      const ids = bodyParts3dTargets[entry.organ] ?? [];
      const group: Concept[] = [];
      for (const id of ids) {
        const c = concepts.get(id);
        if (c && c.elements.length && c.elements.every(mesh => meshIds.has(mesh))) group.push(c);
      }
      // A missing half of a pair must never silently become a unilateral target.
      if (group.length !== ids.length) continue;
      targets.set(entry.organ, group);
      for (const c of group) organByConcept.set(c.id, entry);
    }
  }
  return {
    forConcept(id?: string) { return id ? organByConcept.get(id) : undefined; },
    disease(entry: OrganClinical, pathology?: string): Inspection {
      const group = targets.get(entry.organ) ?? [];
      return {
        name: group.length === 1 ? group[0].name : entry.organ,
        conceptIds: group.map(c => c.id),
        elements: [...new Set(group.flatMap(c => c.elements))],
        clinical: entry,
        pathology: entry.pathologies.find(p => p.name === pathology)?.name,
      };
    },
    concept(c: Concept): Inspection {
      return {name: c.name, conceptIds: [c.id], elements: c.elements, clinical: organByConcept.get(c.id)};
    },
    mesh(p: Part): Inspection {
      return {meshId:p.id,name: p.name, conceptIds: [p.conceptId], elements: [p.id], clinical: organByConcept.get(p.conceptId)};
    },
  };
}
