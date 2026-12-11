# Pathology summaries (Phase 4b)

The 40 pathology summaries in app/bhms-pathology-data.ts are generated from [summaries.json](summaries.json) by `node scripts/build-boericke-1927.mjs`. Each is a modern medical explanation written for this project on 2026-12-04 from the US federal pages it cites, accessed the same day. They are deliberately separate from the historical homeopathic material (Boericke 1927 keynotes and Allen 1899), carry `kind: 'modern-medical'`, and show a "not medically reviewed" notice in the interface. No reviewer is recorded and none may be added without a named reviewer and date.

## Audit of the replaced summaries

- **Origin.** The 40 replaced summaries had no author, edition, page or passage reference. The replaced file's header cited Hahnemann (tr. Dudgeon), B. D. Chaurasia and Guyton & Hall and mentioned college notes; the latter two are in-copyright commercial textbooks, and no passage could be matched or licensed. They were treated as untraced and used only to keep each pathology's scope; no wording was carried over.
- **Content.** They mixed exam-style remarks ("a 2nd-year pathology classic", "staple") with clinical signs. Several claims had no source in the cleared material and were dropped rather than kept untraced: rusty sputum and lobar dullness (pneumonia), raised transaminases (hepatitis), colic radiating to the groin and oxalate triggers (renal calculus), caffeine and thyrotoxicosis triggers (palpitation), quinsy (tonsillitis), Murphy's sign (cholecystitis), salt craving (Addison disease), eye strain, mucous colitis and a definition of spondylosis. These are gaps for the medical reviewer, not errors in the new text.
- **Identifiers kept.** Organ names, aliases, pathology names, their order and every remedy association are unchanged; the build matches summaries to pathologies by organ and name and fails on any missing or extra entry. The Boericke 1927 keynotes, modalities and relationship rows are untouched.

## Source choice

Only sources whose terms allow commercial redistribution were used. MedlinePlus health topic summaries, NIDDK, CDC and HHS Office on Women's Health pages are US federal works (17 U.S.C. §105) with published reuse terms below. Not used: MedlinePlus A.D.A.M. encyclopedia articles, drug and herb monographs and images (licensed, copyrighted); StatPearls on NCBI Bookshelf (CC BY-NC-ND); OpenStax Anatomy & Physiology 2e (CC BY-NC-SA); WHO fact sheets (CC BY-NC-SA 3.0 IGO); Wikipedia (CC BY-SA, share-alike). No source needs to be downloaded: all are public web pages, cited by URL and the update or review date printed on the page. These are patient-level references; a medical reviewer may want textbook-level depth, which needs a separately licensed or commissioned source.

The summaries restate facts in original wording and are not copies, so the CDC condition against altering substantive content when reproducing material does not apply; attribution is kept for every source as all four publishers request. Facts are not protected by copyright in any case.

## Reuse terms checked on 2026-12-04

- **medlineplus-pd** ([terms](https://medlineplus.gov/copyright.html), page updated 2026-11-23): MedlinePlus health topic summaries are works of the US federal government and not copyrighted; they may be reproduced and redistributed freely with acknowledgement ("Source: MedlinePlus, National Library of Medicine"). A.D.A.M. encyclopedia articles, drug and herb monographs and most images on MedlinePlus are copyrighted and were not used.
- **niddk** ([terms](https://www.niddk.nih.gov/copyright), last reviewed 2024-05): Most NIDDK health information is copyright free and may be reproduced; credit NIDDK, remove NIDDK/NIH logos from edited content and do not imply endorsement or give specific medical advice. Co-sponsored documents and some licensed graphics are excluded (none used).
- **cdc** ([terms](https://www.cdc.gov/other/agencymaterials.html), last reviewed 2026-10-28): Most CDC content is in the public domain and may be used without permission; attribute the developing agency, do not alter substantive content when reproducing, and do not imply endorsement. Contractor, grantee and third-party materials are excluded (none used).
- **owh** ([terms](https://womenshealth.gov/breastfeeding/breastfeeding-challenges/common-breastfeeding-challenges), updated 2025-10-23): Office on Women's Health page content is free of copyright restrictions and may be copied without permission; citation is appreciated.

## Creation record

The summary text was drafted with Claude Code (Anthropic) in a session requested and directed by the maintainer on 2026-12-04, from notes taken on each cited page, and committed on branch feat/pathology-summary-rewrite. No textbook, lecture notes or the replaced summaries were used as wording. The rights record, redistribution terms and third-party check are in CONTENT-PROVENANCE.md under "Pathology summaries record". No exclusive copyright is claimed. It is a project record, not a legal opinion.

## Third-party check (2026-12-04)

The six NIDDK, CDC and OWH pages carry no copyright, co-sponsor or licence notice beyond their publishers' own; two NIDDK pages thank a named clinical reviewer. The CDC amebiasis page shows Getty Images photographs, which were not used. From MedlinePlus only the federally written health topic summaries were used. No images, logos, tables or quotations are included.

## Pathology to source map

| Organ | Pathology | Sources |
| --- | --- | --- |
| Stomach | Acute Gastritis | niddk-gastritis |
| Stomach | Chronic Gastritis / Dyspepsia | ml-indigestion, niddk-gastritis |
| Stomach | Peptic Ulcer (Gastric & Duodenal) | ml-pepticulcer |
| Lungs | Bronchial Asthma | ml-asthma |
| Lungs | Acute Bronchitis | ml-acutebronchitis |
| Lungs | Pneumonia | ml-pneumonia |
| Heart | Hypertensive & Ischaemic Heart Disease (Angina Pectoris) | ml-angina, ml-cad |
| Heart | Palpitation & Tachyarrhythmia | ml-arrhythmia |
| Liver | Acute Viral Hepatitis | ml-hepatitis |
| Liver | Fatty Liver & Cirrhosis (Portal Hypertension) | ml-steatotic, ml-cirrhosis |
| Kidney | Acute Nephritis / Nephrotic Syndrome | niddk-glomerular |
| Kidney | Renal Calculus (Urolithiasis) | ml-kidneystones |
| Intestine | Irritable Bowel Syndrome & Mucous Colitis | ml-ibs |
| Intestine | Amoebiasis & Dysentery | cdc-amebiasis |
| Brain | Migraine | ml-migraine |
| Brain | Epilepsy | ml-epilepsy |
| Urinary Bladder | Cystitis & Urinary Tract Infection | ml-uti |
| Pancreas | Diabetes Mellitus (Type 1 & 2) | ml-diabetes |
| Uterus | Dysmenorrhoea (Painful Menses) | ml-periodpain |
| Uterus | Uterine Fibroids & Prolapse | ml-fibroids, ml-pelvicfloor |
| Ovaries | Polycystic Ovarian Syndrome (PCOS) | ml-pcos |
| Ovaries | Ovarian Cyst & Pelvic Inflammatory Disease | ml-ovariancysts, ml-pid |
| Breast | Mastitis & Fibrocystic Breast Disease | owh-breastfeeding, ml-breastdiseases |
| Skin | Psoriasis & Eczema | ml-psoriasis, ml-eczema |
| Pharynx & Tonsils | Acute Tonsillitis & Pharyngitis | ml-tonsillitis, ml-sorethroat |
| Larynx | Laryngitis & Voice Disorders | ml-voice, ml-croup |
| Nose & Sinuses | Allergic Rhinitis & Sinusitis | ml-hayfever, ml-sinusitis |
| Ear | Otitis Media & Ear Conditions | ml-earinfections |
| Eye | Conjunctivitis, Stye & Eye Strain | ml-pinkeye, ml-eyelid |
| Tongue & Mouth | Aphthous Stomatitis & Glossitis | ml-canker, ml-tongue, ml-gum |
| Esophagus | GERD & Esophagitis | ml-gerd |
| Thyroid | Hypothyroidism & Goitre | ml-hypothyroidism, ml-thyroid |
| Thyroid | Hyperthyroidism (Graves' Disease) | ml-hyperthyroidism, niddk-graves |
| Adrenal Gland | Addisonian states & Stress Adaptation | ml-addison |
| Spleen | Splenomegaly & Chronic Malaria | ml-spleen, ml-malaria, cdc-malaria-clinical |
| Gallbladder | Cholelithiasis & Cholecystitis | ml-gallstones, ml-gallbladder |
| Rectum & Anus | Haemorrhoids & Anal Fissure | ml-hemorrhoids, ml-anal |
| Prostate | BPH & Prostatitis | ml-bph, ml-prostate |
| Joints & Muscles | Rheumatoid Arthritis, Gout & Low-Back Pain | ml-ra, ml-gout, ml-backpain |
| Spine & Vertebrae | Cervical & Lumbar Spondylosis, Sciatica | ml-neck, ml-stenosis, ml-sciatica |

## Source register

Dates are as printed on each page when accessed on 2026-12-04 (MedlinePlus "Last updated"; NIDDK "Last Reviewed"; CDC and OWH "Last updated").

| Id | Publisher and page | Page date | Terms |
| --- | --- | --- | --- |
| ml-indigestion | MedlinePlus, U.S. National Library of Medicine, [Indigestion](https://medlineplus.gov/indigestion.html) | updated 2025-12-04; summary credited to NIDDK | medlineplus-pd |
| ml-pepticulcer | MedlinePlus, U.S. National Library of Medicine, [Peptic Ulcer](https://medlineplus.gov/pepticulcer.html) | updated 2024-01-25; summary credited to NIDDK | medlineplus-pd |
| ml-asthma | MedlinePlus, U.S. National Library of Medicine, [Asthma](https://medlineplus.gov/asthma.html) | updated 2024-01-24 | medlineplus-pd |
| ml-acutebronchitis | MedlinePlus, U.S. National Library of Medicine, [Acute Bronchitis](https://medlineplus.gov/acutebronchitis.html) | updated 2025-09-23; summary credited to NHLBI | medlineplus-pd |
| ml-pneumonia | MedlinePlus, U.S. National Library of Medicine, [Pneumonia](https://medlineplus.gov/pneumonia.html) | updated 2023-12-08; summary credited to NHLBI | medlineplus-pd |
| ml-angina | MedlinePlus, U.S. National Library of Medicine, [Angina](https://medlineplus.gov/angina.html) | updated 2025-03-17; summary credited to NHLBI | medlineplus-pd |
| ml-cad | MedlinePlus, U.S. National Library of Medicine, [Coronary Artery Disease](https://medlineplus.gov/coronaryarterydisease.html) | updated 2026-07-31; summary credited to NHLBI | medlineplus-pd |
| ml-arrhythmia | MedlinePlus, U.S. National Library of Medicine, [Arrhythmia](https://medlineplus.gov/arrhythmia.html) | updated 2025-06-19; summary credited to NHLBI | medlineplus-pd |
| ml-hepatitis | MedlinePlus, U.S. National Library of Medicine, [Hepatitis](https://medlineplus.gov/hepatitis.html) | updated 2023-10-20; summary credited to NIDDK | medlineplus-pd |
| ml-steatotic | MedlinePlus, U.S. National Library of Medicine, [Steatotic Liver Disease](https://medlineplus.gov/steatoticliverdisease.html) | updated 2026-07-10 | medlineplus-pd |
| ml-cirrhosis | MedlinePlus, U.S. National Library of Medicine, [Cirrhosis](https://medlineplus.gov/cirrhosis.html) | updated 2025-06-30; summary credited to NIDDK | medlineplus-pd |
| ml-kidneystones | MedlinePlus, U.S. National Library of Medicine, [Kidney Stones](https://medlineplus.gov/kidneystones.html) | updated 2025-07-25; summary credited to NIDDK | medlineplus-pd |
| ml-ibs | MedlinePlus, U.S. National Library of Medicine, [Irritable Bowel Syndrome](https://medlineplus.gov/irritablebowelsyndrome.html) | updated 2025-11-18; summary credited to NIDDK | medlineplus-pd |
| ml-migraine | MedlinePlus, U.S. National Library of Medicine, [Migraine](https://medlineplus.gov/migraine.html) | updated 2025-11-20; summary credited to NINDS | medlineplus-pd |
| ml-epilepsy | MedlinePlus, U.S. National Library of Medicine, [Epilepsy](https://medlineplus.gov/epilepsy.html) | updated 2026-01-09; summary credited to NINDS | medlineplus-pd |
| ml-uti | MedlinePlus, U.S. National Library of Medicine, [Urinary Tract Infections](https://medlineplus.gov/urinarytractinfections.html) | updated 2025-06-07; summary credited to NIDDK | medlineplus-pd |
| ml-diabetes | MedlinePlus, U.S. National Library of Medicine, [Diabetes](https://medlineplus.gov/diabetes.html) | updated 2025-02-03; summary credited to NIDDK | medlineplus-pd |
| ml-periodpain | MedlinePlus, U.S. National Library of Medicine, [Period Pain](https://medlineplus.gov/periodpain.html) | updated 2024-08-12 | medlineplus-pd |
| ml-fibroids | MedlinePlus, U.S. National Library of Medicine, [Uterine Fibroids](https://medlineplus.gov/uterinefibroids.html) | updated 2025-03-24; summary credited to NICHD | medlineplus-pd |
| ml-pelvicfloor | MedlinePlus, U.S. National Library of Medicine, [Pelvic Floor Disorders](https://medlineplus.gov/pelvicfloordisorders.html) | updated 2024-08-12; summary credited to NICHD | medlineplus-pd |
| ml-pcos | MedlinePlus, U.S. National Library of Medicine, [Polycystic Ovary Syndrome](https://medlineplus.gov/polycysticovarysyndrome.html) | updated 2026-09-22 | medlineplus-pd |
| ml-ovariancysts | MedlinePlus, U.S. National Library of Medicine, [Ovarian Cysts](https://medlineplus.gov/ovariancysts.html) | updated 2024-08-13; summary credited to HHS Office on Women's Health | medlineplus-pd |
| ml-pid | MedlinePlus, U.S. National Library of Medicine, [Pelvic Inflammatory Disease](https://medlineplus.gov/pelvicinflammatorydisease.html) | updated 2025-07-15 | medlineplus-pd |
| ml-breastdiseases | MedlinePlus, U.S. National Library of Medicine, [Breast Diseases](https://medlineplus.gov/breastdiseases.html) | updated 2025-05-02; summary credited to NCI | medlineplus-pd |
| ml-psoriasis | MedlinePlus, U.S. National Library of Medicine, [Psoriasis](https://medlineplus.gov/psoriasis.html) | updated 2019-02-20; summary credited to NIAMS | medlineplus-pd |
| ml-eczema | MedlinePlus, U.S. National Library of Medicine, [Eczema](https://medlineplus.gov/eczema.html) | updated 2025-06-15; summary credited to NIAMS | medlineplus-pd |
| ml-tonsillitis | MedlinePlus, U.S. National Library of Medicine, [Tonsillitis](https://medlineplus.gov/tonsillitis.html) | updated 2025-08-16 | medlineplus-pd |
| ml-sorethroat | MedlinePlus, U.S. National Library of Medicine, [Sore Throat](https://medlineplus.gov/sorethroat.html) | updated 2025-06-29 | medlineplus-pd |
| ml-voice | MedlinePlus, U.S. National Library of Medicine, [Voice Disorders](https://medlineplus.gov/voicedisorders.html) | updated 2025-12-08; summary credited to NIDCD | medlineplus-pd |
| ml-croup | MedlinePlus, U.S. National Library of Medicine, [Croup](https://medlineplus.gov/croup.html) | updated 2026-06-28 | medlineplus-pd |
| ml-hayfever | MedlinePlus, U.S. National Library of Medicine, [Hay Fever](https://medlineplus.gov/hayfever.html) | updated 2026-10-29 | medlineplus-pd |
| ml-sinusitis | MedlinePlus, U.S. National Library of Medicine, [Sinusitis](https://medlineplus.gov/sinusitis.html) | updated 2025-06-29 | medlineplus-pd |
| ml-earinfections | MedlinePlus, U.S. National Library of Medicine, [Ear Infections](https://medlineplus.gov/earinfections.html) | updated 2025-12-04; summary credited to NIDCD | medlineplus-pd |
| ml-pinkeye | MedlinePlus, U.S. National Library of Medicine, [Pink Eye](https://medlineplus.gov/pinkeye.html) | updated 2026-10-11; summary credited to NEI | medlineplus-pd |
| ml-eyelid | MedlinePlus, U.S. National Library of Medicine, [Eyelid Disorders](https://medlineplus.gov/eyeliddisorders.html) | updated 2025-12-01 | medlineplus-pd |
| ml-canker | MedlinePlus, U.S. National Library of Medicine, [Canker Sores](https://medlineplus.gov/cankersores.html) | updated 2025-09-02 | medlineplus-pd |
| ml-tongue | MedlinePlus, U.S. National Library of Medicine, [Tongue Disorders](https://medlineplus.gov/tonguedisorders.html) | updated 2024-01-09 | medlineplus-pd |
| ml-gum | MedlinePlus, U.S. National Library of Medicine, [Gum Disease](https://medlineplus.gov/gumdisease.html) | updated 2025-12-14; summary credited to NIDCR | medlineplus-pd |
| ml-gerd | MedlinePlus, U.S. National Library of Medicine, [GERD](https://medlineplus.gov/gerd.html) | updated 2025-11-24; summary credited to NIDDK | medlineplus-pd |
| ml-hypothyroidism | MedlinePlus, U.S. National Library of Medicine, [Hypothyroidism](https://medlineplus.gov/hypothyroidism.html) | updated 2026-08-05; summary credited to NIDDK | medlineplus-pd |
| ml-thyroid | MedlinePlus, U.S. National Library of Medicine, [Thyroid Diseases](https://medlineplus.gov/thyroiddiseases.html) | updated 2024-04-22; summary credited to HHS Office on Women's Health | medlineplus-pd |
| ml-hyperthyroidism | MedlinePlus, U.S. National Library of Medicine, [Hyperthyroidism](https://medlineplus.gov/hyperthyroidism.html) | updated 2024-03-22; summary credited to NIDDK | medlineplus-pd |
| ml-addison | MedlinePlus, U.S. National Library of Medicine, [Addison Disease](https://medlineplus.gov/addisondisease.html) | updated 2025-06-29; summary credited to NIDDK | medlineplus-pd |
| ml-spleen | MedlinePlus, U.S. National Library of Medicine, [Spleen Diseases](https://medlineplus.gov/spleendiseases.html) | updated 2025-06-01 | medlineplus-pd |
| ml-malaria | MedlinePlus, U.S. National Library of Medicine, [Malaria](https://medlineplus.gov/malaria.html) | updated 2025-12-05; summary credited to CDC | medlineplus-pd |
| ml-gallstones | MedlinePlus, U.S. National Library of Medicine, [Gallstones](https://medlineplus.gov/gallstones.html) | updated 2025-09-03; summary credited to NIDDK | medlineplus-pd |
| ml-gallbladder | MedlinePlus, U.S. National Library of Medicine, [Gallbladder Diseases](https://medlineplus.gov/gallbladderdiseases.html) | updated 2025-11-30 | medlineplus-pd |
| ml-hemorrhoids | MedlinePlus, U.S. National Library of Medicine, [Hemorrhoids](https://medlineplus.gov/hemorrhoids.html) | updated 2023-11-13; summary credited to NIDDK | medlineplus-pd |
| ml-anal | MedlinePlus, U.S. National Library of Medicine, [Anal Disorders](https://medlineplus.gov/analdisorders.html) | updated 2025-12-20; summary credited to NIDDK | medlineplus-pd |
| ml-bph | MedlinePlus, U.S. National Library of Medicine, [Enlarged Prostate (BPH)](https://medlineplus.gov/enlargedprostatebph.html) | updated 2023-12-15; summary credited to NIDDK | medlineplus-pd |
| ml-prostate | MedlinePlus, U.S. National Library of Medicine, [Prostate Diseases](https://medlineplus.gov/prostatediseases.html) | updated 2023-12-15; summary credited to NIDDK | medlineplus-pd |
| ml-ra | MedlinePlus, U.S. National Library of Medicine, [Rheumatoid Arthritis](https://medlineplus.gov/rheumatoidarthritis.html) | updated 2025-09-13; summary credited to NIAMS | medlineplus-pd |
| ml-gout | MedlinePlus, U.S. National Library of Medicine, [Gout](https://medlineplus.gov/gout.html) | updated 2024-02-26; summary credited to NIAMS | medlineplus-pd |
| ml-backpain | MedlinePlus, U.S. National Library of Medicine, [Back Pain](https://medlineplus.gov/backpain.html) | updated 2025-06-29; summary credited to NIAMS | medlineplus-pd |
| ml-neck | MedlinePlus, U.S. National Library of Medicine, [Neck Injuries and Disorders](https://medlineplus.gov/neckinjuriesanddisorders.html) | updated 2026-08-04 | medlineplus-pd |
| ml-stenosis | MedlinePlus, U.S. National Library of Medicine, [Spinal Stenosis](https://medlineplus.gov/spinalstenosis.html) | updated 2025-09-24; summary credited to NIAMS | medlineplus-pd |
| ml-sciatica | MedlinePlus, U.S. National Library of Medicine, [Sciatica](https://medlineplus.gov/sciatica.html) | updated 2024-09-16 | medlineplus-pd |
| niddk-gastritis | National Institute of Diabetes and Digestive and Kidney Diseases (NIH), [Symptoms & Causes of Gastritis & Gastropathy](https://www.niddk.nih.gov/health-information/digestive-diseases/gastritis-gastropathy/symptoms-causes) | last reviewed 2019-08 | niddk |
| niddk-glomerular | National Institute of Diabetes and Digestive and Kidney Diseases (NIH), [Glomerular Disease](https://www.niddk.nih.gov/health-information/kidney-disease/glomerular-disease) | last reviewed 2022-06 | niddk |
| niddk-graves | National Institute of Diabetes and Digestive and Kidney Diseases (NIH), [Graves' Disease](https://www.niddk.nih.gov/health-information/endocrine-diseases/graves-disease) | last reviewed 2021-11 | niddk |
| cdc-amebiasis | Centers for Disease Control and Prevention, [About Amebiasis](https://www.cdc.gov/amebiasis/about/index.html) | updated 2025-06-20 | cdc |
| cdc-malaria-clinical | Centers for Disease Control and Prevention, [Clinical Features of Malaria](https://www.cdc.gov/malaria/hcp/clinical-features/index.html) | updated 2024-03-20 | cdc |
| owh-breastfeeding | HHS Office on Women's Health, [Common breastfeeding challenges](https://womenshealth.gov/breastfeeding/breastfeeding-challenges/common-breastfeeding-challenges) | updated 2025-10-23 | owh |

## Still pending

Medical review by a qualified, named reviewer (accuracy, completeness for the BHMS syllabus, the gaps listed above), editorial review, and re-checking the source dates before each release. Redistribution rights are documented in CONTENT-PROVENANCE.md (maintainer authorization, 2026-12-04); that status is not medical approval.
