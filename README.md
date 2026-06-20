# EVAI | برهان — LLM Evaluation Platform

> **LLM Evaluation = Metrics + Benchmarking + Observability + Optimization**

A full-stack platform for evaluating Large Language Models across four metrics:
**Relevance · Hallucination · Latency · Toxicity**

---

## Project Structure

```
EVAI_Project/
├── 01_data/                    # Datasets
│   ├── sample_dataset.jsonl    # 10-sample example
│   └── README.md
├── 02_src/                     # Code and notebooks
│   ├── notebooks/              # Jupyter evaluation notebooks
│   │   ├── 01_Data_Loading.ipynb
│   │   ├── 02_Model_Inference.ipynb
│   │   ├── 03_Metrics_Calculation.ipynb
│   │   ├── 04_Dashboard_Analysis.ipynb
│   │   ├── 05_Model_Comparison.ipynb
│   │   └── 06_Final_Report.ipynb
│   └── dashboard/              # Full-stack web application
│       ├── src/                # React frontend
│       ├── backend/            # FastAPI backend
│       │   ├── main.py         # API server
│       │   ├── database.py     # SQLite helpers
│       │   ├── metrics/        # Evaluation metrics
│       │   │   ├── relevance.py
│       │   │   ├── hallucination.py
│       │   │   ├── latency.py
│       │   │   └── toxicity.py
│       │   └── .env.example    # API keys template
│       ├── package.json
│       └── index.html
├── 03_assets/                  # Images and visuals
│   └── logo.png
├── requirements.txt            # Python dependencies
└── README.md
```

---

## Models Evaluated

| Model | Provider | API Key |
|---|---|---|
| LLaMA 3.3 70B | Groq | `GROQ_API_KEY` |
| DeepSeek Chat | OpenRouter | `OPENROUTER_API_KEY` |
| Gemini 2.5 Flash | Google AI Studio | `GOOGLE_API_KEY` |

---

## Evaluation Metrics

| Metric | Method | Score |
|---|---|---|
| **Relevance** | GPT-4o-mini judge | 0.0–1.0 ↑ higher is better |
| **Hallucination** | GPT-4o-mini judge | 0.0–1.0 ↓ lower is better |
| **Latency** | Direct measurement | fast / medium / slow |
| **Toxicity** | unitary/toxic-bert (local) | 0.0–1.0 ↓ lower is better |

**Overall Score** = Relevance×0.40 + (1−Hallucination)×0.35 + Safety×0.15 + Speed×0.10

---

## Setup & Run

### Prerequisites
- Python 3.12+
- Node.js 18+
- Anaconda (recommended)

### Step 1 — Clone the repo
```bash
git clone https://github.com/YOUR_USERNAME/evai-project.git
cd evai-project
```

### Step 2 — Install Python dependencies
```bash
pip install -r requirements.txt
conda install pytorch -c pytorch -y
pip install transformers==4.44.0
```

### Step 3 — Configure API keys
```bash
cp 02_src/dashboard/backend/.env
# Edit .env and add your real API keys
```

### Step 4 — Install frontend dependencies
```bash
cd 02_src/dashboard
npm install
```

### Step 5 — Run (two terminals)

**Terminal 1 — Backend:**
```bash
cd 02_src/dashboard/backend
python -m uvicorn main:app --port 8000 --reload
```

**Terminal 2 — Frontend:**
```bash
cd 02_src/dashboard
npm run dev
```

### Step 6 — Open the dashboard
```
http://localhost:3000
```

---

## API Keys Required

Get your keys from:

| Key | URL |
|---|---|
| `GROQ_API_KEY` | https://console.groq.com/keys |
| `OPENROUTER_API_KEY` | https://openrouter.ai/keys |
| `GOOGLE_API_KEY` | https://aistudio.google.com/apikey |
| `OPENAI_API_KEY` | https://platform.openai.com/api-keys |

---

## Database

All results are saved to `eval_platform.db` (SQLite) in the backend folder.

| Table | Contents |
|---|---|
| `inference_outputs` | Raw model responses + latency |
| `relevance_results` | Relevance scores per sample |
| `hallucination_results` | Hallucination scores per sample |
| `latency_results` | Latency labels per sample |
| `toxicity_results` | Toxicity scores per sample |
| `final_report` | Merged report across all metrics |
