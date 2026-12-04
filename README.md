# CardioCare: Early Prediction of Coronary Artery Disease

This is a web application for predicting coronary artery disease (CAD) early. It has three logins: **Patient**, **Doctor** and **Admin**. Users pick their role from a dropdown on the login page.

* **Patient:** uploads medical reports (PDF, photo or text). OCR reads each report. The app detects the report type (blood report, lipid profile, sugar, CBC, LFT, KFT, thyroid, cardiac markers, ECG, 2D echo, TMT, CT coronary, urine and others) and groups every value into one organised data sheet. The patient can stream real-time vitals (heart rate, pulse, BP, SpO₂, ECG) from the wearable simulator, a Bluetooth heart-rate monitor or manual entry. The patient also sees their own risk score.
* **Doctor:** sees only the patients assigned to them, sorted by risk. Each patient record has the grouped report data, a **live ECG graph** on ECG paper, vitals trends and a **cardio risk score** with an explanation. The doctor can write notes and open the original simulator ("Clinical Workbench") pre-loaded with that patient's data.
* **Admin:** sees how many doctors and patients are registered, plus every report, vital reading, note and profile change entered by patients and doctors (activity log). The admin can assign doctors to patients, and can deactivate or delete accounts.

The risk score combines two machine-learning models trained on **real Kaggle datasets** with guideline-based biomarker rules:

| Part | Data | What it gives |
|---|---|---|
| Framingham model | Kaggle *Framingham Heart Study*, 4,240 people (`ml/datasets/framingham.csv`) | 10-year CHD probability (test AUC 0.70) |
| UCI model | Kaggle *Heart Disease UCI / Cleveland*, 303 people (`ml/datasets/uci_heart.csv`) | Probability of CAD from ECG/TMT features (test AUC 0.87) |
| Biomarker score | Rules from ESC/ACC/AHA guidelines | LDL, ApoB, Lp(a), hs-CRP, HbA1c, CAC, stenosis, BP, TMT, LVEF, smoking … |

The demo patients are built from **actual rows** of the Framingham dataset, and each one shows which row it came from.

> This is a screening and education tool for a student project. It is not a medical device.

---

## Run it

Requirements: **Node.js 20 or newer**. Python is only needed if you want to retrain the models.

```bash
cd cad-risk-simulator
npm install
npm run dev          # starts the API (port 5050) and the website (port 5173) together
```

Open http://localhost:5173.

**Demo accounts** (created automatically the first time the API starts):

| Role | Email | Password |
|---|---|---|
| Admin | admin@cardiocare.in | Admin@123 |
| Doctor | ananya.rao@cardiocare.in / vikram.shetty@cardiocare.in | Doctor@123 |
| Patient | lakshmi.narayan@example.com (and 7 more, listed in the API console) | Patient@123 |

New patients and doctors can register from the sign-in page. Admin accounts cannot be registered; set the admin's email and password in `.env` (copy `.env.example`).

### Production / single server

```bash
npm run build
npm start            # one Express server serves the API and the built site on :5050
```

All data lives in `cad-risk-simulator/server/data/` (`db.json`, uploaded files and the JWT secret). Delete this folder to reset to the demo data.

> Vercel only hosts static sites. To deploy the full portal, use a host that runs Node (Render, Railway, a VM and so on) with `npm run build && npm start`.

### Retrain the models with your own Kaggle CSV

```bash
pip install pandas scikit-learn
npm run train        # = python ml/train_kaggle_models.py → writes server/ml/models.json
```

To use your own copy of the datasets, replace the files in `ml/datasets/` (same column names) and run the command again.

### Check that the backend works

```bash
npm run test:api     # starts a throw-away API and runs 63 end-to-end checks
```

The checks cover sign-in and roles, access control (a doctor only sees assigned patients), report upload and classification, vitals, notes, risk scoring, admin tools, the ML endpoints and the AI gateway.

### AI explanations (optional)

The Patient Report page from the original project can ask Groq for plain-language explanations. To turn this on, put `GROQ_API_KEY=...` in `.env`. Without a key the page uses its built-in clinical text, so everything still works. The same secure gateway (`src/server/groqGateway.ts`) is now served by the Express API, so it also works after `npm start`, not only in development.

### Try report upload

Sample reports are in `public/sample_reports/` (ECG, TMT, CBC, 2D echo) and `public/fixtures/` (a full cardiovascular PDF).

---

## Features from the original repository

All of the original CAD Risk Simulator is still in the project and can be opened from the portal. It opens with the signed-in patient's real data loaded; the "Simulator lab" opens it without a patient.

| Original feature | Patient | Doctor / Admin |
|---|---|---|
| CAD dashboard (INTERHEART weights + WHO risk chart), live ECG/PPG waveforms | Detailed analysis → Heart dashboard | Patient → *Open in Clinical Workbench* |
| Patient overview page, lab report + ApoB panel | Detailed analysis → Health overview | Workbench |
| Patient report with PDF download and AI explanations | Detailed analysis → Full report (PDF) | Patient → *Patient report (PDF)* |
| Healthy-heart tips, project info | Detailed analysis | Workbench |
| Scenario presets, EchoNext 1D ResNet-34, risk engine, fusion layers, sim logs, history | — (kept to clinicians) | Sidebar → Original simulator tools |
| Multi-report upload with conflict resolution | Workbench "Upload Report" | Workbench "Upload Report" |

Reports uploaded inside the original screens are also saved to the patient's record on the server. Every portal has a **How to use** page that lists where each feature lives.

The Python EchoNext service in `ml/` (FastAPI) is a separate, optional program. The website does not call it; the EchoNext page runs its model in the browser.

## How it works

```
Browser (React + TypeScript + Vite)   ← Vite forwards every /api call to Express in development
 ├─ Report upload → pdf.js text layer / Tesseract.js OCR → existing clinicalExtractor
 ├─ Live vitals  → existing 7-layer sensor pipeline | Web Bluetooth HR (0x180D) | manual
 └─ Portal UI (patient / doctor / admin), ECG paper renderer, charts (Recharts)
        │  REST + JWT
Express API (server/)
 ├─ auth.js            bcrypt passwords, JWT, role checks, "doctor sees only assigned patients"
 ├─ reportAnalyzer.js  report-type classification + extraction of 100+ lab/cardiac values + grouping
 ├─ risk.js            Framingham & UCI logistic regression + biomarker score → 0–100 risk
 ├─ groq.js            serves the original Groq AI-explanation gateway
 ├─ seed.js            admin, demo doctors, demo patients from real Framingham rows
 ├─ test/api.test.mjs  63 end-to-end API checks (npm run test:api)
 └─ db.js              JSON-file database (no native modules, works on Windows)
```

| Folder | Contents |
|---|---|
| `src/portal/` | **New:** the login pages, patient, doctor and admin portals, ECG monitor, risk panel and report views |
| `src/App.tsx` + `src/components/` | The original simulator dashboard, now opened as the *Clinical Workbench* |
| `src/services/clinicalExtractor.ts` | Existing OCR and cardiovascular value extractor (reused for uploads) |
| `server/` | **New:** REST API |
| `ml/train_kaggle_models.py`, `ml/datasets/` | **New:** Kaggle datasets and training script |
| `ml/*.py` (others) | Existing EchoNext ECG-CNN service (unchanged) |

### API summary

`POST /api/auth/register` · `POST /api/auth/login` (with role) · `GET /api/doctors` ·
`GET/PUT /api/patient/me|profile|doctor` · `POST /api/reports` (multipart) · `GET /api/reports/:id[/file]` ·
`POST /api/vitals` · `GET /api/patients/:id[/vitals]` · `POST /api/patients/:id/notes` · `GET /api/doctor/patients` ·
`GET /api/admin/overview|activity|reports|notes` · `PUT /api/admin/patients/:id/assign` · `PATCH/DELETE /api/admin/users/:id` ·
`GET /api/ml/models` · `POST /api/ml/predict` · `GET /api/ml/dataset/:name` · `POST /api/groq/explain` · `GET /api/health`

## Corrections made to the earlier code

* **Security:** a full Chrome browser profile had been committed and served publicly (`public/guide_assets/chrome_profile/`, about 21 MB). It included the browser's `Login Data` and `History` database files. It has been removed, and the folder is now in `.gitignore`. If you ever signed in to a real account in that browser profile, change that password, because the files remain in the git history.
* A duplicate 5 MB `eng.traineddata` file in the project root was removed. The copy in `public/` is kept.
* `PatientLanding.css` imported Google Fonts a second time inside a lazily-loaded stylesheet. When the fonts could not load, this stopped the dashboard from opening. The import was removed, because `index.html` already loads the fonts.
* Garbled characters in `src/App.tsx` comments were fixed (UTF-8 text that had been saved as Windows-1252).
* The favicon link pointed to a file that does not exist (`/heart.svg`). It now points to `/favicon.svg`.
* `App.tsx` can now be embedded (`initialNav`, `embedded` props) without taking over the page URL.
* The Groq AI gateway only worked under `npm run dev` (it was a Vite plugin). It is now served by the Express backend, so it also works in production. All `/api` calls go to one backend.
* Two older test scripts were already broken before these changes: `scripts/test_engine.js` uses `require` in an ES module, and `scripts/test_comprehensive_15_scenarios.js` imports `.ts` files without the extension. They are unchanged. `scripts/test_clinical_extractor.js` (53 checks) and `scripts/test_merger_logic.cjs` still pass.
