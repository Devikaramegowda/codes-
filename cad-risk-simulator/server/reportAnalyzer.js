/**
 * Report Analyzer
 * ===============
 * Runs on the text produced by OCR (images / scanned PDFs) or by the PDF text
 * layer, and does three things:
 *
 *   1. classifyReport()   – decides what kind of report it is (blood / lipid /
 *                           sugar / CBC / LFT / KFT / thyroid / cardiac markers /
 *                           ECG / Echo / TMT / CT coronary / urine …) with a
 *                           confidence value and the keywords that matched.
 *   2. extractParameters()– pulls every "test  value  unit  reference-range"
 *                           line, maps it to a canonical name and flags values
 *                           that are outside the reference range.
 *   3. groupParameters()  – puts the values into clean, labelled groups so the
 *                           doctor sees one organised data sheet per report.
 *
 * The browser-side clinicalExtractor (existing code) already extracts the
 * cardiovascular fields very carefully; those values are merged in here and
 * take priority, and this module adds everything else on the report.
 */

// ── 1. Report types ─────────────────────────────────────────────────────────

export const REPORT_TYPES = {
  lipid_profile: { label: 'Lipid Profile', category: 'Blood report' },
  diabetes_panel: { label: 'Blood Sugar / Diabetes Panel', category: 'Blood report' },
  cbc: { label: 'Complete Blood Count (CBC)', category: 'Blood report' },
  liver_function: { label: 'Liver Function Test (LFT)', category: 'Blood report' },
  kidney_function: { label: 'Kidney Function / Electrolytes (KFT)', category: 'Blood report' },
  thyroid: { label: 'Thyroid Profile', category: 'Blood report' },
  cardiac_markers: { label: 'Cardiac Markers', category: 'Blood report' },
  ecg: { label: 'ECG / Electrocardiogram', category: 'Cardiac test' },
  echo: { label: 'Echocardiogram (2D Echo)', category: 'Cardiac imaging' },
  tmt: { label: 'Treadmill / Stress Test (TMT)', category: 'Cardiac test' },
  ct_coronary: { label: 'CT Coronary Angiography / Calcium Score', category: 'Cardiac imaging' },
  angiography: { label: 'Coronary Angiography (Cath)', category: 'Cardiac imaging' },
  urine: { label: 'Urine Routine', category: 'Urine report' },
  clinical_summary: { label: 'Clinical / Discharge Summary', category: 'Clinical document' },
  other: { label: 'Other / Unrecognised', category: 'Other' },
};

const TYPE_KEYWORDS = {
  lipid_profile: [
    [/lipid\s*profile/i, 5], [/total\s*cholesterol/i, 3], [/\bhdl\b/i, 2], [/\bldl\b/i, 2],
    [/triglycerides?/i, 2], [/\bvldl\b/i, 2], [/non[-\s]?hdl/i, 1], [/chol(?:esterol)?\s*\/\s*hdl/i, 1],
  ],
  diabetes_panel: [
    [/hba1c|glycated\s*ha?emoglobin|glycosylated/i, 4], [/fasting\s*(?:blood|plasma)?\s*(?:sugar|glucose)/i, 3],
    [/post\s*-?\s*prandial|\bppbs\b|\bpp\s*glucose/i, 3], [/\bfbs\b|\brbs\b/i, 2], [/random\s*blood\s*sugar/i, 2],
    [/estimated\s*average\s*glucose|\beag\b/i, 2], [/glucose/i, 1],
  ],
  cbc: [
    [/complete\s*blood\s*count|\bcbc\b|ha?emogram/i, 5], [/ha?emoglobin(?!\s*a1c)/i, 2], [/\bwbc\b|total\s*leu[ck]ocyte/i, 2],
    [/\brbc\b|red\s*blood\s*cell/i, 2], [/platelet/i, 2], [/\bpcv\b|ha?ematocrit/i, 2], [/\bmcv\b|\bmch\b|\bmchc\b/i, 2],
    [/neutrophils?|lymphocytes?|eosinophils?|monocytes?/i, 1],
  ],
  liver_function: [
    [/liver\s*function|\blft\b/i, 5], [/\bsgot\b|\bsgpt\b/i, 3], [/\bast\b|\balt\b/i, 1], [/bilirubin/i, 3],
    [/alkaline\s*phosphatase|\balp\b/i, 2], [/albumin/i, 1], [/\bggt\b|gamma\s*glutamyl/i, 2], [/globulin/i, 1],
  ],
  kidney_function: [
    [/kidney\s*function|renal\s*function|\bkft\b|\brft\b/i, 5], [/creatinine/i, 3], [/blood\s*urea|\bbun\b|\burea\b/i, 2],
    [/uric\s*acid/i, 2], [/\begfr\b/i, 2], [/sodium|potassium|chloride|electrolytes/i, 1],
  ],
  thyroid: [[/thyroid/i, 4], [/\btsh\b/i, 3], [/\bt3\b|\bt4\b|\bft3\b|\bft4\b/i, 2]],
  cardiac_markers: [
    [/troponin/i, 4], [/ck[-\s]?mb/i, 3], [/\bcpk\b|creatine\s*kinase/i, 2], [/nt[-\s]?pro\s*bnp|\bbnp\b/i, 3],
    [/hs[-\s]?crp|high\s*sensitiv\w*\s*c[-\s]?reactive/i, 3], [/lipoprotein\s*\(?a\)?|\blp\s*\(a\)/i, 3],
    [/apolipoprotein|apo\s*-?\s*b|apo\s*-?\s*a1?/i, 3], [/homocysteine/i, 2], [/cardiac\s*(?:risk\s*)?markers?/i, 3],
  ],
  ecg: [
    [/electrocardiogra|\becg\b|\bekg\b|12[-\s]?lead/i, 5], [/sinus\s*(?:rhythm|tachycardia|bradycardia)/i, 3],
    [/\bpr\s*interval|\bqrs\b|\bqtc?\b/i, 2], [/\baxis\b/i, 1], [/st[-\s]?(?:segment|depression|elevation)/i, 2],
    [/t[-\s]?wave/i, 2], [/bundle\s*branch|\blbbb\b|\brbbb\b/i, 2], [/ventricular\s*rate|atrial\s*rate/i, 2],
  ],
  echo: [
    [/echocardiogra|2d\s*echo|\becho\b/i, 5], [/ejection\s*fraction|\blvef\b|\bef\b\s*[:=]/i, 3],
    [/\blvid[ds]?\b|\bivs[ds]?\b|\blvpw/i, 2], [/wall\s*motion|hypokinesi|akinesi/i, 2], [/mitral|aortic|tricuspid/i, 1],
    [/diastolic\s*dysfunction|e\s*\/\s*a/i, 2], [/regurgitation|stenosis\s+of\s+(?:mitral|aortic)/i, 1],
  ],
  tmt: [
    [/treadmill|\btmt\b|stress\s*test|exercise\s*(?:tolerance|stress)/i, 5], [/bruce\s*protocol/i, 4], [/\bmets\b/i, 2],
    [/(?:max(?:imum)?|peak)\s*heart\s*rate|target\s*heart\s*rate|\bthr\b/i, 2], [/exercise\s*time|duration\s*of\s*exercise/i, 2],
    [/(?:tmt|test)\s*(?:is\s*)?(?:positive|negative)\s*for\s*(?:inducible\s*)?ischemia/i, 3],
  ],
  ct_coronary: [
    [/ct\s*coronary|coronary\s*ct|ccta|cect\s*coronary/i, 5], [/calcium\s*score|agatston|\bcac\b/i, 4],
    [/\blad\b|\blcx\b|\brca\b|left\s*main/i, 2], [/plaque/i, 2], [/stenosis/i, 1], [/\bfai\b|fat\s*attenuation/i, 2], [/cad[-\s]?rads/i, 3],
  ],
  angiography: [[/coronary\s*angiogra|\bcag\b|cath(?:eterization)?\s*(?:lab|report)/i, 5], [/\bptca\b|\bpci\b|stent/i, 3], [/(?:single|double|triple)\s*vessel\s*disease|\b[123]\s*vd\b/i, 3]],
  urine: [[/urine\s*(?:routine|analysis|examination)|urinalysis/i, 5], [/pus\s*cells|epithelial\s*cells/i, 3], [/specific\s*gravity/i, 2], [/ketones?|urobilinogen/i, 1]],
  clinical_summary: [[/discharge\s*summary|clinical\s*summary|case\s*summary|consultation/i, 5], [/diagnosis|chief\s*complaint|history\s*of\s*present/i, 2], [/advice|medications?\s*on\s*discharge|prescription/i, 1]],
};

/**
 * @returns {{ type, label, category, isBloodReport, confidence, secondaryTypes, matchedKeywords, scores }}
 */
export function classifyReport(rawText = '', fields = {}) {
  const text = String(rawText || '');
  const scores = {};
  const matched = {};
  for (const [type, rules] of Object.entries(TYPE_KEYWORDS)) {
    let s = 0;
    for (const [re, w] of rules) {
      const m = text.match(re);
      if (m) {
        s += w;
        (matched[type] ||= []).push(m[0].trim());
      }
    }
    scores[type] = s;
  }

  // Values already extracted by the cardio extractor are strong evidence too.
  const has = (k) => fields && fields[k] !== undefined && fields[k] !== null;
  if (has('totalCholesterol') || has('ldl') || has('hdl') || has('triglycerides')) scores.lipid_profile += 3;
  if (has('hba1c') || has('fastingGlucose') || has('postprandialGlucose')) scores.diabetes_panel += 3;
  if (has('hsCRP') || has('lpa') || has('apoB')) scores.cardiac_markers += 2;
  if (has('cac') || has('fai') || has('stenosisSeverity') || has('plaqueType')) scores.ct_coronary += 3;

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [bestType, bestScore] = ranked[0];
  const total = ranked.reduce((acc, [, s]) => acc + s, 0) || 1;

  if (bestScore < 3) {
    return {
      type: 'other',
      ...REPORT_TYPES.other,
      isBloodReport: false,
      panels: [],
      confidence: 0,
      secondaryTypes: [],
      matchedKeywords: [],
      scores,
    };
  }

  // a "full body checkup" often contains several panels – list them too
  const secondaryTypes = ranked
    .slice(1)
    .filter(([, s]) => s >= 4 && s >= bestScore * 0.45)
    .map(([t]) => ({ type: t, label: REPORT_TYPES[t].label }));

  const confidence = Math.min(0.99, 0.45 + 0.55 * (bestScore / total) + Math.min(bestScore, 15) / 60);
  const category = REPORT_TYPES[bestType].category;
  const allTypes = [bestType, ...secondaryTypes.map((s) => s.type)];
  const bloodPanels = allTypes.filter((t) => REPORT_TYPES[t].category === 'Blood report');
  const nonBlood = allTypes.filter((t) => REPORT_TYPES[t].category !== 'Blood report');

  let label = REPORT_TYPES[bestType].label;
  let finalCategory = category;
  if (bloodPanels.length && nonBlood.length) {
    label = 'Comprehensive Cardiovascular Report (blood tests + cardiac tests/imaging)';
    finalCategory = 'Combined report';
  } else if (bloodPanels.length >= 3) {
    label = `Comprehensive Blood Report (${bloodPanels.length} panels)`;
  }

  return {
    type: bestType,
    label,
    category: finalCategory,
    isBloodReport: bloodPanels.length > 0,
    panels: allTypes.map((t) => REPORT_TYPES[t].label),
    confidence: Number(confidence.toFixed(2)),
    secondaryTypes,
    matchedKeywords: [...new Set(matched[bestType] || [])].slice(0, 8),
    scores,
  };
}

// ── 2. Parameter dictionary ─────────────────────────────────────────────────
// name regex → canonical name, group, default unit, normal range [low, high]

const G = {
  demo: 'Patient Details',
  vitals: 'Vital Signs',
  lipid: 'Lipid Profile',
  sugar: 'Blood Sugar / Glycemic Control',
  cardiac: 'Cardiac & Inflammatory Markers',
  cbc: 'Complete Blood Count',
  liver: 'Liver Function',
  kidney: 'Kidney Function & Electrolytes',
  thyroid: 'Thyroid',
  ecg: 'ECG Findings',
  echo: 'Echocardiography',
  tmt: 'Stress Test (TMT)',
  ct: 'Coronary Imaging (CT / CAC)',
  urine: 'Urine',
  other: 'Other Findings',
};
export const GROUP_ORDER = Object.values(G);

const DICT = [
  // lipids
  { re: /^(?:serum\s+)?total\s*cholesterol|^cholesterol[,\s]*total|^s\.?\s*cholesterol|^cholesterol$/i, name: 'Total Cholesterol', key: 'totalCholesterol', group: G.lipid, unit: 'mg/dL', range: [0, 200] },
  { re: /^(?:hdl|h\.d\.l)(?:[\s-]*(?:cholesterol|c))?(?:\s*\(?direct\)?)?|^high\s*density/i, name: 'HDL Cholesterol', key: 'hdl', group: G.lipid, unit: 'mg/dL', range: [40, 999] },
  { re: /^(?:ldl|l\.d\.l)(?:[\s-]*(?:cholesterol|c))?(?:\s*\(?(?:direct|calculated)\)?)?|^low\s*density/i, name: 'LDL Cholesterol', key: 'ldl', group: G.lipid, unit: 'mg/dL', range: [0, 100] },
  { re: /^vldl|^very\s*low\s*density/i, name: 'VLDL Cholesterol', key: 'vldl', group: G.lipid, unit: 'mg/dL', range: [5, 40] },
  { re: /^(?:serum\s+)?triglycerides?|^tg\b/i, name: 'Triglycerides', key: 'triglycerides', group: G.lipid, unit: 'mg/dL', range: [0, 150] },
  { re: /^non[-\s]?hdl/i, name: 'Non-HDL Cholesterol', group: G.lipid, unit: 'mg/dL', range: [0, 130] },
  { re: /^(?:total\s*)?chol(?:esterol)?\s*\/\s*hdl|^tc\s*\/\s*hdl/i, name: 'Total Chol / HDL Ratio', group: G.lipid, unit: '', range: [0, 5] },
  { re: /^ldl\s*\/\s*hdl/i, name: 'LDL / HDL Ratio', group: G.lipid, unit: '', range: [0, 3.5] },
  // sugar
  { re: /^hba1c|^glycated|^glycosylated|^a1c/i, name: 'HbA1c', key: 'hba1c', group: G.sugar, unit: '%', range: [4, 5.7] },
  { re: /^fasting\s*(?:blood|plasma)?\s*(?:sugar|glucose)|^fbs\b|^fpg\b|^glucose[,\s]*fasting/i, name: 'Fasting Blood Glucose', key: 'fastingGlucose', group: G.sugar, unit: 'mg/dL', range: [70, 100] },
  { re: /^post\s*-?\s*prandial|^ppbs\b|^pp\s*(?:blood\s*)?(?:sugar|glucose)|^glucose[,\s]*pp/i, name: 'Post-Prandial Glucose', key: 'postprandialGlucose', group: G.sugar, unit: 'mg/dL', range: [70, 140] },
  { re: /^random\s*(?:blood\s*)?(?:sugar|glucose)|^rbs\b/i, name: 'Random Blood Glucose', group: G.sugar, unit: 'mg/dL', range: [70, 140] },
  { re: /^estimated\s*average\s*glucose|^eag\b/i, name: 'Estimated Average Glucose', group: G.sugar, unit: 'mg/dL', range: [70, 117] },
  // cardiac markers
  { re: /^hs[-\s]?crp|^high[-\s]*sensitiv\w*\s*(?:crp|c[-\s]?reactive)|^c[-\s]?reactive\s*protein/i, name: 'hs-CRP', key: 'hsCRP', group: G.cardiac, unit: 'mg/L', range: [0, 3] },
  { re: /^lipoprotein\s*\(?a\)?|^lp\s*\(?a\)?/i, name: 'Lipoprotein(a)', key: 'lpa', group: G.cardiac, unit: 'mg/dL', range: [0, 30] },
  { re: /^apo(?:lipoprotein)?\s*-?\s*b\s*\/\s*a/i, name: 'ApoB / ApoA1 Ratio', key: 'apoBApoa1Ratio', group: G.cardiac, unit: '', range: [0, 0.9] },
  { re: /^apo(?:lipoprotein)?\s*-?\s*b(?:\s*100)?\b/i, name: 'Apolipoprotein B', key: 'apoB', group: G.cardiac, unit: 'mg/dL', range: [0, 100] },
  { re: /^apo(?:lipoprotein)?\s*-?\s*a\s*-?\s*1?\b/i, name: 'Apolipoprotein A1', group: G.cardiac, unit: 'mg/dL', range: [110, 999] },
  { re: /^troponin\s*-?\s*i|^hs[-\s]?troponin\s*i|^trop\s*i/i, name: 'Troponin I', group: G.cardiac, unit: 'ng/mL', range: [0, 0.04] },
  { re: /^troponin\s*-?\s*t|^hs[-\s]?troponin\s*t|^trop\s*t/i, name: 'Troponin T', group: G.cardiac, unit: 'ng/mL', range: [0, 0.014] },
  { re: /^ck[-\s]?mb/i, name: 'CK-MB', group: G.cardiac, unit: 'U/L', range: [0, 25] },
  { re: /^cpk|^creatine\s*(?:phospho)?kinase(?!\s*-?\s*mb)/i, name: 'CPK (Total)', group: G.cardiac, unit: 'U/L', range: [24, 195] },
  { re: /^nt[-\s]?pro\s*bnp/i, name: 'NT-proBNP', group: G.cardiac, unit: 'pg/mL', range: [0, 125] },
  { re: /^bnp\b/i, name: 'BNP', group: G.cardiac, unit: 'pg/mL', range: [0, 100] },
  { re: /^homocysteine/i, name: 'Homocysteine', group: G.cardiac, unit: 'µmol/L', range: [5, 15] },
  // CBC
  { re: /^ha?emoglobin(?!\s*a1c)|^hb\b|^hgb\b/i, name: 'Haemoglobin', group: G.cbc, unit: 'g/dL', range: [12, 17] },
  { re: /^(?:total\s*)?(?:wbc|leu[ck]ocyte)|^total\s*leu[ck]ocyte|^tlc\b|^white\s*blood/i, name: 'Total WBC Count', group: G.cbc, unit: '/µL', range: [4000, 11000] },
  { re: /^(?:total\s*)?rbc|^red\s*blood\s*cell|^erythrocyte\s*count/i, name: 'RBC Count', group: G.cbc, unit: 'mill/µL', range: [4.2, 6.1] },
  { re: /^platelet|^plt\b/i, name: 'Platelet Count', group: G.cbc, unit: '/µL', range: [150000, 450000] },
  { re: /^pcv\b|^ha?ematocrit|^hct\b|^packed\s*cell/i, name: 'Haematocrit (PCV)', group: G.cbc, unit: '%', range: [36, 50] },
  { re: /^mcv\b|^mean\s*corpuscular\s*volume/i, name: 'MCV', group: G.cbc, unit: 'fL', range: [80, 100] },
  { re: /^mchc\b/i, name: 'MCHC', group: G.cbc, unit: 'g/dL', range: [32, 36] },
  { re: /^mch\b/i, name: 'MCH', group: G.cbc, unit: 'pg', range: [27, 33] },
  { re: /^rdw/i, name: 'RDW', group: G.cbc, unit: '%', range: [11.5, 14.5] },
  { re: /^neutrophils?/i, name: 'Neutrophils', group: G.cbc, unit: '%', range: [40, 75] },
  { re: /^lymphocytes?/i, name: 'Lymphocytes', group: G.cbc, unit: '%', range: [20, 45] },
  { re: /^eosinophils?/i, name: 'Eosinophils', group: G.cbc, unit: '%', range: [1, 6] },
  { re: /^monocytes?/i, name: 'Monocytes', group: G.cbc, unit: '%', range: [2, 10] },
  { re: /^basophils?/i, name: 'Basophils', group: G.cbc, unit: '%', range: [0, 2] },
  { re: /^esr\b|^erythrocyte\s*sedimentation/i, name: 'ESR', group: G.cbc, unit: 'mm/hr', range: [0, 20] },
  // liver
  { re: /^(?:sgot|ast)\b|^aspartate/i, name: 'SGOT (AST)', group: G.liver, unit: 'U/L', range: [0, 40] },
  { re: /^(?:sgpt|alt)\b|^alanine/i, name: 'SGPT (ALT)', group: G.liver, unit: 'U/L', range: [0, 41] },
  { re: /^(?:total\s*)?bilirubin[,\s]*total|^total\s*bilirubin|^bilirubin$/i, name: 'Total Bilirubin', group: G.liver, unit: 'mg/dL', range: [0.2, 1.2] },
  { re: /^(?:direct|conjugated)\s*bilirubin|^bilirubin[,\s]*direct/i, name: 'Direct Bilirubin', group: G.liver, unit: 'mg/dL', range: [0, 0.3] },
  { re: /^(?:indirect|unconjugated)\s*bilirubin|^bilirubin[,\s]*indirect/i, name: 'Indirect Bilirubin', group: G.liver, unit: 'mg/dL', range: [0.2, 0.9] },
  { re: /^alkaline\s*phosphatase|^alp\b/i, name: 'Alkaline Phosphatase', group: G.liver, unit: 'U/L', range: [44, 147] },
  { re: /^ggt\b|^gamma\s*glutamyl/i, name: 'GGT', group: G.liver, unit: 'U/L', range: [0, 55] },
  { re: /^(?:serum\s*)?albumin/i, name: 'Albumin', group: G.liver, unit: 'g/dL', range: [3.5, 5.2] },
  { re: /^(?:serum\s*)?globulin/i, name: 'Globulin', group: G.liver, unit: 'g/dL', range: [2, 3.5] },
  { re: /^total\s*protein/i, name: 'Total Protein', group: G.liver, unit: 'g/dL', range: [6, 8.3] },
  // kidney
  { re: /^(?:serum\s*)?creatinine/i, name: 'Serum Creatinine', group: G.kidney, unit: 'mg/dL', range: [0.6, 1.3] },
  { re: /^blood\s*urea\s*nitrogen|^bun\b/i, name: 'Blood Urea Nitrogen', group: G.kidney, unit: 'mg/dL', range: [7, 20] },
  { re: /^(?:blood\s*|serum\s*)?urea/i, name: 'Blood Urea', group: G.kidney, unit: 'mg/dL', range: [15, 45] },
  { re: /^(?:serum\s*)?uric\s*acid/i, name: 'Uric Acid', group: G.kidney, unit: 'mg/dL', range: [3.4, 7] },
  { re: /^egfr/i, name: 'eGFR', group: G.kidney, unit: 'mL/min/1.73m²', range: [90, 999] },
  { re: /^(?:serum\s*)?sodium|^na\+?\b/i, name: 'Sodium', group: G.kidney, unit: 'mmol/L', range: [135, 145] },
  { re: /^(?:serum\s*)?potassium|^k\+?\b/i, name: 'Potassium', group: G.kidney, unit: 'mmol/L', range: [3.5, 5.1] },
  { re: /^(?:serum\s*)?chloride|^cl-?\b/i, name: 'Chloride', group: G.kidney, unit: 'mmol/L', range: [98, 107] },
  { re: /^(?:serum\s*)?calcium/i, name: 'Calcium', group: G.kidney, unit: 'mg/dL', range: [8.6, 10.3] },
  // thyroid
  { re: /^tsh\b|^thyroid\s*stimulating/i, name: 'TSH', group: G.thyroid, unit: 'µIU/mL', range: [0.4, 4.5] },
  { re: /^(?:free\s*)?t3\b|^ft3\b|^triiodothyronine/i, name: 'T3', group: G.thyroid, unit: 'ng/dL', range: [80, 200] },
  { re: /^(?:free\s*)?t4\b|^ft4\b|^thyroxine/i, name: 'T4', group: G.thyroid, unit: 'µg/dL', range: [5, 12] },
  // vitals
  { re: /^(?:-\s*)?systolic(?:\s*blood\s*pressure|\s*bp)?/i, name: 'Systolic BP', key: 'systolic', group: G.vitals, unit: 'mmHg', range: [90, 129] },
  { re: /^(?:-\s*)?diastolic(?:\s*blood\s*pressure|\s*bp)?/i, name: 'Diastolic BP', key: 'diastolic', group: G.vitals, unit: 'mmHg', range: [60, 79] },
  { re: /^(?:pulse(?:\s*rate)?|heart\s*rate|ventricular\s*rate|hr)\b/i, name: 'Heart Rate', key: 'heartRate', group: G.vitals, unit: 'bpm', range: [60, 100] },
  { re: /^(?:spo2|oxygen\s*saturation|sp\s*o2)/i, name: 'SpO₂', group: G.vitals, unit: '%', range: [95, 100] },
  { re: /^bmi\b|^body\s*mass\s*index/i, name: 'BMI', key: 'bmi', group: G.vitals, unit: 'kg/m²', range: [18.5, 24.9] },
  { re: /^weight/i, name: 'Weight', group: G.vitals, unit: 'kg', range: null },
  { re: /^height/i, name: 'Height', group: G.vitals, unit: 'cm', range: null },
  { re: /^temp(?:erature)?/i, name: 'Temperature', group: G.vitals, unit: '°F', range: [97, 99.5] },
  { re: /^resp(?:iratory)?\s*rate|^rr\b/i, name: 'Respiratory Rate', group: G.vitals, unit: '/min', range: [12, 20] },
  // ECG
  { re: /^pr\s*(?:interval)?\b/i, name: 'PR Interval', group: G.ecg, unit: 'ms', range: [120, 200] },
  { re: /^qrs\s*(?:duration|interval)?\b/i, name: 'QRS Duration', group: G.ecg, unit: 'ms', range: [70, 110] },
  { re: /^qtc\b|^corrected\s*qt/i, name: 'QTc Interval', key: 'qtc', group: G.ecg, unit: 'ms', range: [350, 450] },
  { re: /^qt\s*(?:interval)?\b/i, name: 'QT Interval', group: G.ecg, unit: 'ms', range: [350, 440] },
  { re: /^(?:p|qrs|t)?\s*axis/i, name: 'QRS Axis', group: G.ecg, unit: '°', range: [-30, 90] },
  { re: /^st\s*(?:segment\s*)?(?:depression|deviation)/i, name: 'ST Depression', group: G.ecg, unit: 'mm', range: [0, 0.5] },
  { re: /^st\s*(?:segment\s*)?elevation/i, name: 'ST Elevation', group: G.ecg, unit: 'mm', range: [0, 1] },
  // echo
  { re: /^(?:lv\s*)?ejection\s*fraction|^lvef|^ef\b/i, name: 'LV Ejection Fraction', group: G.echo, unit: '%', range: [55, 70] },
  { re: /^lvidd/i, name: 'LVIDd', group: G.echo, unit: 'mm', range: [39, 59] },
  { re: /^lvids/i, name: 'LVIDs', group: G.echo, unit: 'mm', range: [22, 40] },
  { re: /^ivsd|^ivs\b/i, name: 'IVSd', group: G.echo, unit: 'mm', range: [6, 11] },
  { re: /^lvpwd|^lvpw/i, name: 'LVPWd', group: G.echo, unit: 'mm', range: [6, 11] },
  { re: /^(?:la|left\s*atri\w*)\s*(?:size|diameter|dimension)?\b/i, name: 'Left Atrium', group: G.echo, unit: 'mm', range: [27, 40] },
  // TMT
  { re: /^(?:max(?:imum)?|peak)\s*(?:heart\s*rate|hr)(?:\s*achieved)?/i, name: 'Max Heart Rate Achieved', key: 'maxHeartRate', group: G.tmt, unit: 'bpm', range: null },
  { re: /^(?:target\s*heart\s*rate|thr)\b/i, name: 'Target Heart Rate', group: G.tmt, unit: 'bpm', range: null },
  { re: /^mets?\b|^metabolic\s*equivalents?/i, name: 'METs Achieved', group: G.tmt, unit: 'METs', range: [10, 99] },
  { re: /^(?:exercise\s*time|total\s*exercise\s*time|duration\s*of\s*exercise)/i, name: 'Exercise Duration', group: G.tmt, unit: 'min', range: null },
  // CT
  { re: /^(?:total\s*)?(?:coronary\s*)?(?:artery\s*)?calcium(?:\s*score)?\s*(?:\(cac\))?$|^(?:total\s*)?(?:coronary\s*)?(?:artery\s*)?calcium\s*score|^agatston|^cac\b/i, name: 'Coronary Calcium Score (CAC)', key: 'cac', group: G.ct, unit: 'Agatston', range: [0, 0] },
  { re: /^(?:max(?:imal)?\s*)?(?:luminal\s*)?stenosis(?:\s*severity)?|^(?:percent|%)\s*stenosis/i, name: 'Maximal Stenosis', key: 'stenosisPercent', group: G.ct, unit: '%', range: [0, 49] },
  { re: /^fai\b|^fat\s*attenuation/i, name: 'Fat Attenuation Index (FAI)', key: 'fai', group: G.ct, unit: 'HU', range: [-190, -70.1] },
  // urine
  { re: /^specific\s*gravity/i, name: 'Specific Gravity', group: G.urine, unit: '', range: [1.005, 1.03] },
  { re: /^pus\s*cells/i, name: 'Pus Cells', group: G.urine, unit: '/hpf', range: [0, 5] },
  { re: /^(?:urine\s*)?ph\b/i, name: 'Urine pH', group: G.urine, unit: '', range: [4.5, 8] },
];

/** Values extracted by the browser-side cardio extractor → dictionary entry */
const FIELD_KEY_INDEX = Object.fromEntries(DICT.filter((d) => d.key).map((d) => [d.key, d]));

const NUM = String.raw`[<>≤≥]?\s*-?\d{1,6}(?:[.,]\d+)?`;
const UNIT = String.raw`(?:mg\s*\/\s*d[lL]|g\s*\/\s*d[lL]|mmol\s*\/\s*[lL]|µ?mol\s*\/\s*[lL]|umol\s*\/\s*[lL]|ng\s*\/\s*m[lL]|pg\s*\/\s*m[lL]|mg\s*\/\s*[lL]|[µu]?IU\s*\/\s*m[lL]|U\s*\/\s*[lL]|IU\s*\/\s*[lL]|%|bpm|ms|msec|mm\s*Hg|mmHg|mm\/hr|mm|fL|pg|cells\s*\/\s*[µu]?[lL]|\/\s*[µu]?[lL]|\/cumm|lakhs?\/cumm|mill(?:ion)?\s*\/\s*[µu]?[lL]|10\^?\d\s*\/\s*[µu]?[lL]|kg\s*\/\s*m[²2]|kg|cm|HU|METs|min|\/hpf|mL\/min\/1\.73\s*m2|°|degrees)`;
const LINE_RE = new RegExp(
  String.raw`^\s*([A-Za-z][A-Za-z0-9 ()\[\]\/.,'+\-–]{1,60}?)\s*[:=\-–]?\s+(${NUM})\s*(${UNIT})?(?:\s*[HL]\b)?\s*(?:[\[(]?\s*(?:ref(?:erence)?\s*(?:range|interval)?\s*[:\-]?\s*)?(${NUM})\s*(?:-|–|to)\s*(${NUM})\s*[\])]?)?`,
  'i'
);

const toNum = (s) => (s == null ? null : Number(String(s).replace(/[<>≤≥\s]/g, '').replace(',', '.')));

function flagFor(value, range) {
  if (!range || typeof value !== 'number' || Number.isNaN(value)) return 'normal';
  const [lo, hi] = range;
  if (value < lo) return 'low';
  if (value > hi) return 'high';
  return 'normal';
}

/** Extract every recognisable lab / test value line from raw report text. */
export function extractParameters(rawText = '') {
  const out = [];
  const seen = new Set();
  const lines = String(rawText).split(/\r?\n/).map((l) => l.replace(/\s{2,}/g, '  ').trim()).filter(Boolean);

  for (const line of lines) {
    // Blood pressure is special: "120/80 mmHg"
    const bp = line.match(/(?:blood\s*pressure|\bb\.?p\.?\b)\s*(?:\(\s*bp\s*\))?\s*[:\-]?\s*(\d{2,3})\s*\/\s*(\d{2,3})/i);
    if (bp && !seen.has('Blood Pressure')) {
      seen.add('Blood Pressure');
      const sys = Number(bp[1]);
      const dia = Number(bp[2]);
      out.push({ name: 'Blood Pressure', value: `${sys}/${dia}`, numeric: sys, unit: 'mmHg', group: G.vitals, flag: sys >= 140 || dia >= 90 ? 'high' : sys >= 130 || dia >= 80 ? 'borderline' : 'normal', referenceRange: '< 120/80', source: line.slice(0, 120), keys: { systolic: sys, diastolic: dia } });
      continue;
    }

    // "QT/QTc: 360/462 ms"
    const qt = line.match(/\bqt\s*\/\s*qtc\b\s*[:\-]?\s*(\d{3})\s*\/\s*(\d{3})/i);
    if (qt) {
      if (!seen.has('QT Interval')) { seen.add('QT Interval'); out.push({ name: 'QT Interval', value: Number(qt[1]), numeric: Number(qt[1]), unit: 'ms', group: G.ecg, flag: flagFor(Number(qt[1]), [350, 440]), referenceRange: '350 – 440', source: line.slice(0, 120) }); }
      if (!seen.has('QTc Interval')) { seen.add('QTc Interval'); out.push({ name: 'QTc Interval', key: 'qtc', value: Number(qt[2]), numeric: Number(qt[2]), unit: 'ms', group: G.ecg, flag: flagFor(Number(qt[2]), [350, 450]), referenceRange: '350 – 450', source: line.slice(0, 120) }); }
      continue;
    }

    const m = line.match(LINE_RE);
    if (!m) continue;
    const label = m[1].trim().replace(/[.:,\-–\s]+$/, '');
    const entry = DICT.find((d) => d.re.test(label));
    const value = toNum(m[2]);
    if (value == null || Number.isNaN(value)) continue;
    const refLo = toNum(m[4]);
    const refHi = toNum(m[5]);
    const range = refLo != null && refHi != null ? [refLo, refHi] : entry?.range ?? null;

    if (!entry) {
      // Unknown analyte: keep it only if it looks like a lab line (has unit or ref range)
      if (!m[3] && refLo == null) continue;
      if (/page|date|age|years|phone|ph:|reg|id\b|no\.?$|sample/i.test(label)) continue;
      const nm = label.replace(/\s+/g, ' ');
      if (seen.has(nm.toLowerCase())) continue;
      seen.add(nm.toLowerCase());
      out.push({ name: nm, value, numeric: value, unit: (m[3] || '').trim(), group: G.other, flag: flagFor(value, range), referenceRange: range ? `${range[0]} – ${range[1]}` : '', source: line.slice(0, 120) });
      continue;
    }
    if (seen.has(entry.name)) continue;
    seen.add(entry.name);
    out.push({
      name: entry.name,
      key: entry.key,
      value,
      numeric: value,
      unit: (m[3] || entry.unit || '').replace(/\s+/g, ''),
      group: entry.group,
      flag: flagFor(value, range),
      referenceRange: range ? `${range[0]} – ${range[1]}` : '',
      source: line.slice(0, 120),
    });
  }

  // Free-text findings that matter for CAD and are not "name value" lines
  const text = String(rawText);
  const findings = [
    [/sinus\s*rhythm/i, 'Rhythm', 'Normal sinus rhythm', G.ecg, 'normal'],
    [/sinus\s*tachycardia/i, 'Rhythm', 'Sinus tachycardia', G.ecg, 'high'],
    [/sinus\s*bradycardia/i, 'Rhythm', 'Sinus bradycardia', G.ecg, 'low'],
    [/atrial\s*fibrillation|\bafib\b/i, 'Rhythm', 'Atrial fibrillation', G.ecg, 'high'],
    [/st[-\s]?(?:segment\s*)?depression/i, 'ST Changes', 'ST-segment depression reported', G.ecg, 'high'],
    [/st[-\s]?(?:segment\s*)?elevation/i, 'ST Changes', 'ST-segment elevation reported', G.ecg, 'high'],
    [/t[-\s]?wave\s*inversion/i, 'T Wave', 'T-wave inversion', G.ecg, 'high'],
    [/left\s*ventricular\s*hypertrophy|\blvh\b/i, 'LVH', 'Left ventricular hypertrophy', G.ecg, 'high'],
    [/(?:tmt|stress\s*test|test)\s*(?:is\s*)?positive\s*for\s*(?:inducible\s*)?ischemia|positive\s*tmt/i, 'TMT Result', 'Positive for inducible ischemia', G.tmt, 'high'],
    [/(?:tmt|stress\s*test|test)\s*(?:is\s*)?negative\s*for\s*(?:inducible\s*)?ischemia|negative\s*tmt/i, 'TMT Result', 'Negative for inducible ischemia', G.tmt, 'normal'],
    [/(?:exercise|effort)[-\s]*induced\s*(?:angina|chest\s*pain)|angina\s*during\s*exercise/i, 'Exercise Angina', 'Chest pain during exercise', G.tmt, 'high'],
    [/regional\s*wall\s*motion\s*abnormality|\brwma\b|hypokinesi/i, 'Wall Motion', 'Regional wall motion abnormality', G.echo, 'high'],
    [/no\s*(?:regional\s*)?wall\s*motion\s*abnormality|no\s*rwma/i, 'Wall Motion', 'No regional wall motion abnormality', G.echo, 'normal'],
    [/diastolic\s*dysfunction/i, 'Diastolic Function', 'Diastolic dysfunction', G.echo, 'high'],
    [/(?:triple|3)\s*vessel\s*disease|\btvd\b/i, 'Vessel Disease', 'Triple vessel disease', G.ct, 'high'],
    [/(?:double|2)\s*vessel\s*disease|\bdvd\b/i, 'Vessel Disease', 'Double vessel disease', G.ct, 'high'],
    [/(?:single|1)\s*vessel\s*disease|\bsvd\b/i, 'Vessel Disease', 'Single vessel disease', G.ct, 'high'],
    [/cad[-\s]?rads\s*[:\-]?\s*([0-5])/i, 'CAD-RADS', null, G.ct, null],
  ];
  for (const [re, name, val, group, flag] of findings) {
    const m = text.match(re);
    if (!m || seen.has(name)) continue;
    seen.add(name);
    if (name === 'CAD-RADS') {
      const g = Number(m[1]);
      out.push({ name, value: `CAD-RADS ${g}`, numeric: g, unit: '', group, flag: g >= 3 ? 'high' : g >= 1 ? 'borderline' : 'normal', referenceRange: '0', source: m[0] });
    } else {
      out.push({ name, value: val, numeric: null, unit: '', group, flag, referenceRange: '', source: m[0] });
    }
  }

  return out;
}

/**
 * Merge the precise cardio fields from the browser extractor with the generic
 * parameters, then group them for display.
 */
export function buildGroupedData({ rawText = '', fields = {}, patientName, reportDate, facilityName }) {
  const params = extractParameters(rawText);
  const byName = new Map(params.map((p) => [p.name, p]));

  for (const [k, v] of Object.entries(fields || {})) {
    if (v === undefined || v === null || v === '') continue;
    if (k === 'systolic' || k === 'diastolic') continue;
    const d = FIELD_KEY_INDEX[k];
    if (!d) continue;
    const numeric = typeof v === 'number' ? v : null;
    const prev = byName.get(d.name);
    const item = {
      name: d.name,
      key: k,
      value: v,
      numeric,
      unit: prev?.unit || d.unit,
      group: d.group,
      flag: numeric != null ? flagFor(numeric, d.range) : 'normal',
      referenceRange: prev?.referenceRange || (d.range ? `${d.range[0]} – ${d.range[1]}` : ''),
      source: prev?.source || 'cardio extractor',
      verified: true,
    };
    byName.set(d.name, item);
  }
  if (fields?.systolic && fields?.diastolic) {
    const sys = fields.systolic, dia = fields.diastolic;
    byName.set('Blood Pressure', { name: 'Blood Pressure', value: `${sys}/${dia}`, numeric: sys, unit: 'mmHg', group: G.vitals, flag: sys >= 140 || dia >= 90 ? 'high' : sys >= 130 || dia >= 80 ? 'borderline' : 'normal', referenceRange: '< 120/80', source: 'cardio extractor', keys: { systolic: sys, diastolic: dia }, verified: true });
  }
  if (fields?.stenosisSeverity && fields.stenosisSeverity !== 'none') {
    byName.set('Stenosis', { name: 'Coronary Stenosis', value: fields.stenosisSeverity, numeric: null, unit: '', group: G.ct, flag: /severe|moderate/i.test(fields.stenosisSeverity) ? 'high' : 'borderline', referenceRange: 'none', source: 'cardio extractor' });
  }
  if (fields?.plaqueType && fields.plaqueType !== 'none') {
    byName.set('Plaque', { name: 'Plaque Type', value: fields.plaqueType, numeric: null, unit: '', group: G.ct, flag: 'high', referenceRange: 'none', source: 'cardio extractor' });
  }

  const demo = [];
  if (patientName || fields?.patientName) demo.push({ name: 'Name on Report', value: patientName || fields.patientName, group: G.demo, flag: 'normal' });
  if (fields?.age) demo.push({ name: 'Age', value: fields.age, unit: 'years', group: G.demo, flag: 'normal' });
  if (fields?.sex) demo.push({ name: 'Sex', value: fields.sex, group: G.demo, flag: 'normal' });
  if (reportDate) demo.push({ name: 'Report Date', value: reportDate, group: G.demo, flag: 'normal' });
  if (facilityName) demo.push({ name: 'Lab / Hospital', value: facilityName, group: G.demo, flag: 'normal' });

  const items = [...demo, ...byName.values()];
  const groups = GROUP_ORDER.map((g) => ({ group: g, items: items.filter((i) => i.group === g) })).filter((g) => g.items.length);
  const abnormal = items.filter((i) => i.flag === 'high' || i.flag === 'low').length;

  return { groups, parameterCount: items.length - demo.length, abnormalCount: abnormal };
}

/**
 * Flattens grouped data into a key→value map used by the risk model
 * (latest value of each key wins).
 */
export function keyValuesFromGroups(groups = []) {
  const kv = {};
  for (const g of groups) {
    for (const it of g.items) {
      if (it.key && it.numeric != null) kv[it.key] = it.numeric;
      if (it.keys) Object.assign(kv, it.keys);
      if (it.name === 'ST Depression' && it.numeric != null) kv.stDepression = it.numeric;
      if (it.name === 'LV Ejection Fraction' && it.numeric != null) kv.lvef = it.numeric;
      if (it.name === 'Exercise Angina') kv.exerciseAngina = true;
      if (it.name === 'TMT Result') kv.tmtPositive = /positive/i.test(String(it.value));
      if (it.name === 'ST Changes' && /depression/i.test(String(it.value))) kv.stDepressionReported = true;
      if (it.name === 'LVH' || it.name === 'T Wave') kv.ecgAbnormal = true;
      if (it.name === 'Coronary Stenosis') kv.stenosis = String(it.value);
      if (it.name === 'Maximal Stenosis' && it.numeric != null) kv.stenosisPercent = it.numeric;
      if (it.name === 'Vessel Disease') kv.vesselDisease = String(it.value);
    }
  }
  return kv;
}
