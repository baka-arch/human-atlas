import type {SourceCitation} from './content-provenance';
export type SystemId = 'skeletal'|'muscular'|'arterial'|'venous'|'nervous'|'digestive'|'respiratory'|'urinary'|'reproductive'|'lymphatic'|'endocrine'|'integumentary'|'connective'|'sensory'|'cardiac';
// Anatomy texts: original wording written on 2026-12-04 (AI-assisted, Claude Code under the
// maintainer's direction) from the cited US federal pages, replacing untraced inherited text.
// Not medically reviewed. See CONTENT-PROVENANCE.md, "Anatomy explanations creation record".
const ACCESSED='accessed 2026-12-04';
const seer=(module:string,path:string):SourceCitation=>({work:`SEER Training Modules: ${module}`,edition:`National Cancer Institute, ${ACCESSED}`,url:`https://www.training.seer.cancer.gov/${path}`});
const SEER={
 skeletal:seer('Skeletal System','anatomy/skeletal/'),
 joints:seer('Articulations','anatomy/skeletal/articulations.html'),
 muscular:seer('Muscular System','anatomy/muscular/'),
 muscleStructure:seer('Structure of Skeletal Muscle','anatomy/muscular/structure.html'),
 heart:seer('Structure of the Heart','anatomy/cardiovascular/heart/structure.html'),
 vessels:seer('Classification & Structure of Blood Vessels','anatomy/cardiovascular/blood/classification.html'),
 nervous:seer('Organization of the Nervous System','anatomy/nervous/organization/'),
 cns:seer('Central Nervous System','anatomy/nervous/organization/cns.html'),
 respiratory:seer('Respiratory System','anatomy/respiratory/'),
 ventilation:seer('Mechanics of Ventilation','anatomy/respiratory/mechanics.html'),
 trachea:seer('Larynx & Trachea','anatomy/respiratory/passages/larynx.html'),
 terminology:seer('Anatomical Terminology','anatomy/body/terminology.html'),
 digestive:seer('Digestive System','anatomy/digestive/'),
 stomach:seer('Stomach','anatomy/digestive/regions/stomach.html'),
 accessory:seer('Accessory Organs','anatomy/digestive/regions/accessory.html'),
 urinary:seer('Urinary System','anatomy/urinary/'),
 bladder:seer('Urinary Bladder','anatomy/urinary/components/bladder.html'),
 lymphatic:seer('Lymphatic System','anatomy/lymphatic/'),
 spleen:seer('Spleen','anatomy/lymphatic/components/spleen.html'),
 endocrine:seer('Endocrine System','anatomy/endocrine/'),
 islets:seer('Pancreas (endocrine)','anatomy/endocrine/glands/pancreas.html'),
 male:seer('Male Reproductive System','anatomy/reproductive/male/'),
 testes:seer('Testes','anatomy/reproductive/male/testes.html'),
 maleGlands:seer('Accessory Glands','anatomy/reproductive/male/glands.html'),
 skin:seer('Anatomy of the Skin','melanoma/anatomy/'),
 connective:seer('Connective Tissue','anatomy/cells_tissues_membranes/tissues/connective.html'),
};
const NEI_EYES:SourceCitation={work:'How the Eyes Work',edition:`National Eye Institute, ${ACCESSED}`,url:'https://www.nei.nih.gov/eye-health-information/healthy-vision/how-eyes-work'};
const NEI_TEARS:SourceCitation={work:'How Tears Work',edition:`National Eye Institute, ${ACCESSED}`,url:'https://www.nei.nih.gov/eye-health-information/healthy-vision/how-eyes-work/how-tears-work'};
const NIDCD_HEARING:SourceCitation={work:'How Do We Hear?',edition:`National Institute on Deafness and Other Communication Disorders, ${ACCESSED}`,url:'https://www.nidcd.nih.gov/health/how-do-we-hear'};
const NINDS_BRAIN:SourceCitation={work:'Brain Basics: Know Your Brain',edition:`National Institute of Neurological Disorders and Stroke, ${ACCESSED}`,url:'https://www.ninds.nih.gov/health-information/public-education/brain-basics/brain-basics-know-your-brain'};
/** The shipped model itself, for statements about what this atlas contains. */
const ATLAS_CATALOGUE:SourceCitation={work:'Human Atlas model catalogue (public/models/atlas.json)',edition:'BodyParts3D 4.0, Database Center for Life Science, CC BY 4.0'};

export const ANATOMY_NOTICE='Original educational summary based on the cited public sources. Not medically reviewed; not diagnosis or treatment advice.';

export interface AnatomyText{text:string;sources:readonly SourceCitation[]}

export const SYSTEMS: {id:SystemId;name:string;color:string;description:string;sources:readonly SourceCitation[]}[] = [
 {id:'skeletal',name:'Skeleton',color:'#e2d9ba',description:'The skeleton is the body\'s rigid frame. Bones hold the body up, shield soft organs such as the brain and lungs, and act as levers that muscles move. Bone also stores calcium, and the red marrow inside some bones makes blood cells.',sources:[SEER.skeletal]},
 {id:'muscular',name:'Muscles',color:'#a85b50',description:'Skeletal muscles pull on bones through cord-like tendons or flat sheets called aponeuroses. Their contractions move the body, make the small constant adjustments that keep posture steady, help stabilize joints, and release much of the heat that keeps the body warm.',sources:[SEER.muscular,SEER.muscleStructure]},
 {id:'cardiac',name:'Heart',color:'#b96760',description:'The heart has four chambers: two thin-walled atria that receive blood and two thick-walled ventricles that pump it out. Its valves keep blood moving one way. The right ventricle sends blood to the lungs and the left ventricle sends it to the rest of the body.',sources:[SEER.heart]},
 {id:'sensory',name:'Sensory organs',color:'#b0c8ce',description:'In this model the group mainly holds the eyes, the glands and ducts that make and drain tears, and the external ear. The cornea and lens focus light on the retina, which turns it into nerve signals. Tears keep the eye surface moist and protected, and the outer ear gathers sound into the ear canal.',sources:[NEI_EYES,NEI_TEARS,NIDCD_HEARING,ATLAS_CATALOGUE]},
 {id:'arterial',name:'Arteries',color:'#c05245',description:'Arteries carry blood away from the heart. Systemic arteries take oxygen-rich blood out to the tissues. The pulmonary arteries are the exception: they carry oxygen-poor blood from the right ventricle to the lungs.',sources:[SEER.vessels]},
 {id:'venous',name:'Veins',color:'#527c9f',description:'Veins carry blood back to the heart. Systemic veins return oxygen-poor blood to the right atrium, while the pulmonary veins bring oxygen-rich blood from the lungs to the left atrium. Valves in medium and large veins stop blood from flowing backward.',sources:[SEER.vessels]},
 {id:'nervous',name:'Nervous system',color:'#d8b565',description:'The central nervous system is the brain and spinal cord. Peripheral nerves and ganglia link it to muscles, glands and other organs: sensory fibres carry information in, and motor fibres carry commands out to skeletal muscles and to automatic body functions.',sources:[SEER.nervous]},
 {id:'respiratory',name:'Respiratory',color:'#b98991',description:'Air travels through the nose, pharynx, larynx, trachea and bronchi to the lungs, where oxygen passes into the blood and carbon dioxide passes out. To breathe in, the diaphragm and chest muscles contract, the chest enlarges, and air flows into the lungs.',sources:[SEER.respiratory,SEER.ventilation]},
 {id:'digestive',name:'Digestive',color:'#b8916b',description:'The digestive tract runs from the mouth through the pharynx, esophagus, stomach and intestines to the anus. It digests food, absorbs the nutrients and eliminates what is left. The salivary glands, liver, gallbladder and pancreas release fluids into the tract to aid digestion.',sources:[SEER.digestive]},
 {id:'urinary',name:'Urinary',color:'#b47961',description:'The urinary system keeps the volume and make-up of body fluids within normal limits and removes metabolic wastes. The kidneys adjust how much water leaves in the urine and help keep electrolytes and blood pH steady. Urine passes down the ureters to the bladder and leaves through the urethra.',sources:[SEER.urinary,SEER.bladder]},
 {id:'lymphatic',name:'Lymphatic',color:'#879f7c',description:'Lymphatic vessels pick up fluid and proteins left in the tissues and return them to the veins; in the small intestine they also absorb fats. Lymph nodes filter this fluid, and lymphocytes in the nodes and other lymphatic organs, such as the spleen, help destroy invading organisms.',sources:[SEER.lymphatic,SEER.spleen]},
 {id:'endocrine',name:'Endocrine',color:'#c5a09a',description:'Endocrine glands have no ducts. They release hormones straight into the blood, and each hormone acts only on cells that carry a receptor for it. Hormones help regulate growth, development and metabolism.',sources:[SEER.endocrine]},
 {id:'reproductive',name:'Reproductive',color:'#bda098',description:'This reference model is male. The testes produce sperm and male sex hormones. Sperm travel through the epididymis and ductus deferens, and the seminal vesicles and prostate supply most of the fluid in semen.',sources:[SEER.male,SEER.testes,SEER.maleGlands]},
 {id:'integumentary',name:'Body surface',color:'#ba9b7d',description:'Shown as a nearly transparent outline, with hair and lips. The skin is a barrier against injury and infection, helps control body temperature through sweating, holds nerve endings that sense pressure, heat and pain, and stores water, fat and vitamin D.',sources:[SEER.skin,ATLAS_CATALOGUE]},
 {id:'connective',name:'Connective tissue',color:'#aec3bb',description:'Connective tissue binds structures together and forms a supporting framework for organs. This group includes ligaments, which hold bones together at joints, along with tendons and sheets of fibrous membrane.',sources:[SEER.connective,SEER.joints,ATLAS_CATALOGUE]},
];
export interface Part {id:string;name:string;conceptId:string;system:SystemId;chunk:number;positions:number;normals:number;indices:number;vertexCount:number;indexCount:number;bounds:[number[],number[]]}
export interface Concept {id:string;name:string;elements:string[]}
export interface Atlas {version:string;sex?:'male';source?:string;scope?:string;parts:Part[];concepts:Concept[];chunks:{url:string;bytes:number;gzip?:string;gzipBytes?:number}[];triangles:number}
export type View = 'three-quarter'|'front'|'back'|'side';
export interface SceneState {inspectorOpen?:boolean;explode:number;visible:SystemId[];selected:string[];isolate:boolean;view:View;rotate:boolean;reset:number;hidePlatform?:boolean}
export const DEFAULT_VISIBLE:SystemId[] = ['cardiac','sensory','skeletal','muscular','arterial','venous','nervous','respiratory','digestive','urinary','lymphatic','endocrine','reproductive','connective'];
export const EXPLANATIONS:Record<string,string> = {
 'heart':'The heart lies in the chest inside a protective sac, with about two-thirds of its mass to the left of the midline. Its right ventricle pumps blood to the lungs to pick up oxygen, and its left ventricle pumps that oxygen-rich blood to the rest of the body.',
 'liver':'The largest gland in the body, lying mostly in the upper right abdomen just under the diaphragm. It makes bile, which helps digest fats, builds plasma proteins, stores nutrients, filters the blood and breaks down harmful substances.',
 'brain':'The brain sits inside the skull and joins the spinal cord at its base. The cerebrum is the seat of conscious thought, memory and voluntary movement, the cerebellum coordinates movement, and the brainstem controls vital functions such as breathing and heart rate.',
 'nervous system':'In this model, the nervous system group mainly covers the brain, its fluid-filled ventricles and the cranial nerves around the eyes. The spinal cord and most peripheral nerves are not modeled, so the group sits almost entirely inside the skull.',
 'stomach':'A muscular pouch in the upper left abdomen that receives food from the esophagus. Glands in its lining secrete gastric juice, and the pyloric sphincter at its outlet lets the partly digested mixture, called chyme, pass into the small intestine.',
 'spleen':'The largest lymphatic organ, in the upper left abdomen just below the diaphragm and behind the stomach. It filters blood, works with the liver to remove old and damaged red blood cells, and holds lymphocytes that respond to germs in the blood.',
 'pancreas':'A gland with two roles. Most of it is exocrine tissue whose acinar cells secrete digestive enzymes into small ducts. Scattered islets release insulin when blood glucose is high and glucagon when it is low.',
 'urinary bladder':'A stretchy muscular sac in the pelvis, behind the pubic symphysis, that stores urine for a time. The two ureters open into its floor, and when its detrusor muscle contracts, urine is pushed out through the urethra.',
 'trachea':'The main airway to the lungs, starting just below the larynx. Cartilage in its wall supports it and keeps it from collapsing. At about the level of the fifth thoracic vertebra it divides into the right and left bronchi.',
 'diaphragm':'The muscular partition between the chest and abdominal cavities. When it contracts during breathing in, the chest cavity enlarges, pressure in the lungs drops and air flows in.',
};
export const EXPLANATION_SOURCES:Record<string,readonly SourceCitation[]> = {
 'heart':[SEER.heart],
 'liver':[SEER.accessory],
 'brain':[SEER.cns,NINDS_BRAIN],
 'nervous system':[ATLAS_CATALOGUE,SEER.nervous],
 'stomach':[SEER.stomach],
 'spleen':[SEER.spleen],
 'pancreas':[SEER.accessory,SEER.islets],
 'urinary bladder':[SEER.bladder],
 'trachea':[SEER.trachea],
 'diaphragm':[SEER.terminology,SEER.ventilation],
};
export function explanation(name:string,system:SystemId){return EXPLANATIONS[name.toLowerCase()] ?? SYSTEMS.find(s=>s.id===system)?.description ?? '';}
/** Text and its citations: the structure's own explanation, else its system overview. */
export function explanationRecord(name:string,system:SystemId):AnatomyText|null{
 const key=name.toLowerCase();
 if(EXPLANATIONS[key])return {text:EXPLANATIONS[key],sources:EXPLANATION_SOURCES[key]??[]};
 const s=SYSTEMS.find(s=>s.id===system);
 return s?{text:s.description,sources:s.sources}:null;
}
