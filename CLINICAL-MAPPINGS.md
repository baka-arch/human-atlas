# Clinical navigation in BodyParts3D 4.0

The disease index and saved favorites open the selected pathology. An anatomical selection supplies organ-level study context. For example, the Eye lesson shows both modeled globes. It does not identify the site of an individual stye or model every ocular adnexal structure.

The previous column reproduces the first alias hit on the shipped atlas at audit commit `ae8d386`. For each new target, its FMA identifier, English name and nonempty mesh membership were checked in `public/models/atlas.json`. The last column gives the independent Uberon term cross-referencing that exact FMA identifier. Group selections take the union of members. Display names and list order never determine identity.

| Clinical category | Previous catalogue selection | New catalogue selection | Uberon cross-reference or human-review note |
| --- | --- | --- | --- |
| Stomach | right superior epigastric artery (FMA3988) | stomach (FMA7148) | UBERON:0000945 |
| Lungs | left anterior cusp of pulmonary valve (FMA7247) | right lung (FMA7309), left lung (FMA7310) | UBERON:0002167, UBERON:0002168 |
| Heart | trunk of right coronary artery (FMA3802) | heart (FMA7088) | UBERON:0000948 |
| Liver | bile duct (FMA9706) | liver (FMA7197) | UBERON:0002107 |
| Kidney | kidney (FMA7203) | kidney (FMA7203) | UBERON:0000082 |
| Intestine | duodenum (FMA7206) | small intestine (FMA7200), large intestine (FMA7201) | UBERON:0002108, UBERON:0000059 |
| Brain | subdivision of nervous system (FMA45638) | brain (FMA50801) | UBERON:0000955 |
| Urinary Bladder | cystic duct (FMA14539) | urinary bladder (FMA15900) | UBERON:0001255 |
| Pancreas | pancreas (FMA7198) | pancreas (FMA7198) | UBERON:0001264 |
| Uterus | No match | Clinical only | No uterus concept in this reference. |
| Ovaries | No match | Clinical only | No ovary concept in this reference. |
| Breast | sternocleidomastoid (FMA13407) | Clinical only | No verified breast/gland target for this lesson. |
| Skin | skin (FMA7163) | skin (FMA7163) | UBERON:0002097 |
| Pharynx & Tonsils | muscle of pharynx (FMA46619) | Clinical only | Pharyngeal muscles are present. A representative target for tonsillitis needs review. |
| Larynx | muscle of larynx (FMA46562) | Clinical only | Muscles and individual cartilages are present. Whole larynx target unavailable. |
| Nose & Sinuses | coronary sinus (FMA4706) | Clinical only | Nose is present. A target covering the sinonasal lesson needs review. |
| Ear | interosseous membrane of forearm (FMA23706) | Clinical only | Only external ear (FMA52781) is an ear-level target. Otitis media involves the middle ear. |
| Eye | tarsal bone (FMA24491) | right eyeball (FMA12514), left eyeball (FMA12515) | UBERON:0004549, UBERON:0004548 |
| Tongue & Mouth | salivary gland (FMA9597) | tongue (FMA54640), mouth (FMA49184) | UBERON:0001723, UBERON:0000165 |
| Esophagus | esophageal artery (FMA4149) | esophagus (FMA7131) | UBERON:0001043 |
| Thyroid | inferior thyroid artery (FMA10662) | Clinical only | Thyroid cartilage and vessels are present. No verified thyroid gland target. |
| Adrenal Gland | adrenal gland (FMA9604) | adrenal gland (FMA9604) | UBERON:0002369 |
| Spleen | spleen (FMA7196) | spleen (FMA7196) | UBERON:0002106 |
| Gallbladder | gallbladder (FMA7202) | gallbladder (FMA7202) | UBERON:0002110 |
| Rectum & Anus | rectum (FMA14544) | Clinical only | Rectum is present. A representative target for anal fissure and haemorrhoids needs review. |
| Prostate | prostate (FMA9600) | prostate (FMA9600) | UBERON:0002367 |
| Joints & Muscles | femur (FMA9611) | Clinical only | The lesson spans multiple joint regions and diseases. A single long bone would be misleading. |
| Spine & Vertebrae | vertebral artery (FMA3956) | vertebral column (FMA13478) | UBERON:0001130 |

## Reference and review scope

Uberon distinguishes external ear (UBERON:0001691) from middle ear (UBERON:0001756). Substituting the external ear would misrepresent the otitis media lesson. For grouped or partially represented clinical categories, the table flags decisions that require an anatomy educator. A clinical-only record still exposes the complete pathology entry, favorites and quiz. The same fallback applies to an unknown dataset or incomplete target group.

These checks establish anatomical identity and catalogue coverage. Pathology-specific localization and clinical curriculum sign-off remain human-review tasks. Search and mesh picking retain their source IDs. Reverse navigation offers a clinical entry for an explicitly mapped concept ID, including a picked mesh whose own concept ID matches. Related structures remain searchable even when they have no clinical association.

[Pinned Uberon ontology with FMA cross-references](https://github.com/obophenotype/uberon/blob/af7f6b2146f2c138d7b2ef9e84f630a11adc1ec5/src/ontology/uberon-edit.obo) · [BodyParts3D provenance and licence](public/ATTRIBUTION.md)

## Provenance and attribution

The pinned ontology is Uberon, `src/ontology/uberon-edit.obo` at commit `af7f6b2146f2c138d7b2ef9e84f630a11adc1ec5` (sha256 a3b1cef4…ea22), licensed CC BY 3.0 Unported per the `dcterms-license` header in that file and the repository LICENSE at that commit. Credit: Uberon multi-species anatomy ontology, Mungall et al. (2012), Genome Biology 13:R5, https://doi.org/10.1186/gb-2012-13-1-r5. On 2026-12-04 every Uberon term in the table above was confirmed in the pinned file to carry an `xref:` to the exact FMA ID listed; UBERON:0001756 (middle ear) cross-references FMA:56513, which has no target in this atlas. Only identifiers are cited here; no ontology content ships in the application.

BodyParts3D 4.0 is CC BY 4.0 (provider licence page last updated 2025-02-27); its credit is in public/ATTRIBUTION.md. The category-to-concept selection was first made by the maintainer with AI assistance (tool unconfirmed), then audited and corrected with OpenAI Codex on 2026-11-28 in commit f0e1552. It is project work under the repository MIT license. It has a technical cross-check, not educator or clinical review. See the clinical mappings record in CONTENT-PROVENANCE.md.

## Regression checks

Run `node scripts/validate-clinical-navigation.mjs` from the repository root in addition to the checks in AGENTS.md. For the production UI checks, build the site, serve dist locally and run `python scripts/test-clinical-browser.py <origin>` with Python Playwright and its Chromium installed. To use system Chromium, set CHROMIUM_PATH to its executable. The test simulates only the optional WebMCP registration host.
